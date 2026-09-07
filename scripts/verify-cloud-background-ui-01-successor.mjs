#!/usr/bin/env node
/**
 * Supervisor-owned A-for-B succession verifier. This verifies the standard,
 * not B implementation completion. The historical A gate is never rewritten.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as ts from "typescript";

const SOURCE = "0315713fe41f76db2575e1ac45aa77781070cf1b";
const LEGACY_PATH = "tests/map.runtime.foundation.gate.test.ts";
const SUCCESSOR_PATH = "tests/map.runtime.cloud.background.compat.gate.test.ts";
const LEGACY_BLOB = "650c96397666a41a8ba123f471262f884a1ca0f2";
const LEGACY_SHA256 = "39f1d81b09c811bf643354fd6f4570c1b2a47d90737eb3bef204f63de4b39ebd";
const HEADER_SHA256 = "d18c209b74945dcd6f34d9cb8747997384e3bf32860ec62307c9c9ce28baf485";
const VISUAL_BLOCK_SHA256 = "f3638970b83b595d8588943aabe717eafe215462e1e25fab95ca3d4040a86f29";
const OLD_TITLE = 'it("production Runtime 明确 derive→assemble，禁止死字段、renderer猜测或改旧视觉", () => {';
const NEW_TITLE = 'it("production Runtime 保持 derive→assemble，renderer消费同一视觉规格而非硬编码", () => {';
const BEGIN = "    // CLOUD_BACKGROUND_SUCCESSOR_VISUAL_BEGIN";
const END = "    // CLOUD_BACKGROUND_SUCCESSOR_VISUAL_END";
const OLD_VISUAL_BLOCK = `    expect(readFileSync(resolve(root, "src/render/inkBattlefield.ts"), "utf8")).toContain(
      'visualFamily: "cloud-mountain-talisman-realm"',
    );`;
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

function uniqueIndex(text, needle, label) {
  const at = text.indexOf(needle);
  assert(at >= 0 && text.indexOf(needle, at + needle.length) < 0, `${label}: expected unique anchor`);
  return at;
}

function testCases(text, filename) {
  const parsed = ts.createSourceFile(filename, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  assert.equal(parsed.parseDiagnostics.length, 0, `${filename}: TypeScript parse errors`);
  const cases = [];
  const forbidden = [];
  const visit = (node) => {
    if (ts.isPropertyAccessExpression(node) && ["skip", "only", "todo"].includes(node.name.text)) {
      forbidden.push(node.getText(parsed));
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      if (node.expression.text === "it") cases.push(node);
      assert.notEqual(node.expression.text, "test", "unexpected alternative test registration");
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  assert.deepEqual(forbidden, [], `${filename}: skip/only/todo forbidden`);
  assert.equal(cases.length, 20, `${filename}: expected exactly twenty it calls`);
  for (const item of cases) {
    assert.equal(item.arguments.length, 2, "it must have an explicit title and body");
    assert(ts.isStringLiteral(item.arguments[0]), "it title must be literal");
    assert(ts.isArrowFunction(item.arguments[1]), "it body must be an arrow function");
  }
  return cases.map((node) => node.getText(parsed));
}

function verifyDocuments(source, legacy, successor) {
  assert.equal(sha256(source), LEGACY_SHA256, "frozen source test SHA256 mismatch");
  assert.equal(legacy, source, "historical A test changed: entire source blob must remain byte-identical");
  const sourceHeadEnd = source.indexOf("\nimport ");
  const successorHeadEnd = successor.indexOf("\nimport ");
  assert(sourceHeadEnd > 0 && successorHeadEnd > 0, "leading header/import boundary missing");
  const successorHeader = successor.slice(0, successorHeadEnd);
  assert.equal(sha256(successorHeader), HEADER_SHA256, "successor header differs from documented replacement");
  const begin = uniqueIndex(successor, BEGIN, "visual begin");
  const end = uniqueIndex(successor, END, "visual end") + END.length;
  assert(end > begin, "visual replacement markers reversed");
  const replacement = successor.slice(begin, end);
  assert.equal(sha256(replacement), VISUAL_BLOCK_SHA256, "successor visual assertion block changed");
  uniqueIndex(source, OLD_TITLE, "legacy title");
  uniqueIndex(successor, NEW_TITLE, "successor title");
  uniqueIndex(source, OLD_VISUAL_BLOCK, "legacy visual assertion");
  const normalized = (source.slice(0, sourceHeadEnd) + successor.slice(successorHeadEnd))
    .replace(NEW_TITLE, OLD_TITLE)
    .replace(replacement, OLD_VISUAL_BLOCK);
  assert.equal(normalized, source, "succession changed bytes outside header, final title or visual assertion block");
  const oldCases = testCases(source, LEGACY_PATH);
  const newCases = testCases(successor, SUCCESSOR_PATH);
  assert.deepEqual(newCases.slice(0, 19), oldCases.slice(0, 19), "first nineteen test bodies drifted");
  const oldRuntimePrefix = oldCases[19].slice(0, oldCases[19].indexOf(OLD_VISUAL_BLOCK));
  const newRuntimePrefix = newCases[19].slice(0, newCases[19].indexOf(BEGIN)).replace(NEW_TITLE, OLD_TITLE);
  assert.equal(newRuntimePrefix, oldRuntimePrefix, "final derive/assemble runtime assertions drifted");
  return {
    sourceCommit: SOURCE,
    sourceLegacyBlob: LEGACY_BLOB,
    legacyFileSha256: LEGACY_SHA256,
    successorFileSha256: sha256(successor),
    preservedTestBodies: 19,
    preservedFinalRuntimeAssertions: 6,
    selectedSuccessorTestCount: newCases.length,
    allowedReplacements: ["leading documentation comment", "final test title", "final renderer phase assertion block"],
    testImplementationPassClaimed: false,
  };
}

function selfTest(source, legacy, successor) {
  const trials = [
    ["historical-file-drift", legacy + "\n", successor],
    ["first-test-drift", legacy, successor.replace('toEqual(legacyFixtures[1])', 'toEqual(legacyFixtures[2])')],
    ["runtime-assertion-drift", legacy, successor.replace('expect(infinite).toContain("deriveMapGenerationSpec")', 'expect(infinite).toContain("deadSpec")')],
    ["visual-standard-drift", legacy, successor.replace('expect(namedImport).toHaveLength(1)', 'expect(namedImport).toHaveLength(0)')],
    ["test-disabled", legacy, successor.replace('it("seed 1', 'it.skip("seed 1')],
  ];
  const results = [];
  for (const [name, mutatedLegacy, mutatedSuccessor] of trials) {
    assert(mutatedLegacy !== legacy || mutatedSuccessor !== successor, `${name}: mutation was not applied`);
    assert.throws(() => verifyDocuments(source, mutatedLegacy, mutatedSuccessor), `${name}: verifier failed to reject mutation`);
    results.push({ name, rejected: true });
  }
  return results;
}

try {
  const args = process.argv.slice(2);
  let root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  let runSelfTest = false;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--root") {
      assert(args[index + 1], "--root requires a directory");
      root = resolve(args[++index]);
    } else if (arg === "--self-test") {
      runSelfTest = true;
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  const actualBlob = execFileSync("git", ["rev-parse", `${SOURCE}:${LEGACY_PATH}`], { cwd: root, encoding: "utf8" }).trim();
  assert.equal(actualBlob, LEGACY_BLOB, "frozen source blob identity mismatch");
  const source = execFileSync("git", ["show", `${SOURCE}:${LEGACY_PATH}`], { cwd: root, encoding: "utf8", maxBuffer: 1024 * 1024 });
  const legacy = readFileSync(resolve(root, LEGACY_PATH), "utf8");
  const successor = readFileSync(resolve(root, SUCCESSOR_PATH), "utf8");
  const result = verifyDocuments(source, legacy, successor);
  console.log(JSON.stringify({
    taskId: "CLOUD-BACKGROUND-UI-01",
    status: "SUCCESSION_STANDARD_INTEGRITY_PASS",
    pass: true,
    root,
    ...result,
    ...(runSelfTest ? { inMemoryMutations: selfTest(source, legacy, successor) } : {}),
  }, null, 2));
} catch (error) {
  console.error(`SUCCESSION_STANDARD_INTEGRITY_FAIL: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
