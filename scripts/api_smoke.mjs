// Node 24 直接运行 TypeScript，验证页面实际使用的请求和分页合并逻辑。
import assert from 'node:assert/strict'
import { request, api, HostTimeout } from '../frontend/src/api.ts'
import { emptySchedule, normalizeSchedules } from '../frontend/src/schedules.ts'

const calls = []
const response = (value, status = 200) => ({ status, body: new TextEncoder().encode(JSON.stringify(value)).buffer })
const install = handler => {
  calls.length = 0
  globalThis.window = { codexProxyPlugin: { version: 2, request: async input => { calls.push(input); return handler(input) } } }
}

for (const field of ['jobs', 'accounts', 'models']) {
  install(input => {
    const params = new URLSearchParams(input.query)
    assert.equal(params.get('since'), 'epoch:2')
    const offset = Number(params.get('pageOffset') || 0)
    if (offset) assert.equal(params.get('pageSnapshot'), 'stable')
    return response({ [field]: offset ? ['第三条'] : ['第一条', '第二条'], revision: 'epoch:3', nextOffset: null,
      pagination: { field, snapshot: 'stable', nextOffset: offset ? null : 2 } })
  })
  assert.deepEqual(await request('GET', 'api/test?since=epoch%3A2'), {
    [field]: ['第一条', '第二条', '第三条'], revision: 'epoch:3', nextOffset: null,
  })
  assert.equal(calls.length, 2)
}

let changed = false
install(input => {
  const offset = new URLSearchParams(input.query).get('pageOffset')
  if (offset && !changed) {
    changed = true
    return response({ error: { code: 'pagination_changed' } }, 409)
  }
  return response({ jobs: [changed ? 'new' : 'old'], pagination: { field: 'jobs', snapshot: changed ? 'new' : 'old', nextOffset: offset ? null : 1 } })
})
assert.deepEqual(await request('GET', 'api/jobs'), { jobs: ['new', 'new'] })
assert.equal(calls.length, 4)

install(() => response({ error: { code: 'pagination_changed' } }, 409))
await assert.rejects(request('GET', 'api/jobs'), /数据正在更新/)
assert.equal(calls.length, 3)

install(() => response({ jobs: [], pagination: { field: 'jobs', snapshot: 'x', nextOffset: 0 } }))
await assert.rejects(request('GET', 'api/jobs'), /分页未前进/)

install(() => response({ error: { message: '配置冲突' } }, 409))
await assert.rejects(request('POST', 'api/config', { revision: 1 }), /配置冲突/)
assert.equal(calls.length, 1)
assert.deepEqual(JSON.parse(calls[0].body), { revision: 1 })
console.log('API pagination: all fields, Unicode, query retention, snapshot restart, retry bound, invalid cursor and POST errors passed.')

// Server timeouts shrink the page without changing the offset. A second
// timeout can be resumed without replaying a successful page.
const rows=Array.from({length:71},(_,id)=>({id:String(id)}))
const cursor={offset:0,limit:50,rows:[],sync:'test',refresh:true}
const seen=[]
install(({query})=>{
  const q=new URLSearchParams(query)
  const offset=Number(q.get('offset')),size=Number(q.get('limit'))
  seen.push([offset,size])
  if(seen.length===2 || seen.length===4) return response({error:{code:'host_timeout',message:'timeout'}},504)
  return response({accounts:rows.slice(offset,offset+size),nextOffset:offset+size>=rows.length?null:offset+size})
})
await assert.rejects(api.accounts(cursor),HostTimeout)
assert.equal(cursor.offset,60)
assert.deepEqual((await api.accounts(cursor)).accounts,rows)
assert.deepEqual(seen,[[0,50],[50,50],[50,10],[60,10],[60,10],[70,10]])
install(()=>response({accounts:[rows[0],rows[0]],nextOffset:null}))
await assert.rejects(api.accounts({...cursor,offset:0,rows:[]}),/账户列表发生变化/)

const cycle={enabled:true,firstEnabledAt:1800000000000,error:null,accounts:[
  {accountId:'a',state:'degraded',lastVerdict:'degraded',nextCheckAt:1800172800000,lastResultAt:1800000000000,jobId:null,error:null},
]}
install(input=>{
  assert.equal(input.method,'GET')
  assert.equal(input.path,'api/cycle')
  assert.equal(input.body,undefined)
  return response(cycle)
})
assert.deepEqual(await api.cycle(),cycle)
assert.equal(calls.length,1)

const cycleConfig={cycle:{enabled:true,initialDelayMinutes:37,normalIntervalMinutes:41,degradedIntervalMinutes:4320,
  scope:'ids',accountIds:['a'],fallbackGroupId:'fallback',degradedGroupId:'isolated',
  accountGroups:{a:['normal-a','normal-b']}}}
install(input=>{
  const data=JSON.parse(input.body)
  assert.equal(input.method,'POST')
  assert.equal(input.path,'api/config')
  assert.deepEqual(data,{config:cycleConfig,revision:3})
  return response({config:data.config,revision:4})
})
assert.deepEqual(await api.save(cycleConfig,3),{config:cycleConfig,revision:4})
console.log('Account cycle: read-only status and custom intervals with multi-group configuration passed.')

for(const method of ['fingerprint','candy','pelican']){
  install(input=>{
    assert.equal(input.method,'POST')
    assert.equal(input.path,'api/submit')
    assert.deepEqual(JSON.parse(input.body),{accountIds:['a','b'],requestId:'stable-'+method,method})
    return response({submitted:['job-a','job-b']})
  })
  assert.deepEqual(await api.submit(['a','b'],'stable-'+method,method),{submitted:['job-a','job-b']})
  assert.equal(calls.length,1)
}
console.log('Manual methods: explicit method and stable request IDs are preserved.')

const emptyPlans={schedule:emptySchedule(),schedules:[]}
for(let save=0;save<3;save++){
  normalizeSchedules(emptyPlans)
  assert.deepEqual(emptyPlans.schedules,[])
  assert.equal(Object.hasOwn(emptyPlans.schedule,'detectionMethod'),false)
}
install(input=>{
  const {config,revision}=JSON.parse(input.body)
  assert.equal(input.path,'api/config')
  assert.deepEqual(config,{schedule:emptySchedule(),schedules:[]})
  assert.equal(Object.hasOwn(config.schedule,'detectionMethod'),false)
  return response({config,revision:revision+1})
})
assert.deepEqual((await api.save(emptyPlans,4)).config,emptyPlans)
const selectedPlans={schedule:emptySchedule(),schedules:[
  {id:'fingerprint',name:'默认方法',priority:0,schedule:emptySchedule()},
  {id:'candy',name:'糖果方法',priority:0,schedule:{...emptySchedule(),detectionMethod:'candy'}},
]}
normalizeSchedules(selectedPlans)
assert.deepEqual(selectedPlans.schedules.map(plan=>plan.schedule.detectionMethod),['fingerprint','candy'])
assert.equal(Object.hasOwn(selectedPlans.schedule,'detectionMethod'),false)
console.log('Schedule normalization: empty legacy slot stays empty, real plans retain explicit methods.')
