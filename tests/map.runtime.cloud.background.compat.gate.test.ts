/**
 * CLOUD-BACKGROUND-UI-01 · A-for-B 继任尺子草案（20 项）。
 * DRAFT_USER_DIRECTION_APPROVED / NOT_SPEC_LOCKED；本文件属于 supervisor，engineer 只读。
 *
 * 继任来源：0315713fe41f76db2575e1ac45aa77781070cf1b。
 * 原 A 文件完整保留；前 19 项及第 20 项原 derive→assemble 六条断言逐字继承。
 * 唯一语义替换：A 暂存的 renderer 硬编码 → B 的真实视觉规格消费。
 * verify-cloud-background-ui-01-successor.mjs 校验精确差异、20 项和禁用标记。
 * 既有 describe/测试中的 A 阶段名称作为来源标签保留，不扩大当前工程授权。
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as ts from "typescript";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const configIndexPath = resolve(root, "src/config/index.ts");
const configServicePath = resolve(root, "src/config/ConfigService.ts");
const mapSpecPath = resolve(root, "src/game/battle/map/MapGenerationSpec.ts");
const rngPath = resolve(root, "src/game/battle/map/rng.ts");
const generatorPath = resolve(root, "src/game/battle/map/MapGenerator.ts");
const infinitePath = resolve(root, "src/game/infinite/InfiniteRunController.ts");
const assemblyPath = resolve(root, "src/game/battle/combat/assembleBattle.ts");
const runtimePath = resolve(root, "src/app/InfiniteGameRuntime.ts");
const legacyConfigProjectionCanonicalSha256 = "2d55111940ec108f78dfa587a7abd567351b7830b4463e22afa9329d9cbd1517";

const domains = [
  "mapFamily",
  "pathTopology",
  "obstacleLayout",
  "transform",
  "slot",
  "leyline",
  "specialLayer",
] as const;

const legacyFixtures = {
  1: {
    poolId: "chapter1_maps",
    templateId: "zigzag_path",
    archetype: "折线路径",
    routes: [[
      { x: 80, y: 760 }, { x: 260, y: 760 }, { x: 260, y: 300 },
      { x: 570, y: 300 }, { x: 570, y: 500 }, { x: 900, y: 500 },
    ]],
    openSlots: [
      { slotTypeId: "choke_lock", element: "earth", position: { x: 570, y: 410 } },
      { slotTypeId: "risky_isolated", element: "wood", position: { x: 350, y: 860 } },
    ],
  },
  2: {
    poolId: "chapter1_maps",
    templateId: "dual_entry_merge",
    archetype: "双入口汇流",
    routes: [
      [{ x: 80, y: 260 }, { x: 320, y: 260 }, { x: 520, y: 500 }, { x: 900, y: 500 }],
      [{ x: 80, y: 740 }, { x: 320, y: 740 }, { x: 520, y: 500 }, { x: 900, y: 500 }],
    ],
    openSlots: [
      { slotTypeId: "mid_output", element: "fire", position: { x: 420, y: 430 } },
      { slotTypeId: "choke_lock", element: "water", position: { x: 610, y: 720 } },
      { slotTypeId: "risky_isolated", element: "wood", position: { x: 310, y: 860 } },
    ],
  },
  8: {
    poolId: "chapter1_maps",
    templateId: "straight_pressure",
    archetype: "直进压迫",
    routes: [[{ x: 80, y: 500 }, { x: 900, y: 500 }]],
    openSlots: [
      { slotTypeId: "side_highground", element: "water", position: { x: 520, y: 330 } },
      { slotTypeId: "core_guard", element: "earth", position: { x: 900, y: 420 } },
      { slotTypeId: "mid_output", element: "wood", position: { x: 420, y: 450 } },
    ],
  },
} as const;

async function load(path: string): Promise<any> {
  const specifier = path;
  return import(specifier);
}

async function config(): Promise<any> {
  return (await load(configIndexPath)).loadGameConfig();
}

async function generateV1(seed: number): Promise<any> {
  const gameConfig = await config();
  return (await load(generatorPath)).generateMap({ config: gameConfig, seed });
}

async function generateExplicit(version: 1 | 2, seed: number): Promise<any> {
  const gameConfig = await config();
  return (await load(generatorPath)).generateMap({
    config: gameConfig,
    mapGeneration: { mapGenVersion: version, seed, poolId: "chapter1_maps" },
  });
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function canonicalize(value: any): any {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]));
  }
  return value;
}

function expectV2Identity(map: any, seed: number): void {
  expect(map.generation).toEqual({
    mapGenVersion: 2,
    mapFamilyId: "cloud-mountain-talisman-realm",
    pathTopologyId: legacyFixtures[seed as 1 | 2 | 8].templateId,
    obstacleLayoutId: "level-1-visual",
    transformId: "identity",
    leylineId: "none",
    specialLayerRuleId: "none",
  });
}

describe("MAP-RUNTIME-FOUNDATION-01 · v1 compatibility", () => {
  it("seed 1 的旧投影逐字段等于 source fixture", async () => {
    expect(await generateV1(1)).toEqual(legacyFixtures[1]);
  });

  it("seed 2 的旧投影逐字段等于 source fixture", async () => {
    expect(await generateV1(2)).toEqual(legacyFixtures[2]);
  });

  it("seed 8 的旧投影逐字段等于 source fixture", async () => {
    expect(await generateV1(8)).toEqual(legacyFixtures[8]);
  });

  it("显式 v1 envelope 与旧入口深等且不出现 generation", async () => {
    for (const seed of [1, 2, 8]) {
      const direct = await generateV1(seed);
      const explicit = await generateExplicit(1, seed);
      expect(explicit).toEqual(direct);
      expect(Object.prototype.hasOwnProperty.call(explicit, "generation")).toBe(false);
    }
  });

  it("旧 createRng 的 source 输出向量保持不变", async () => {
    const { createRng } = await load(rngPath);
    const rng = createRng(1);
    expect([rng(), rng(), rng(), rng(), rng()]).toEqual([
      0.6270739405881613,
      0.002735721180215478,
      0.5274470399599522,
      0.9810509674716741,
      0.9683778982143849,
    ]);
  });
});

describe("MAP-RUNTIME-FOUNDATION-01 · v2 identity and RNG domains", () => {
  it("版本常量只支持1/2且v2 seed 1/2/8均产生完整许可的generation envelope", async () => {
    const { MAP_GEN_VERSIONS } = await load(mapSpecPath);
    expect([...MAP_GEN_VERSIONS]).toEqual([1, 2]);
    for (const seed of [1, 2, 8]) {
      const v1 = await generateV1(seed);
      const v2 = await generateExplicit(2, seed);
      expectV2Identity(v2, seed);
      const { generation: _generation, ...projection } = v2;
      expect(projection).toEqual(v1);
    }
  });

  it("v2 重复与交错调用无隐藏状态", async () => {
    const a1 = await generateExplicit(2, 1);
    await generateExplicit(2, 8);
    const a2 = await generateExplicit(2, 1);
    expect(a2).toEqual(a1);
  });

  it("七个 RNG 域的名字与顺序精确锁定", async () => {
    const { MAP_RNG_DOMAINS } = await load(rngPath);
    expect([...MAP_RNG_DOMAINS]).toEqual(domains);
  });

  it("七域 salt 与 seed 派生固定、唯一且不依赖对象遍历顺序", async () => {
    const { MAP_RNG_DOMAIN_SALTS, deriveMapDomainSeed } = await load(rngPath);
    expect(Object.keys(MAP_RNG_DOMAIN_SALTS)).toEqual(domains);
    expect(MAP_RNG_DOMAIN_SALTS).toEqual({
      mapFamily: 1296454221,
      pathTopology: 0,
      obstacleLayout: 1329746772,
      transform: 1414680147,
      slot: 1831565813,
      leyline: 1279613260,
      specialLayer: 1397769036,
    });
    const vector = domains.map((domain) => deriveMapDomainSeed(1, domain));
    expect(vector).toEqual(domains.map((domain) => (1 + MAP_RNG_DOMAIN_SALTS[domain]) >>> 0));
    expect(new Set(vector).size).toBe(domains.length);
  });

  it("实际 generateMap 的七域候选扰动只改变目标域且每域严格复用锁定派生流", async () => {
    const { createMapDomainRng, createRng, deriveMapDomainSeed } = await load(rngPath);
    for (const domain of domains) {
      const actual = createMapDomainRng(41, domain);
      const expected = createRng(deriveMapDomainSeed(41, domain));
      expect([actual(), actual(), actual()]).toEqual([expected(), expected(), expected()]);
    }
    const candidates = Object.fromEntries(domains.map((domain) => [domain, [`${domain}-a`, `${domain}-b`, `${domain}-c`]]));
    const select = (domain: typeof domains[number], values: string[]) => {
      const rng = createMapDomainRng(41, domain);
      return values[Math.floor(rng() * values.length)];
    };
    const baseline = Object.fromEntries(domains.map((domain) => [domain, select(domain, candidates[domain])]));
    const perturbed = { ...candidates, mapFamily: ["mapFamily-new", ...candidates.mapFamily] };
    const after = Object.fromEntries(domains.map((domain) => [domain, select(domain, perturbed[domain])]));
    for (const domain of domains.filter((entry) => entry !== "mapFamily")) expect(after[domain]).toBe(baseline[domain]);

    const streams = Object.fromEntries(domains.map((domain) => [domain, createMapDomainRng(41, domain)]));
    for (let index = 0; index < 1_000; index += 1) streams.mapFamily();
    for (const domain of domains.filter((entry) => entry !== "mapFamily")) {
      expect(streams[domain]()).toBe(createMapDomainRng(41, domain)());
    }

    const gameConfig = clone(await config());
    const { generateMap } = await load(generatorPath);
    const generate = (candidate: any, seed: number) => generateMap({
      config: candidate,
      mapGeneration: { mapGenVersion: 2, seed, poolId: "chapter1_maps" },
    });
    const chooseWithDomain = (seed: number, domain: typeof domains[number], ids: string[]) => {
      const rng = createMapDomainRng(seed, domain);
      return ids[Math.floor(rng() * ids.length)];
    };
    const expectedOpenSlots = (candidate: any, seed: number, templateId: string) => {
      const selectedPool = candidate.maps.mapPools.find((entry: any) => entry.id === "chapter1_maps");
      const selectedTemplate = selectedPool.pathTemplates.find((entry: any) => entry.id === templateId);
      const range = selectedTemplate.openSlotCountRange ?? candidate.maps.randomization.openSlotCountRange;
      const rng = createMapDomainRng(seed, "slot");
      const count = range.min + Math.floor(rng() * (range.max - range.min + 1));
      const candidates = [...selectedTemplate.candidateSlots];
      const selected = [];
      for (let index = 0; index < count; index += 1) {
        const swapIndex = index + Math.floor(rng() * (candidates.length - index));
        [candidates[index], candidates[swapIndex]] = [candidates[swapIndex], candidates[index]];
        selected.push(candidates[index]);
      }
      return selected.map((slot: any) => ({
        slotTypeId: slot.slotTypeId,
        element: candidate.maps.randomization.elementPool[
          Math.floor(rng() * candidate.maps.randomization.elementPool.length)
        ],
        position: clone(slot.position),
      }));
    };
    const identityCases = [
      ["mapFamily", "mapFamilies", "mapFamilyIds", "mapFamilyId", "test-only-family"],
      ["obstacleLayout", "obstacleLayouts", "obstacleLayoutIds", "obstacleLayoutId", "test-only-obstacle"],
      ["transform", "transforms", "transformIds", "transformId", "test-only-transform"],
      ["leyline", "leylineRules", "leylineIds", "leylineId", "test-only-leyline"],
      ["specialLayer", "specialLayerRules", "specialLayerRuleIds", "specialLayerRuleId", "test-only-special"],
    ] as const;
    for (const [domain, registryKey, candidateKey, outputKey, testId] of identityCases) {
      const perturbedConfig = clone(gameConfig);
      const entry = clone(perturbedConfig.maps[registryKey][0]);
      entry.id = testId;
      perturbedConfig.maps[registryKey].push(entry);
      perturbedConfig.maps.generation.v2[candidateKey] = [
        gameConfig.maps.generation.v2[candidateKey][0], testId,
      ];
      let targetChanged = false;
      for (let seed = 1; seed <= 64; seed += 1) {
        const baselineMap = generate(gameConfig, seed);
        const perturbedMap = generate(perturbedConfig, seed);
        expect(perturbedMap.generation[outputKey]).toBe(chooseWithDomain(
          seed,
          domain,
          perturbedConfig.maps.generation.v2[candidateKey],
        ));
        if (perturbedMap.generation[outputKey] !== baselineMap.generation[outputKey]) targetChanged = true;
        const baselineOther = { ...baselineMap.generation };
        const perturbedOther = { ...perturbedMap.generation };
        delete baselineOther[outputKey];
        delete perturbedOther[outputKey];
        expect(perturbedOther).toEqual(baselineOther);
        const { generation: _baselineGeneration, ...baselineProjection } = baselineMap;
        const { generation: _perturbedGeneration, ...perturbedProjection } = perturbedMap;
        expect(perturbedProjection).toEqual(baselineProjection);
      }
      expect(targetChanged).toBe(true);
    }

    const topologyConfig = clone(gameConfig);
    const pool = topologyConfig.maps.mapPools.find((entry: any) => entry.id === "chapter1_maps");
    const topology = clone(pool.pathTemplates[0]);
    topology.id = "test-only-topology";
    pool.pathTemplates.push(topology);
    for (let seed = 1; seed <= 64; seed += 1) {
      const perturbedMap = generate(topologyConfig, seed);
      const topologyIds = pool.pathTemplates.map((entry: any) => entry.id);
      const expectedTopologyId = chooseWithDomain(seed, "pathTopology", topologyIds);
      expect(perturbedMap.generation.pathTopologyId).toBe(expectedTopologyId);
      expect(perturbedMap.templateId).toBe(expectedTopologyId);
      expect(perturbedMap.openSlots).toEqual(expectedOpenSlots(topologyConfig, seed, expectedTopologyId));

      const controlConfig = clone(topologyConfig);
      const controlPool = controlConfig.maps.mapPools.find((entry: any) => entry.id === "chapter1_maps");
      const selectedIndex = topologyIds.indexOf(expectedTopologyId);
      controlPool.pathTemplates[selectedIndex].id = `control-only-topology-${seed}`;
      const controlMap = generate(controlConfig, seed);
      const { templateId: _perturbedTemplate, generation: perturbedGeneration, ...perturbedProjection } = perturbedMap;
      const { templateId: _controlTemplate, generation: controlGeneration, ...controlProjection } = controlMap;
      const { pathTopologyId: _perturbedTopology, ...perturbedOther } = perturbedGeneration;
      const { pathTopologyId: _controlTopology, ...controlOther } = controlGeneration;
      expect(controlProjection).toEqual(perturbedProjection);
      expect(controlOther).toEqual(perturbedOther);
    }

    const slotConfig = clone(gameConfig);
    slotConfig.maps.randomization.elementPool.reverse();
    let slotChanged = false;
    for (let seed = 1; seed <= 64; seed += 1) {
      const baselineMap = generate(gameConfig, seed);
      const perturbedMap = generate(slotConfig, seed);
      expect(perturbedMap.openSlots).toEqual(expectedOpenSlots(
        slotConfig,
        seed,
        perturbedMap.generation.pathTopologyId,
      ));
      if (JSON.stringify(perturbedMap.openSlots) !== JSON.stringify(baselineMap.openSlots)) slotChanged = true;
      expect(perturbedMap.generation).toEqual(baselineMap.generation);
      const { openSlots: _baselineSlots, generation: _baselineGeneration, ...baselineOther } = baselineMap;
      const { openSlots: _perturbedSlots, generation: _perturbedGeneration, ...perturbedOther } = perturbedMap;
      expect(perturbedOther).toEqual(baselineOther);
    }
    expect(slotChanged).toBe(true);

    const generator = readFileSync(generatorPath, "utf8");
    const sourceFile = ts.createSourceFile(generatorPath, generator, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const functions = sourceFile.statements.filter(ts.isFunctionDeclaration);
    const v2Function = functions.find((node) => node.name?.text === "generateMapV2");
    const publicFunction = functions.find((node) => node.name?.text === "generateMap");
    expect(v2Function?.body).toBeDefined();
    expect(publicFunction?.body).toBeDefined();
    if (v2Function?.body === undefined || publicFunction?.body === undefined) throw new Error("generateMap/generateMapV2 missing");
    const v2Calls: ts.CallExpression[] = [];
    const v2Returns: ts.ReturnStatement[] = [];
    const collectV2 = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) v2Calls.push(node);
      if (ts.isReturnStatement(node)) v2Returns.push(node);
      ts.forEachChild(node, collectV2);
    };
    collectV2(v2Function.body);
    const topLevelVariables = new Map<string, ts.VariableDeclaration>();
    const topLevelConstNames = new Set<string>();
    for (const statement of v2Function.body.statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) continue;
        topLevelVariables.set(declaration.name.text, declaration);
        if ((statement.declarationList.flags & ts.NodeFlags.Const) !== 0) {
          topLevelConstNames.add(declaration.name.text);
        }
      }
    }
    const bindingNames = {
      mapFamily: "mapFamilyRng",
      pathTopology: "pathTopologyRng",
      obstacleLayout: "obstacleLayoutRng",
      transform: "transformRng",
      slot: "slotRng",
      leyline: "leylineRng",
      specialLayer: "specialLayerRng",
    } as const;
    for (const domain of domains) {
      const binding = bindingNames[domain];
      const declaration = topLevelVariables.get(binding);
      expect(declaration).toBeDefined();
      const initializer = declaration?.initializer;
      expect(initializer !== undefined && ts.isCallExpression(initializer)).toBe(true);
      if (initializer === undefined || !ts.isCallExpression(initializer)) throw new Error(`${binding} initializer missing`);
      expect(ts.isIdentifier(initializer.expression) ? initializer.expression.text : "").toBe("createMapDomainRng");
      expect(initializer.arguments.length).toBe(2);
      expect(ts.isStringLiteral(initializer.arguments[1]) ? initializer.arguments[1].text : "").toBe(domain);
    }
    const requireTopLevelCall = (name: string, callee: string, rngBinding: string) => {
      const initializer = topLevelVariables.get(name)?.initializer;
      expect(initializer !== undefined && ts.isCallExpression(initializer)).toBe(true);
      if (initializer === undefined || !ts.isCallExpression(initializer)) throw new Error(`${name} live initializer missing`);
      expect(ts.isIdentifier(initializer.expression) ? initializer.expression.text : "").toBe(callee);
      expect(initializer.arguments.some((argument) => ts.isIdentifier(argument) && argument.text === rngBinding)).toBe(true);
      return initializer;
    };
    requireTopLevelCall("mapFamilyId", "choose", bindingNames.mapFamily);
    const templateCall = requireTopLevelCall("template", "choose", bindingNames.pathTopology);
    expect(templateCall.arguments[0]?.getText(sourceFile).replace(/\s/g, "")).toBe("pool.pathTemplates");
    requireTopLevelCall("obstacleLayoutId", "choose", bindingNames.obstacleLayout);
    requireTopLevelCall("transformId", "choose", bindingNames.transform);
    requireTopLevelCall("openSlotCount", "chooseOpenSlotCount", bindingNames.slot);
    requireTopLevelCall("selectedSlots", "selectOpenSlots", bindingNames.slot);
    requireTopLevelCall("openSlots", "assignElements", bindingNames.slot);
    requireTopLevelCall("leylineId", "choose", bindingNames.leyline);
    requireTopLevelCall("specialLayerRuleId", "choose", bindingNames.specialLayer);
    expect(v2Calls.some((call) => ts.isIdentifier(call.expression) && call.expression.text === "createRng")).toBe(false);

    const selectionNames = [
      "mapFamilyId", "template", "obstacleLayoutId", "transformId", "openSlotCount",
      "selectedSlots", "openSlots", "leylineId", "specialLayerRuleId",
    ];
    const protectedBindings = new Set([...Object.values(bindingNames), ...selectionNames]);
    for (const name of protectedBindings) expect(topLevelConstNames.has(name)).toBe(true);
    let protectedMutation = false;
    const inspectMutation = (node: ts.Node): void => {
      if (ts.isBinaryExpression(node) && ts.isIdentifier(node.left) && protectedBindings.has(node.left.text) &&
          node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
          node.operatorToken.kind <= ts.SyntaxKind.LastAssignment) protectedMutation = true;
      if ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
          (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken) &&
          ts.isIdentifier(node.operand) && protectedBindings.has(node.operand.text)) protectedMutation = true;
      ts.forEachChild(node, inspectMutation);
    };
    inspectMutation(v2Function.body);
    expect(protectedMutation).toBe(false);

    const lastStatement = v2Function.body.statements[v2Function.body.statements.length - 1];
    expect(lastStatement !== undefined && ts.isReturnStatement(lastStatement) &&
      lastStatement.expression !== undefined && ts.isObjectLiteralExpression(lastStatement.expression)).toBe(true);
    if (lastStatement === undefined || !ts.isReturnStatement(lastStatement) || lastStatement.expression === undefined ||
        !ts.isObjectLiteralExpression(lastStatement.expression)) throw new Error("generateMapV2 final return must be object literal");
    expect(v2Returns).toHaveLength(1);
    expect(v2Returns[0]).toBe(lastStatement);
    const property = (object: ts.ObjectLiteralExpression, name: string): ts.ObjectLiteralElementLike | undefined =>
      object.properties.find((entry) => {
        if (ts.isShorthandPropertyAssignment(entry)) return entry.name.text === name;
        if (!ts.isPropertyAssignment(entry)) return false;
        return (ts.isIdentifier(entry.name) || ts.isStringLiteral(entry.name)) && entry.name.text === name;
      });
    const propertyValueText = (object: ts.ObjectLiteralExpression, name: string): string => {
      const entry = property(object, name);
      if (entry !== undefined && ts.isShorthandPropertyAssignment(entry)) return entry.name.text;
      if (entry !== undefined && ts.isPropertyAssignment(entry)) return entry.initializer.getText(sourceFile).replace(/\s/g, "");
      return "";
    };
    const resultObject = lastStatement.expression;
    expect(resultObject.properties.map((entry) => entry.name?.getText(sourceFile).replace(/["']/g, "")).sort()).toEqual(
      ["poolId", "templateId", "archetype", "routes", "openSlots", "generation"].sort(),
    );
    expect(propertyValueText(resultObject, "poolId")).toBe("pool.id");
    expect(propertyValueText(resultObject, "templateId")).toBe("template.id");
    expect(propertyValueText(resultObject, "archetype")).toBe("template.archetype");
    expect(propertyValueText(resultObject, "routes")).toBe("copyRoutes(template.routes)");
    expect(propertyValueText(resultObject, "openSlots")).toBe("openSlots");
    const generationEntry = property(resultObject, "generation");
    expect(generationEntry !== undefined && ts.isPropertyAssignment(generationEntry) &&
      ts.isObjectLiteralExpression(generationEntry.initializer)).toBe(true);
    if (generationEntry === undefined || !ts.isPropertyAssignment(generationEntry) ||
        !ts.isObjectLiteralExpression(generationEntry.initializer)) throw new Error("generation return binding missing");
    const generationObject = generationEntry.initializer;
    expect(generationObject.properties.map((entry) => entry.name?.getText(sourceFile).replace(/["']/g, "")).sort()).toEqual(
      ["mapGenVersion", "mapFamilyId", "pathTopologyId", "obstacleLayoutId", "transformId", "leylineId", "specialLayerRuleId"].sort(),
    );
    expect(propertyValueText(generationObject, "mapGenVersion")).toBe("2");
    expect(propertyValueText(generationObject, "mapFamilyId")).toBe("mapFamilyId");
    expect(propertyValueText(generationObject, "pathTopologyId")).toBe("template.id");
    expect(propertyValueText(generationObject, "obstacleLayoutId")).toBe("obstacleLayoutId");
    expect(propertyValueText(generationObject, "transformId")).toBe("transformId");
    expect(propertyValueText(generationObject, "leylineId")).toBe("leylineId");
    expect(propertyValueText(generationObject, "specialLayerRuleId")).toBe("specialLayerRuleId");

    const unwrapParentheses = (expression: ts.Expression): ts.Expression => {
      let current = expression;
      while (ts.isParenthesizedExpression(current)) current = current.expression;
      return current;
    };
    const isLiteralTwo = (expression: ts.Expression): boolean => {
      const current = unwrapParentheses(expression);
      return ts.isNumericLiteral(current) && current.text === "2";
    };
    const isExactV2Condition = (expression: ts.Expression): boolean => {
      const current = unwrapParentheses(expression);
      return ts.isBinaryExpression(current) && current.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken &&
        current.left.getText(sourceFile).replace(/\s/g, "") === "opts.mapGeneration?.mapGenVersion" &&
        isLiteralTwo(current.right);
    };
    expect(publicFunction.parameters).toHaveLength(1);
    expect(ts.isIdentifier(publicFunction.parameters[0]?.name) ? publicFunction.parameters[0].name.text : "").toBe("opts");
    const v2Branches = publicFunction.body.statements.filter(ts.isIfStatement)
      .filter((statement) => isExactV2Condition(statement.expression));
    expect(v2Branches).toHaveLength(1);
    const v2Branch = v2Branches[0];
    const branchIndex = v2Branch === undefined ? -1 : publicFunction.body.statements.indexOf(v2Branch);
    const containsReturn = (node: ts.Node): boolean => {
      if (ts.isReturnStatement(node)) return true;
      let found = false;
      ts.forEachChild(node, (child) => { if (!found && containsReturn(child)) found = true; });
      return found;
    };
    expect(branchIndex).toBe(0);
    expect(publicFunction.body.statements.slice(0, branchIndex).some(containsReturn)).toBe(false);
    expect(v2Branch?.elseStatement).toBeUndefined();
    const branchStatements = v2Branch === undefined ? [] : ts.isBlock(v2Branch.thenStatement)
      ? [...v2Branch.thenStatement.statements]
      : [v2Branch.thenStatement];
    expect(branchStatements).toHaveLength(1);
    const branchReturn = branchStatements[0];
    expect(branchReturn !== undefined && ts.isReturnStatement(branchReturn) &&
      branchReturn.expression !== undefined && ts.isCallExpression(branchReturn.expression) &&
      ts.isIdentifier(branchReturn.expression.expression) && branchReturn.expression.expression.text === "generateMapV2").toBe(true);
  });
});

describe("MAP-RUNTIME-FOUNDATION-01 · schema, IDs and map constitution", () => {
  it("maps generation registry 只有一个当前族、一级阻隔、identity/none/none 与唯一 tombstone", async () => {
    const maps = (await config()).maps;
    expect(maps.generation.currentMapGenVersion).toBe(2);
    expect(maps.generation.supportedMapGenVersions).toEqual([1, 2]);
    expect(maps.generation.rngDomains).toEqual(domains);
    expect(maps.generation.retiredIds).toEqual([]);
    expect(maps.generation.v2).toEqual({
      poolId: "chapter1_maps",
      mapFamilyIds: ["cloud-mountain-talisman-realm"],
      obstacleLayoutIds: ["level-1-visual"],
      transformIds: ["identity"],
      leylineIds: ["none"],
      specialLayerRuleIds: ["none"],
    });
    expect(maps.mapFamilies.map((entry: any) => entry.id)).toEqual(["cloud-mountain-talisman-realm"]);
    expect(maps.obstacleLayouts).toEqual([
      expect.objectContaining({ id: "level-1-visual", level: 1, gameplayEffect: false }),
    ]);
    expect(maps.transforms.map((entry: any) => entry.id)).toEqual(["identity"]);
    expect(maps.leylineRules.map((entry: any) => entry.id)).toEqual(["none"]);
    expect(maps.specialLayerRules.map((entry: any) => entry.id)).toEqual(["none"]);
    const legacyProjection = {
      randomization: maps.randomization,
      canvas: maps.canvas,
      candidateSlotTypes: maps.candidateSlotTypes,
      mapPools: maps.mapPools,
    };
    expect(createHash("sha256").update(JSON.stringify(canonicalize(legacyProjection))).digest("hex"))
      .toBe(legacyConfigProjectionCanonicalSha256);
  });

  it("schema 对不支持版本与缺失 generation 字段失败快而响", async () => {
    const base = clone(await config());
    const { createGameConfig } = await load(configServicePath);
    const unknown = clone(base);
    unknown.maps.generation.currentMapGenVersion = 3;
    expect(() => createGameConfig(unknown)).toThrow();
    const missing = clone(base);
    delete missing.maps.generation.rngDomains;
    expect(() => createGameConfig(missing)).toThrow();
    const extra = clone(base);
    extra.maps.generation.unknownField = true;
    expect(() => createGameConfig(extra)).toThrow();
    for (const key of [
      "mapFamilyIds", "obstacleLayoutIds", "transformIds", "leylineIds", "specialLayerRuleIds",
    ]) {
      const empty = clone(base);
      empty.maps.generation.v2[key] = [];
      expect(() => createGameConfig(empty)).toThrow();
    }
    const { generateMap } = await load(generatorPath);
    expect(() => generateMap({
      config: base,
      mapGeneration: { mapGenVersion: 3, seed: 1, poolId: "chapter1_maps" },
    })).toThrow();
  });

  it("重复 active ID、active/retired 冲突与 retired 引用全部失败", async () => {
    const base = clone(await config());
    const { createGameConfig } = await load(configServicePath);
    const duplicateMutators = [
      (candidate: any) => {
        const duplicatePool = clone(candidate.maps.mapPools[0]);
        duplicatePool.pathTemplates.forEach((entry: any) => { entry.id = `map-pool-only-${entry.id}`; });
        candidate.maps.mapPools.push(duplicatePool);
      },
      (candidate: any) => candidate.maps.mapPools[0].pathTemplates.push(
        clone(candidate.maps.mapPools[0].pathTemplates[0]),
      ),
      (candidate: any) => {
        const secondPool = clone(candidate.maps.mapPools[0]);
        secondPool.id = "test-only-second-pool";
        candidate.maps.mapPools.push(secondPool);
      },
      (candidate: any) => candidate.maps.candidateSlotTypes.push(clone(candidate.maps.candidateSlotTypes[0])),
      (candidate: any) => candidate.maps.mapFamilies.push(clone(candidate.maps.mapFamilies[0])),
      (candidate: any) => candidate.maps.obstacleLayouts.push(clone(candidate.maps.obstacleLayouts[0])),
      (candidate: any) => candidate.maps.transforms.push(clone(candidate.maps.transforms[0])),
      (candidate: any) => candidate.maps.leylineRules.push(clone(candidate.maps.leylineRules[0])),
      (candidate: any) => candidate.maps.specialLayerRules.push(clone(candidate.maps.specialLayerRules[0])),
    ];
    for (const mutate of duplicateMutators) {
      const duplicate = clone(base);
      mutate(duplicate);
      expect(() => createGameConfig(duplicate)).toThrow();
    }
    for (const [kind, id] of [
      ["mapPool", "chapter1_maps"],
      ["pathTopology", "straight_pressure"],
      ["slotType", "choke_lock"],
      ["mapFamily", "cloud-mountain-talisman-realm"],
      ["obstacleLayout", "level-1-visual"],
      ["transform", "identity"],
      ["leyline", "none"],
      ["specialLayer", "none"],
    ]) {
      const conflict = clone(base);
      conflict.maps.generation.retiredIds.push({ kind, id });
      expect(() => createGameConfig(conflict)).toThrow();
    }
    const retiredReference = clone(base);
    retiredReference.maps.generation.retiredIds.push({ kind: "mapFamily", id: "retired-family" });
    retiredReference.maps.generation.v2.mapFamilyIds = ["retired-family"];
    expect(() => createGameConfig(retiredReference)).toThrow();
    const duplicateTombstone = clone(base);
    duplicateTombstone.maps.generation.retiredIds.push(
      { kind: "mapFamily", id: "retired-family" },
      { kind: "mapFamily", id: "retired-family" },
    );
    expect(() => createGameConfig(duplicateTombstone)).toThrow();
    const invalidKind = clone(base);
    invalidKind.maps.generation.retiredIds.push({ kind: "unknown", id: "retired-id" });
    expect(() => createGameConfig(invalidKind)).toThrow();
    const scoped = clone(base);
    scoped.maps.leylineRules[0].id = "dormant-leyline";
    scoped.maps.generation.v2.leylineIds = ["dormant-leyline"];
    scoped.maps.generation.retiredIds.push({ kind: "leyline", id: "none" });
    expect(() => createGameConfig(scoped)).not.toThrow();
  });

  it("未知 family/obstacle/transform/leyline/special 引用全部失败", async () => {
    const base = clone(await config());
    const { createGameConfig } = await load(configServicePath);
    for (const [key, value] of [
      ["mapFamilyIds", "unknown-family"],
      ["obstacleLayoutIds", "unknown-obstacle"],
      ["transformIds", "unknown-transform"],
      ["leylineIds", "unknown-leyline"],
      ["specialLayerRuleIds", "unknown-special"],
    ]) {
      const candidate = clone(base);
      candidate.maps.generation.v2[key] = [value];
      expect(() => createGameConfig(candidate)).toThrow();
    }
    const unknownPool = clone(base);
    unknownPool.maps.generation.v2.poolId = "unknown-pool";
    expect(() => createGameConfig(unknownPool)).toThrow();
  });

  it("普通图最多两路且双入口必须固定三格", async () => {
    const base = clone(await config());
    const { createGameConfig } = await load(configServicePath);
    const pool = base.maps.mapPools.find((entry: any) => entry.id === "chapter1_maps");
    expect(pool.pathTemplates.every((entry: any) => entry.routeCount <= 2)).toBe(true);
    const dual = pool.pathTemplates.find((entry: any) => entry.id === "dual_entry_merge");
    expect(dual.openSlotCountRange).toEqual({ min: 3, max: 3 });
    const threeRoutes = clone(base);
    threeRoutes.maps.mapPools[0].pathTemplates[0].routeCount = 3;
    threeRoutes.maps.mapPools[0].pathTemplates[0].routes.push(clone(threeRoutes.maps.mapPools[0].pathTemplates[0].routes[0]));
    expect(() => createGameConfig(threeRoutes)).toThrow();
    const wrongDual = clone(base);
    wrongDual.maps.mapPools[0].pathTemplates.find((entry: any) => entry.id === "dual_entry_merge").openSlotCountRange = { min: 2, max: 3 };
    expect(() => createGameConfig(wrongDual)).toThrow();
  });

  it("普通范围仍为2–3且运行 seed 扫描永不恢复六格", async () => {
    const gameConfig = await config();
    expect(gameConfig.maps.randomization.openSlotCountRange).toEqual({ min: 2, max: 3 });
    const { generateMap } = await load(generatorPath);
    for (let seed = 1; seed <= 128; seed += 1) {
      const v1 = generateMap({ config: gameConfig, seed });
      const v2 = generateMap({ config: gameConfig, mapGeneration: { mapGenVersion: 2, seed, poolId: "chapter1_maps" } });
      const { generation: _generation, ...v2Projection } = v2;
      expect(v2Projection).toEqual(v1);
      for (const map of [v1, v2]) {
        expect(map.openSlots.length).toBeGreaterThanOrEqual(2);
        expect(map.openSlots.length).toBeLessThanOrEqual(3);
      }
    }
  });

  it("R3补偿表保持2→1.25/3→1且A的八路径不触碰读取链", async () => {
    const gameConfig = await config();
    expect(gameConfig.infinite.lootCompensation.byOpenSlotCount).toEqual({ "2": 1.25, "3": 1 });
    const simulation = readFileSync(resolve(root, "src/game/battle/combat/CombatSimulation.ts"), "utf8");
    expect(simulation).toContain("lootCompensation.byOpenSlotCount");
  });
});

describe("MAP-RUNTIME-FOUNDATION-01 · real runtime wiring", () => {
  it("deriveMapGenerationSpec 返回 v2 且不改变旧 InfiniteBattleSpec 对象形状", async () => {
    const gameConfig = await config();
    const module = await load(infinitePath);
    const controller = new module.InfiniteRunController({
      config: gameConfig,
      baseSeed: 1,
      progress: module.createInitialInfiniteProgress(gameConfig),
      persist: () => undefined,
    });
    const battleSpec = controller.beginBattle();
    expect(Object.keys(battleSpec).sort()).toEqual([
      "battleId", "depth", "encounterPower", "mode", "playerPower", "seed",
    ]);
    expect(module.deriveMapGenerationSpec(gameConfig, battleSpec)).toEqual({
      mapGenVersion: 2,
      seed: 1,
      poolId: "chapter1_maps",
    });
  });

  it("assembleBattle 实际消费 v2 envelope 且战斗语义保持同一seed与几何", async () => {
    const gameConfig = await config();
    const { assembleBattle } = await load(assemblyPath);
    const mapGeneration = { mapGenVersion: 2, seed: 1, poolId: "chapter1_maps" };
    const assembly = assembleBattle({
      config: gameConfig,
      seed: 1,
      mapGeneration,
      requiredPower: gameConfig.infinite.depthWall.baseRequiredPower,
    });
    expectV2Identity(assembly.map, 1);
    expect(assembly.map.routes).toEqual(legacyFixtures[1].routes);
    expect(() => assembleBattle({
      config: gameConfig,
      seed: 2,
      mapGeneration,
      requiredPower: gameConfig.infinite.depthWall.baseRequiredPower,
    })).toThrow();
    const poolConflictConfig = clone(gameConfig);
    const alternatePool = clone(poolConflictConfig.maps.mapPools[0]);
    alternatePool.id = "test-valid-alternate-pool";
    alternatePool.pathTemplates.forEach((entry: any) => { entry.id = `test-valid-${entry.id}`; });
    poolConflictConfig.maps.mapPools.push(alternatePool);
    poolConflictConfig.maps.generation.v2.poolId = alternatePool.id;
    expect(() => assembleBattle({
      config: poolConflictConfig,
      seed: 1,
      poolId: "chapter1_maps",
      mapGeneration: { ...mapGeneration, poolId: alternatePool.id },
      requiredPower: gameConfig.infinite.depthWall.baseRequiredPower,
    })).toThrow();
  });

  it("production Runtime 保持 derive→assemble，renderer消费同一视觉规格而非硬编码", () => {
    const infinite = readFileSync(infinitePath, "utf8");
    const assembly = readFileSync(assemblyPath, "utf8");
    const runtime = readFileSync(runtimePath, "utf8");
    expect(infinite).toContain("deriveMapGenerationSpec");
    expect(assembly).toContain("mapGeneration");
    expect(runtime).toMatch(/mapGeneration\s*=\s*deriveMapGenerationSpec\s*\(\s*this\.config\s*,\s*spec\s*\)/);
    expect(runtime).toMatch(/assembleBattle\s*\([\s\S]*mapGeneration/);
    expect(runtime).toMatch(/poolId\s*:\s*mapGeneration\.poolId/);
    expect(runtime).not.toMatch(/mapFamilyId\s*:/);
    // CLOUD_BACKGROUND_SUCCESSOR_VISUAL_BEGIN
    const scenePath = resolve(root, "src/render/battleScene.ts");
    const inkPath = resolve(root, "src/render/inkBattlefield.ts");
    const sceneSource = ts.createSourceFile(
      scenePath, readFileSync(scenePath, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS,
    );
    const inkSource = ts.createSourceFile(
      inkPath, readFileSync(inkPath, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS,
    );
    const namedFunction = (source: ts.SourceFile, name: string): ts.FunctionDeclaration => {
      const matches = source.statements.filter(ts.isFunctionDeclaration)
        .filter((node) => node.name?.text === name);
      expect(matches).toHaveLength(1);
      const result = matches[0];
      if (result?.body === undefined) throw new Error(`${name} implementation missing`);
      return result;
    };
    const sceneFunction = namedFunction(sceneSource, "createBattleScene");
    const inkFunction = namedFunction(inkSource, "createInkBattlefield");
    const sceneBody = sceneFunction.body!;
    const inkBody = inkFunction.body!;
    const nameIs = (node: ts.Node | undefined, name: string): boolean =>
      node !== undefined && ts.isIdentifier(node) && node.text === name;
    const namedImport = sceneSource.statements.filter(ts.isImportDeclaration).filter((statement) => {
      if (!ts.isStringLiteral(statement.moduleSpecifier) ||
          statement.moduleSpecifier.text !== "./mapVisualSpec") return false;
      const bindings = statement.importClause?.namedBindings;
      return bindings !== undefined && ts.isNamedImports(bindings) && bindings.elements.some(
        (entry) => entry.name.text === "resolveMapVisualSpec" &&
          (entry.propertyName === undefined || entry.propertyName.text === "resolveMapVisualSpec"),
      );
    });
    expect(namedImport).toHaveLength(1);
    const topLevelDeclarations = sceneBody.statements.filter(ts.isVariableStatement).flatMap((statement) =>
      statement.declarationList.declarations.map((declaration) => ({ declaration, statement })),
    );
    const visualBindings = topLevelDeclarations.filter(({ declaration }) => nameIs(declaration.name, "visualSpec"));
    expect(visualBindings).toHaveLength(1);
    const visualBinding = visualBindings[0];
    if (visualBinding === undefined) throw new Error("live visualSpec binding missing");
    expect(visualBinding.statement.declarationList.flags & ts.NodeFlags.Const).not.toBe(0);
    const resolver = visualBinding.declaration.initializer;
    if (resolver === undefined || !ts.isCallExpression(resolver)) throw new Error("visualSpec must call resolver");
    expect(nameIs(resolver.expression, "resolveMapVisualSpec")).toBe(true);
    expect(resolver.arguments.map((argument) => argument.getText(sceneSource))).toEqual(["config", "map"]);
    const sceneBindings = topLevelDeclarations.filter(({ declaration }) =>
      declaration.initializer !== undefined && ts.isNewExpression(declaration.initializer) &&
      nameIs(declaration.initializer.expression, "Scene"),
    );
    expect(sceneBindings).toHaveLength(1);
    const sceneBinding = sceneBindings[0];
    if (sceneBinding === undefined) throw new Error("production Scene allocation missing");
    expect(nameIs(sceneBinding.declaration.name, "scene")).toBe(true);
    const resolverIndex = sceneBody.statements.indexOf(visualBinding.statement);
    const allocationIndex = sceneBody.statements.indexOf(sceneBinding.statement);
    expect(resolverIndex).toBeLessThan(allocationIndex);
    const allResolverCalls: ts.CallExpression[] = [];
    const collectResolverCalls = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && nameIs(node.expression, "resolveMapVisualSpec")) allResolverCalls.push(node);
      ts.forEachChild(node, collectResolverCalls);
    };
    collectResolverCalls(sceneBody);
    expect(allResolverCalls).toEqual([resolver]);
    const directCalls = sceneBody.statements.flatMap((statement) => {
      if (ts.isExpressionStatement(statement) && ts.isCallExpression(statement.expression)) {
        return [{ call: statement.expression, statement }];
      }
      if (!ts.isVariableStatement(statement)) return [];
      return statement.declarationList.declarations.flatMap((declaration) =>
        declaration.initializer !== undefined && ts.isCallExpression(declaration.initializer)
          ? [{ call: declaration.initializer, statement }]
          : [],
      );
    });
    const inkCalls = directCalls.filter(({ call }) => nameIs(call.expression, "createInkBattlefield"));
    expect(inkCalls).toHaveLength(1);
    const inkCall = inkCalls[0];
    if (inkCall === undefined) throw new Error("live createInkBattlefield call missing");
    expect(sceneBody.statements.indexOf(inkCall.statement)).toBeGreaterThan(allocationIndex);
    expect(inkCall.call.arguments).toHaveLength(2);
    expect(nameIs(inkCall.call.arguments[0], "scene")).toBe(true);
    const inkDeps = inkCall.call.arguments[1];
    if (inkDeps === undefined || !ts.isObjectLiteralExpression(inkDeps)) throw new Error("ink deps must be explicit");
    const objectValue = (object: ts.ObjectLiteralExpression, name: string): ts.Expression | undefined => {
      const entries = object.properties.filter((entry) =>
        (ts.isShorthandPropertyAssignment(entry) || ts.isPropertyAssignment(entry)) &&
        (ts.isIdentifier(entry.name) || ts.isStringLiteral(entry.name)) && entry.name.text === name,
      );
      expect(entries).toHaveLength(1);
      const entry = entries[0];
      if (entry !== undefined && ts.isShorthandPropertyAssignment(entry)) return entry.name;
      if (entry !== undefined && ts.isPropertyAssignment(entry)) return entry.initializer;
      return undefined;
    };
    for (const name of ["config", "map", "visualSpec"]) expect(nameIs(objectValue(inkDeps, name), name)).toBe(true);
    const hasBoundVisualSpec = inkBody.statements.filter(ts.isVariableStatement).some((statement) =>
      (statement.declarationList.flags & ts.NodeFlags.Const) !== 0 &&
      statement.declarationList.declarations.some((declaration) =>
        ts.isObjectBindingPattern(declaration.name) && nameIs(declaration.initializer, "deps") &&
        declaration.name.elements.some((entry) => nameIs(entry.name, "visualSpec") &&
          (entry.propertyName === undefined || nameIs(entry.propertyName, "visualSpec"))),
      ),
    );
    expect(hasBoundVisualSpec).toBe(true);
    const metadataAssignments = inkBody.statements.filter(ts.isExpressionStatement)
      .map((statement) => statement.expression)
      .filter((expression): expression is ts.BinaryExpression =>
        ts.isBinaryExpression(expression) && expression.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isPropertyAccessExpression(expression.left) &&
        nameIs(expression.left.expression, "paper") && expression.left.name.text === "metadata",
      );
    expect(metadataAssignments).toHaveLength(1);
    const metadata = metadataAssignments[0]?.right;
    if (metadata === undefined || !ts.isObjectLiteralExpression(metadata)) throw new Error("paper metadata missing");
    const familyValue = objectValue(metadata, "visualFamily");
    expect(familyValue !== undefined && ts.isPropertyAccessExpression(familyValue) &&
      nameIs(familyValue.expression, "visualSpec") && familyValue.name.text === "mapFamilyId").toBe(true);
    const forbiddenLiterals: string[] = [];
    const rejectHardcodedIdentity = (node: ts.Node): void => {
      if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
          ["cloud-mountain-talisman-realm", "level-1-visual"].includes(node.text)) forbiddenLiterals.push(node.text);
      ts.forEachChild(node, rejectHardcodedIdentity);
    };
    rejectHardcodedIdentity(sceneSource);
    rejectHardcodedIdentity(inkSource);
    expect(forbiddenLiterals).toEqual([]);
    // CLOUD_BACKGROUND_SUCCESSOR_VISUAL_END
  });
});
