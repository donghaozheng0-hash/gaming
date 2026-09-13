import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import ts from "typescript";
import postcss from "postcss";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const baseDir="acceptance/iterations/BATTLE-HUD-LAYOUT-01";
const read=(p)=>fs.readFileSync(p,"utf8");
const manifest=JSON.parse(read(path.join(root,baseDir,"manifest.json")));
const contract=JSON.parse(read(path.join(root,baseDir,"contract.json")));
const git=(at,args)=>execFileSync("git",["-c","core.quotePath=false","-C",at,...args],{encoding:"utf8"}).trim();
const hash=(s)=>createHash("sha256").update(s).digest("hex");
const lines=(s)=>s?s.split("\n"):[];
function pathsAllowed(entries) {
  for(const line of entries){const [status,p,...extra]=line.split("\t");assert.equal(extra.length,0);assert.equal(status,"M");assert(manifest.engineerAllowedPaths.includes(p),"Not allowed: "+p);}
}
function visualAllowed(before,after,requireTarget=true) {
  const a=structuredClone(before),b=structuredClone(after);
  for(const [key,[min,max]] of Object.entries(contract.configRanges)) {
    if(requireTarget)assert(Number.isFinite(b.battleUi[key])&&b.battleUi[key]>=min&&b.battleUi[key]<=max,"Size outside range: "+key);
    delete a.battleUi[key];delete b.battleUi[key];
  }
  assert.deepEqual(b,a,"Non-layout visual data changed");
}
function uiFrozen(before,after) {
  const parse=(s)=>ts.createSourceFile("ui.ts",s,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
  const a=parse(before),b=parse(after);
  assert.equal(b.parseDiagnostics.length,0);
  assert.equal(b.statements.length,a.statements.length,"Top-level structure changed");
  const mutable=new Set(contract.uiMutableFunctions);
  a.statements.forEach((node,i)=>{
    const current=b.statements[i];
    if(ts.isFunctionDeclaration(node)&&mutable.has(node.name?.text)) {
      assert(ts.isFunctionDeclaration(current)&&current.name?.text===node.name.text);
    } else assert.equal(current.getText(b),node.getText(a),"Frozen UI statement changed");
  });
  const handlers=(file)=>{
    const out=[];
    const visit=(n)=>{if(ts.isCallExpression(n)&&/\.(addEventListener|removeEventListener)$/.test(n.expression.getText(file)))out.push(n.getText(file));ts.forEachChild(n,visit);};
    visit(file);return out;
  };
  assert.deepEqual(handlers(b),handlers(a),"Event registration or callback changed");
}
function cssFrozen(before,after) {
  const protectedRules=(source)=>{
    const rules=[];
    postcss.parse(source).walkRules(rule=>{
      const selectors=rule.selectors;
      const topHud=selectors.some(s=>/battle-ui-(intel|element-chip)|infinite-run/.test(s));
      if(topHud||!selectors.every(s=>s.trim().startsWith(".battle-ui-"))) {
        const parents=[];let p=rule.parent;while(p&&p.type!=="root"){parents.push(p.name+" "+p.params);p=p.parent;}
        rules.push({parents,selector:rule.selector,declarations:rule.nodes.map(n=>n.toString())});
      }
    });
    return rules;
  };
  assert.deepEqual(protectedRules(after),protectedRules(before),"Global, app-shell or top HUD CSS changed");
}
if(process.argv.includes("--self-test")) {
  pathsAllowed(["M\tsrc/style.css"]);
  for(const bad of ["M\tsrc/app/InfiniteGameRuntime.ts","A\tsrc/style.css","R100\tsrc/style.css\tsrc/new.css"])assert.throws(()=>pathsAllowed([bad]));
  const v=JSON.parse(git(root,["show",manifest.sourceCommit+":src/config/visual.json"])),good=structuredClone(v);
  Object.assign(good.battleUi,contract.targets);visualAllowed(v,good);
  const bad=structuredClone(good);bad.battleUi.cooldownRefreshMs++;assert.throws(()=>visualAllowed(v,bad));
  const ui=git(root,["show",manifest.sourceCommit+":src/ui/BattleInteractionUI.ts"]);
  uiFrozen(ui,ui);assert.throws(()=>uiFrozen(ui,ui.replace('state.menuOpen = !state.menuOpen','state.menuOpen = true')));
  const css=git(root,["show",manifest.sourceCommit+":src/style.css"]);
  cssFrozen(css,css+"\n.battle-ui-slot-card { gap: 1px; }");
  assert.throws(()=>cssFrozen(css,css+"\n.app-shell-root { display:none; }"));
  console.log("SUPERVISOR_SELF_TEST_PASS");
  process.exit(0);
}
assert.equal(process.argv[2],"--target","Use --target <clean committed engineer worktree>");
const target=fs.realpathSync(process.argv[3]),S=git(root,["rev-parse","HEAD"]),I=git(target,["rev-parse","HEAD"]);
assert.equal(git(root,["show","-s","--format=%P",S]),manifest.sourceCommit,"S must directly follow source");
assert.equal(git(root,["status","--porcelain","--untracked-files=all"]),"","Supervisor not clean");
const additions=lines(git(root,["diff","--name-status","--no-renames",manifest.sourceCommit,S]));
assert.deepEqual(additions.map(s=>s.split("\t")),manifest.supervisorAddedPaths.slice().sort().map(p=>["A",p]));
assert.equal(git(target,["remote","get-url","origin"]),"https://github.com/donghaozheng0-hash/gaming.git");
assert(!["main","master"].includes(git(target,["branch","--show-current"])));
assert.equal(git(target,["show","-s","--format=%P",I]),S,"Engineer must directly follow locked S");
assert.equal(git(target,["status","--porcelain","--untracked-files=all"]),"","Engineer not clean");
for(const p of lines(git(target,["ls-files","--others","--ignored","--exclude-standard"])))assert(manifest.ephemeralPaths.some(prefix=>p===prefix||p.startsWith(prefix)),"Unexpected ignored file: "+p);
const changes=lines(git(target,["diff","--name-status","--find-renames","--find-copies-harder",S,I]));
pathsAllowed(changes);
assert.deepEqual(changes.map(s=>s.split("\t")[1]).sort(),manifest.requiredModifiedPaths.slice().sort());
for(const p of manifest.engineerAllowedPaths) {
  assert.equal(git(target,["ls-tree",I,"--",p]).split(" ")[0],"100644");
  assert(fs.lstatSync(path.join(target,p)).isFile(),"Not regular file: "+p);
}
for(const p of manifest.supervisorAddedPaths)assert.equal(read(path.join(target,p)),read(path.join(root,p)),"Supervisor file differs: "+p);
visualAllowed(JSON.parse(git(root,["show",manifest.sourceCommit+":src/config/visual.json"])),JSON.parse(read(path.join(target,"src/config/visual.json"))));
uiFrozen(git(root,["show",manifest.sourceCommit+":src/ui/BattleInteractionUI.ts"]),read(path.join(target,"src/ui/BattleInteractionUI.ts")));
cssFrozen(git(root,["show",manifest.sourceCommit+":src/style.css"]),read(path.join(target,"src/style.css")));
console.log(JSON.stringify({status:"ROLE_BOUNDARY_PASS",pass:true,taskId:manifest.taskId,sourceCommit:manifest.sourceCommit,supervisorCommit:S,engineerCommit:I,engineerTree:git(target,["rev-parse","HEAD^{tree}"]),contractSha256:hash(read(path.join(root,baseDir,"contract.json"))),manifestSha256:hash(read(path.join(root,baseDir,"manifest.json"))),guardSha256:hash(read(fileURLToPath(import.meta.url))),changedPaths:changes},null,2));
