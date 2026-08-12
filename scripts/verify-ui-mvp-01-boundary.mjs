#!/usr/bin/env node
/** UI-MVP-01 可信角色边界门。必须从锁定 supervisor worktree 运行。 */
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const supervisorRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = readJson(resolve(supervisorRoot, "acceptance/iterations/UI-MVP-01/manifest.json"));
const contract = readJson(resolve(supervisorRoot, "acceptance/iterations/UI-MVP-01/contract.json"));
const args = parseArgs(process.argv.slice(2));
if (args.target === undefined) fail("用法: verify-ui-mvp-01-boundary.mjs --target <engineer-worktree>");
if (manifest.status !== "SPEC_LOCKED" || contract.status !== "SPEC_LOCKED") fail("监督包尚未锁定");

assertClean(supervisorRoot, "supervisor", false);
assertNoReplaceRefs(supervisorRoot, "supervisor");
for (const path of manifest.trustedSupervisorFiles) assertRegularFile(supervisorRoot, path);

const source = gitText(supervisorRoot, ["rev-parse", "--verify", `${manifest.sourceCommit}^{commit}`]);
const supervisor = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
verifySupervisorCommit(supervisorRoot, source, supervisor);

const target = realpathSync(args.target);
if (target !== realpathSync(gitText(target, ["rev-parse", "--show-toplevel"]))) fail("target 必须是 worktree 顶层");
assertNoReplaceRefs(target, "engineer");
assertClean(target, "engineer", true);
const origin = gitText(target, ["config", "--get", "remote.origin.url"]);
if (origin !== manifest.repository.origin) fail(`origin 不匹配: ${origin}`);
const branchResult = gitResult(target, ["symbolic-ref", "--quiet", "--short", "HEAD"], [0, 1]);
const branch = branchResult.status === 0 ? branchResult.stdout.trim() : "(detached)";
if (manifest.repository.forbiddenBranches.includes(branch)) fail(`禁止在集成分支施工: ${branch}`);

const engineer = gitText(target, ["rev-parse", "HEAD"]);
if (args.expectedHead !== undefined && engineer !== args.expectedHead) fail(`engineer HEAD 漂移: ${engineer}`);
const range = lines(gitText(target, ["rev-list", "--reverse", `${supervisor}..${engineer}`], true));
if (range.length !== 1 || range[0] !== engineer) fail(`S→I 必须恰有一个工程提交: ${range.join(", ") || "empty"}`);
assertOnlyParent(target, engineer, supervisor, "I");

const changes = readNameStatus(gitBuffer(target, ["diff", "--name-status", "-z", "--find-renames", "--find-copies-harder", supervisor, engineer]));
const allowed = new Set(manifest.engineerAllowedPaths);
const actual = new Set();
const violations = [];
for (const change of changes) {
  if (!/^[AM]$/.test(change.status)) violations.push(`${change.status} ${change.paths.join(" -> ")} · 只准普通 A/M`);
  for (const path of change.paths) {
    actual.add(path);
    if (!allowed.has(path)) violations.push(`${change.status} ${path} · 不在 6 路径 allowlist`);
    else verifyRegularFile(target, path, violations);
  }
}
for (const path of manifest.requiredChangedPaths) if (!actual.has(path)) violations.push(`unchanged ${path}`);
for (const path of actual) if (!manifest.requiredChangedPaths.includes(path)) violations.push(`unexpected ${path}`);
for (const path of manifest.requiredAddedPaths) if (!changes.some((item) => item.status === "A" && item.paths[0] === path)) violations.push(`not-added ${path}`);
for (const path of manifest.requiredModifiedPaths) if (!changes.some((item) => item.status === "M" && item.paths[0] === path)) violations.push(`not-modified ${path}`);
for (const path of manifest.requiredDeliverables) {
  const text = existsSync(resolve(target, path)) ? readFileSync(resolve(target, path), "utf8").trim() : "";
  if (text.length < 120) violations.push(`placeholder ${path}`);
}
verifyProtectedPaths(target, supervisor, engineer);
scanAddedText(target, supervisor, engineer, violations);
if (violations.length > 0) fail(`UI-MVP-01 工程边界失败:\n${violations.join("\n")}`);

console.log("✓ PASS · UI-MVP-01 role boundary");
console.log(`  source: ${source}`);
console.log(`  supervisor: ${supervisor}`);
console.log(`  engineer: ${engineer}`);
console.log(`  branch: ${branch}`);
for (const path of [...actual].sort()) console.log(`  - ${path}`);

function verifySupervisorCommit(cwd, source, supervisor) {
  const commits = lines(gitText(cwd, ["rev-list", "--reverse", `${source}..${supervisor}`], true));
  if (commits.length !== 1 || commits[0] !== supervisor) fail(`source→S 必须恰有一个提交: ${commits.join(", ") || "empty"}`);
  assertOnlyParent(cwd, supervisor, source, "S");
  const changes = readNameStatus(gitBuffer(cwd, ["diff", "--name-status", "-z", "--find-renames", source, supervisor]));
  const trusted = new Set(manifest.trustedSupervisorFiles);
  const actual = new Set();
  const violations = [];
  for (const change of changes) {
    if (!/^[AM]$/.test(change.status)) violations.push(`${change.status} ${change.paths.join(" -> ")} · supervisor 只准普通 A/M`);
    for (const path of change.paths) {
      actual.add(path);
      if (!trusted.has(path)) violations.push(`${change.status} ${path} · 非可信监督文件`);
      else verifyRegularFile(cwd, path, violations);
    }
  }
  for (const path of trusted) if (!actual.has(path)) violations.push(`unchanged ${path} · 监督包缺项`);
  for (const path of actual) if (!trusted.has(path)) violations.push(`unexpected ${path}`);
  if (violations.length > 0) fail(`source→S 监督边界失败:\n${violations.join("\n")}`);
}

function verifyProtectedPaths(cwd, from, to) {
  const pathspec = [...manifest.protectedPrefixes, ...manifest.protectedExactPaths];
  const result = gitResult(cwd, ["diff", "--quiet", from, to, "--", ...pathspec], [0, 1]);
  if (result.status === 1) fail(`施工者触碰保护路径:\n${gitText(cwd, ["diff", "--name-status", from, to, "--", ...pathspec], true)}`);
}

function stripComments(source, lineComments) {
  let result = "";
  let quote = null;
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const current = source[index];
    const next = source[index + 1];
    if (quote !== null) {
      result += current;
      if (escaped) escaped = false;
      else if (current === "\\") escaped = true;
      else if (current === quote) quote = null;
      continue;
    }
    if (current === "\"" || current === "'" || current === "`") {
      quote = current;
      result += current;
      continue;
    }
    if (current === "/" && next === "*") {
      index += 2;
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) {
        if (source[index] === "\n") result += "\n";
        index += 1;
      }
      index += 1;
      result += " ";
      continue;
    }
    if (lineComments && current === "/" && next === "/") {
      index += 2;
      while (index < source.length && source[index] !== "\n") index += 1;
      result += "\n";
      continue;
    }
    result += current;
  }
  return result;
}

function extractParenthesizedCall(source, start) {
  const open = source.indexOf("(", start);
  if (open === -1) return null;
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let index = open; index < source.length; index += 1) {
    const current = source[index];
    if (quote !== null) {
      if (escaped) escaped = false;
      else if (current === "\\") escaped = true;
      else if (current === quote) quote = null;
      continue;
    }
    if (current === "\"" || current === "'" || current === "`") {
      quote = current;
      continue;
    }
    if (current === "(") depth += 1;
    else if (current === ")") {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  return null;
}

function cssColorValueUsesOnlyAppPalette(value) {
  const normalized = value.trim();
  if (/^(?:0(?:px)?|none|transparent|currentColor|inherit|initial|unset)$/i.test(normalized)) return true;
  const variableRefs = [...normalized.matchAll(/var\(\s*(--[a-z0-9-]+)\s*\)/gi)];
  if (variableRefs.length === 0 || variableRefs.some((match) => !match[1].toLowerCase().startsWith("--app-"))) return false;
  const residue = normalized.replace(/var\(\s*--app-[a-z0-9-]+\s*\)/gi, " ");
  if (/[#"']/.test(residue)) return false;
  const allowedTokens = new Set([
    "linear-gradient", "radial-gradient", "conic-gradient", "repeating-linear-gradient", "repeating-radial-gradient",
    "solid", "dashed", "dotted", "double", "inset", "outset", "groove", "ridge",
    "to", "at", "top", "right", "bottom", "left", "center", "circle", "ellipse",
    "closest-side", "farthest-side", "closest-corner", "farthest-corner",
    "calc", "min", "max", "clamp",
    "px", "rem", "em", "vw", "vh", "vmin", "vmax", "percent", "deg", "rad", "turn", "s", "ms",
  ]);
  const identifiers = residue.match(/[a-z_-][a-z0-9_-]*/gi) ?? [];
  return identifiers.every((token) => allowedTokens.has(token.toLowerCase()));
}

function scanAddedText(cwd, from, to, violations) {
  for (const path of manifest.engineerAllowedPaths) {
    const diff = gitText(cwd, ["diff", "--unified=0", "--no-color", from, to, "--", path], true);
    const added = diff.split("\n").filter((line) => line.startsWith("+") && !line.startsWith("+++")).map((line) => line.slice(1)).join("\n");
    const common = [
      ["as any", /\bas\s+any\b/], ["@ts-ignore", /@ts-ignore/],
      ["random/wall clock", /\bMath\.random\s*\(|\b(?:Date|performance)\.now\s*\(/],
      ["TODO/FIXME", /\b(?:TODO|FIXME)\b/], ["wx API", /\bwx\s*(?:\.|\[)/],
      ["network API", /\b(?:fetch|XMLHttpRequest|WebSocket)\b/],
      ["HTML injection API", /\b(?:innerHTML|insertAdjacentHTML)\b/],
      ["exact viewport special case", /\b(?:390|844|1280|720)\b/],
    ];
    for (const [label, regex] of common) if (regex.test(added)) violations.push(`pattern ${path} · 禁止 ${label}`);
    if (/\.(?:skip|skipIf|todo|only)\s*\(/.test(added)) violations.push(`pattern ${path} · 禁止 skip/todo/only`);
    if (["src/app/AppShellController.ts", "src/app/LocalPlayerSessionStore.ts"].includes(path) &&
        /\b(?:window|document|navigator|localStorage|sessionStorage|location)\b/.test(added)) {
      violations.push(`pattern ${path} · app 核心禁止浏览器全局`);
    }
    const uncommented = path === "src/style.css" ? stripComments(added, false) : stripComments(added, true);
    if (["src/ui/AppShellUI.ts", "src/style.css"].includes(path) &&
        /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color)\s*\(/i.test(uncommented)) {
      violations.push(`pattern ${path} · UI 新颜色必须来自 palette CSS 变量`);
    }
    if (path === "src/style.css") {
      const css = uncommented.replace(/\s+/g, " ").trim();
      const customPropertyPattern = /(?:^|[;{}])\s*(--app-[a-z0-9-]+)\s*:/gi;
      for (const match of css.matchAll(customPropertyPattern)) {
        violations.push(`pattern ${path} · --app-* 只能由 AppShellUI 从 palette 注入: ${match[1]}`);
      }
      const colorDeclarationPattern = /(?:^|[;{}])\s*((?:color|background(?:-color|-image)?|border(?:-(?:top|right|bottom|left))?(?:-color)?|outline(?:-color)?|box-shadow|text-shadow|fill|stroke|text-decoration-color|caret-color|accent-color|column-rule-color|-webkit-text-(?:fill|stroke)-color|filter))\s*:\s*([^;{}]+)(?=;|}|$)/gi;
      for (const match of css.matchAll(colorDeclarationPattern)) {
        const declaration = `${match[1]}: ${match[2].trim()}`;
        if (!cssColorValueUsesOnlyAppPalette(match[2])) {
          violations.push(`pattern ${path} · 新颜色声明必须引用 var(--app-*): ${declaration}`);
        }
      }
    }
    if (path === "src/ui/AppShellUI.ts") {
      const source = uncommented;
      if (/\.\s*style(?!\s*\.\s*setProperty\s*\()/.test(source) || /\[\s*["'`]style["'`]\s*\]/.test(source) || /\battributeStyleMap\b/.test(source)) {
        violations.push(`pattern ${path} · TS 只准通过 style.setProperty 注入 palette`);
      }
      const inlineColorPattern = /\.\s*style\s*\.\s*(?:cssText|color|background(?:Color|Image)?|border(?:Top|Right|Bottom|Left)?(?:Color)?|outline(?:Color)?|boxShadow|textShadow|fill|stroke|textDecorationColor|caretColor|accentColor|columnRuleColor|webkitText(?:Fill|Stroke)Color|filter)\s*=/g;
      for (const match of source.matchAll(inlineColorPattern)) {
        violations.push(`pattern ${path} · 禁止内联颜色；只准注入 --app-* palette 变量: ${match[0]}`);
      }
      if (/\.\s*setAttribute\s*\(\s*["'`]style["'`]/i.test(source)) {
        violations.push(`pattern ${path} · 禁止 setAttribute 注入内联 style`);
      }
      for (const match of source.matchAll(/\.\s*style\s*\.\s*setProperty\s*\(/g)) {
        const call = extractParenthesizedCall(source, match.index);
        const compact = call?.replace(/\s+/g, " ") ?? "";
        if (!/^\.\s*style\s*\.\s*setProperty\(\s*["']--app-[a-z0-9-]+["']\s*,\s*(?:config\.visual\.palette|palette)(?:\.[A-Za-z_$][\w$]*)+\s*,?\s*\)$/i.test(compact)) {
          violations.push(`pattern ${path} · setProperty 只准 --app-* 直接注入 palette: ${compact || "未闭合调用"}`);
        }
      }
    }
  }
}

function assertClean(cwd, label, includeIgnored) {
  const args = ["status", "--porcelain=v1", "--untracked-files=all"];
  if (includeIgnored) args.push("--ignored=matching");
  const status = gitText(cwd, args, true);
  if (status !== "") fail(`${label} worktree 必须 tracked/untracked/ignored 全 clean:\n${status}`);
}

function assertOnlyParent(cwd, commit, parent, label) {
  const parts = gitText(cwd, ["rev-list", "--parents", "-n", "1", commit]).split(/\s+/);
  if (parts.length !== 2 || parts[1] !== parent) fail(`${label} 必须单亲且父节点精确匹配: ${parts.join(" ")}`);
}

function assertNoReplaceRefs(cwd, label) {
  const refs = gitText(cwd, ["for-each-ref", "--format=%(refname)", "refs/replace"], true);
  if (refs !== "") fail(`${label} 禁止 refs/replace: ${refs}`);
}

function assertRegularFile(cwd, path) {
  const violations = [];
  verifyRegularFile(cwd, path, violations);
  if (violations.length > 0) fail(violations.join("\n"));
}

function verifyRegularFile(cwd, path, violations) {
  const absolute = resolve(cwd, path);
  if (!existsSync(absolute)) return violations.push(`missing ${path}`);
  const stat = lstatSync(absolute);
  if (!stat.isFile() || stat.isSymbolicLink()) violations.push(`type ${path} · 必须是普通文件`);
  const entry = gitText(cwd, ["ls-files", "--stage", "--", path], true);
  if (entry !== "" && !entry.startsWith("100644 ")) violations.push(`mode ${path} · 必须 100644`);
}

function readNameStatus(buffer) {
  const records = buffer.toString("utf8").split("\0");
  const changes = [];
  for (let index = 0; index < records.length && records[index] !== "";) {
    const status = records[index++];
    const paths = [records[index++]];
    if (/^[RC]/.test(status)) paths.push(records[index++]);
    changes.push({ status, paths });
  }
  return changes;
}

function parseArgs(values) {
  const parsed = {};
  for (let index = 0; index < values.length; index += 1) {
    if (values[index] === "--target") parsed.target = values[++index];
    else if (values[index] === "--expected-head") parsed.expectedHead = values[++index];
    else fail(`未知参数: ${values[index]}`);
  }
  return parsed;
}

function readJson(path) { return JSON.parse(readFileSync(path, "utf8")); }
function lines(text) { return text.split("\n").filter(Boolean); }
function gitText(cwd, args, allowEmpty = false) {
  const result = gitResult(cwd, args, [0]);
  const text = result.stdout.trim();
  if (!allowEmpty && text === "") fail(`git ${args.join(" ")} 返回空`);
  return text;
}
function gitBuffer(cwd, args) {
  const result = spawnSync("git", args, { cwd, encoding: null, env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" } });
  if (result.status !== 0) fail(`git ${args.join(" ")} 失败`);
  return result.stdout;
}
function gitResult(cwd, args, statuses) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" } });
  if (!statuses.includes(result.status ?? 1)) fail(`git ${args.join(" ")} 失败: ${result.stderr}`);
  return result;
}
function fail(message) { console.error(`✗ FAIL · ${message}`); process.exit(1); }
