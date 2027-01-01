// Run in GitHub Actions against the packaged frontend and the existing browser fixture.
import { chromium } from '../.cache/browser/node_modules/playwright/index.mjs'
import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
import { resolve, extname } from 'node:path'
import { createTheme, createThemeVars } from '../frontend/node_modules/@codex-proxy/ui/dist/theme/index.js'

const root=resolve(import.meta.dirname,'..')
const dist=resolve(root,process.env.UI_DIST||'frontend/dist')
const shots=resolve(root,process.env.UI_SHOTS||'.cache')
const officialFrameCsp="default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline' data:; img-src data:; font-src data:; media-src data:; connect-src 'none'; worker-src 'none'; child-src 'none'; frame-src 'none'; object-src 'none'; manifest-src 'none'; base-uri 'none'; form-action 'none'"
async function officialFrameDocument(){
  let html=await readFile(resolve(dist,'index.html'),'utf8')
  for(const match of [...html.matchAll(/<(script|link)\b[^>]*\b(src|href)=["']([^"']+)["'][^>]*>/gi)]){
    const url=new URL(match[3],'http://plugin.test/')
    assert.equal(url.origin,'http://plugin.test')
    const resource=resolve(dist,'.'+url.pathname)
    assert.ok(resource.startsWith(dist+'/'))
    const bytes=await readFile(resource)
    const mime=match[1].toLowerCase()==='script'?'text/javascript':'text/css'
    html=html.replace(match[0],match[0].replace(match[3],`data:${mime};base64,${bytes.toString('base64')}`))
  }
  return html.replace(/<head(\s[^>]*)?>/i,head=>head+`<meta http-equiv="Content-Security-Policy" content="${officialFrameCsp}">`)
}
await mkdir(shots,{recursive:true})
const fixture=JSON.parse(await readFile(resolve(root,process.env.UI_FIXTURE||'.cache/ui-fixture.json'),'utf8'))
fixture.theme=createThemeVars(createTheme({scheme:'light'}).tokens)
const browser=await chromium.launch({headless:true,args:['--no-sandbox']})
try {
  const page=await browser.newPage({viewport:{width:1440,height:1050}})
  const errors=[]
  const previewRequests=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('request',request=>{if(request.url().includes('preview.invalid'))previewRequests.push(request.url())})
  await page.addInitScript(f=>{
    if(location.pathname==='/official-host.html'
      || (location.href==='about:srcdoc' && window.name!=='cpr-official-frame'))return
    window.__cspViolations=[]
    document.addEventListener('securitypolicyviolation',event=>window.__cspViolations.push({
      directive:event.effectiveDirective,blockedURI:event.blockedURI,
    }))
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
    f.reports={}
    if(location.search==='?result-preview' || window.name==='cpr-official-frame'){
      b.config.keyId=b.keys[0].id
      const reports={fingerprint:structuredClone(f.report),...structuredClone(f.diagnosticReports)}
      for(const [method,report] of Object.entries(reports)){
        report.id='preview-'+method
        report.accountId='acct-a'
        report.accountName='alice@example.com'
        report.config.detectionMethod=method
        report.config.detectionMethods=[method]
        report.config.confirmationMethod=null
        if(method==='candy'){
          const first={...report.rounds[0],number:1,testIndex:1,method,answer:21,verdict:'no_match',
            output:'{"answer":21,"reason":"第一轮正确"}'}
          report.rounds=[first,{...first,number:2,testIndex:2,answer:20,verdict:'degraded',
            output:'{"answer":20,"reason":"第二轮错误，不被第一轮覆盖"}'}]
          report.verdict='degraded'
        }
        if(method==='pelican')report.rounds[0].output='<!doctype html><html><head><style>@import "https://preview.invalid/font.css";@keyframes move{to{transform:translateX(20px)}}.bird{animation:move 2s infinite;background-image:url(https://preview.invalid/image.png)}</style><script>window.__previewExecuted=true</script></head><body onload="window.__previewExecuted=true"><svg class="bird" viewBox="0 0 160 90"><text x="10" y="40">预览隔离标记</text><circle cx="40" cy="60" r="8"><animate attributeName="cx" from="40" to="70" dur="2s" repeatCount="indefinite"/></circle><use href="https://preview.invalid/external.svg#bird"/></svg><img src="https://preview.invalid/image.png"><a href="https://preview.invalid/">外部链接</a></body></html>'
        f.reports[report.id]=report
        b.jobs.push({id:report.id,accountId:report.accountId,accountName:report.accountName,source:'manual',
          detectionMethod:method,status:report.status,verdict:report.verdict,message:report.message,
          createdAt:Date.now(),finishedAt:Date.now(),attemptCount:report.attempts.length,roundCount:report.rounds.length,
          sampleCount:0,consecutive:0,prediction:null,probability:null,bankHash:report.bankHash,
          disableState:'none',groupState:'none'})
      }
    }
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
        jobs:b.jobs,nextDue:null,scheduleError:null,scheduleStates:{},errorTrigger:b.errorTrigger}
      else if(input.path==='api/jobs')result={jobs:b.jobs,banks:b.banks,nextDue:null,scheduleError:null,scheduleStates:{}}
      else if(input.path==='api/report')result=f.reports[new URLSearchParams(input.query).get('id')]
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
      if(url.pathname==='/official-host.html'){
        const document=await officialFrameDocument()
        const escaped=document.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;')
        await route.fulfill({contentType:'text/html',body:`<!doctype html><html><body style="margin:0"><iframe name="cpr-official-frame" title="CPR官方隔离页面" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${escaped}" style="display:block;width:100%;height:100vh;border:0"></iframe></body></html>`})
        return
      }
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
  // Match CPR's real opaque srcdoc host and its exact restrictive resource policy.
  const officialConsole=[]
  const officialNavigations=[]
  const recordCsp=message=>{
    if(/Content Security Policy|Refused to (?:frame|load|execute|apply)/i.test(message.text()))officialConsole.push(message.text())
  }
  const recordNavigation=frame=>{
    if(frame.parentFrame()?.name()==='cpr-official-frame')officialNavigations.push({url:frame.url(),at:Date.now()})
  }
  page.on('console',recordCsp)
  page.on('framenavigated',recordNavigation)
  await page.goto('http://plugin.test/official-host.html')
  const officialHost=page.locator('iframe[name="cpr-official-frame"]')
  assert.equal(await officialHost.getAttribute('sandbox'),'allow-scripts')
  assert.equal(await officialHost.getAttribute('referrerpolicy'),'no-referrer')
  assert.equal(await officialHost.evaluate(frame=>frame.contentDocument===null),true)
  const official=page.frameLocator('iframe[name="cpr-official-frame"]')
  await official.getByRole('button',{name:'展开 alice@example.com 检测结果',exact:true}).click()
  const officialResults=official.getByRole('region',{name:'检测结果详情',exact:true})
  await officialResults.getByRole('tab',{name:'鹈鹕',exact:true}).click()
  const hostedPreview=officialResults.locator('iframe[title="鹈鹕静态预览"]')
  await hostedPreview.waitFor()
  await hostedPreview.scrollIntoViewIfNeeded()
  const hostedFrame=official.frameLocator('iframe[title="鹈鹕静态预览"]')
  try {
    await hostedFrame.getByText('预览隔离标记',{exact:true}).waitFor({timeout:8000})
  } catch(error) {
    console.log(JSON.stringify({officialHostPreview:'blocked',console:officialConsole,
      csp:await official.locator('body').evaluate(()=>window.__cspViolations)},null,2))
    await page.screenshot({path:resolve(shots,'official-host-preview-blocked.png'),fullPage:true})
    throw error
  }
  assert.equal(await hostedPreview.getAttribute('sandbox'),'')
  assert.equal(await hostedPreview.evaluate(frame=>frame.contentDocument===null),true)
  const isolation=await hostedFrame.locator('body').evaluate(()=>{
    let parentDenied=false,topDenied=false
    try {void window.parent.codexProxyPlugin} catch {parentDenied=true}
    try {void window.top.document} catch {topDenied=true}
    return {ownBridge:typeof window.codexProxyPlugin,parentDenied,topDenied,ran:window.__previewExecuted??false}
  })
  assert.deepEqual(isolation,{ownBridge:'undefined',parentDenied:true,topDenied:true,ran:false})
  const previewDocument=await (await hostedPreview.elementHandle()).contentFrame()
  await previewDocument.waitForLoadState('load')
  await page.waitForTimeout(120)
  const measureMotion=()=>hostedFrame.locator('svg.bird').evaluate(element=>{
    const style=getComputedStyle(element),box=element.getBoundingClientRect()
    const animation=element.getAnimations()[0]
    return {timeOrigin:performance.timeOrigin,currentTime:animation?.currentTime??null,
      transform:style.transform,name:style.animationName,width:box.width,height:box.height}
  })
  const motionBefore=await measureMotion()
  await page.waitForTimeout(120)
  const motionAfter=await measureMotion()
  console.log(JSON.stringify({officialPreviewMotion:{before:motionBefore,after:motionAfter,navigations:officialNavigations}}))
  assert.equal(motionAfter.name,'move')
  assert.equal(motionBefore.timeOrigin,motionAfter.timeOrigin,'preview document must not reload during animation')
  assert.ok(typeof motionBefore.currentTime==='number' && typeof motionAfter.currentTime==='number'
    && motionAfter.currentTime>motionBefore.currentTime,'CSS animation time must advance under the real host CSP')
  assert.notEqual(motionBefore.transform,motionAfter.transform,'CSS animation must visibly move')
  assert.ok(motionAfter.width>0 && motionAfter.height>0,'static SVG must be visibly rendered')
  assert.deepEqual(await official.locator('body').evaluate(()=>window.__cspViolations),[])
  assert.deepEqual(officialConsole,[])
  assert.deepEqual(previewRequests,[])
  assert.equal(await official.locator('body').evaluate(()=>window.__calls.filter(call=>call.method==='POST').length),0)
  await page.screenshot({path:resolve(shots,'official-host-pelican-preview.png'),fullPage:true,animations:'disabled'})
  console.log(JSON.stringify({ui:'official host preview passed',opaqueHost:true,opaquePreview:true,
    bridgeInjectedIntoPreview:false,cssAnimationAdvanced:true,externalRequests:previewRequests,cspViolations:officialConsole}))
  page.off('console',recordCsp)
  page.off('framenavigated',recordNavigation)

  await page.goto('http://plugin.test/')
  await page.getByText('alice@example.com',{exact:true}).first().waitFor()
  assert.equal((await calls()).filter(c=>c.method==='POST').length,0)
  await page.getByRole('button',{name:'参数配置',exact:true}).click()
  await page.getByRole('heading',{name:'逐账号自动循环',exact:true}).waitFor()
  assert.equal(await page.getByRole('switch',{name:'开启逐账号自动循环',exact:true}).isChecked(),false)
  assert.equal(await page.getByRole('spinbutton',{name:'首次检测等待时间',exact:true}).inputValue(),'30')
  assert.equal(await page.getByRole('spinbutton',{name:'正常账号检测间隔',exact:true}).inputValue(),'30')
  assert.equal(await page.getByRole('spinbutton',{name:'降智账号复测间隔',exact:true}).inputValue(),'48')
  for(const [label,value] of [['指纹正常检测次数','2'],['指纹降智恢复次数','3'],
    ['糖果正常检测次数','2'],['糖果降智恢复次数','3']]){
    const input=page.getByRole('spinbutton',{name:label,exact:true})
    assert.equal(await input.inputValue(),value)
    assert.equal(await input.getAttribute('min'),'1')
    assert.equal(await input.getAttribute('max'),'10')
  }
  await page.getByLabel('自动循环检测方法',{exact:true}).click()
  assert.deepEqual(await page.getByRole('option').allTextContents(),['指纹检测','糖果检测'])
  await page.getByRole('option',{name:'糖果检测',exact:true}).click()
  await select('自动循环检测方法','指纹检测')
  assert.match(await page.locator('section.cycle').innerText(),/每个账号独立计时/)
  assert.match(await page.locator('section.cycle').innerText(),/检测期间不移组/)

  await page.getByRole('switch',{name:'开启逐账号自动循环',exact:true}).locator('..').click()
  await select('检测使用的计量 Key',fixture.bootstrap.keys[0].name)
  await page.getByRole('spinbutton',{name:'首次检测等待时间',exact:true}).fill('17')
  await page.getByRole('spinbutton',{name:'糖果正常检测次数',exact:true}).fill('4')
  await page.getByRole('spinbutton',{name:'糖果降智恢复次数',exact:true}).fill('5')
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
  assert.equal(saved.detectionMethod,'fingerprint')
  assert.deepEqual(await page.evaluate(()=>[
    window.__fixture.bootstrap.config.candyNormalTests,window.__fixture.bootstrap.config.candyRecoveryTests]),[4,5])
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
  for(const method of ['指纹','糖果','鹈鹕']){
    assert.equal(await button(method).count(),3)
    assert.ok((await Promise.all((await button(method).all()).map(control=>control.isEnabled()))).every(Boolean))
  }
  assert.equal(await button('一键检测（3）').isEnabled(),true)
  assert.equal((await calls()).filter(c=>c.path==='api/submit').length,0)
  for(const viewport of [{width:1440,height:1050},{width:390,height:844},{width:320,height:844}]){
    await page.setViewportSize(viewport)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    for(const name of ['刷新账户','一键检测（3）','检测所选（0）']){
      const box=await button(name).boundingBox()
      assert.ok(box && box.x>=0 && box.x+box.width<=viewport.width+1 && box.height>=28,
        `manual toolbar clipped at ${viewport.width}: ${name} ${JSON.stringify(box)}`)
    }
    for(const method of ['指纹','糖果','鹈鹕']){
      const box=await button(method).first().boundingBox()
      assert.ok(box && box.x>=0 && box.x+box.width<=viewport.width+1 && box.height>=28,
        `manual method clipped at ${viewport.width}: ${method} ${JSON.stringify(box)}`)
    }
    await page.getByText('参数已保存。',{exact:true}).waitFor({state:'hidden'})
    await page.evaluate(()=>window.scrollTo(0,0))
    await page.screenshot({path:resolve(shots,viewport.width===1440?'cycle-accounts-desktop.png':viewport.width===390?'cycle-accounts-mobile.png':'cycle-accounts-320.png'),fullPage:true})
  }
  await page.setViewportSize({width:1440,height:1050})
  await button('指纹').nth(2).click()
  await confirm.waitFor()
  assert.match(await confirm.innerText(),/当前账号/)
  assert.match(await confirm.innerText(),/跳过首次等待、正常间隔和降智冷却/)
  await confirm.getByRole('button',{name:'加入检测队列',exact:true}).click()
  await confirm.waitFor({state:'hidden'})
  assert.deepEqual((await submissions()).map(s=>s.accountIds),[['acct-c']])
  assert.equal((await submissions())[0].method,'fingerprint')
  assert.deepEqual(await groupWrites(),[])
  for(const [label,method] of [['糖果','candy'],['鹈鹕','pelican']]){
    await button(label).nth(2).click()
    await confirm.waitFor()
    const content=await confirm.innerText()
    for(const text of ['仅诊断','不移组','不停用','不恢复'])assert.ok(content.includes(text),label+': '+text)
    await confirm.getByRole('button',{name:'加入检测队列',exact:true}).click()
    await confirm.waitFor({state:'hidden'})
    assert.equal((await submissions()).at(-1).method,method)
    assert.deepEqual(await groupWrites(),[])
  }

  // One click spans filtered pages, ignores selection, and retains every checked account.
  await page.goto('http://plugin.test/?manual-filter')
  await button('一键检测（15）').waitFor()
  for(const kind of ['queued','running','moving','disabled','unsupported','off-duty','quota-duty','quota-paused','outside']){
    await page.getByRole('textbox',{name:'搜索账户',exact:true}).fill('team-'+kind+'@example.com')
    await page.getByText('team-'+kind+'@example.com',{exact:true}).waitFor()
    assert.equal(await button('指纹').isDisabled(),true,kind+' must remain unavailable')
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

  // Three result categories stay account-local; generated markup is an isolated static document.
  await page.goto('http://plugin.test/?result-preview')
  const headings=(await page.locator('.account-table th').allTextContents()).map(value=>value.trim())
  assert.equal(headings.indexOf('最近历史'),headings.indexOf('账户状态')+1)
  assert.equal(headings.indexOf('检测结果'),headings.indexOf('最近历史')+1)
  const history=page.locator('.account-trend').first()
  await history.waitFor()
  assert.equal(await history.locator('button').count(),3)
  assert.ok(await history.evaluate(element=>{
    const box=element.getBoundingClientRect(),cell=element.closest('td').getBoundingClientRect()
    return Math.abs(box.x+box.width/2-(cell.x+cell.width/2))<=2
  }))
  assert.ok(await history.locator('button').evaluateAll(controls=>controls.every(control=>{
    const square=getComputedStyle(control,'::before')
    return parseFloat(square.width)>=10 && parseFloat(square.width)===parseFloat(square.height)
  })))
  const expand=page.getByRole('button',{name:'展开 alice@example.com 检测结果',exact:true})
  await expand.click()
  const results=page.getByRole('region',{name:'检测结果详情',exact:true})
  await results.waitFor()
  assert.equal(await page.getByRole('dialog',{name:'检测报告',exact:true}).count(),0)
  await results.getByRole('tab',{name:'糖果',exact:true}).click()
  await results.getByText('糖果答题结果',{exact:true}).waitFor()
  assert.equal(await results.locator('.candy-answer>b').innerText(),'21')
  await results.getByLabel('检测轮次',{exact:true}).click()
  await page.getByRole('option',{name:/第2次.*第2轮/}).click()
  assert.equal(await results.locator('.candy-answer>b').innerText(),'20')
  await results.getByText('第二轮错误，不被第一轮覆盖',{exact:false}).waitFor()
  await results.getByRole('tab',{name:'鹈鹕',exact:true}).click()
  const preview=results.locator('iframe[title="鹈鹕静态预览"]')
  await preview.waitFor()
  assert.equal(await preview.getAttribute('sandbox'),'')
  assert.equal(await preview.getAttribute('referrerpolicy'),'no-referrer')
  const source=await preview.getAttribute('srcdoc')
  assert.ok(source.includes("script-src 'none'") && source.includes("connect-src 'none'"))
  assert.doesNotMatch(source,/<script\b|\sonload=|preview\.invalid|<img\b|<a\b/i)
  assert.ok(source.includes('@keyframes') && source.includes('<animate'))
  assert.equal(await preview.evaluate(frame=>frame.contentDocument===null),true)
  const ordinaryPreview=page.frameLocator('iframe[title="鹈鹕静态预览"]')
  await ordinaryPreview.getByText('预览隔离标记',{exact:true}).waitFor()
  assert.equal(await ordinaryPreview.locator('body').evaluate(()=>typeof window.codexProxyPlugin),'undefined')
  await results.getByText('完整源码',{exact:true}).click()
  assert.ok((await results.locator('.rpt-json pre').first().innerText()).includes('window.__previewExecuted=true'))
  assert.equal(await page.evaluate(()=>window.__previewExecuted),undefined)
  assert.deepEqual(previewRequests,[])
  assert.deepEqual(await submissions(),[])
  assert.deepEqual(await groupWrites(),[])
  for(const width of [1440,390,320]){
    await page.setViewportSize({width,height:900})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'result overflow at '+width)
    const box=await preview.boundingBox()
    const details=await preview.evaluate(element=>{
      const expanded=element.closest('[data-expanded-content]')
      let viewport=element.closest('table')?.parentElement
      while(viewport && !['auto','scroll'].includes(getComputedStyle(viewport).overflowX))viewport=viewport.parentElement
      return {expanded:expanded?.getBoundingClientRect().toJSON()??null,
        result:element.closest('.detection-results')?.getBoundingClientRect().toJSON()??null,
        tableViewport:viewport?{className:viewport.className,box:viewport.getBoundingClientRect().toJSON(),
          clientWidth:viewport.clientWidth,scrollWidth:viewport.scrollWidth,scrollLeft:viewport.scrollLeft}:null}
    })
    console.log(JSON.stringify({previewLayout:{width,box,...details}}))
    if(!box || box.x<0 || box.x+box.width>width+1){
      await page.screenshot({path:resolve(shots,'method-results-overflow-'+width+'.png'),fullPage:true,animations:'disabled'})
    }
    assert.ok(box && box.x>=0 && box.x+box.width<=width+1,'preview overflow at '+width)
    if(width===1440){
      const viewport=await preview.evaluateHandle(element=>{
        let node=element.closest('table')?.parentElement
        while(node && !['auto','scroll'].includes(getComputedStyle(node).overflowX))node=node.parentElement
        return node
      })
      const initial=await viewport.evaluate(node=>node?{left:node.scrollLeft,max:node.scrollWidth-node.clientWidth}:null)
      assert.ok(initial,'account table scroll viewport is missing')
      for(const position of [0,initial.max]){
        await viewport.evaluate((node,left)=>{node.scrollLeft=left},position)
        await page.waitForTimeout(50)
        const scrolled=await preview.boundingBox()
        console.log(JSON.stringify({accountPreviewScroll:{position,box:scrolled,
          scroll:await viewport.evaluate(node=>({clientWidth:node.clientWidth,scrollWidth:node.scrollWidth,scrollLeft:node.scrollLeft}))}}))
        if(!scrolled || scrolled.x<0 || scrolled.x+scrolled.width>width+1){
          await page.screenshot({path:resolve(shots,'method-results-overflow-'+width+'-scroll.png'),fullPage:true,animations:'disabled'})
        }
        assert.ok(scrolled && scrolled.x>=0 && scrolled.x+scrolled.width<=width+1,'preview clipped after horizontal scroll')
      }
      await viewport.evaluate((node,left)=>{node.scrollLeft=left},initial.left)
      await viewport.dispose()
    }
    await page.screenshot({path:resolve(shots,'method-results-'+width+'.png'),animations:'disabled',fullPage:true})
  }
  await results.getByRole('button',{name:'收起结果',exact:true}).focus()
  await page.keyboard.press('Escape')
  await results.waitFor({state:'hidden'})
  assert.equal(await expand.evaluate(control=>control===document.activeElement),true)
  await page.getByRole('button',{name:'展开 bob@example.com 检测结果',exact:true}).click()
  await results.getByText('此账号尚无指纹检测记录。',{exact:true}).waitFor()
  assert.equal(await results.locator('.prob-row').count(),0)
  assert.equal(await results.locator('iframe').count(),0)
  assert.deepEqual(previewRequests,[])
  await page.setViewportSize({width:1440,height:1050})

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
    'submit all batches before dispatch','three explicit manual methods','account-local result tabs and rounds',
    'isolated static HTML CSS SVG preview','preview source is inert','preview keyboard and mobile layout',
    'official opaque srcdoc host CSP','data-only packaged resources','nested preview has no injected bridge',
    'CSS animation renders inside the actual host policy',
    'desktop and mobile layout'],pageErrors:errors},null,2))
} finally {await browser.close()}
