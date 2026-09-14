// Supplementary executor for the already locked browser matrix, not a replacement contract.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {probeBattleHud} from '../scripts/probe-battle-hud-layout-01.mjs';
const root=process.cwd(),target=fs.realpathSync(process.argv[2]);
const followup=process.argv[4]==='--followup';
const qualityPath=path.resolve(process.argv[3]);
const hash=b=>createHash('sha256').update(b).digest('hex');
const boundary=JSON.parse(execFileSync(process.execPath,[path.join(root,'scripts/verify-battle-hud-layout-01.mjs'),'--target',target],{encoding:'utf8'}));
const quality=JSON.parse(fs.readFileSync(qualityPath,'utf8'));
assert(quality.pass);assert.equal(quality.engineerCommit,boundary.engineerCommit);assert.equal(quality.engineerTree,boundary.engineerTree);
const contract=JSON.parse(fs.readFileSync(path.join(root,'acceptance/iterations/BATTLE-HUD-LAYOUT-01/contract.json'),'utf8'));
const base=path.join(root,'reports/battle-hud-layout-01',boundary.engineerCommit);fs.mkdirSync(base,{recursive:true});
const out=fs.mkdtempSync(path.join(base,'browser-'));
const temp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'futa-hud-browser-'))),candidate=path.join(temp,'candidate');fs.mkdirSync(candidate);
const report={taskId:contract.taskId,...boundary,status:'BROWSER_FAIL',pass:false,finalAcceptancePass:false,platformClaim:contract.platformClaim,qualitySha256:hash(fs.readFileSync(qualityPath)),scriptSha256:hash(fs.readFileSync(new URL(import.meta.url))),startedAt:new Date().toISOString(),views:[],screenshots:[],errors:[],interactions:[],cleanup:{}};
let browser,server,stage='build';
function observer(code,id) {
  const file=id.split('?')[0];
  if(followup&&file.endsWith('/src/ui/BattleInteractionUI.ts')) {return {code:code.replace('export function mountBattleInteractionUi(', 'function hudObservedMount(')+'\nexport function mountBattleInteractionUi(...args: Parameters<typeof hudObservedMount>): ReturnType<typeof hudObservedMount> { (globalThis as any).__HUD_UI_DEPS__=args[0]; (globalThis as any).__HUD_UI_MOUNT__=hudObservedMount; return hudObservedMount(...args); }',map:null};}
  if(file.endsWith('/src/app/InfiniteGameRuntime.ts')) {assert.equal(code.split('  start(): void {').length,2);return {code:code.replace('  start(): void {','  start(): void {\n    (globalThis as any).__HUD_RUNTIME__ = this;'),map:null};}
  if(file.endsWith('/src/game/battle/combat/assembleBattle.ts')) {assert.equal(code.split('export function assembleBattle(').length,2);return {code:code.replace('export function assembleBattle(','function hudObservedAssembly(')+'\nexport function assembleBattle(...args: Parameters<typeof hudObservedAssembly>): ReturnType<typeof hudObservedAssembly> { const value=hudObservedAssembly(...args); (globalThis as any).__HUD_ASSEMBLY__=value; return value; }',map:null};}
  return null;
}
async function contextFor(viewport,video=false) {
  const context=await browser.newContext({viewport,deviceScaleFactor:1,hasTouch:true,recordVideo:video?{dir:path.join(out,'video'),size:viewport}:undefined});
  await context.route('**/favicon.ico',r=>r.fulfill({status:204,body:''}));
  const page=await context.newPage();
  page.on('pageerror',e=>report.errors.push({stage,type:'page',message:e.message}));
  page.on('console',m=>{if(m.type()==='error')report.errors.push({stage,type:'console',message:m.text()});});
  page.on('requestfailed',r=>report.errors.push({stage,type:'request',url:r.url(),failure:r.failure()}));
  page.on('response',r=>{if(r.status()>=400)report.errors.push({stage,type:'http',url:r.url(),status:r.status()});});
  return {context,page};
}
async function enter(page,seed) {
  await page.goto('http://127.0.0.1:4190/?debug=0&seed='+seed,{waitUntil:'networkidle'});
  await page.locator('[data-testid="app-enter"]').click();
  await page.locator('[data-testid="local-name"]').fill('布局验收'+seed);
  await page.locator('[data-testid="local-login-submit"]').click();
  await page.locator('[data-testid="home-infinite-entry"]').click();
  await page.locator('[data-testid="infinite-start"]').click();
  await page.locator('[data-testid="infinite-session"]').waitFor({state:'visible',timeout:30000});
  await page.waitForFunction(()=>!!globalThis.__HUD_RUNTIME__?.app.scene);
}
async function resized(page,viewport) {
  await page.setViewportSize(viewport);
  await page.waitForFunction(v=>{const c=document.querySelector('#game-canvas');return c.width===v.width&&c.height===v.height;},viewport);
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
}
async function capture(page,name) {const b=await page.screenshot({path:path.join(out,name)});report.screenshots.push({name,sha256:hash(b)});}
async function geometry(page) {return page.evaluate(()=>{
  const runtime=globalThis.__HUD_RUNTIME__,assembly=globalThis.__HUD_ASSEMBLY__,scene=runtime.app.scene,engine=runtime.app.engine;
  scene.render();
  const project=point=>point.constructor.Project(point,scene.getMeshByName('paper').getWorldMatrix().constructor.Identity(),scene.getTransformMatrix(),scene.activeCamera.viewport.toGlobal(engine.getRenderWidth(),engine.getRenderHeight()));
  const bounds=mesh=>{mesh.computeWorldMatrix(true);const ps=mesh.getBoundingInfo().boundingBox.vectorsWorld.map(project);return {name:mesh.name,left:Math.min(...ps.map(p=>p.x)),top:Math.min(...ps.map(p=>p.y)),right:Math.max(...ps.map(p=>p.x)),bottom:Math.max(...ps.map(p=>p.y))};};
  const paper=bounds(scene.getMeshByName('paper'));
  const gameplay=scene.meshes.filter(m=>/^route-\d+$|^core$|^slot-/.test(m.name)).map(bounds);
  const hud=[...document.querySelectorAll('.battle-ui-slot-card,.battle-ui-draw-entry > button,.battle-ui-lingji > button,.battle-ui-intel,.infinite-run-session')].map(n=>n.getBoundingClientRect()).map(r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom}));
  const overlaps=[];for(const m of gameplay)for(const [i,r]of hud.entries())if(Math.min(m.right,r.right)>Math.max(m.left,r.left)&&Math.min(m.bottom,r.bottom)>Math.max(m.top,r.top))overlaps.push({mesh:m.name,hud:i});
  return {paper,gameplay,overlaps,sceneId:scene.uid,radius:scene.activeCamera.radius,phase:assembly.battle.phase,template:assembly.map.templateId,slots:assembly.map.openSlots.length};
});}
try {
  execFileSync('tar',['-xf','-','-C',candidate],{input:execFileSync('git',['archive',boundary.engineerCommit],{cwd:target,maxBuffer:128*1024*1024})});
  fs.symlinkSync(path.join(root,'node_modules'),path.join(candidate,'node_modules'),'dir');
  const {build,preview}=await import(path.join(root,'node_modules/vite/dist/node/index.js'));
  const dist=path.join(temp,'dist');await build({root:candidate,configFile:path.join(candidate,'vite.config.ts'),logLevel:'warn',plugins:[{name:'hud-passive-observer',enforce:'pre',transform:observer}],build:{outDir:dist,emptyOutDir:false}});
  server=await preview({root:candidate,configFile:false,logLevel:'warn',build:{outDir:dist},preview:{host:'127.0.0.1',port:4190,strictPort:true}});
  const {chromium}=await import(path.join(root,'node_modules/playwright-core/index.mjs'));
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-angle=metal']});report.chrome=browser.version();
  for(const seed of followup?[]:[1,2]) {
    stage='normal '+seed;console.log(stage);
    const {context,page}=await contextFor({width:390,height:844});await enter(page,seed);let first;
    for(const [index,[width,height]]of [[390,844],[360,780],[844,390],[1280,720],[390,844]].entries()) {
      await resized(page,{width,height});
      const probe=await page.evaluate(probeBattleHud,{limits:contract.browser.normalPortrait,expectedCards:seed===1?2:3});
      const g=await geometry(page);report.views.push({seed,viewport:[width,height],probe,geometry:g});
      await capture(page,'seed-'+seed+'-view-'+index+'.png');
      assert(probe.pass,JSON.stringify(probe.failures));assert.equal(g.overlaps.length,0,JSON.stringify(g.overlaps));
      assert(g.paper.left>=-1&&g.paper.top>=-1&&g.paper.right<=width+1&&g.paper.bottom<=height+1,'Battlefield clipped');
      if(index===0)first=g;if(index===4){assert.equal(g.sceneId,first.sceneId);assert.equal(g.radius,first.radius);}
    }
    await context.close();
  }
  if(!followup) {
  stage='real interaction';console.log(stage);
  const {context,page}=await contextFor({width:390,height:844},true);await enter(page,2);
  await page.locator('.battle-ui-lingji > button').tap();await page.locator('.battle-ui-menu').waitFor({state:'visible'});await capture(page,'menu-upgrade.png');
  await page.locator('.battle-ui-tabs button').filter({hasText:'融合'}).tap();await capture(page,'menu-fusion.png');
  const menuProof=await page.locator('.battle-ui-menu').evaluate(n=>{const r=n.getBoundingClientRect();return {inside:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,scrollWidth:n.scrollWidth,clientWidth:n.clientWidth,text:n.textContent};});
  assert(menuProof.inside&&menuProof.scrollWidth<=menuProof.clientWidth+1);report.interactions.push({kind:'real-menu-navigation',...menuProof});
  await page.locator('.battle-ui-lingji > button').tap();
  await page.locator('.battle-ui-draw-entry button').tap();await page.locator('.battle-ui-draw-selector button:enabled').first().tap();
  const canvas=page.locator('.battle-ui-draw-paper canvas');await canvas.waitFor();const box=await canvas.boundingBox();assert(box);
  await canvas.evaluate(n=>{globalThis.__HUD_DRAW_NODE__=n;});await capture(page,'draw-open.png');
  const cdp=await context.newCDPSession(page),point={x:box.x+box.width*.25,y:box.y+box.height*.25,id:1};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
  for(let i=1;i<=8;i++){await page.waitForTimeout(160);await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...point,x:point.x+box.width*.4*i/8,y:point.y+box.height*.4*i/8}]});assert(await canvas.evaluate(n=>n===globalThis.__HUD_DRAW_NODE__&&n.isConnected),'Slow draw node replaced');}
  await capture(page,'draw-slow-stroke.png');await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();await page.locator('.battle-ui-draw-overlay').waitFor({state:'hidden'});
  report.interactions.push({kind:'real-slow-touch-draw',durationMs:1280,nodeIdentityRetained:true});
  await page.waitForTimeout(16000);const raw=await page.video().path();await context.close();
  const clip=path.join(out,'interaction-20s.mp4');execFileSync('/opt/homebrew/bin/ffmpeg',['-hide_banner','-loglevel','error','-i',raw,'-t','20','-an','-c:v','libx264','-preset','fast','-pix_fmt','yuv420p',clip]);report.video={raw,clip,sha256:hash(fs.readFileSync(clip))};
  assert.equal(report.errors.length,0,JSON.stringify(report.errors));report.pass=true;report.status='BROWSER_LAYOUT_PASS';
  report.remaining=['Natural settlement/retry and fusion-result label states','Independent visual/video review','Bounded stable-candidate Bug review and user release approval'];
  } else {
    stage='natural settlement and retry';console.log(stage);
    const {context,page}=await contextFor({width:390,height:844});await enter(page,1);
    const oldScene=await page.evaluate(()=>globalThis.__HUD_RUNTIME__.app.scene.uid);
    const started=Date.now();await page.locator('[data-testid="infinite-retry"]').waitFor({state:'visible',timeout:180000});
    await capture(page,'natural-settlement.png');
    report.interactions.push({kind:'natural-settlement',elapsedMs:Date.now()-started,text:await page.locator('[data-testid="infinite-session"]').innerText(),phase:await page.evaluate(()=>globalThis.__HUD_ASSEMBLY__.battle.phase)});
    await page.locator('[data-testid="infinite-retry"]').tap();await page.waitForFunction(old=>globalThis.__HUD_RUNTIME__.app.scene.uid!==old,oldScene);await page.locator('.battle-ui-slot-card').first().waitFor();
    const retryProbe=await page.evaluate(probeBattleHud,{limits:contract.browser.normalPortrait,expectedCards:2});assert(retryProbe.pass,JSON.stringify(retryProbe.failures));await capture(page,'natural-retry.png');
    report.interactions.push({kind:'actual-retry',probe:retryProbe,geometry:await geometry(page)});await context.close();
    stage='explicit fusion display fixture';console.log(stage);
    const fixture=await contextFor({width:390,height:844});await enter(fixture.page,2);
    await fixture.page.evaluate(()=>{const deps=globalThis.__HUD_UI_DEPS__,saved=deps.run.state();saved.fusions=saved.fusions.map(()=> 'thunder');saved.upgradeLevels=saved.upgradeLevels.map(()=>99);const displayRun=new Proxy(deps.run,{get(target,key){if(key==='state')return ()=>structuredClone(saved);const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}});globalThis.__HUD_UI_MOUNT__({...deps,run:displayRun});});
    for(const [width,height]of [[390,844],[360,780],[844,390],[1280,720]]) {
      await resized(fixture.page,{width,height});const probe=await fixture.page.evaluate(probeBattleHud,{limits:contract.browser.normalPortrait,expectedCards:3});assert(probe.pass,JSON.stringify(probe.failures));
      const badges=await fixture.page.locator('.battle-ui-fusion-badge').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect(),c=n.closest('.battle-ui-slot-card').getBoundingClientRect();return {text:n.textContent,inside:r.left>=c.left&&r.right<=c.right&&r.top>=c.top&&r.bottom<=c.bottom};}));assert.equal(badges.length,3);assert(badges.every(b=>b.inside));
      report.views.push({kind:'display-only-fixture-not-natural-fusion',viewport:[width,height],probe,badges});await capture(fixture.page,'fusion-display-fixture-'+width+'.png');
    }
    await fixture.context.close();assert.equal(report.errors.length,0,JSON.stringify(report.errors));report.pass=true;report.status='FOLLOWUP_BROWSER_PASS';report.remaining=['Independent visual/video review','Bounded stable-candidate Bug review and user release approval'];
  }
}catch(e){report.failure={stage,message:String(e.stack??e)};}
finally {
  await browser?.close();if(server)await new Promise((yes,no)=>server.httpServer.close(e=>e?no(e):yes()));
  assert(temp.startsWith(fs.realpathSync(os.tmpdir())+'/futa-hud-browser-'));fs.rmSync(temp,{recursive:true});
  report.finishedAt=new Date().toISOString();report.cleanup={browserClosed:true,serverClosed:true,tempRemoved:!fs.existsSync(temp)};
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(report.status+'\n'+path.join(out,'report.json'));
}
if(!report.pass)process.exitCode=1;
