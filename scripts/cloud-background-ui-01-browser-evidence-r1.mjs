#!/usr/bin/env node
/** Trusted production build browser evidence. --source-smoke proves observer plumbing only. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const id="CLOUD-BACKGROUND-UI-01",source="0315713fe41f76db2575e1ac45aa77781070cf1b";
const args=process.argv.slice(2),smoke=args.length===1&&args[0]==="--source-smoke";
assert(smoke||(args.length===2&&args[0]==="--target"),"Usage --source-smoke OR --target <engineer tree>");
const target=smoke?root:realpathSync(resolve(args[1]));
const git=(at,values,encoding="utf8")=>execFileSync("git",values,{cwd:at,encoding,maxBuffer:128*1024*1024,env:{...process.env,GIT_NO_REPLACE_OBJECTS:"1"}});
const sha=data=>createHash("sha256").update(data).digest("hex");
const commit=git(target,["rev-parse","HEAD"]).trim();
let binding;
if(smoke)assert.equal(commit,source);else{
  binding=JSON.parse(execFileSync(process.execPath,[resolve(root,"scripts/verify-cloud-background-ui-01-package-r1.mjs"),"--target",target],{encoding:"utf8"}));
  const gateBytes=readFileSync(resolve(root,"reports/cloud-background-ui-01",commit,"engineer-gate.json"));const gate=JSON.parse(gateBytes.toString("utf8"));
  assert.equal(gate.status,"ENGINEER_GATE_PASS");assert.equal(gate.engineerCommit,commit);assert.equal(gate.engineerTree,binding.engineerTree);
  binding.engineerGateSha256=sha(gateBytes);
}
const base=resolve(root,"reports/cloud-background-ui-01",smoke?"source-browser-smoke":commit);mkdirSync(base,{recursive:true});
const out=mkdtempSync(resolve(base,"browser-run-"));
const temp=realpathSync(mkdtempSync(resolve(tmpdir(),"futa-cloud-browser-")));const candidate=resolve(temp,"candidate");mkdirSync(candidate);
const report={taskId:id,status:"BROWSER_EVIDENCE_FAIL",pass:false,sourceSmokeOnly:smoke,productionAcceptancePass:false,platformClaim:"MOBILE_BROWSER_PREVALIDATED",sourceCommit:source,measuredCommit:commit,binding,scriptSha256:sha(readFileSync(fileURLToPath(import.meta.url))),startedAt:new Date().toISOString(),journeys:[],screenshots:[],diagnostics:{},errors:[],cleanup:{}};
let browser,server,stage="build";
const runtimeKey="__CLOUD_SUPERVISOR_RUNTIME__",assemblyKey="__CLOUD_SUPERVISOR_ASSEMBLY__",factoryKey="__CLOUD_SUPERVISOR_FACTORY__";
function observer(code,id){
  const path=id.split("?")[0];
  const once=(anchor,replacement)=>{assert.equal(code.split(anchor).length,2,`Observer anchor ${anchor}`);return code.replace(anchor,replacement);};
  if(path.endsWith("/src/app/InfiniteGameRuntime.ts"))return {code:once("  start(): void {",`  start(): void {\n    (globalThis as any).${runtimeKey} = this;`),map:null};
  if(path.endsWith("/src/game/battle/combat/assembleBattle.ts"))return {code:once("export function assembleBattle(","function cloudObservedAssembly(")+`\nexport function assembleBattle(...args: Parameters<typeof cloudObservedAssembly>): ReturnType<typeof cloudObservedAssembly> { const value=cloudObservedAssembly(...args); (globalThis as any).${assemblyKey}=value; return value; }`,map:null};
  if(path.endsWith("/src/render/battleScene.ts"))return {code:code+`\n(globalThis as any).${factoryKey}=createBattleScene;`,map:null};
  return null;
}
async function newPage(viewport,video=false){
  const context=await browser.newContext({viewport,deviceScaleFactor:1,hasTouch:true,recordVideo:video?{dir:resolve(out,"video"),size:viewport}:undefined});
  await context.route("**/favicon.ico",route=>route.fulfill({status:204,body:""}));
  await context.addInitScript(()=>localStorage.clear());
  const page=await context.newPage();
  page.on("console",msg=>{if(msg.type()==="error")report.errors.push({stage,type:"console",message:msg.text()});});
  page.on("pageerror",error=>report.errors.push({stage,type:"page",message:error.message}));
  page.on("requestfailed",request=>report.errors.push({stage,type:"request",url:request.url(),message:request.failure()?.errorText}));
  page.on("response",response=>{if(response.status()>=400)report.errors.push({stage,type:"http",url:response.url(),status:response.status()});});
  return {context,page};
}
async function enter(page,seed,start=true){
  await page.goto(`http://127.0.0.1:4186/?debug=0&seed=${seed}`,{waitUntil:"networkidle"});
  await page.locator('[data-testid="app-enter"]').click();
  const login=page.locator('[data-testid="app-local-login"]');
  if(await login.isVisible()){await page.locator('[data-testid="local-name"]').fill(`云山验收${seed}`);await page.locator('[data-testid="local-login-submit"]').click();}
  await page.locator('[data-testid="home-infinite-entry"]').click();
  await page.locator('[data-testid="infinite-start"]').waitFor({state:"visible"});
  if(start){await page.locator('[data-testid="infinite-start"]').click();await ready(page);}
}
async function ready(page){await page.locator('[data-testid="infinite-session"]').waitFor({state:"visible",timeout:30000});await page.waitForFunction(()=>globalThis.__CLOUD_SUPERVISOR_RUNTIME__?.app.scene!==undefined);await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));}
async function proof(page){return page.evaluate(()=>{
  const runtime=globalThis.__CLOUD_SUPERVISOR_RUNTIME__,assembly=globalThis.__CLOUD_SUPERVISOR_ASSEMBLY__,scene=runtime.app.scene,engine=runtime.app.engine;
  const canvas=document.querySelector("#game-canvas"),gl=canvas.getContext("webgl2"),debug=gl?.getExtension("WEBGL_debug_renderer_info");
  const paper=scene.getMeshByName("paper");paper.computeWorldMatrix(true);scene.render();
  const corners=paper.getBoundingInfo().boundingBox.vectorsWorld.map(point=>point.constructor.Project(point,paper.getWorldMatrix().constructor.Identity(),scene.getTransformMatrix(),scene.activeCamera.viewport.toGlobal(engine.getRenderWidth(),engine.getRenderHeight()))).map(point=>({x:point.x,y:point.y}));
  const hud=[document.querySelector(".battle-ui-intel"),document.querySelector('[data-testid="infinite-session"]')].map(node=>{const r=node.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};});
  return {generation:assembly.map.generation,templateId:assembly.map.templateId,phase:assembly.battle.phase,routeCount:assembly.map.routes.length,slotCount:assembly.map.openSlots.length,canvas:[canvas.width,canvas.height],webgl2:gl!==null,renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl?.getParameter(gl.RENDERER),corners,hud,hudRatio:hud.reduce((n,r)=>n+r.width*r.height,0)/(innerWidth*innerHeight),cameraRadius:scene.activeCamera.radius,resources:{scenes:engine.scenes.length,meshes:scene.meshes.length,textures:scene.textures.length,cache:engine.getLoadedTexturesCache().length}};
});}
function validateProof(value,seed,viewport,phase){
  assert(value.webgl2&&!/swiftshader|software/i.test(value.renderer));assert.equal(value.generation.mapGenVersion,2);assert.equal(value.templateId,({1:"zigzag_path",2:"dual_entry_merge",8:"straight_pressure"})[seed]);
  assert.equal(value.phase,phase);assert(value.routeCount<=2);assert(value.slotCount>=2&&value.slotCount<=3);assert(value.hudRatio<=.1,"HUD exceeds 10% viewport");
  assert.deepEqual(value.canvas,[viewport.width,viewport.height]);
  for(const point of value.corners)assert(point.x>=-1&&point.y>=-1&&point.x<=viewport.width+1&&point.y<=viewport.height+1,"Battlefield cropped");
}
async function capture(page,name){const data=await page.screenshot({path:resolve(out,name)});report.screenshots.push({name,sha256:sha(data)});}
async function liveState(page){return page.evaluate(()=>{const r=globalThis.__CLOUD_SUPERVISOR_RUNTIME__;return {controller:r.controller.snapshot(),storage:localStorage.getItem("futa.infinite.progress.v1"),scenes:r.app.engine.scenes.length,cache:r.app.engine.getLoadedTexturesCache().length,transitioning:r.transitioning};});}
try{
  execFileSync("tar",["-xf","-","-C",candidate],{input:git(target,["archive",commit],null)});
  symlinkSync(resolve(root,"node_modules"),resolve(candidate,"node_modules"),"dir");
  const {build,preview}=await import(resolve(root,"node_modules/vite/dist/node/index.js"));const dist=resolve(temp,"dist");
  await build({root:candidate,configFile:resolve(candidate,"vite.config.ts"),logLevel:"warn",plugins:[{name:"cloud-supervisor-observer",enforce:"pre",transform:observer}],build:{outDir:dist,emptyOutDir:false}});
  server=await preview({root:candidate,configFile:false,logLevel:"warn",build:{outDir:dist},preview:{host:"127.0.0.1",port:4186,strictPort:true}});
  const {chromium}=await import(resolve(root,"node_modules/playwright-core/index.mjs"));
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN??"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",headless:true,args:["--use-angle=metal"]});report.chrome=browser.version();
  for(const seed of smoke?[1]:[1,2,8]){
    stage=`normal PREP seed ${seed}`;const {context,page}=await newPage({width:1280,height:720});
    await enter(page,seed);const sequence=[];
    for(const [index,viewport] of [{width:1280,height:720},{width:390,height:844},{width:844,height:390},{width:390,height:844}].entries()){
      await page.setViewportSize(viewport);await page.waitForFunction(({width,height})=>{const c=document.querySelector("#game-canvas");return c.width===width&&c.height===height;},viewport);await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      const value=await proof(page);validateProof(value,seed,viewport,"prep");sequence.push(value);await capture(page,`prep-seed-${seed}-view-${index}.png`);
    }
    assert.equal(sequence[1].cameraRadius,sequence[3].cameraRadius);report.journeys.push({seed,sequence});
    if(!smoke&&seed===1){
      stage="isolated layer pixel diagnostics";
      report.diagnostics.layers=await page.evaluate(async()=>{
        const r=globalThis.__CLOUD_SUPERVISOR_RUNTIME__,engine=r.app.engine,scene=r.app.scene,assembly=globalThis.__CLOUD_SUPERVISOR_ASSEMBLY__;
        engine.stopRenderLoop(r.battleTick);
        const gl=document.querySelector("#game-canvas").getContext("webgl2");
        const pixels=()=>{scene.render();const data=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,data);return data;};
        const base=pixels(),result=[];
        try{for(const name of ["paper","far","mid","near"]){const mesh=scene.getMeshByName(`cloud-background-${name}`);if(!mesh||mesh.getTotalVertices()===0)throw new Error(`Missing layer ${name}`);const texture=mesh.material.getActiveTextures()[0];if(!texture?.isReady()||texture.loadingError)throw new Error(`Unready ${name}`);mesh.setEnabled(false);const hidden=pixels();mesh.setEnabled(true);let changed=0;for(let i=0;i<base.length;i+=4)if(Math.max(Math.abs(base[i]-hidden[i]),Math.abs(base[i+1]-hidden[i+1]),Math.abs(base[i+2]-hidden[i+2]))>=2)changed++;if(changed<Math.max(64,base.length/4*.0001))throw new Error(`No material pixel contribution ${name}`);
          const response=await fetch(texture.url);if(!response.ok)throw new Error(`Asset HTTP ${response.status}`);const bitmap=await createImageBitmap(await response.blob());const auditCanvas=new OffscreenCanvas(bitmap.width,bitmap.height),ctx=auditCanvas.getContext("2d");ctx.drawImage(bitmap,0,0);const rgba=ctx.getImageData(0,0,bitmap.width,bitmap.height).data;let transparent=0,visible=0,colored=0;for(let i=0;i<rgba.length;i+=4){if(rgba[i+3]<250)transparent++;if(rgba[i+3]>5){visible++;if(Math.max(rgba[i],rgba[i+1],rgba[i+2])-Math.min(rgba[i],rgba[i+1],rgba[i+2])>3)colored++;}}if(visible===0||colored>0)throw new Error(`Non-grayscale/empty ${name}`);if(name!=="paper"&&transparent<rgba.length/4*.01)throw new Error(`Missing transparent area ${name}`);bitmap.close();result.push({name,changedPixels:changed,url:texture.url,visiblePixels:visible,transparentPixels:transparent,width:auditCanvas.width,height:auditCanvas.height});}
          const before=engine.scenes.length;const bad=structuredClone(assembly.map);bad.generation.mapFamilyId="supervisor-unknown";let threw=false;try{globalThis.__CLOUD_SUPERVISOR_FACTORY__(engine,{config:r.config,map:bad});}catch{threw=true;}if(!threw||engine.scenes.length!==before)throw new Error("Unknown ID did not reject cleanly");
          const renderConfigured=async(config)=>{
            const candidate=globalThis.__CLOUD_SUPERVISOR_FACTORY__(engine,{config,map:assembly.map});
            try{await candidate.whenReadyAsync();if(candidate.textures.some(t=>t.loadingError))throw new Error("Config diagnostic texture failed");candidate.render();const data=new Uint8Array(base.length);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,data);return data;}finally{candidate.dispose();}
          };
          const original=await renderConfigured(r.config),modified=structuredClone(r.config);
          const layer=modified.visual.scene.mapBackground.profiles[assembly.map.generation.mapFamilyId].layers.far;layer.opacity=layer.opacity>.5?.1:.85;
          const changed=await renderConfigured(modified);let changedCount=0;for(let i=0;i<original.length;i+=4)if(Math.max(Math.abs(original[i]-changed[i]),Math.abs(original[i+1]-changed[i+1]),Math.abs(original[i+2]-changed[i+2]))>=2)changedCount++;
          if(changedCount<64)throw new Error("Configured opacity had no visible pixel effect");if(engine.scenes.length!==before)throw new Error("Config diagnostic leaked scenes");result.push({kind:"config-perturbation",changedPixels:changedCount});
        }finally{engine.runRenderLoop(r.battleTick);}
        return result;
      });
      stage="normal touch controls";
      const draw=page.locator(".battle-ui-root button").filter({hasText:"画符"}).first();await draw.tap();
      await page.locator(".battle-ui-draw-selector button:enabled").first().tap();await page.locator(".battle-ui-draw-overlay").waitFor({state:"visible"});
      const paper=page.locator(".battle-ui-draw-paper canvas"),box=await paper.boundingBox();assert(box);
      assert(await paper.evaluate(node=>{const r=node.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===node;}),"Draw canvas touch target blocked");
      const touch=await context.newCDPSession(page);
      const point={x:box.x+box.width*.3,y:box.y+box.height*.3,id:1};
      await touch.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});
      for(let i=1;i<=8;i++)await touch.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{...point,x:point.x+box.width*.4*i/8,y:point.y+box.height*.4*i/8}]});
      await touch.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await touch.detach();await page.locator(".battle-ui-draw-overlay").waitFor({state:"hidden"});
      await page.locator(".battle-ui-lingji button").first().tap();
      await page.locator(".battle-ui-menu").waitFor({state:"visible"});
      report.diagnostics.touchControlsOpened=true;
    }
    await context.close();
  }
  if(!smoke){
    for(const viewport of [{width:1280,height:720},{width:390,height:844}]){
      stage=`normal COMBAT ${viewport.width}`;const {context,page}=await newPage(viewport,viewport.width===390);await enter(page,1);
      await page.waitForFunction(()=>globalThis.__CLOUD_SUPERVISOR_ASSEMBLY__.battle.phase==="combat",undefined,{timeout:30000});
      await page.waitForTimeout(1000);const value=await proof(page);validateProof(value,1,viewport,"combat");await capture(page,`combat-${viewport.width}.png`);report.journeys.push({combat:value});
      if(viewport.width===390){await page.waitForTimeout(16000);report.video={rawPath:await page.video().path(),kind:"actual production user journey",combatCaptureSeconds:16};}
      await context.close();
      if(viewport.width===390){
        const videoPath=resolve(out,"combat-portrait-16s.mp4");
        execFileSync("/opt/homebrew/bin/ffmpeg",["-hide_banner","-loglevel","error","-sseof","-16","-i",report.video.rawPath,"-t","16","-an","-c:v","libx264","-preset","fast","-pix_fmt","yuv420p",videoPath]);
        report.video.clip={name:"combat-portrait-16s.mp4",sha256:sha(readFileSync(videoPath)),seconds:16};
      }
    }
    stage="expected production asset failure";
    const {context,page}=await newPage({width:390,height:844});await enter(page,1,false);const before=await liveState(page);
    await page.route(/\/assets\/[^/]+\.png$/,route=>route.fulfill({status:503,contentType:"text/plain",body:"Expected supervisor asset failure"}));
    await page.locator('[data-testid="infinite-start"]').click();await page.waitForFunction(()=>!globalThis.__CLOUD_SUPERVISOR_RUNTIME__.transitioning&&document.querySelector('[data-testid="infinite-start"]')?.disabled===false);
    const after=await liveState(page);assert.deepEqual(after,before,"Failed preload changed Runtime/controller/storage/resources");report.diagnostics.productionFailure={before,after};
    await page.unroute(/\/assets\/[^/]+\.png$/);stage="normal recovery after asset failure";await page.locator('[data-testid="infinite-start"]').click();await ready(page);assert.equal((await liveState(page)).controller.phase,"battle");report.diagnostics.failureRetryPassed=true;
    await page.evaluate(()=>globalThis.__CLOUD_SUPERVISOR_RUNTIME__.dispose());const disposed=await liveState(page);assert.equal(disposed.scenes,0);assert.equal(disposed.cache,0);report.diagnostics.runtimeDispose=disposed;await context.close();
    stage="expected production cancellation";
    const cancelled=await newPage({width:390,height:844});await enter(cancelled.page,1,false);const cancelBefore=await liveState(cancelled.page);let release;const held=new Promise(resolveHeld=>{release=resolveHeld;});let heldCount=0;
    await cancelled.page.route(/\/assets\/[^/]+\.png$/,async route=>{heldCount++;await held;await route.continue();});
    try{
      await cancelled.page.locator('[data-testid="infinite-start"]').click();
      for(let attempt=0;heldCount<4&&attempt<100;attempt++)await new Promise(done=>setTimeout(done,50));assert.equal(heldCount,4,"Expected four delayed PNG requests");
      await cancelled.page.evaluate(()=>globalThis.__CLOUD_SUPERVISOR_RUNTIME__.dispose());release();await cancelled.page.waitForLoadState("networkidle");
      const cancelAfter=await liveState(cancelled.page);assert.deepEqual(cancelAfter.controller,cancelBefore.controller);assert.equal(cancelAfter.storage,cancelBefore.storage);assert.equal(cancelAfter.scenes,0);assert.equal(cancelAfter.cache,0);assert.equal(cancelAfter.transitioning,false);report.diagnostics.productionCancellation={before:cancelBefore,after:cancelAfter,heldCount};
    }finally{release();await cancelled.context.close();}
  }
  const expectedError=error=>error.stage==="expected production asset failure"&&((error.type==="http"&&error.status===503)||(error.type==="console"&&/503|无法启动战斗/.test(error.message)))||error.stage==="expected production cancellation"&&error.type==="console"&&/无法启动战斗|AbortError/.test(error.message);
  const unexpected=report.errors.filter(error=>!expectedError(error));assert.equal(unexpected.length,0,JSON.stringify(unexpected));
  assert.equal(report.screenshots.length,smoke?4:14);
  report.pass=true;
}catch(error){report.failure={stage,message:String(error.stack??error)};}
finally{
  try{await browser?.close();report.cleanup.browserClosed=true;}catch(error){report.cleanup.browserError=String(error);}
  try{if(server)await new Promise((yes,no)=>server.httpServer.close(error=>error?no(error):yes()));report.cleanup.serverClosed=true;}catch(error){report.cleanup.serverError=String(error);}
  try{assert(temp.startsWith(`${realpathSync(tmpdir())}/futa-cloud-browser-`));rmSync(temp,{recursive:true});report.cleanup.temporaryRemoved=!existsSync(temp);}catch(error){report.cleanup.filesystemError=String(error);}
  report.pass&&=report.cleanup.browserClosed&&report.cleanup.serverClosed&&report.cleanup.temporaryRemoved;
  report.status=report.pass?(smoke?"SOURCE_BROWSER_OBSERVER_SMOKE_PASS":"BROWSER_RUNTIME_EVIDENCE_PASS"):"BROWSER_EVIDENCE_FAIL";
  report.remainingManualGates=["actual restart/next-floor lifecycle","L4 combat occlusion/readability review","paired source/candidate performance"];
  report.finalAcceptancePass=false;report.finishedAt=new Date().toISOString();writeFileSync(resolve(out,"report.json"),JSON.stringify(report,null,2)+"\n",{flag:"wx"});console.log(`${report.status}\n${resolve(out,"report.json")}`);
}
if(!report.pass)process.exitCode=1;
