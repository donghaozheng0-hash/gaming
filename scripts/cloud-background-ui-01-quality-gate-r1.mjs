#!/usr/bin/env node
/** Trusted immutable-candidate gate. Only supervisor worktree copy may be used. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import * as ts from "typescript";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const id = "CLOUD-BACKGROUND-UI-01";
const manifestPath = `acceptance/iterations/${id}/manifest.json`;
const contractPath = `acceptance/iterations/${id}/contract.json`;
const readJson = (at, path) => JSON.parse(readFileSync(resolve(at,path),"utf8"));
const manifest = readJson(root,manifestPath); const contract = readJson(root,contractPath);
const sha = (data) => createHash("sha256").update(data).digest("hex");
const git = (at,args,encoding="utf8") => execFileSync("git",args,{cwd:at,encoding,maxBuffer:128*1024*1024,env:{...process.env,GIT_NO_REPLACE_OBJECTS:"1"}});
const run = (at,exe,args) => execFileSync(exe,args,{cwd:at,encoding:"utf8",maxBuffer:128*1024*1024,stdio:["ignore","pipe","pipe"]});
const args = process.argv.slice(2);
assert(args.length===2 && args[0]==="--target","Usage --target <clean committed engineer tree>");
const target = realpathSync(resolve(args[1]));
// Boundary always runs before any candidate code/dependencies.
const boundary = JSON.parse(run(root,process.execPath,[resolve(root,"scripts/verify-cloud-background-ui-01-package-r1.mjs"),"--target",target]));
assert.equal(boundary.status,"ROLE_BOUNDARY_PASS");
const outputBase=resolve(root,"reports/cloud-background-ui-01",boundary.engineerCommit);
mkdirSync(outputBase,{recursive:true});
const output=resolve(outputBase,"engineer-gate.json"); assert(!existsSync(output),"Existing immutable report must not be overwritten");
const temp=realpathSync(mkdtempSync(resolve(tmpdir(),"futa-cloud-quality-")));
const candidate=resolve(temp,"candidate"); const legacy=resolve(temp,"legacy");
const frozen = Object.fromEntries([...manifest.supervisorModifiedPaths,...manifest.supervisorAddedPaths].map(path=>[path,sha(readFileSync(resolve(root,path)))]));
const report={taskId:id,status:"ENGINEER_GATE_FAIL",pass:false,finalAcceptancePass:false,...boundary,startedAt:new Date().toISOString(),contractSha256:frozen[contractPath],manifestSha256:frozen[manifestPath],stages:[],cleanup:{}};
report.status="ENGINEER_GATE_FAIL"; report.pass=false;
let stage="fresh immutable candidate";
function recorded(name,fn){stage=name;const result=fn();report.stages.push({name,pass:true,...(result?{detail:result}:{})});return result;}
function snapshot(at,commit,dest){mkdirSync(dest);execFileSync("tar",["-xf","-","-C",dest],{input:git(at,["archive",commit],null)});}
function tests(at,paths,count,label){const out=resolve(temp,`${label}.json`);run(at,process.execPath,[resolve(at,"node_modules/vitest/vitest.mjs"),"run",...paths,"--reporter=json",`--outputFile=${out}`]);const data=JSON.parse(readFileSync(out,"utf8"));assert.equal(data.numTotalTests,count);assert.equal(data.numPassedTests,count);assert.equal(data.numFailedTests,0);assert.equal(data.numPendingTests,0);assert.equal(data.numTodoTests,0);return {count,reportSha256:sha(readFileSync(out))};}
try{
  report.stages.push({name:"trusted role boundary",pass:true});
  recorded("fresh immutable candidate",()=>{snapshot(target,boundary.engineerCommit,candidate);snapshot(root,manifest.sourceCommit,legacy);run(candidate,"npm",["ci","--offline","--ignore-scripts","--no-audit","--no-fund","--logs-max=0"]);run(legacy,"npm",["ci","--offline","--ignore-scripts","--no-audit","--no-fund","--logs-max=0"]);});
  recorded("historical A20 on source",()=>tests(legacy,[contract.testPolicy.historicalTestPath],20,"legacy20"));
  recorded("successor standard integrity",()=>JSON.parse(run(root,process.execPath,[resolve(root,"scripts/verify-cloud-background-ui-01-successor.mjs"),"--root",target,"--self-test"])));
  recorded("source behavior freeze",()=>{
    for(const path of ["src/render/battleScene.ts","src/app/InfiniteGameRuntime.ts"]){
      const before=git(root,["show",`${manifest.sourceCommit}:${path}`]);const after=readFileSync(resolve(candidate,path),"utf8");
      const parse=(text)=>ts.createSourceFile(path,text,ts.ScriptTarget.Latest,true);
      const a=parse(before),b=parse(after);
      if(path.endsWith("battleScene.ts"))for(const name of ["addCamera","paperWorldSize","toRadians"]){const pick=(file)=>file.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text===name)?.getText(file);assert(pick(a));assert.equal(pick(b),pick(a),`${name} changed`);}
      else{const classOf=(file)=>file.statements.find(node=>ts.isClassDeclaration(node)&&node.name?.text==="InfiniteGameRuntime");const old=classOf(a),now=classOf(b);assert(old&&now);for(const member of old.members){if(!ts.isMethodDeclaration(member)&&!ts.isConstructorDeclaration(member))continue;const name=ts.isConstructorDeclaration(member)?"constructor":member.name.getText(a);if(["beginSession","dispose"].includes(name))continue;const found=now.members.find(node=>(ts.isConstructorDeclaration(node)?"constructor":node.name?.getText(b))===name);assert.equal(found?.getText(b),member.getText(a),`Runtime ${name} changed`);}}
    }
    for(const path of manifest.engineerAllowedPaths.filter(path=>path.endsWith(".ts"))){const code=readFileSync(resolve(candidate,path),"utf8");assert(!/@ts-ignore|\b(?:TODO|FIXME)\b/.test(code));const ast=ts.createSourceFile(path,code,ts.ScriptTarget.Latest,true);const visit=(node)=>{if(ts.isAsExpression(node))assert(node.type.kind!==ts.SyntaxKind.AnyKeyword,"as any forbidden");if(ts.isCallExpression(node))assert(!["Math.random","Date.now","performance.now"].includes(node.expression.getText(ast)),"Nondeterministic call");ts.forEachChild(node,visit);};visit(ast);}
  });
  recorded("PNG validation",()=>{
    let bytes=0,decoded=0;const assets=[];
    for(const path of manifest.requiredAddedPaths.filter(path=>path.endsWith(".png"))){const data=readFileSync(resolve(candidate,path));assert(data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),"Not PNG");assert.equal(data.toString("ascii",12,16),"IHDR");const width=data.readUInt32BE(16),height=data.readUInt32BE(20);const max=path.endsWith("paper-grain.png")?contract.assetContract.paperMaxDimension:contract.assetContract.maxDimension;assert(width>0&&height>0&&width<=max&&height<=max,"Texture dimension budget");assert.equal(data[24],8,"8bit PNG required");assert([0,2,4,6].includes(data[25]),"Indexed PNG unsupported by pixel audit");bytes+=data.length;decoded+=width*height*4;assets.push({path,width,height,colorType:data[25],bytes:data.length,sha256:sha(data)});}
    assert.equal(assets.length,4);assert(bytes<=contract.assetContract.maxTotalBytes);assert(decoded<=contract.assetContract.maxDecodedRgbaBytes);return {assets,bytes,decodedRgbaBytes:decoded,alphaAndGrayscaleRequireBrowserPixelAudit:true};
  });
  recorded("isolation config balance TypeScript",()=>{for(const script of ["check-isolation.mjs","check-config.mjs","balance-sim.mjs"])run(candidate,process.execPath,[resolve(candidate,"scripts",script)]);run(candidate,"npm",["run","check"]);});
  recorded("successor20",()=>tests(candidate,[contract.testPolicy.successorTestPath],20,"successor20"));
  recorded("B12",()=>tests(candidate,[contract.testPolicy.incrementalTestPath],12,"b12"));
  recorded("prior138",()=>tests(candidate,readdirSync(resolve(candidate,"tests")).filter(path=>path.endsWith(".test.ts")&&![contract.testPolicy.historicalTestPath,contract.testPolicy.successorTestPath,contract.testPolicy.incrementalTestPath].includes(`tests/${path}`)).map(path=>`tests/${path}`),138,"prior138"));
  recorded("full170",()=>tests(candidate,[],170,"full170"));
  recorded("production build",()=>run(candidate,"npm",["run","build"])&&undefined);
  recorded("candidate and supervisor unchanged",()=>{
    const entries=git(target,["ls-tree","-r","--name-only",boundary.engineerCommit]).trim().split("\n");
    for(const path of entries)assert.equal(sha(readFileSync(resolve(candidate,path))),sha(git(target,["show",`${boundary.engineerCommit}:${path}`],null)),`Fresh candidate mutated ${path}`);
    for(const [path,digest] of Object.entries(frozen))assert.equal(sha(readFileSync(resolve(root,path))),digest,`Supervisor drift ${path}`);
    const end=JSON.parse(run(root,process.execPath,[resolve(root,"scripts/verify-cloud-background-ui-01-package-r1.mjs"),"--target",target]));assert.deepEqual(end,boundary);
  });
  assert.deepEqual(report.stages.map(item=>item.name),manifest.engineerGateStages);report.pass=true;
}catch(error){report.failure={stage,message:String(error.stack??error)};}
finally{try{assert(temp.startsWith(`${realpathSync(tmpdir())}/futa-cloud-quality-`));rmSync(temp,{recursive:true});report.cleanup.temporaryRemoved=!existsSync(temp);}catch(error){report.cleanup.error=String(error);}report.pass&&=report.cleanup.temporaryRemoved===true;report.status=report.pass?"ENGINEER_GATE_PASS":"ENGINEER_GATE_FAIL";report.finishedAt=new Date().toISOString();writeFileSync(output,JSON.stringify(report,null,2)+"\n",{flag:"wx"});console.log(`${report.status}\n${output}`);}
if(!report.pass)process.exitCode=1;
