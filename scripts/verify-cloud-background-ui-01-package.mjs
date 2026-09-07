#!/usr/bin/env node
/** Supervisor package inventory and strict S -> I boundary. Draft mode never grants implementation. */
import assert from "node:assert/strict";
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
    const supervisor = git(root,["rev-parse","HEAD"]); parent(root,supervisor,source); clean(root,false);
    exactChanges(changes(root,source,supervisor),manifest.supervisorAddedPaths,manifest.supervisorModifiedPaths);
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
    console.log(JSON.stringify({status:"ROLE_BOUNDARY_PASS",pass:true,sourceCommit:source,supervisorCommit:supervisor,engineerCommit:head,engineerTree:git(target,["rev-parse","HEAD^{tree}"])},null,2));
  }
} catch(error) { console.error(`CLOUD_PACKAGE_FAIL: ${error.message}`); process.exitCode=1; }
