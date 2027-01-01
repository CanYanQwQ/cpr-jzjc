// Run in GitHub Actions against the packaged frontend and the existing browser fixture.
import { chromium } from '../.cache/browser/node_modules/playwright/index.mjs'
import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
import { resolve, extname } from 'node:path'
import { createTheme, createThemeVars } from '../frontend/node_modules/@codex-proxy/ui/dist/theme/index.js'

const root=resolve(import.meta.dirname,'..')
const dist=resolve(root,process.env.UI_DIST||'frontend/dist')
const shots=resolve(root,process.env.UI_SHOTS||'.cache')
await mkdir(shots,{recursive:true})
const fixture=JSON.parse(await readFile(resolve(root,process.env.UI_FIXTURE||'.cache/ui-fixture.json'),'utf8'))
fixture.theme=createThemeVars(createTheme({scheme:'light'}).tokens)
const browser=await chromium.launch({headless:true,args:['--no-sandbox']})
try {
  const page=await browser.newPage({viewport:{width:1440,height:1050}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.addInitScript(f=>{
    const b=f.bootstrap
    b.jobs=[]
    b.scheduleStates={}
    b.scheduleError=null
    b.nextDue=null
    b.config.schedule.enabled=false
    b.config.schedules=[]
    b.config.keyId=''
    b.config.cycle={enabled:false,initialDelayMinutes:30,normalIntervalMinutes:30,degradedIntervalMinutes:2880,
      scope:'all',accountIds:[],fallbackGroupId:'',degradedGroupId:'',accountGroups:{}}
    b.groups.push({id:'group-current',name:'CPR业务组'})
    f.accounts=['alice','bob','carol'].map((name,index)=>({
      id:'acct-'+name[0],name,email:name+'@example.com',provider:'openai',supported:true,enabled:true,
      status:'normal',planType:'plus',addedAt:Date.now()-86400000-index*60000,
      groups:[{id:'group-current',name:'CPR业务组'}],
    }))
    f.cycle={enabled:false,firstEnabledAt:null,error:null,accounts:[]}
    if(location.search==='?missing-target'){
      b.config.keyId=b.keys[0].id
      Object.assign(b.config.cycle,{enabled:true,fallbackGroupId:'group-fallback',degradedGroupId:'group-degraded',
        accountGroups:{'missing-account':['deleted-group']}})
      f.cycle.enabled=true
      f.cycle.firstEnabledAt=Date.now()
    }
    if(location.search.startsWith('?manual-')){
      b.config.keyId=b.keys[0].id
      b.config.requestModel='gpt-6.3-astra'
      b.config.reasoningEffort='xhigh'
      b.config.skipDetectConfirm=location.search==='?manual-bulk-first'
      Object.assign(b.config.cycle,{enabled:true,fallbackGroupId:'group-fallback',degradedGroupId:'group-degraded'})
      f.cycle.enabled=true
      f.cycle.firstEnabledAt=Date.now()
      const account=(id,email,extra={})=>({...f.accounts[0],id,name:email,email,...extra})
      if(location.search==='?manual-filter'){
        f.accounts=[account('other','other@example.com'),
          ...Array.from({length:14},(_,i)=>account('team-'+i,'team-'+i+'@example.com')),
          ...['queued','running','moving','disabled','unsupported','off-duty','quota-duty','quota-paused','outside'].map(kind=>
            account('team-'+kind,'team-'+kind+'@example.com',{
              ...(kind==='disabled'?{enabled:false}:{}),
              ...(kind==='unsupported'?{provider:'anthropic',supported:false}:{}),
              ...(kind==='off-duty'?{scheduleDuty:'offDuty'}:{}),
              ...(kind==='quota-duty'?{scheduleDuty:'quotaReached'}:{}),
              ...(kind==='quota-paused'?{status:'quota_paused'}:{}),
            }))]
        b.config.cycle.scope='ids'
        b.config.cycle.accountIds=f.accounts.filter(a=>a.id!=='team-outside').map(a=>a.id)
      } else {
        f.accounts=Array.from({length:1001},(_,i)=>account('bulk-'+i,'bulk-'+i+'@example.com'))
        f.failSubmitAt=location.search==='?manual-bulk-first'?1:2
      }
      f.cycle.accounts=f.accounts.filter(a=>a.id!=='team-13' && a.id!=='team-outside').map(a=>{
        const task=['queued','running','moving'].find(state=>a.id==='team-'+state)
        const state=task || (a.id==='team-0'?'waiting_first':a.id==='team-1'?'degraded':'healthy')
        return {accountId:a.id,state,lastVerdict:state==='waiting_first'?'unknown':state==='degraded'?'degraded':'healthy',
          nextCheckAt:Date.now()+(state==='degraded'?2880:30)*60000,lastResultAt:null,
          jobId:task?'job-'+a.id:null,error:null}
      })
    }
    f.revision=1
    f.submitCount=0
    window.__fixture=f
    window.__calls=[]
    document.addEventListener('DOMContentLoaded',()=>{
      for(const [key,value] of Object.entries(f.theme))document.documentElement.style.setProperty(key,value)
    })
    window.codexProxyPlugin={version:2,theme:'light',async request(input){
      window.__calls.push(input)
      let result
      if(input.path==='api/bootstrap')result=b
      else if(input.path==='api/accounts')result={accounts:f.accounts,nextOffset:null}
      else if(input.path==='api/cycle')result=f.cycle
      else if(input.path==='api/progress')result={revision:'cycle:'+f.revision,changed:true,dispatchReady:false,
        jobs:[],nextDue:null,scheduleError:null,scheduleStates:{},errorTrigger:b.errorTrigger}
      else if(input.path==='api/jobs')result={jobs:[],banks:b.banks,nextDue:null,scheduleError:null,scheduleStates:{}}
      else if(input.path==='api/models')result={models:['gpt-6.1-sol','gpt-5.6-luna']}
      else if(input.path==='api/config'){
        const data=JSON.parse(input.body)
        b.config=data.config
        b.configRevision++
        f.revision++
        f.cycle.enabled=!!data.config.cycle?.enabled
        if(f.cycle.enabled && f.cycle.firstEnabledAt==null){
          f.cycle.firstEnabledAt=Date.now()
          f.cycle.accounts=f.accounts.map(a=>({accountId:a.id,state:'waiting_first',lastVerdict:'unknown',
            nextCheckAt:f.cycle.firstEnabledAt+data.config.cycle.initialDelayMinutes*60000,
            lastResultAt:null,jobId:null,error:null}))
        }
        result={config:data.config,revision:b.configRevision}
      }
      else if(input.path==='api/config/preview')result={config:JSON.parse(input.body).config}
      else if(input.path==='api/submit'){
        const data=JSON.parse(input.body)
        f.submitCount++
        if(f.submitCount===f.failSubmitAt)return {status:503,contentType:'application/json',
          body:new TextEncoder().encode(JSON.stringify({error:{message:'模拟批次响应失败'}})).buffer}
        result={submitted:data.accountIds.map(id=>'manual-'+id)}
      }
      else if(input.path==='api/dispatch')result={ok:true}
      else throw new Error('Unexpected cycle UI request: '+input.path)
      return {status:200,contentType:'application/json',body:new TextEncoder().encode(JSON.stringify(result)).buffer}
    }}
  },fixture)
  await page.route('http://plugin.test/**',async route=>{
    try {
      const url=new URL(route.request().url())
      const file=resolve(dist,url.pathname==='/'?'index.html':'.'+url.pathname)
      assert.ok(file.startsWith(dist+'/'))
      await route.fulfill({body:await readFile(file),contentType:({
        '.html':'text/html','.js':'text/javascript','.css':'text/css',
      })[extname(file)]||'application/octet-stream'})
    } catch {await route.fulfill({status:404,body:''})}
  })
  const calls=()=>page.evaluate(()=>window.__calls)
  const submissions=async()=>(await calls()).filter(c=>c.path==='api/submit').map(c=>JSON.parse(c.body))
  const manualWrites=async()=>(await calls()).filter(c=>['api/submit','api/dispatch'].includes(c.path)).map(c=>c.path)
  const groupWrites=()=>page.evaluate(()=>window.__calls.filter(c=>/^api\/move-/.test(c.path)))
  const button=name=>page.getByRole('button',{name,exact:true})
  const confirm=page.getByRole('dialog',{name:'开始账户检测',exact:true})
  const checkbox=email=>page.getByLabel('选择 '+email,{exact:true})
  const check=async email=>checkbox(email).locator('..').click()
  const select=async(label,name)=>{
    await page.getByLabel(label,{exact:true}).click()
    await page.getByRole('option',{name,exact:true}).click()
    await page.getByRole('listbox').waitFor({state:'hidden'})
  }
  const targets=async(names)=>{
    await page.getByLabel('插件正常目标组',{exact:true}).click()
    for(const name of names)await page.getByRole('option',{name,exact:true}).click()
    await page.keyboard.press('Escape')
    await page.getByRole('listbox').waitFor({state:'hidden'})
  }
  const save=async()=>{
    const before=await page.evaluate(()=>window.__fixture.bootstrap.configRevision)
    await page.getByRole('button',{name:'保存全部参数',exact:true}).click()
    await page.waitForFunction(revision=>window.__fixture.bootstrap.configRevision>revision,before)
    await page.locator('section.cycle').waitFor()
  }
  const readableTimes=async(values)=>{
    const labels=['首次检测等待时间','正常账号检测间隔','降智账号复测间隔']
    for(let index=0;index<labels.length;index++){
      const input=page.getByRole('spinbutton',{name:labels[index],exact:true})
      assert.equal(Number(await input.inputValue()),values[index],labels[index])
      const box=await input.boundingBox()
      assert.ok(box && box.width>=80 && box.height>=28 && box.height<=64,
        `${labels[index]} unreadable: ${JSON.stringify(box)}`)
    }
  }
  await page.goto('http://plugin.test/')
  await page.getByText('alice@example.com',{exact:true}).first().waitFor()
  assert.equal((await calls()).filter(c=>c.method==='POST').length,0)
  await page.getByRole('button',{name:'参数配置',exact:true}).click()
  await page.getByRole('heading',{name:'逐账号自动循环',exact:true}).waitFor()
  assert.equal(await page.getByRole('switch',{name:'开启逐账号自动循环',exact:true}).isChecked(),false)
  assert.equal(await page.getByRole('spinbutton',{name:'首次检测等待时间',exact:true}).inputValue(),'30')
  assert.equal(await page.getByRole('spinbutton',{name:'正常账号检测间隔',exact:true}).inputValue(),'30')
  assert.equal(await page.getByRole('spinbutton',{name:'降智账号复测间隔',exact:true}).inputValue(),'48')
  assert.match(await page.locator('section.cycle').innerText(),/每个账号独立计时/)
  assert.match(await page.locator('section.cycle').innerText(),/检测期间不移组/)

  await page.getByRole('switch',{name:'开启逐账号自动循环',exact:true}).locator('..').click()
  await select('检测使用的计量 Key',fixture.bootstrap.keys[0].name)
  await page.getByRole('spinbutton',{name:'首次检测等待时间',exact:true}).fill('17')
  await select('正常账号检测间隔单位','小时')
  await page.getByRole('spinbutton',{name:'正常账号检测间隔',exact:true}).fill('0.75')
  await select('降智账号复测间隔单位','天（24小时）')
  await page.getByRole('spinbutton',{name:'降智账号复测间隔',exact:true}).fill('3')
  await select('循环正常兜底组','未配置账号兜底组')
  await select('循环降智隔离组','降智隔离组')
  await select('正常目标账号','alice@example.com · acct-a')
  const currentGroups=page.getByText('CPR当前分组（只读）',{exact:true}).locator('..')
  assert.match(await currentGroups.innerText(),/CPR业务组/)
  await targets(['正常目标A','正常目标B'])
  assert.match(await page.locator('.cycle-target-editor').innerText(),/不自动保存 CPR 原分组/)
  assert.deepEqual(await groupWrites(),[])
  for(const viewport of [{width:1440,height:1050},{width:390,height:844}]){
    await page.setViewportSize(viewport)
    await readableTimes([17,0.75,3])
  }
  await page.setViewportSize({width:1440,height:1050})
  await save()
  const saved=await page.evaluate(()=>window.__fixture.bootstrap.config.cycle)
  assert.deepEqual([saved.initialDelayMinutes,saved.normalIntervalMinutes,saved.degradedIntervalMinutes],[17,45,4320])
  assert.deepEqual(saved.accountGroups,{'acct-a':['group-normal-a','group-normal-b']})
  assert.equal(saved.fallbackGroupId,'group-fallback')
  assert.equal(saved.degradedGroupId,'group-degraded')
  assert.equal((await calls()).filter(c=>c.path==='api/submit').length,0)
  assert.deepEqual(await groupWrites(),[])
  assert.ok(await page.evaluate(()=>window.__fixture.accounts.every(a=>a.groups[0].id==='group-current')))
  const firstStarted=await page.evaluate(()=>window.__fixture.cycle.firstEnabledAt)
  assert.ok(firstStarted)

  // A blank manual target explicitly uses fallback, even when CPR has memberships.
  await select('正常目标账号','bob@example.com · acct-b')
  assert.match(await page.locator('.cycle-target-editor').innerText(),/留空使用兜底组「未配置账号兜底组」/)
  assert.match(await currentGroups.innerText(),/CPR业务组/)
  assert.ok(!Object.hasOwn(await page.evaluate(()=>window.__fixture.bootstrap.config.cycle.accountGroups),'acct-b'))
  for(const viewport of [{width:1440,height:1050},{width:390,height:844}]){
    await page.setViewportSize(viewport)
    await readableTimes([17,45,72])
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    await page.getByText('参数已保存。',{exact:true}).waitFor({state:'hidden'})
    await page.evaluate(()=>window.scrollTo(0,0))
    await page.screenshot({path:resolve(shots,viewport.width===1440?'cycle-settings-desktop.png':'cycle-settings-mobile.png'),fullPage:true})
  }

  // Automatic clocks remain visible while all three waiting states allow manual probes.
  await page.evaluate(()=>{
    const now=Date.now()
    window.__fixture.cycle.accounts=[
      {accountId:'acct-a',state:'healthy',lastVerdict:'healthy',nextCheckAt:now+45*60000,lastResultAt:now,jobId:null,error:null},
      {accountId:'acct-b',state:'waiting_first',lastVerdict:'unknown',nextCheckAt:now+17*60000,lastResultAt:null,jobId:null,error:null},
      {accountId:'acct-c',state:'degraded',lastVerdict:'degraded',nextCheckAt:now+4320*60000,lastResultAt:now,jobId:null,error:null},
    ]
    window.__fixture.accounts[2].groups=[{id:'group-degraded',name:'降智隔离组'}]
  })
  await save()
  assert.equal(await page.evaluate(()=>window.__fixture.cycle.firstEnabledAt),firstStarted)
  await page.getByRole('button',{name:'账户检测',exact:true}).click()
  await page.getByRole('button',{name:'刷新账户',exact:true}).click()
  await page.getByText('降智冷却中',{exact:true}).waitFor()
  assert.match(await page.locator('.account-table').innerText(),/CPR当前分组/)
  assert.match(await page.locator('.account-table').innerText(),/插件正常目标：正常目标A、正常目标B/)
  assert.match(await page.locator('.account-table').innerText(),/插件正常目标：未配置账号兜底组（使用兜底）/)
  assert.equal(await page.getByRole('button',{name:'检测',exact:true}).count(),3)
  assert.ok((await Promise.all((await page.getByRole('button',{name:'检测',exact:true}).all()).map(button=>button.isEnabled()))).every(Boolean))
  assert.equal(await button('一键检测（3）').isEnabled(),true)
  assert.equal((await calls()).filter(c=>c.path==='api/submit').length,0)
  for(const viewport of [{width:1440,height:1050},{width:390,height:844}]){
    await page.setViewportSize(viewport)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    for(const name of ['刷新账户','一键检测（3）','检测所选（0）']){
      const box=await button(name).boundingBox()
      assert.ok(box && box.x>=0 && box.x+box.width<=viewport.width+1 && box.height>=28,
        `manual toolbar clipped at ${viewport.width}: ${name} ${JSON.stringify(box)}`)
    }
    await page.getByText('参数已保存。',{exact:true}).waitFor({state:'hidden'})
    await page.evaluate(()=>window.scrollTo(0,0))
    await page.screenshot({path:resolve(shots,viewport.width===1440?'cycle-accounts-desktop.png':'cycle-accounts-mobile.png'),fullPage:true})
  }
  await page.setViewportSize({width:1440,height:1050})
  await button('检测').nth(2).click()
  await confirm.waitFor()
  assert.match(await confirm.innerText(),/当前账号/)
  assert.match(await confirm.innerText(),/跳过首次等待、正常间隔和降智冷却/)
  await confirm.getByRole('button',{name:'加入检测队列',exact:true}).click()
  await confirm.waitFor({state:'hidden'})
  assert.deepEqual((await submissions()).map(s=>s.accountIds),[['acct-c']])
  assert.deepEqual(await groupWrites(),[])

  // One click spans filtered pages, ignores selection, and retains every checked account.
  await page.goto('http://plugin.test/?manual-filter')
  await button('一键检测（15）').waitFor()
  for(const kind of ['queued','running','moving','disabled','unsupported','off-duty','quota-duty','quota-paused','outside']){
    await page.getByRole('textbox',{name:'搜索账户',exact:true}).fill('team-'+kind+'@example.com')
    await page.getByText('team-'+kind+'@example.com',{exact:true}).waitFor()
    assert.equal(await button('检测').isDisabled(),true,kind+' must remain unavailable')
    assert.equal(await button('一键检测（0）').isDisabled(),true,kind+' must be excluded from one click')
  }
  await page.getByRole('textbox',{name:'搜索账户',exact:true}).fill('')
  await select('每页条数','10 条/页')
  await check('other@example.com')
  await check('team-0@example.com')
  await button('下一页').click()
  await check('team-12@example.com')
  await button('检测所选（3）').waitFor()
  await page.getByRole('textbox',{name:'搜索账户',exact:true}).fill('team-')
  await button('一键检测（14）').click()
  await confirm.waitFor()
  const description=await confirm.innerText()
  for(const text of ['检测范围','当前筛选中的全部可用账号（跨页，不改变勾选）','gpt-6.3-astra','推理强度','xhigh',
    fixture.bootstrap.keys[0].name,'使用当前统一指纹模型和推理强度','检测请求消耗所选计量 Key 的额度',
    '本轮检测及必要归组成功后，从完成时间重新计算自动周期'])assert.ok(description.includes(text),text)
  assert.equal(await confirm.locator('.dlg-count b').innerText(),'14')
  await page.screenshot({path:resolve(shots,'cycle-manual-confirmation.png'),animations:'disabled'})
  await page.setViewportSize({width:390,height:844})
  const mobileConfirm=await confirm.boundingBox()
  assert.ok(mobileConfirm && mobileConfirm.x>=0 && mobileConfirm.x+mobileConfirm.width<=390
    && mobileConfirm.y>=0 && mobileConfirm.y+mobileConfirm.height<=844,
  `manual confirmation clipped: ${JSON.stringify(mobileConfirm)}`)
  await page.screenshot({path:resolve(shots,'cycle-manual-confirmation-mobile.png'),animations:'disabled'})
  await page.setViewportSize({width:1440,height:1050})
  await confirm.getByRole('button',{name:'取消',exact:true}).click()
  assert.deepEqual(await submissions(),[])
  await button('一键检测（14）').click()
  await confirm.getByRole('button',{name:'加入检测队列',exact:true}).click()
  await confirm.waitFor({state:'hidden'})
  assert.deepEqual((await submissions()).map(s=>s.accountIds),[Array.from({length:14},(_,i)=>'team-'+i)])
  await page.getByText('已选 3 个 · 匹配 23 个',{exact:false}).waitFor()
  assert.equal(await checkbox('team-0@example.com').isChecked(),true)
  await button('下一页').click()
  assert.equal(await checkbox('team-12@example.com').isChecked(),true)
  await page.getByRole('textbox',{name:'搜索账户',exact:true}).fill('')
  assert.equal(await checkbox('other@example.com').isChecked(),true)
  await button('检测所选（3）').click()
  await confirm.getByText('已勾选的可用账号（包括其他页）',{exact:true}).waitFor()
  await confirm.getByRole('button',{name:'加入检测队列',exact:true}).click()
  await confirm.waitFor({state:'hidden'})
  assert.deepEqual((await submissions()).map(s=>s.accountIds),[
    Array.from({length:14},(_,i)=>'team-'+i),['other','team-0','team-12'],
  ])
  await page.getByText('已选 0 个 · 匹配 24 个',{exact:false}).waitFor()
  assert.deepEqual(await groupWrites(),[])

  // A failed later batch keeps its ID and remaining batches through closing/reopening.
  await page.goto('http://plugin.test/?manual-bulk')
  await button('一键检测（1001）').click()
  await confirm.getByText('本次按每批最多500个账号依次提交。提交完成前请保持页面打开，已保存的任务会在后台执行。',{exact:true}).waitFor()
  await confirm.getByRole('button',{name:'加入检测队列',exact:true}).click()
  await confirm.getByRole('button',{name:'继续提交剩余账号',exact:true}).waitFor()
  await confirm.getByText('已提交 500 个，跳过 0 个；剩余 501 个待确认。已成功的批次不会重复提交。',{exact:true}).waitFor()
  const failedBatches=await submissions()
  assert.deepEqual(failedBatches.map(s=>s.accountIds.length),[500,500])
  assert.notEqual(failedBatches[0].requestId,failedBatches[1].requestId)
  assert.deepEqual(await manualWrites(),['api/submit','api/submit','api/dispatch'])
  await confirm.getByRole('button',{name:'取消',exact:true}).click()
  await button('一键检测（1001）').click()
  await confirm.getByRole('button',{name:'继续提交剩余账号',exact:true}).click()
  await confirm.waitFor({state:'hidden'})
  const retriedBatches=await submissions()
  assert.deepEqual(retriedBatches.map(s=>s.accountIds.length),[500,500,500,1])
  assert.deepEqual(retriedBatches[2],failedBatches[1])
  assert.ok(retriedBatches.every(s=>typeof s.requestId==='string' && s.requestId.length>0))
  assert.equal(new Set(retriedBatches.map(s=>s.requestId)).size,3)
  assert.deepEqual([retriedBatches[0],...retriedBatches.slice(2)].flatMap(s=>s.accountIds),
    Array.from({length:1001},(_,i)=>'bulk-'+i))
  assert.deepEqual(await manualWrites(),['api/submit','api/submit','api/dispatch','api/submit','api/submit','api/dispatch'])
  assert.deepEqual(await groupWrites(),[])

  // Even with confirmations disabled, first-batch failure opens a resumable dialog.
  await page.goto('http://plugin.test/?manual-bulk-first')
  await button('一键检测（1001）').click()
  await confirm.getByRole('button',{name:'继续提交剩余账号',exact:true}).waitFor()
  await confirm.getByText('已提交 0 个，跳过 0 个；剩余 1001 个待确认。已成功的批次不会重复提交。',{exact:true}).waitFor()
  const firstFailure=(await submissions())[0]
  assert.deepEqual(await manualWrites(),['api/submit'])
  await confirm.getByRole('button',{name:'继续提交剩余账号',exact:true}).click()
  await confirm.waitFor({state:'hidden'})
  const firstRetry=await submissions()
  assert.deepEqual(firstRetry.map(s=>s.accountIds.length),[500,500,500,1])
  assert.deepEqual(firstRetry[1],firstFailure)
  assert.equal(new Set(firstRetry.slice(1).map(s=>s.requestId)).size,3)
  assert.deepEqual(firstRetry.slice(1).flatMap(s=>s.accountIds),Array.from({length:1001},(_,i)=>'bulk-'+i))
  assert.deepEqual(await manualWrites(),['api/submit','api/submit','api/submit','api/submit','api/dispatch'])

  // A deleted account must not leave an invalid manual target impossible to clear.
  await page.goto('http://plugin.test/?missing-target')
  await page.getByRole('button',{name:'参数配置',exact:true}).click()
  await page.getByRole('textbox',{name:'搜索正常目标账号',exact:true}).fill('missing-account')
  await select('正常目标账号','missing-account · 账号暂不可见，仍可清除插件目标')
  assert.match(await currentGroups.innerText(),/暂不可读取/)
  await targets(['已删除的分组 deleted-group'])
  await save()
  assert.ok(!Object.hasOwn(await page.evaluate(()=>window.__fixture.bootstrap.config.cycle.accountGroups),'missing-account'))
  assert.deepEqual(await groupWrites(),[])
  assert.deepEqual(errors,[])
  console.log(JSON.stringify({ui:'cycle passed',checks:['new-user setup','custom minute/hour/day intervals',
    'CPR current groups versus manual plugin targets','multiple targets and fallback','save never moves accounts',
    'read-only status','independent clocks survive configuration saves','manual bypasses all waiting states',
    'manual keeps live eligibility','one click filters across pages and preserves selection','selected remains separate',
    '500-account batches','partial retry keeps stable request IDs','retry opens when confirmation is disabled',
    'submit all batches before dispatch',
    'desktop and mobile layout'],pageErrors:errors},null,2))
} finally {await browser.close()}
