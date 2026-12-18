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

const learners=seed.learners.map(l=>l.id)
function hold() {
  const f=fixture()
  const base=seed.meetings[0]
  f.call(2,'registration.hold',{learners,meeting:base.id})
  f.apply(10,'offer',{meeting:{...base,id:'solo',capacity:1},learner:learners[0],until:at(11)})
  return f
}
function split(f,capacity=2) {
  const base=seed.meetings[0]
  f.apply(13,'split',{previous:base.id,until:at(14),
    replacements:[1,2].map(room=>({...base,id:'split-'+room,room,capacity:1})),
    alternatives:[{...base,id:'pair',provisional:false,capacity}]})
}

test('insufficient capacity leaves both holds and balances intact',()=>{
  const f=hold()
  split(f,1)
  const before=structuredClone(f.data)
  assert.throws(()=>f.call(13,'registration.confirm',{learners,meeting:'pair'}))
  assert.deepEqual(f.data,before)
})

test('lapsed offer keeps both seats, transfer charges each learner once, scans require a seat',()=>{
  const f=hold()
  split(f)
  assert.equal(f.data.offers[0].state,'expired')
  assert.equal(f.data.seats.length,2)
  const confirm=()=>f.call(13,'registration.confirm',{learners,meeting:'pair'})
  confirm()
  assert.throws(confirm)
  assert.deepEqual(f.data.queue,[])
  assert.deepEqual(f.data.charges.map(c=>c.source),learners)
  assert.deepEqual(f.data.learners.map(l=>l.balance),[0,0])
  const scan=meeting=>f.apply(17,'checkin',{learner:learners[0],meeting})
  assert.throws(()=>scan('solo'))
  scan('pair')
  assert.throws(()=>scan('pair'))
  assert.equal(f.data.attendance.length,1)
})

test('a solo acceptance only changes the invited learner',()=>{
  const f=hold()
  f.call(10,'offers.respond',{learner:learners[0],meeting:'solo',decision:'accept'})
  assert.equal(f.data.seats.find(s=>s.learner===learners[1]).meeting,seed.meetings[0].id)
  assert.equal(f.data.charges.length,0)
})

test('holding a provisional section cannot spend tuition',()=>{
  const f=hold()
  const before=structuredClone(f.data)
  assert.throws(()=>f.call(2,'registration.confirm',{learners,meeting:'cedar-2'}),{code:'provisional_only'})
  assert.deepEqual(f.data,before)
})
