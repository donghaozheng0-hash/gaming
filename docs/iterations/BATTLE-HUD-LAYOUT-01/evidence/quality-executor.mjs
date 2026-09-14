// Execute the locked commands on an immutable candidate snapshot; no new acceptance rules.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=process.cwd(), target=fs.realpathSync(process.argv[2]);
const run=(cwd,cmd,args)=>execFileSync(cmd,args,{cwd,encoding:'utf8',maxBuffer:32*1024*1024});
const hash=b=>createHash('sha256').update(b).digest('hex');
const guard=path.join(root,'scripts/verify-battle-hud-layout-01.mjs');
const boundary=JSON.parse(run(root,process.execPath,[guard,'--target',target]));
const base=path.join(root,'reports/battle-hud-layout-01',boundary.engineerCommit);fs.mkdirSync(base,{recursive:true});
const output=fs.mkdtempSync(path.join(base,'quality-'));
const temp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'futa-hud-quality-')));
const candidate=path.join(temp,'candidate');fs.mkdirSync(candidate);
const report={taskId:'BATTLE-HUD-LAYOUT-01',...boundary,status:'QUALITY_FAIL',pass:false,finalAcceptancePass:false,startedAt:new Date().toISOString(),stages:[],scriptSha256:hash(fs.readFileSync(new URL(import.meta.url)))};
try {
  execFileSync('tar',['-xf','-','-C',candidate],{input:execFileSync('git',['archive',boundary.engineerCommit],{cwd:target,maxBuffer:128*1024*1024})});
  fs.symlinkSync(path.join(root,'node_modules'),path.join(candidate,'node_modules'),'dir');
  const paths=run(target,'git',['ls-tree','-rz','--name-only',boundary.engineerCommit]).split('\0').filter(Boolean);
  const frozen=Object.fromEntries(paths.map(p=>[p,hash(fs.readFileSync(path.join(candidate,p)))]));
  for(const script of ['check:isolation','check:config','check']) {
    console.log('CHECK '+script);
    const log=run(candidate,'npm',['run',script]);
    const name=script.replaceAll(':','-')+'.txt';fs.writeFileSync(path.join(output,name),log,{flag:'wx'});
    report.stages.push({name:script,pass:true,log:name,sha256:hash(log)});
  }
  const testPath=path.join(output,'tests.json');
  const log=run(candidate,'npm',['test','--','--reporter=json','--outputFile='+testPath]);
  const tests=JSON.parse(fs.readFileSync(testPath,'utf8'));
  assert.equal(tests.numTotalTests,174);assert.equal(tests.numPassedTests,174);assert.equal(tests.numFailedTests,0);assert.equal(tests.numPendingTests,0);assert.equal(tests.numTodoTests,0);
  report.stages.push({name:'full174',pass:true,report:'tests.json',sha256:hash(fs.readFileSync(testPath))});
  for(const script of ['balance','build']) {
    console.log('CHECK '+script);
    const log=run(candidate,'npm',['run',script]),name=script+'.txt';
    fs.writeFileSync(path.join(output,name),log,{flag:'wx'});
    report.stages.push({name:script,pass:true,log:name,sha256:hash(log)});
  }
  for(const p of paths)assert.equal(hash(fs.readFileSync(path.join(candidate,p))),frozen[p],'Snapshot modified: '+p);
  assert.deepEqual(JSON.parse(run(root,process.execPath,[guard,'--target',target])),boundary);
  report.pass=true;report.status='QUALITY_PASS';
} catch(e){report.failure=String(e.stack??e);}
finally {
  assert(temp.startsWith(fs.realpathSync(os.tmpdir())+'/futa-hud-quality-'));fs.rmSync(temp,{recursive:true});
  report.temporaryRemoved=!fs.existsSync(temp);report.finishedAt=new Date().toISOString();
  fs.writeFileSync(path.join(output,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(report.status+'\n'+path.join(output,'report.json'));
}
if(!report.pass)process.exitCode=1;
