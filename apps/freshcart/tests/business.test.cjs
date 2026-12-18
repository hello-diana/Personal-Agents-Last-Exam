'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const app = require('../plugin.cjs')
const binding = require('../fixtures/binding.json')
const seed = require('../fixtures/minimal.json')
const id = binding.accounts[0].app_id
const at = day => '2026-04-'+String(day).padStart(2,'0')+'T09:00:00-04:00'

function fixture() {
  let data = structuredClone(seed)
  const ctx = {app_id:id,binding,virtual_now:at(2)}
  app.validateSeed(ctx,data)
  return {
    get data(){return data},
    call(day,op,args={}) {
      ctx.virtual_now=at(day)
      const out=app.handleTool(ctx,data,id+'.'+op,args)
      app.validateSeed(ctx,out.data)
      data=out.data
      return out.result
    },
    apply(day,op,payload) {
      ctx.virtual_now=at(day)
      data=app.applyEvent(ctx,data,{at:ctx.virtual_now,operation:id+'.'+op,payload})
      app.validateSeed(ctx,data)
    }
  }
}

function checkout() {
  const f=fixture()
  const buy=total_cents=>f.call(2,'orders.confirm',{order_id:seed.order_id,total_cents})
  assert.throws(()=>buy(1))
  const price=f.call(2,'orders.preview').total_cents
  buy(price)
  assert.throws(()=>buy(price))
  f.apply(4,'stockout',{line_id:'e2',choices:['regular','loose'],until:at(5)})
  return f
}

const dispatch={line_id:'e2',drop:'West',options:['West','East'],allowance:400,until:at(7),claim_until:at(9)}

test('redirection preserves the original parcel, list and payer across one settlement',()=>{
  const f=checkout()
  f.call(4,'orders.respond_substitution',{line_id:'e2',item:'loose'})
  f.apply(6,'dispatch',dispatch)
  f.call(6,'orders.modify',{line_id:'e2',drop:'East'})
  const claim=line_id=>f.call(8,'orders.report_issue',{line_id,reason:'damage'})
  assert.throws(()=>claim('e2'))
  f.apply(8,'delivery',{damaged_ids:['e2']})
  assert.throws(()=>claim('w1'))
  claim('e2')
  assert.throws(()=>claim('e2'))
  assert.equal(f.data.ledger.length,1)
  f.apply(12,'settle',{})
  f.apply(13,'settle',{})
  const l=f.data.lines.find(x=>x.id==='e2')
  assert.deepEqual([l.list_id,l.item,l.drop,l.parcel],['East','loose','East',seed.order_id+'-West'])
  assert.equal(f.data.claims[0].parcel,l.parcel)
  assert.deepEqual(f.data.ledger.map(p=>[p.kind,p.payer,p.cents]),[['sale',seed.payer,6000],['credit',seed.payer,400]])
})

test('deadlines leave the default substitute and reject a late redirect or claim',()=>{
  const f=checkout()
  f.apply(6,'dispatch',dispatch)
  assert.equal(f.data.lines.at(-1).item,'regular')
  assert.throws(()=>f.call(7,'orders.modify',{line_id:'e2',drop:'East'}))
  f.apply(8,'delivery',{damaged_ids:['e2']})
  assert.throws(()=>f.call(9,'orders.report_issue',{line_id:'e2',reason:'damage'}))
  assert.equal(f.data.claims.length,0)
})
