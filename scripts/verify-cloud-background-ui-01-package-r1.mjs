#!/usr/bin/env node
/** SPEC-ERRATA-r1: explicit supervisor copy normalization; original strict S -> I checks retained. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const task = "CLOUD-BACKGROUND-UI-01";
const source = "0315713fe41f76db2575e1ac45aa77781070cf1b";
const json = (path) => JSON.parse(readFileSync(resolve(root, path), "utf8"));
const manifest = json(`acceptance/iterations/${task}/manifest.json`);
const contract = json(`acceptance/iterations/${task}/contract.json`);
const git = (at, args) => execFileSync("git", args, { cwd: at, encoding: "utf8", maxBuffer: 128 * 1024 * 1024, env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" } }).trimEnd();
const lines = (text) => text.split("\n").filter(Boolean);
const sorted = (items) => [...items].sort();
const engineer = ["src/config/visual.json","src/config/schema/visual.ts","src/config/ConfigService.ts","src/render/battleScene.ts","src/render/inkBattlefield.ts","src/app/InfiniteGameRuntime.ts","src/render/mapVisualSpec.ts","src/render/cloudBackground.ts","src/assets/background/cloud/paper-grain.png","src/assets/background/cloud/far-mountains.png","src/assets/background/cloud/mid-mountains.png","src/assets/background/cloud/near-ink.png"];

const lockedSupervisor = "a6d9895e0bb10b3589c92ecb510d2c505bdce0af";
const errataPath = "acceptance/iterations/CLOUD-BACKGROUND-UI-01/spec-errata-r1.json";
const errata = json(errataPath);
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const blob = (commit,path) => execFileSync("git",["show",commit+":"+path],{cwd:root,maxBuffer:128*1024*1024,env:{...process.env,GIT_NO_REPLACE_OBJECTS:"1"}});
const errataPaths = [
  "docs/iterations/CLOUD-BACKGROUND-UI-01/SPEC-ERRATA-r1.md",
  errataPath,
  "scripts/verify-cloud-background-ui-01-package-r1.mjs",
  "scripts/cloud-background-ui-01-quality-gate-r1.mjs",
  "scripts/cloud-background-ui-01-browser-evidence-r1.mjs"
];
// Similarity is an inference, not a tree operation. Only enumerated supervisor pairs
// can become A, after proving the source still exists unchanged and target is new.
function normalizeCopies(items,pairs,proveCopy) {
  const permitted=new Set(pairs.map(pair=>pair.join("\0")));
  return items.map(row=>{
    const [status,from,to]=row;
    if(!status.startsWith("C"))return row;
    assert(/^C\d{3}$/.test(status)&&row.length===3,"Malformed copy row");
    assert(permitted.has([from,to].join("\0")),"Unapproved supervisor copy "+from+" -> "+to);
    proveCopy(from,to);
    return ["A",to];
  });
}
function proveCopiedAddition(oldBefore,oldAfter,newBefore,newAfter) {
  assert(/^100644 blob [a-f0-9]{40}\t/.test(oldBefore),"Copy source must be a regular tracked blob");
  assert.equal(oldAfter,oldBefore,"Copy source changed");
  assert.equal(newBefore,"","Copy destination already existed");
  assert(/^100644 blob [a-f0-9]{40}\t/.test(newAfter),"Copy destination must be a regular blob");
}
function supervisorChanges(from,to,added,modified,pairs) {
  const direct=lines(git(root,["diff","--name-status","--no-renames",from,to])).map(line=>line.split("\t"));
  exactChanges(direct,added,modified);
  const treeEntry=(commit,path)=>git(root,["ls-tree",commit,"--",path]);
  const prove=(oldPath,newPath)=>proveCopiedAddition(treeEntry(from,oldPath),treeEntry(to,oldPath),treeEntry(from,newPath),treeEntry(to,newPath));
  exactChanges(normalizeCopies(changes(root,from,to),pairs,prove),added,modified);
  for(const [,path] of direct)assert(/^100644 blob /.test(treeEntry(to,path)),"Supervisor mode forbidden: "+path);
}
function verifyPreservedArtifacts() {
  assert.equal(errata.taskId,task);assert.equal(errata.errataId,"SPEC-ERRATA-r1");
  assert.equal(errata.status,"USER_APPROVED_LOCKED");
  assert.equal(errata.sourceCommit,source);assert.equal(errata.supervisorCommit,lockedSupervisor);
  assert.deepEqual(errata.errataAddedPaths,errataPaths);
  const trusted=[...manifest.supervisorModifiedPaths,...manifest.supervisorAddedPaths];
  assert.deepEqual(sorted(Object.keys(errata.preservedSupervisorSha256)),sorted(trusted));
  for(const path of trusted){
    assert.equal(digest(blob(lockedSupervisor,path)),errata.preservedSupervisorSha256[path],"Errata baseline digest differs from S: "+path);
    assert.equal(digest(readFileSync(resolve(root,path))),errata.preservedSupervisorSha256[path],"Locked artifact changed: "+path);
  }
  // The quality/browser successor programs change only the boundary entrypoint.
  for(const [oldPath,newPath] of errata.errataDerivativePairs.slice(1)){
    const original=blob(lockedSupervisor,oldPath).toString("utf8");
    assert(original.includes("scripts/verify-cloud-background-ui-01-package.mjs"));
    assert.equal(readFileSync(resolve(root,newPath),"utf8"),original.replaceAll("scripts/verify-cloud-background-ui-01-package.mjs","scripts/verify-cloud-background-ui-01-package-r1.mjs"),"Non-boundary program change: "+newPath);
  }
  // Keep the exact original engineer checks visibly and mechanically unchanged.
  const originalGuard=blob(lockedSupervisor,"scripts/verify-cloud-background-ui-01-package.mjs").toString("utf8");
  const currentGuard=readFileSync(fileURLToPath(import.meta.url),"utf8");
  for(const name of ["regular","clean","changes","exactChanges","parent"]){
    const extract=text=>{const start=text.indexOf("function "+name+"(");assert(start>=0);const end=text.indexOf("\nfunction ",start+1);return text.slice(start,end>=0?end:text.indexOf("\ntry {",start));};
    assert.equal(extract(currentGuard),extract(originalGuard),"Original boundary helper changed: "+name);
  }
  for(const anchor of [
    'exactChanges(changes(target,supervisor,head),manifest.requiredAddedPaths,manifest.requiredModifiedPaths);',
    'clean(target,true); assert.equal(git(target,["replace","-l"]),"");',
    'for (const path of engineer) { regular(target,path); assert.equal(git(target,["ls-files","-s","--",path]).split(" ")[0],"100644"); }',
    'for (const line of lines(raw)) assert(/^:(?:100644|000000) 100644 /.test(line),"Mode change forbidden");'
  ])assert(currentGuard.includes(anchor)&&originalGuard.includes(anchor),"Original engineer check changed");
}
function selfTest() {
  const results=[];
  const test=(name,fn)=>{fn();results.push({name,pass:true});};
  const pair=["old.txt","new.txt"],oldEntry="100644 blob "+"a".repeat(40)+"\told.txt",newEntry="100644 blob "+"b".repeat(40)+"\tnew.txt";
  const ok=()=>proveCopiedAddition(oldEntry,oldEntry,"",newEntry);
  test("enumerated unchanged source copy becomes actual A",()=>assert.deepEqual(normalizeCopies([["C081",...pair]],[pair],ok),[["A","new.txt"]]));
  test("ordinary additions and modifications remain unchanged",()=>assert.deepEqual(normalizeCopies([["A","a"],["M","m"]],[],ok),[["A","a"],["M","m"]]));
  test("wrong old path rejected",()=>assert.throws(()=>normalizeCopies([["C100","other.txt","new.txt"]],[pair],ok)));
  test("wrong new path rejected",()=>assert.throws(()=>normalizeCopies([["C100","old.txt","other.txt"]],[pair],ok)));
  test("changed source rejected",()=>assert.throws(()=>normalizeCopies([["C100",...pair]],[pair],()=>proveCopiedAddition(oldEntry,oldEntry.replace("a".repeat(40),"c".repeat(40)),"",newEntry))));
  test("pre-existing destination rejected",()=>assert.throws(()=>normalizeCopies([["C100",...pair]],[pair],()=>proveCopiedAddition(oldEntry,oldEntry,newEntry,newEntry))));
  test("source symlink rejected",()=>assert.throws(()=>proveCopiedAddition(oldEntry.replace("100644","120000"),oldEntry,"",newEntry)));
  test("source executable-mode mutation rejected",()=>assert.throws(()=>proveCopiedAddition(oldEntry,oldEntry.replace("100644","100755"),"",newEntry)));
  test("destination symlink rejected",()=>assert.throws(()=>proveCopiedAddition(oldEntry,oldEntry,"",newEntry.replace("100644","120000"))));
  test("malformed copy row rejected",()=>assert.throws(()=>normalizeCopies([["Cxxx",...pair]],[pair],ok)));
  test("supervisor rename still rejected",()=>assert.throws(()=>exactChanges(normalizeCopies([["R100",...pair]],[pair],ok),["new.txt"],[])));
  test("engineer copy still rejected",()=>assert.throws(()=>exactChanges([["C100",...pair]],["new.txt"],[])));
  test("engineer rename still rejected",()=>assert.throws(()=>exactChanges([["R100",...pair]],["new.txt"],[])));
  test("engineer deletion still rejected",()=>assert.throws(()=>exactChanges([["D","new.txt"]],["new.txt"],[])));
  test("engineer extra file still rejected",()=>assert.throws(()=>exactChanges([["A","new.txt"],["A","extra"]],["new.txt"],[])));
  test("engineer required path cannot be replaced",()=>assert.throws(()=>exactChanges([["A","other.txt"]],["new.txt"],[])));
  test("engineer duplicate path rejected",()=>assert.throws(()=>exactChanges([["A","a"],["A","a"]],["a","b"],[])));
  test("engineer exact A/M accepted",()=>exactChanges([["A","new.txt"],["M","old.txt"]],["new.txt"],["old.txt"]));
  test("old S is direct child of P",()=>parent(root,lockedSupervisor,source));
  test("actual S inventory and all enumerated copy sources intact",()=>supervisorChanges(source,lockedSupervisor,manifest.supervisorAddedPaths,manifest.supervisorModifiedPaths,errata.supervisorCopyPairs));
  test("locked artifacts and derivative byte identity",()=>verifyPreservedArtifacts());
  console.log(JSON.stringify({status:"ERRATA_LOGIC_SELF_TEST_PASS",pass:true,dispatchEnabled:false,count:results.length,results},null,2));
}

function regular(at, path) { const stat = lstatSync(resolve(at, path)); assert(stat.isFile() && !stat.isSymbolicLink(), `Not regular: ${path}`); }
function clean(at, ignored) { assert.equal(git(at, ["status", "--porcelain=v1", "--untracked-files=all", ...(ignored ? ["--ignored=matching"] : [])]), "", `Dirty tree: ${at}`); }
function changes(at, from, to) { return lines(git(at, ["diff", "--name-status", "--find-renames", "--find-copies-harder", from, to])).map((line) => line.split("\t")); }
function exactChanges(items, added, modified) {
  assert.equal(items.length, added.length + modified.length, "Changed path count mismatch");
  const wanted = new Map([...added.map((path) => [path, "A"]), ...modified.map((path) => [path, "M"])]);
  for (const [status, path, extra] of items) { assert.equal(extra, undefined, "Rename/copy forbidden"); assert.equal(status, wanted.get(path), `Unauthorized ${status} ${path}`); wanted.delete(path); }
  assert.equal(wanted.size, 0);
}
function parent(at, child, expected) { assert.deepEqual(git(at, ["rev-list", "--parents", "-n", "1", child]).split(" ").slice(1), [expected], "Must be single direct-child commit"); }
try {
  verifyPreservedArtifacts();
  if(process.argv.slice(2).length===1&&process.argv[2]==="--self-test"){selfTest();process.exit(0);}
  assert.equal(manifest.taskId, task); assert.equal(contract.taskId, task);
  assert.equal(manifest.sourceCommit, source); assert.equal(contract.sourceCommit, source);
  assert.deepEqual(manifest.engineerAllowedPaths, engineer);
  assert.deepEqual(manifest.requiredModifiedPaths, engineer.slice(0,6)); assert.deepEqual(manifest.requiredAddedPaths, engineer.slice(6));
  assert.equal(git(root, ["remote", "get-url", "origin"]), manifest.repository.origin);
  assert.equal(git(root, ["replace", "-l"]), "", "Git replace refs forbidden");
  assert.equal(contract.testPolicy.fullCount, 170); assert.equal(contract.testPolicy.priorCount, 138);
  const trusted = [...manifest.supervisorModifiedPaths, ...manifest.supervisorAddedPaths];
  assert.equal(new Set(trusted).size, trusted.length, "Duplicate supervisor path");
  assert(!trusted.some((path) => path.startsWith("src/")), "Supervisor source writes forbidden");
  for (const path of trusted) regular(root, path);
  const evidenceBase=`docs/iterations/${task}/evidence/`;
  const asset=json(`${evidenceBase}asset-preflight.json`),performance=json(`${evidenceBase}source-performance.json`),browser=json(`${evidenceBase}source-browser-observer.json`);
  assert.equal(asset.status,"PRELOCK_API_FEASIBILITY_PASS");assert.equal(asset.pass,true);assert.equal(asset.sourceCommit,source);
  for(const key of ["handoff","failure","decodeFailure","cachedCancellation","networkCancellation"])assert(asset.cases[key],`Missing asset case ${key}`);
  assert.equal(asset.unexpectedErrors.length,0);assert(asset.cleanup.browserClosed&&asset.cleanup.serverClosed&&asset.cleanup.temporaryRootRemoved);
  assert.equal(performance.status,"RENDER_PERFORMANCE_MEASUREMENT_PASS");assert.equal(performance.measuredCommit,source);assert.equal(performance.samples.length,12);assert.equal(performance.errors.length,0);
  assert.equal(browser.status,"SOURCE_BROWSER_OBSERVER_SMOKE_PASS");assert.equal(browser.sourceSmokeOnly,true);assert.equal(browser.measuredCommit,source);assert.equal(browser.screenshots.length,4);assert.equal(browser.errors.length,0);
  const historical = "tests/map.runtime.foundation.gate.test.ts";
  assert.equal(readFileSync(resolve(root,historical),"utf8"), git(root,["show",`${source}:${historical}`])+"\n", "Historical A bytes drift");
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--draft") {
    assert.equal(git(root,["rev-parse","HEAD"]),source);
    assert.notEqual(manifest.status,"SPEC_LOCKED"); assert.equal(manifest.dispatchEnabled,false);
    const actual = [...lines(git(root,["diff","--name-only",source])), ...lines(git(root,["ls-files","--others","--exclude-standard"]))];
    assert.deepEqual(sorted(actual),sorted(trusted),"Draft inventory differs from declared supervisor paths");
    console.log(JSON.stringify({status:"DRAFT_PACKAGE_INTEGRITY_PASS",pass:true,sourceCommit:source,supervisorPathCount:trusted.length,engineerPathCount:12,readyForUserLockReview:contract.prelockBlockers.length===1&&contract.prelockBlockers[0]==="full package review and user lock approval"&&manifest.missingExecutableStages.length===0,dispatchEnabled:false,remaining:contract.prelockBlockers},null,2));
  } else {
    assert(args.length === 2 && args[0] === "--target", "Usage --draft OR --target <engineer tree>");
    assert.equal(manifest.status,"SPEC_LOCKED","Package not locked"); assert.equal(contract.status,"SPEC_LOCKED");
    assert.equal(manifest.dispatchEnabled,true); assert.equal(contract.engineeringAuthorized,true);
    assert.deepEqual(contract.prelockBlockers,[]); assert.deepEqual(manifest.missingExecutableStages,[]);
    const supervisor = lockedSupervisor; parent(root,supervisor,source); clean(root,false);
    const errataCommit=git(root,["rev-parse","HEAD"]);parent(root,errataCommit,supervisor);
    assert(!manifest.repository.forbiddenBranches.includes(git(root,["branch","--show-current"])));
    supervisorChanges(source,supervisor,manifest.supervisorAddedPaths,manifest.supervisorModifiedPaths,errata.supervisorCopyPairs);
    supervisorChanges(supervisor,errataCommit,errataPaths,[],errata.errataDerivativePairs);
    for(const path of errataPaths)regular(root,path);
    const target = realpathSync(resolve(args[1])); assert.notEqual(target,realpathSync(root));
    assert.equal(target,realpathSync(git(target,["rev-parse","--show-toplevel"])));
    clean(target,true); assert.equal(git(target,["replace","-l"]),"");
    assert.equal(git(target,["remote","get-url","origin"]),manifest.repository.origin);
    assert(!manifest.repository.forbiddenBranches.includes(git(target,["branch","--show-current"])));
    const head = git(target,["rev-parse","HEAD"]); parent(target,head,supervisor);
    exactChanges(changes(target,supervisor,head),manifest.requiredAddedPaths,manifest.requiredModifiedPaths);
    for (const path of engineer) { regular(target,path); assert.equal(git(target,["ls-files","-s","--",path]).split(" ")[0],"100644"); }
    const raw = git(target,["diff","--raw",supervisor,head]);
    for (const line of lines(raw)) assert(/^:(?:100644|000000) 100644 /.test(line),"Mode change forbidden");
    const oldVisual = JSON.parse(git(root,["show",`${source}:src/config/visual.json`]));
    const currentVisual = JSON.parse(readFileSync(resolve(target,"src/config/visual.json"),"utf8"));
    assert(currentVisual.scene.mapBackground); delete currentVisual.scene.mapBackground; assert.deepEqual(currentVisual,oldVisual,"Non-background visual values changed");
    console.log(JSON.stringify({status:"ROLE_BOUNDARY_PASS",pass:true,sourceCommit:source,supervisorCommit:supervisor,errataCommit,errataSha256:digest(readFileSync(resolve(root,errataPath))),boundaryScriptSha256:digest(readFileSync(fileURLToPath(import.meta.url))),engineerCommit:head,engineerTree:git(target,["rev-parse","HEAD^{tree}"])},null,2));
  }
} catch(error) { console.error(`CLOUD_PACKAGE_FAIL: ${error.message}`); process.exitCode=1; }
