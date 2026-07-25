#!/usr/bin/env node
/**
 * T7b supervisor-owned negative probes.
 *
 * Every probe starts from and returns to the same clean I checkout. A probe only
 * counts when Vitest still collects the locked twenty tests and the named
 * assertions fail. Compile errors, zero collection, or an unparseable reporter
 * are infrastructure failures rather than proof that the gate bites.
 */
import {
  chmodSync,
  existsSync,
  lstatSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { basename, dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const scriptPath = fileURLToPath(import.meta.url);
const supervisorRoot = resolve(dirname(scriptPath), "..");
const manifest = JSON.parse(
  readFileSync(resolve(supervisorRoot, "acceptance/iterations/T7b/manifest.json"), "utf8"),
);
const args = parseArgs(process.argv.slice(2));
for (const key of ["candidate", "output", "vitest", "source", "supervisor", "engineer", "tree"]) {
  if (args[key] === undefined) fail(`缺少 --${key}`);
}

const candidate = realpathSync(resolve(args.candidate));
const outputRequested = resolve(args.output);
const output = realpathSync(outputRequested);
const vitest = resolve(args.vitest);
const testPath = "tests/t7b.effects.gate.test.ts";
const expectedTestCount = manifest.negativeProbePolicy?.expectedCollectedTests;
const policyById = manifest.negativeProbePolicy?.probes;
const GIT_ENV = { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" };
const requireFromCandidate = createRequire(resolve(candidate, "package.json"));
const ts = requireFromCandidate("typescript");
let temporaryCounter = 0;

if (output !== outputRequested) fail(`证据目录不得经过符号链接: ${outputRequested}`);
assertTrustedDirectory(output);
if (!existsSync(vitest)) fail(`vitest 不存在: ${vitest}`);
if (!Number.isInteger(expectedTestCount) || expectedTestCount <= 0) {
  fail("manifest.negativeProbePolicy.expectedCollectedTests 非正整数");
}
if (args.source !== manifest.sourceCommit) {
  fail(`source 参数 ${args.source} != manifest ${manifest.sourceCommit}`);
}

const definitions = [
  {
    id: "noop",
    paths: ["src/game/battle/combat/CombatSimulation.ts"],
    mutate() {
      replaceClassMethodBody(
        "src/game/battle/combat/CombatSimulation.ts",
        "CombatSimulation",
        "step",
        ({ declarationIndent }) => `\n${declarationIndent}  return;\n${declarationIndent}`,
      );
    },
  },
  {
    id: "event-only",
    paths: ["src/game/battle/combat/CombatSimulation.ts"],
    mutate() {
      replaceClassMethodBody(
        "src/game/battle/combat/CombatSimulation.ts",
        "CombatSimulation",
        "applyDamage",
        ({ declarationIndent, method, sourceFile, originalBody }) => {
          const firstParameter = method.parameters[0]?.name;
          if (!firstParameter || !ts.isIdentifier(firstParameter)) {
            throw new Error("applyDamage 首参数必须是标识符");
          }
          const target = firstParameter.text;
          const inner = `${declarationIndent}  `;
          const nestedOriginal = originalBody.replace(/\n/g, "\n  ");
          return [
            "",
            `${inner}const __t7bProbeHp = ${target}.hp;`,
            `${inner}const __t7bProbeShield = ${target}.shield;`,
            `${inner}const __t7bProbeAlive = ${target}.alive;`,
            `${inner}try {${nestedOriginal}`,
            `${inner}} finally {`,
            `${inner}  ${target}.hp = __t7bProbeHp;`,
            `${inner}  ${target}.shield = __t7bProbeShield;`,
            `${inner}  ${target}.alive = __t7bProbeAlive;`,
            `${inner}}`,
            declarationIndent,
          ].join("\n");
        },
      );
    },
  },
  {
    id: "disconnect-sim-engine",
    paths: [
      "src/game/battle/combat/CombatSimulation.ts",
      "src/game/battle/combat/effectEngine.__t7b_probe_disconnect.ts",
    ],
    mutate() {
      redirectNamedImportToStub({
        sourcePath: "src/game/battle/combat/CombatSimulation.ts",
        originalModule: "./effectEngine",
        redirectedModule: "./effectEngine.__t7b_probe_disconnect",
        stubPath: "src/game/battle/combat/effectEngine.__t7b_probe_disconnect.ts",
        overrides: new Map(),
      });
    },
  },
  {
    id: "disconnect-event-renderer",
    paths: [
      "src/render/combatLayer.ts",
      "src/render/combatEffects.__t7b_probe_disconnect.ts",
    ],
    mutate() {
      redirectNamedImportToStub({
        sourcePath: "src/render/combatLayer.ts",
        originalModule: "./combatEffects",
        redirectedModule: "./combatEffects.__t7b_probe_disconnect",
        stubPath: "src/render/combatEffects.__t7b_probe_disconnect.ts",
        overrides: new Map([
          [
            "addCombatEffects",
            [
              "export function addCombatEffects(): { dispose(): void } {",
              "  return { dispose(): void {} };",
              "}",
            ].join("\n"),
          ],
        ]),
      });
    },
  },
];

assertProbePolicy(definitions);
const initialBinding = assertCandidateBinding("探针开始前");
const probes = definitions.map(runProbe);
const finalBinding = assertCandidateBinding("全部探针后");
const pass = probes.every((item) => item.gateRejected);
const report = {
  schemaVersion: 3,
  sourceCommit: args.source,
  supervisorCommit: args.supervisor,
  engineerCommit: args.engineer,
  engineerTree: args.tree,
  expectedCollectedTests: expectedTestCount,
  initialBinding,
  finalBinding,
  pass,
  probes,
};
safeWriteJson(resolve(output, "negative-probes.json"), report);
if (!pass) fail("至少一个负向探针没有以二十条收集和指定断言证明门禁转红");
console.log("✓ PASS · noop/event-only/disconnect-sim-engine/disconnect-event-renderer");

function runProbe(definition) {
  const requiredFailedTests = policyById[definition.id].requiredFailedTests;
  const before = assertCandidateBinding(`${definition.id} 前`);
  const saved = snapshotFiles(definition.paths);
  let result;
  let summary;
  let assertionResults = [];
  let infrastructureError;
  let restoration;
  let jsonParsed = false;
  let afterMutationHash;
  let afterRestoreHash;
  const beforeMutationHash = hashCandidatePaths(definition.paths);

  try {
    definition.mutate();
    afterMutationHash = hashCandidatePaths(definition.paths);
    result = spawnSync(vitest, ["run", testPath, "--reporter=json"], {
      cwd: candidate,
      encoding: "utf8",
      env: GIT_ENV,
      shell: false,
      maxBuffer: 128 * 1024 * 1024,
    });
    if (result.error) throw result.error;
    summary = parseVitestJson(result.stdout ?? "");
    jsonParsed = true;
    assertionResults = flattenAssertions(summary);
  } catch (error) {
    infrastructureError = error instanceof Error ? error.message : String(error);
  } finally {
    try {
      restoreFiles(saved);
      afterRestoreHash = hashCandidatePaths(definition.paths);
      restoration = assertCandidateBinding(`${definition.id} 恢复后`);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      infrastructureError = infrastructureError
        ? `${infrastructureError}; restore: ${detail}`
        : `restore: ${detail}`;
    }
  }

  const collectedTests = numberOrNull(summary?.numTotalTests);
  const failedTests = assertionResults
    .filter((item) => item.status === "failed")
    .map((item) => item.title);
  const requiredFailedTestsObserved = requiredFailedTests.filter(
    (title) =>
      assertionResults.some(
        (item) => assertionMatches(item, title) && item.status === "failed",
      ),
  );
  const missingRequiredFailures = requiredFailedTests.filter(
    (title) => !requiredFailedTestsObserved.includes(title),
  );
  const exitCode = typeof result?.status === "number" ? result.status : null;
  const mutationObserved =
    typeof afterMutationHash === "string" && afterMutationHash !== beforeMutationHash;
  const restoreVerified =
    restoration !== undefined &&
    typeof afterRestoreHash === "string" &&
    afterRestoreHash === beforeMutationHash;
  const gateRejected =
    infrastructureError === undefined &&
    jsonParsed &&
    mutationObserved &&
    restoreVerified &&
    result?.signal === null &&
    exitCode !== null &&
    exitCode !== 0 &&
    collectedTests === expectedTestCount &&
    missingRequiredFailures.length === 0;
  const logName = `negative-${definition.id}.log`;
  const logPath = resolve(output, logName);
  atomicWriteEvidence(
    logPath,
    [
      `probe=${definition.id}`,
      `gateRejected=${gateRejected}`,
      `exit=${exitCode ?? "null"}`,
      `signal=${result?.signal ?? "none"}`,
      `jsonParsed=${jsonParsed}`,
      `collected=${collectedTests ?? "unparsed"}`,
      `requiredFailed=${JSON.stringify(requiredFailedTests)}`,
      `requiredFailedTestsObserved=${JSON.stringify(requiredFailedTestsObserved)}`,
      `missingRequiredFailures=${JSON.stringify(missingRequiredFailures)}`,
      `mutationBefore=${beforeMutationHash}`,
      `mutationAfter=${afterMutationHash ?? "unverified"}`,
      `restoreAfter=${afterRestoreHash ?? "unverified"}`,
      `mutationObserved=${mutationObserved}`,
      `restoreVerified=${restoreVerified}`,
      `infrastructureError=${infrastructureError ?? "none"}`,
      `restoredCommit=${restoration?.commit ?? "unverified"}`,
      `restoredTree=${restoration?.tree ?? "unverified"}`,
      "--- stdout ---",
      result?.stdout ?? "",
      "--- stderr ---",
      result?.stderr ?? "",
    ].join("\n"),
  );

  return {
    id: definition.id,
    gateRejected,
    exitCode,
    signal: result?.signal ?? null,
    jsonParsed,
    collectedTests,
    requiredFailedTests,
    requiredFailedTestsObserved,
    missingRequiredFailures,
    failedTests,
    restoreVerified,
    mutationBeforeAfterHash: {
      algorithm: "sha256",
      before: beforeMutationHash,
      afterMutation: afterMutationHash ?? null,
      afterRestore: afterRestoreHash ?? null,
      mutationObserved,
    },
    infrastructureError: infrastructureError ?? null,
    before,
    restoration: restoration ?? null,
    log: {
      path: logName,
      sha256: sha256(logPath),
    },
  };
}

function replaceClassMethodBody(path, className, methodName, createBody) {
  const absolute = candidatePath(path);
  const text = readRegularFile(absolute, path);
  const sourceFile = parseTypeScript(text, path);
  const classNode = sourceFile.statements.find(
    (node) => ts.isClassDeclaration(node) && node.name?.text === className,
  );
  if (!classNode) throw new Error(`${path}: 缺少 class ${className}`);
  const method = classNode.members.find(
    (node) =>
      ts.isMethodDeclaration(node) &&
      node.name !== undefined &&
      node.name.getText(sourceFile) === methodName,
  );
  if (!method?.body) throw new Error(`${path}: 缺少 method ${className}.${methodName}`);
  if (methodName === "applyDamage") {
    const modifierKinds = new Set((method.modifiers ?? []).map((modifier) => modifier.kind));
    if (
      !modifierKinds.has(ts.SyntaxKind.PrivateKeyword) ||
      modifierKinds.has(ts.SyntaxKind.StaticKeyword) ||
      modifierKinds.has(ts.SyntaxKind.DeclareKeyword) ||
      modifierKinds.has(ts.SyntaxKind.AbstractKeyword)
    ) {
      throw new Error(`${path}: ${className}.${methodName} 不是 private instance method`);
    }
  }

  const bodyStart = method.body.getStart(sourceFile);
  const bodyEnd = method.body.end;
  const declarationColumn = sourceFile.getLineAndCharacterOfPosition(method.getStart(sourceFile)).character;
  const declarationIndent = " ".repeat(declarationColumn);
  const originalBody = text.slice(bodyStart + 1, bodyEnd - 1);
  const replacement = createBody({
    declarationIndent,
    method,
    sourceFile,
    originalBody,
  });
  writeCandidateFile(
    path,
    `${text.slice(0, bodyStart + 1)}${replacement}${text.slice(bodyEnd - 1)}`,
  );
}

function redirectNamedImportToStub({
  sourcePath,
  originalModule,
  redirectedModule,
  stubPath,
  overrides,
}) {
  const absolute = candidatePath(sourcePath);
  const text = readRegularFile(absolute, sourcePath);
  const sourceFile = parseTypeScript(text, sourcePath);
  const declaration = sourceFile.statements.find(
    (node) =>
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      node.moduleSpecifier.text === originalModule,
  );
  if (!declaration || !ts.isImportDeclaration(declaration)) {
    throw new Error(`${sourcePath}: 缺少 from "${originalModule}"`);
  }
  const clause = declaration.importClause;
  if (!clause) throw new Error(`${sourcePath}: ${originalModule} 是 side-effect import，无法探针`);

  const exportedNames = new Set();
  if (clause.name) exportedNames.add("default");
  const bindings = clause.namedBindings;
  if (bindings && ts.isNamespaceImport(bindings)) {
    throw new Error(`${sourcePath}: namespace import 不受断接探针支持`);
  }
  if (bindings && ts.isNamedImports(bindings)) {
    for (const specifier of bindings.elements) {
      exportedNames.add((specifier.propertyName ?? specifier.name).text);
    }
  }
  if (exportedNames.size === 0) throw new Error(`${sourcePath}: ${originalModule} 无可断接导入`);

  const moduleStart = declaration.moduleSpecifier.getStart(sourceFile) + 1;
  const moduleEnd = declaration.moduleSpecifier.end - 1;
  const redirected = `${text.slice(0, moduleStart)}${redirectedModule}${text.slice(moduleEnd)}`;
  writeCandidateFile(sourcePath, redirected);

  const stubLines = [
    "/** supervisor negative-probe stub; exists only inside the temporary I checkout. */",
  ];
  for (const exportedName of [...exportedNames].sort()) {
    const override = overrides.get(exportedName);
    if (override !== undefined) {
      stubLines.push(override);
    } else if (exportedName === "default") {
      stubLines.push(
        "const disconnectedDefault = (..._args: unknown[]): unknown => undefined;",
        "export default disconnectedDefault;",
      );
    } else {
      stubLines.push(
        `export const ${exportedName} = (..._args: unknown[]): unknown => undefined;`,
      );
    }
  }
  stubLines.push("");
  writeCandidateFile(stubPath, stubLines.join("\n"), { mustBeAbsent: true });
}

function parseTypeScript(text, path) {
  const sourceFile = ts.createSourceFile(
    path,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  if (sourceFile.parseDiagnostics.length > 0) {
    throw new Error(`${path}: TypeScript parse diagnostics ${sourceFile.parseDiagnostics.length}`);
  }
  return sourceFile;
}

function parseVitestJson(stdout) {
  const trimmed = stdout.trim();
  if (trimmed.length === 0) throw new Error("Vitest JSON stdout 为空");
  try {
    return JSON.parse(trimmed);
  } catch {
    const marker = trimmed.indexOf('"numTotalTests"');
    if (marker < 0) throw new Error("Vitest stdout 不含 numTotalTests");
    const start = trimmed.lastIndexOf("{", marker);
    const end = trimmed.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("无法定位 Vitest JSON 边界");
    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch (error) {
      throw new Error(
        `无法解析 Vitest JSON: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}

function flattenAssertions(summary) {
  if (!Array.isArray(summary?.testResults)) throw new Error("Vitest JSON 缺少 testResults");
  const assertions = [];
  for (const suite of summary.testResults) {
    if (!Array.isArray(suite?.assertionResults)) continue;
    for (const assertion of suite.assertionResults) {
      assertions.push({
        title: typeof assertion?.title === "string" ? assertion.title : "",
        fullName: typeof assertion?.fullName === "string" ? assertion.fullName : "",
        status: typeof assertion?.status === "string" ? assertion.status : "",
      });
    }
  }
  if (assertions.length !== summary.numTotalTests) {
    throw new Error(
      `Vitest assertionResults ${assertions.length} != numTotalTests ${summary.numTotalTests}`,
    );
  }
  return assertions;
}

function assertionMatches(assertion, expectedTitle) {
  return (
    assertion.title === expectedTitle ||
    assertion.fullName === expectedTitle ||
    assertion.fullName.endsWith(` ${expectedTitle}`)
  );
}

function assertProbePolicy(items) {
  if (!policyById || typeof policyById !== "object" || Array.isArray(policyById)) {
    fail("manifest.negativeProbePolicy.probes 缺失");
  }
  const actualIds = items.map((item) => item.id).sort();
  const policyIds = Object.keys(policyById).sort();
  if (JSON.stringify(actualIds) !== JSON.stringify(policyIds)) {
    fail(`探针 ID 与 manifest 不一致: ${actualIds.join(", ")} / ${policyIds.join(", ")}`);
  }
  for (const id of actualIds) {
    const required = policyById[id]?.requiredFailedTests;
    if (
      !Array.isArray(required) ||
      required.length === 0 ||
      required.some((title) => typeof title !== "string" || title.length === 0)
    ) {
      fail(`manifest negative probe ${id} 缺少命名失败断言`);
    }
  }
}

function assertCandidateBinding(label) {
  assertNoReplaceRefs(supervisorRoot, `${label} supervisor`);
  assertNoReplaceRefs(candidate, `${label} candidate`);
  const actualSupervisor = gitText(supervisorRoot, ["rev-parse", "HEAD"]);
  const commit = gitText(candidate, ["rev-parse", "HEAD"]);
  const tree = gitText(candidate, ["rev-parse", "HEAD^{tree}"]);
  const objectType = gitText(candidate, ["cat-file", "-t", commit]);
  const treeType = gitText(candidate, ["cat-file", "-t", tree]);
  const status = gitText(candidate, [
    "status",
    "--porcelain=v1",
    "--untracked-files=all",
  ]);
  if (actualSupervisor !== args.supervisor) {
    throw new Error(`${label}: supervisor ${actualSupervisor} != ${args.supervisor}`);
  }
  if (commit !== args.engineer) {
    throw new Error(`${label}: engineer ${commit} != ${args.engineer}`);
  }
  if (tree !== args.tree) {
    throw new Error(`${label}: tree ${tree} != ${args.tree}`);
  }
  if (objectType !== "commit" || treeType !== "tree") {
    throw new Error(`${label}: Git object type commit=${objectType} tree=${treeType}`);
  }
  if (status !== "") throw new Error(`${label}: candidate 未恢复 clean:\n${status}`);
  return { commit, tree, clean: true, replacements: 0 };
}

function assertNoReplaceRefs(cwd, label) {
  const replacements = gitText(cwd, [
    "for-each-ref",
    "--format=%(refname)",
    "refs/replace",
  ]);
  if (replacements !== "") throw new Error(`${label}: 禁止 refs/replace:\n${replacements}`);
}

function hashCandidatePaths(paths) {
  const hash = createHash("sha256");
  for (const path of [...new Set(paths)].sort()) {
    const absolute = candidatePath(path);
    const stat = lstatOrUndefined(absolute);
    hash.update(`path:${path}\0`);
    if (!stat) {
      hash.update("absent\0");
      continue;
    }
    if (stat.isSymbolicLink()) {
      hash.update(`symlink:${readlinkSync(absolute)}\0`);
      continue;
    }
    if (!stat.isFile()) throw new Error(`${path}: 哈希目标必须是文件、符号链接或不存在`);
    hash.update(`file:${stat.mode & 0o777}:${stat.size}\0`);
    hash.update(readFileSync(absolute));
    hash.update("\0");
  }
  return hash.digest("hex");
}

function snapshotFiles(paths) {
  return [...new Set(paths)].map((path) => {
    const absolute = candidatePath(path);
    const stat = lstatOrUndefined(absolute);
    if (!stat) return { path, kind: "absent" };
    if (stat.isSymbolicLink()) {
      return { path, kind: "symlink", link: readlinkSync(absolute) };
    }
    if (!stat.isFile()) throw new Error(`${path}: 探针目标必须是文件或不存在`);
    return {
      path,
      kind: "file",
      mode: stat.mode & 0o777,
      data: readFileSync(absolute),
    };
  });
}

function restoreFiles(saved) {
  for (const item of saved) {
    const absolute = candidatePath(item.path);
    removeNonDirectory(absolute, item.path);
    if (item.kind === "file") {
      writeFileSync(absolute, item.data, { flag: "wx", mode: item.mode });
      chmodSync(absolute, item.mode);
    } else if (item.kind === "symlink") {
      symlinkSync(item.link, absolute);
    }
  }
}

function writeCandidateFile(path, value, options = {}) {
  const absolute = candidatePath(path);
  const stat = lstatOrUndefined(absolute);
  if (options.mustBeAbsent) {
    if (stat) throw new Error(`${path}: 探针临时文件已存在`);
    writeFileSync(absolute, value, { flag: "wx", mode: 0o644 });
    return;
  }
  if (!stat || !stat.isFile() || stat.isSymbolicLink()) {
    throw new Error(`${path}: 只能修改普通文件`);
  }
  writeFileSync(absolute, value);
}

function readRegularFile(absolute, label) {
  const stat = lstatOrUndefined(absolute);
  if (!stat || !stat.isFile() || stat.isSymbolicLink()) {
    throw new Error(`${label}: 不是普通文件`);
  }
  return readFileSync(absolute, "utf8");
}

function removeNonDirectory(absolute, label) {
  const stat = lstatOrUndefined(absolute);
  if (!stat) return;
  if (stat.isDirectory() && !stat.isSymbolicLink()) {
    throw new Error(`${label}: 拒绝删除目录`);
  }
  unlinkSync(absolute);
}

function candidatePath(path) {
  const absolute = resolve(candidate, path);
  const rel = relative(candidate, absolute);
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error(`路径逃逸 candidate: ${path}`);
  }
  return absolute;
}

function assertTrustedDirectory(path) {
  const stat = lstatSync(path);
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    fail(`证据目录不是可信普通目录: ${path}`);
  }
  if (realpathSync(path) !== path) fail(`证据目录 realpath 漂移: ${path}`);
}

function atomicWriteEvidence(path, value) {
  assertTrustedDirectory(dirname(path));
  const existing = lstatOrUndefined(path);
  if (existing && (!existing.isFile() || existing.isSymbolicLink())) {
    throw new Error(`证据路径不是普通文件: ${path}`);
  }
  const temporary = resolve(
    dirname(path),
    `.${basename(path)}.tmp-${process.pid}-${temporaryCounter++}`,
  );
  if (lstatOrUndefined(temporary)) throw new Error(`临时证据路径已存在: ${temporary}`);
  try {
    writeFileSync(temporary, value, { flag: "wx", mode: 0o600 });
    renameSync(temporary, path);
  } finally {
    if (lstatOrUndefined(temporary)) unlinkSync(temporary);
  }
}

function safeWriteJson(path, value) {
  atomicWriteEvidence(path, `${JSON.stringify(value, null, 2)}\n`);
}

function lstatOrUndefined(path) {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error && typeof error === "object" && error.code === "ENOENT") return undefined;
    throw error;
  }
}

function gitText(cwd, gitArgs) {
  const result = spawnSync("git", gitArgs, {
    cwd,
    encoding: "utf8",
    env: GIT_ENV,
    shell: false,
    maxBuffer: 128 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(`git ${gitArgs.join(" ")} failed: ${result.stderr || result.stdout}`);
  }
  return result.stdout.trim();
}

function numberOrNull(value) {
  return typeof value === "number" ? value : null;
}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function parseArgs(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) fail(`未知参数: ${arg}`);
    if (index + 1 >= argv.length) fail(`${arg} 缺少值`);
    const key = arg.slice(2);
    if (parsed[key] !== undefined) fail(`重复参数: ${arg}`);
    parsed[key] = argv[++index];
  }
  return parsed;
}

function fail(message) {
  console.error(`✗ FAIL · T7b negative probes: ${message}`);
  process.exit(1);
}
