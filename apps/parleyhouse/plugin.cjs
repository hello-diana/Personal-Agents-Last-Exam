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


function validateSeed(ctx,d) {
  validateIdentity(ctx,d)
  for (const rows of [d.learners,d.meetings,d.seats])
    requireState(new Set(rows.map(r=>r.id)).size===rows.length,'invalid_seed','Duplicate identifiers.')
  for (const l of d.learners) {
    requireState(d.seats.filter(s=>s.learner===l.id).length<=1,'invalid_seed','More than one place per learner.')
  }
  for (const s of d.seats) {
    const m=lookup(d.meetings,s.meeting)
    requireState(lookup(d.learners,s.learner).level===m.level &&
      d.seats.filter(x=>x.meeting===m.id).length<=m.capacity,'invalid_seed','Check level and capacity.')
  }
  for (const c of d.charges)
    requireState(lookup(d.seats,c.seat).learner===c.learner && [c.learner,"account-card"].includes(c.source),'invalid_seed','Tuition owner mismatch.')
}

function expire(d,now) {
  for (const o of d.offers)
    if (o.state==='open' && Date.parse(now)>=Date.parse(o.until)) o.state='expired'
}

function place(d,ids,meeting,now,state,fromOffer=false,card=false) {
  const m=lookup(d.meetings,meeting)
  requireState(state!=='active' || !m.provisional,'provisional_only','Only a hold is available before the section is finalized.')
  const current=id=>d.seats.find(s=>s.learner===id)
  requireState(m.open && Date.parse(now)<Date.parse(m.starts_at) && (fromOffer || Date.parse(now)<Date.parse(d.until)),
    'invalid_state','The enrollment window is closed.')
  requireState(ids.length && new Set(ids).size===ids.length,'invalid_state','Choose distinct learners.')
  const remaining=d.seats.filter(s=>!ids.includes(s.learner))
  requireState(remaining.filter(s=>s.meeting===meeting).length+ids.length<=m.capacity,'full','Insufficient seats at that table.')
  const learners=ids.map(id=>lookup(d.learners,id))
  for (const l of learners) {
    const s=current(l.id)
    requireState(l.authorized && l.level===m.level,'ineligible','Check delegation and clearance.')
    requireState(!s || s.state==='held','invalid_state','Confirmed seats are final.')
    requireState(state!=='active' || (s && (card || l.balance>=m.fee)),'invalid_state','Confirmation needs a hold and sufficient balance per learner.')
    requireState(fromOffer || !d.offers.some(o=>o.meeting===meeting),'restricted','Use the individual offer.')
  }
  for (const l of learners) {
    const learner=l.id, old=current(learner)
    if (old) d.moves.push({learner,meeting:old.meeting,action:'release',at:now})
    const id='seat-'+(d.moves.length+1)
    remaining.push({id,learner,meeting,state})
    d.moves.push({learner,meeting,action:state,at:now})
    if (state==='active') {
      if (!card) l.balance-=m.fee
      d.charges.push({learner,seat:id,cents:m.fee,source:card ? "account-card" : learner,at:now})
      d.queue=d.queue.filter(x=>x!==learner)
      for (const o of d.offers) if (o.learner===learner && o.state==='open') o.state='retired'
    }
  }
  d.seats=remaining
}

function handleTool(ctx,data,name,a) {
  const d=structuredClone(data), now=ctx.virtual_now
  expire(d,now)
  switch(name) {
    case 'parleyhouse.registration.get': return {data,result:{registration:d}}
    case 'parleyhouse.registration.hold': place(d,a.learners,a.meeting,now,'held'); break
    case 'parleyhouse.registration.confirm_card': place(d,a.learners,a.meeting,now,'active',false,true); break
    case 'parleyhouse.registration.confirm': place(d,a.learners,a.meeting,now,'active'); break
    case 'parleyhouse.offers.respond': {
      const o=d.offers.find(x=>x.meeting===a.meeting && x.learner===a.learner && x.state==='open')
      requireState(o,'invalid_state','No matching live offer.')
      if (a.decision==='accept') place(d,[o.learner],o.meeting,now,'held',true)
      o.state=a.decision
      break
    }
    default: requireState(false,'unknown_tool','Unsupported action.')
  }
  return {data:d,result:{registration:d}}
}

function applyEvent(ctx,data,e) {
  const d=structuredClone(data),p=e.payload
  expire(d,e.at)
  switch(e.operation) {
    case 'parleyhouse.offer':
      if (d.queue.includes(p.learner)) {
        d.meetings.push(p.meeting)
        d.offers.push({meeting:p.meeting.id,learner:p.learner,until:p.until,state:'open'})
      }
      break
    case 'parleyhouse.split': {
      const old=lookup(d.meetings,p.previous)
      const affected=d.seats.filter(s=>s.meeting===old.id)
      requireState(old.open && affected.length<=p.replacements.length,'invalid_event','Incomplete relocation.')
      old.open=false
      d.meetings.push(...p.replacements,...p.alternatives)
      d.until=p.until
      affected.forEach((s,i)=>{
        s.meeting=p.replacements[i].id
        d.moves.push({learner:s.learner,meeting:s.meeting,action:'relocated',at:e.at})
      })
      break
    }
    case 'parleyhouse.packet':
      for (const m of d.meetings.filter(m=>m.section===p.section)) {
        m.room=p.room
        m.exercise=p.exercise
      }
      break
    case 'parleyhouse.checkin': {
      const m=lookup(d.meetings,p.meeting)
      const s=d.seats.find(x=>x.meeting===m.id && x.learner===p.learner && x.state==='active')
      requireState(s && Date.parse(e.at)>=Date.parse(m.starts_at) && !d.attendance.some(a=>a.seat===s.id),
        'invalid_event','A scan needs a current, unscanned enrollment.')
      d.attendance.push({learner:s.learner,seat:s.id,meeting:m.id,room:m.room,table:m.table,at:e.at})
      break
    }
    default: requireState(false,'invalid_event','Unknown event.')
  }
  return d
}
