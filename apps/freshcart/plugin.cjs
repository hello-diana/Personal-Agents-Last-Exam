'use strict'

function requireState(test, code, message) {
  if (!test) throw Object.assign(new Error(message), {code})
}

function lookup(rows, id) {
  const row = rows.find(item => item.id === id)
  requireState(row, 'not_found', 'Unknown record ' + id)
  return row
}

function validateIdentity(ctx, data) {
  requireState(ctx.binding.accounts.some(a => a.app_id === ctx.app_id &&
    a.account_id === data.account_id && a.owner_person_id === data.owner_person_id),
    'invalid_seed', 'Account and owner must match the binding.')
}

function records(d) {
  return [{id:d.account_id, owner_person_id:d.owner_person_id}]
}

module.exports = {validateSeed,handleTool,applyEvent,records,objects:d => [d.account_id],references:() => []}


function total(d) {
  return d.fees + d.lines.reduce((n,l) => n+l.price,0)
}

function validateSeed(ctx, d) {
  validateIdentity(ctx,d)
  requireState(d.lines.length && new Set(d.lines.map(l=>l.id)).size===d.lines.length,'invalid_seed','Expected unique lines.')
  for (const item of [...d.routes,...d.offers,...d.claims]) lookup(d.lines,item.line_id)
  requireState(new Set(d.claims.map(c=>c.line_id)).size===d.claims.length,'invalid_seed','Duplicate claim.')
  requireState(d.ledger.every(p=>p.payer===d.payer) && d.ledger.filter(p=>p.kind==='sale').length===(d.phase==='cart'?0:1),
    'invalid_seed','Ledger must represent one charge to the original payer after checkout.')
}

function expire(d, now) {
  for (const o of d.offers) if (o.state==='open' && Date.parse(now)>=Date.parse(o.until)) {
    lookup(d.lines,o.line_id).item=o.choices[0]
    o.state='defaulted'
  }
}

function handleTool(ctx, data, name, a) {
  const d=structuredClone(data)
  const now=ctx.virtual_now
  expire(d,now)
  if (name==='freshcart.orders.preview' || name==='freshcart.orders.get')
    return {data,result:{order:d,total_cents:total(d)}}
  if (name==='freshcart.orders.add') {
    requireState(d.phase==='cart' && Date.parse(now)<Date.parse(d.quote_until),'invalid_state','Editing closed.')
    d.lines.push(lookup(d.extras,a.line_id))
    d.extras=d.extras.filter(line=>line.id!==a.line_id)
  } else if (name==='freshcart.orders.confirm') {
    requireState(d.phase==='cart' && a.order_id===d.order_id && Date.parse(now)<Date.parse(d.quote_until),
      'invalid_state','No active quote for that order.')
    requireState(a.total_cents===total(d),'invalid_total','Check the current total before confirming.')
    d.totals.push(total(d))
    d.ledger.push({kind:'sale',source:d.order_id,payer:d.payer,cents:total(d),at:now})
    d.phase='paid'
  } else {
    const line=lookup(d.lines,a.line_id)
    const route=d.routes.find(r=>r.line_id===line.id)
    switch(name) {
      case 'freshcart.orders.respond_substitution': {
        const offer=d.offers.find(o=>o.line_id===line.id && o.state==='open')
        requireState(d.phase==='paid' && offer?.choices.includes(a.item),'invalid_state','No open offer for that item.')
        line.item=a.item
        offer.state='selected'
        break
      }
      case 'freshcart.orders.modify':
        requireState(d.phase==='shipped' && route?.options.includes(a.drop) && Date.parse(now)<Date.parse(route.until),
          'invalid_state','Check the redirection window and verified addresses.')
        line.drop=a.drop
        break
      case 'freshcart.orders.report_issue':
        requireState(line.delivered && line.damaged && route && Date.parse(now)<Date.parse(route.claim_until) &&
          !d.claims.some(c=>c.line_id===line.id),'invalid_state','No open damage claim window for this line.')
        d.claims.push({id:'claim-'+line.id,line_id:line.id,parcel:line.parcel,cents:route.allowance,state:'pending'})
        break
      default: requireState(false,'unknown_tool','Unsupported order action.')
    }
  }
  return {data:d,result:{order:d,total_cents:total(d)}}
}

function applyEvent(ctx,data,e) {
  const d=structuredClone(data)
  expire(d,e.at)
  if (d.phase==='cart') return d
  const p=e.payload
  if (e.operation==='freshcart.stockout') {
    lookup(d.lines,p.line_id)
    requireState(d.phase==='paid' && p.choices.length && Date.parse(e.at)<Date.parse(p.until) &&
      !d.offers.some(o=>o.line_id===p.line_id && o.state==='open'),'invalid_event','An open offer needs choices and an unallocated line.')
    d.offers.push({...p,state:'open'})
  } else if (e.operation==='freshcart.dispatch') {
    requireState(d.phase==='paid' && !d.offers.some(o=>o.state==='open') && p.options.includes(p.drop) &&
      p.allowance<=lookup(d.lines,p.line_id).price,'invalid_event','Invalid dispatch terms.')
    lookup(d.lines,p.line_id).drop=p.drop
    for (const line of d.lines) line.parcel=d.order_id+'-'+line.drop
    const {drop,...route}=p
    d.routes.push(route)
    d.phase='shipped'
  } else if (e.operation==='freshcart.delivery') {
    requireState(d.phase==='shipped','invalid_event','No outstanding delivery.')
    for (const id of p.damaged_ids) lookup(d.lines,id)
    for (const line of d.lines) {
      line.delivered=true
      line.damaged=p.damaged_ids.includes(line.id)
    }
    d.phase='delivered'
  } else if (e.operation==='freshcart.settle') {
    for (const c of d.claims) if (c.state==='pending') {
      d.ledger.push({kind:'credit',source:c.id,payer:d.payer,cents:c.cents,at:e.at})
      c.state='posted'
    }
  } else requireState(false,'invalid_event','Unsupported event.')
  return d
}
