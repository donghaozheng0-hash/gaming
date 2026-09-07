#!/usr/bin/env node
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const args=process.argv.slice(2);assert(args.length===4&&args[0]==="--baseline"&&args[2]==="--candidate","Usage --baseline <source report> --candidate <candidate report>");
const read=path=>JSON.parse(readFileSync(path,"utf8")),sha=path=>createHash("sha256").update(readFileSync(path)).digest("hex");
const baselinePath=resolve(args[1]),candidatePath=resolve(args[3]);const baseline=read(baselinePath),candidate=read(candidatePath);
const contract=read(resolve(root,"acceptance/iterations/CLOUD-BACKGROUND-UI-01/contract.json"));
const budget=contract.performanceContract.thresholds;
const median=values=>[...values].sort((a,b)=>a-b)[1];
const results=[];
try{
  for(const report of [baseline,candidate]){assert.equal(report.status,"RENDER_PERFORMANCE_MEASUREMENT_PASS");assert.equal(report.pass,true);assert.equal(report.samples.length,12);assert.deepEqual(report.errors,[]);assert.equal(report.scriptSha256,sha(resolve(root,"scripts/cloud-background-ui-01-performance.mjs")));}
  assert.equal(baseline.measuredCommit,contract.sourceCommit);assert.notEqual(candidate.measuredCommit,baseline.measuredCommit);
  const gate=read(resolve(root,"reports/cloud-background-ui-01",candidate.measuredCommit,"engineer-gate.json"));
  assert.equal(gate.status,"ENGINEER_GATE_PASS");assert.equal(gate.engineerCommit,candidate.measuredCommit);assert.equal(gate.engineerTree,candidate.measuredTree);
  assert.equal(gate.contractSha256,sha(resolve(root,"acceptance/iterations/CLOUD-BACKGROUND-UI-01/contract.json")));
  assert.deepEqual(candidate.host,baseline.host);assert.equal(candidate.chrome,baseline.chrome);
  for(const viewport of [[1280,720],[390,844]])for(const phase of ["prep","combat"]){
    const select=report=>report.samples.filter(item=>item.viewport.width===viewport[0]&&item.viewport.height===viewport[1]&&item.phase===phase);
    const a=select(baseline),b=select(candidate);assert.equal(a.length,3);assert.equal(b.length,3);
    for(const [index,item]of b.entries()){assert.equal(item.round,index+1);assert.equal(item.seed,1);assert.equal(item.sampleFrames,300);assert.equal(item.warmupFrames,120);assert.deepEqual(item.gpu,a[index].gpu);assert.deepEqual(item.combatSnapshot,a[index].combatSnapshot);assert.deepEqual(item.cleanup,{scenes:0,cache:0});assert.deepEqual(item.resources,b[0].resources,"Resource counts drift across rounds");}
    const cpu=median(b.map(item=>item.cpuRenderMs.p95))-median(a.map(item=>item.cpuRenderMs.p95));
    const raf=median(b.map(item=>item.rafIntervalMs.p95))-median(a.map(item=>item.rafIntervalMs.p95));
    assert(cpu<=budget.maxCpuP95IncreaseMs+1e-6,`CPU regression ${cpu}`);assert(raf<=budget.maxRafP95IncreaseMs+1e-6,`rAF regression ${raf}`);
    const draw=Math.max(...b.map(item=>item.drawCalls.max))-Math.max(...a.map(item=>item.drawCalls.max));assert(draw<=budget.maxExtraDrawCalls);
    for(const [key,max]of Object.entries({meshes:budget.maxExtraMeshes,materials:budget.maxExtraMaterials,transforms:budget.maxExtraTransformNodes,internalTextures:budget.maxExtraInternalTextures}))assert(b[0].resources[key]-a[0].resources[key]<=max,`${key} budget exceeded`);
    results.push({viewport,phase,cpuP95IncreaseMs:cpu,rafP95IncreaseMs:raf,extraDrawCalls:draw,pass:true});
  }
  const out=resolve(root,"reports/cloud-background-ui-01",candidate.measuredCommit,"performance-comparison.json");assert(!existsSync(out));
  const report={taskId:"CLOUD-BACKGROUND-UI-01",status:"PERFORMANCE_COMPARISON_PASS",pass:true,finalAcceptancePass:false,sourceCommit:baseline.measuredCommit,engineerCommit:candidate.measuredCommit,engineerTree:candidate.measuredTree,contractSha256:gate.contractSha256,baselineSha256:sha(baselinePath),candidateSha256:sha(candidatePath),results};
  writeFileSync(out,JSON.stringify(report,null,2)+"\n",{flag:"wx"});console.log(out);
}catch(error){console.error(`PERFORMANCE_COMPARISON_FAIL: ${error.message}`);process.exitCode=1;}
