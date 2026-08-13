/**
 * BATTLE-VISUAL-MVP-01 锁定增量尺子（14 项）。本文件属于 supervisor，engineer 绝对只读。
 *
 * production 接口：
 * - elementGlyphs.ts 导出 ELEMENT_GLYPH_SHAPES 与 elementGlyphShape(element)。
 * - monsterInkView.ts 导出 MONSTER_INK_PROFILE_IDS 与
 *   createMonsterInkView(scene, config, CombatMonsterView)，返回 { root, update(view), dispose() }。
 * - inkBattlefield.ts 导出 createInkBattlefield(scene,{config,map}) 与
 *   updateGuardianCoreState(scene,currentHp,maxHp)。
 * - monster root metadata 至少包含 entityId/monsterId/element/visualProfileId/silhouette/
 *   anatomy{head,eyeCount,limbCount}/shielded/elementGlyphShape；未知 id/element 必须 throw。
 * - core metadata.coreState 为 healthy|damaged|critical，metadata.coreHpRatio 绑定 simulation snapshot；
 *   视觉阻隔 metadata.gameplayEffect=false。
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const configIndexPath = resolve(root, "src/config/index.ts");
const configServicePath = resolve(root, "src/config/ConfigService.ts");
const mapGeneratorPath = resolve(root, "src/game/battle/map/MapGenerator.ts");
const simulationPath = resolve(root, "src/game/battle/combat/CombatSimulation.ts");
const eventBusPath = resolve(root, "src/game/events/EventBus.ts");
const mappingPath = resolve(root, "src/render/mapping.ts");
const battleScenePath = resolve(root, "src/render/battleScene.ts");
const battlefieldPath = resolve(root, "src/render/inkBattlefield.ts");
const glyphPath = resolve(root, "src/render/elementGlyphs.ts");
const monsterPath = resolve(root, "src/render/monsterInkView.ts");
const monsterIds = [
  "normal_yaobing",
  "swarm_xiaoyao",
  "fast_yao",
  "armored_yao",
  "shield_yao",
  "split_yao",
  "elite_yaojiang",
  "chapter_boss",
] as const;
const elements = ["metal", "wood", "water", "fire", "earth"] as const;

async function load(path: string): Promise<any> {
  const specifier = path;
  return import(specifier);
}

async function config(): Promise<any> {
  const module = await load(configIndexPath);
  return module.loadGameConfig();
}

async function mapFor(gameConfig: any, seed: number): Promise<any> {
  const module = await load(mapGeneratorPath);
  return module.generateMap({ config: gameConfig, seed });
}

function view(monsterId: string, overrides: Record<string, unknown> = {}): any {
  return {
    entityId: 41,
    monsterId,
    element: "wood",
    hp: 90,
    maxHp: 100,
    shield: 0,
    maxShield: 0,
    routeIndex: 0,
    position: { x: 400, y: 600 },
    remainingDistanceUnits: 500,
    tags: [],
    ...overrides,
  };
}

async function nullScene(): Promise<{ BAB: any; engine: any; scene: any }> {
  const BAB = await import("@babylonjs/core");
  const engine = new BAB.NullEngine({ renderWidth: 390, renderHeight: 844 });
  const scene = new BAB.Scene(engine);
  return { BAB, engine, scene };
}

describe("BATTLE-VISUAL-MVP-01 · 配置与五行", () => {
  it("visual 配置含严格的战场 token 与恰好八个 production profile", async () => {
    const gameConfig = await config();
    const ink = gameConfig.visual.scene.inkBattlefield;
    const monsterInk = gameConfig.visual.scene.monsterInk;
    expect(ink).toBeTypeOf("object");
    expect(monsterInk).toBeTypeOf("object");
    expect(Object.keys(monsterInk.profiles).sort()).toEqual([...monsterIds].sort());
    const silhouettes = monsterIds.map((id) => monsterInk.profiles[id].silhouette);
    expect(new Set(silhouettes).size).toBe(monsterIds.length);
    for (const id of monsterIds) {
      const profile = monsterInk.profiles[id];
      expect(profile.scale).toBeGreaterThan(0);
      expect(profile.eyeCount).toBeGreaterThanOrEqual(1);
      expect(profile.limbCount).toBeGreaterThanOrEqual(2);
    }
  });

  it("ConfigService 对 profile 缺失、额外 ID 与未知 visual 字段全部失败快而响", async () => {
    const base = structuredClone(await config());
    const { createGameConfig } = await load(configServicePath);
    const missing = structuredClone(base);
    delete missing.visual.scene.monsterInk.profiles.normal_yaobing;
    expect(() => createGameConfig(missing)).toThrow();
    const extra = structuredClone(base);
    extra.visual.scene.monsterInk.profiles.rogue = structuredClone(
      base.visual.scene.monsterInk.profiles.normal_yaobing,
    );
    expect(() => createGameConfig(extra)).toThrow();
    const unknown = structuredClone(base);
    unknown.visual.scene.inkBattlefield.unknownSupervisorProbe = true;
    expect(() => createGameConfig(unknown)).toThrow();
    const monsterSetDrift = structuredClone(base);
    const rogueMonster = structuredClone(monsterSetDrift.monsters.monsters[0]);
    rogueMonster.id = "rogue_monster";
    monsterSetDrift.monsters.monsters.push(rogueMonster);
    expect(() => createGameConfig(monsterSetDrift)).toThrow();
  });

  it("金木水火土形状字典恰好五键且签名各不相同，未知元素抛错", async () => {
    const { ELEMENT_GLYPH_SHAPES, elementGlyphShape } = await load(glyphPath);
    expect(Object.keys(ELEMENT_GLYPH_SHAPES).sort()).toEqual([...elements].sort());
    const shapes = elements.map((element) => elementGlyphShape(element));
    expect(new Set(shapes).size).toBe(elements.length);
    expect(() => elementGlyphShape("thunder")).toThrow();
  });
});

describe("BATTLE-VISUAL-MVP-01 · 八怪 production factory", () => {
  it("同一 factory 在 NullEngine 穷尽八怪并保留头眼肢体 metadata 与唯一剪影", async () => {
    const gameConfig = await config();
    const { scene, engine } = await nullScene();
    const { MONSTER_INK_PROFILE_IDS, createMonsterInkView } = await load(monsterPath);
    expect([...MONSTER_INK_PROFILE_IDS].sort()).toEqual([...monsterIds].sort());
    const silhouettes: string[] = [];
    for (const [index, monsterId] of monsterIds.entries()) {
      const handle = createMonsterInkView(scene, gameConfig, view(monsterId, { entityId: index + 1 }));
      const metadata = handle.root.metadata;
      expect(handle.root.name).toBe(`monster-${index + 1}`);
      expect(metadata.visualProfileId).toBe(monsterId);
      expect(metadata.anatomy.head).toBe(true);
      expect(metadata.anatomy.eyeCount).toBeGreaterThanOrEqual(1);
      expect(metadata.anatomy.limbCount).toBeGreaterThanOrEqual(2);
      silhouettes.push(metadata.silhouette);
      handle.dispose();
    }
    expect(new Set(silhouettes).size).toBe(monsterIds.length);
    scene.dispose();
    engine.dispose();
  });

  it("同一怪物逐个切换五行时读取 view.element 并同步不同 glyph，不按 monsterId 固定", async () => {
    const gameConfig = await config();
    const { scene, engine } = await nullScene();
    const { createMonsterInkView } = await load(monsterPath);
    const handle = createMonsterInkView(scene, gameConfig, view("normal_yaobing"));
    const shapes: string[] = [];
    for (const element of elements) {
      handle.update(view("normal_yaobing", { element }));
      expect(handle.root.metadata.element).toBe(element);
      shapes.push(handle.root.metadata.elementGlyphShape);
    }
    expect(new Set(shapes).size).toBe(elements.length);
    handle.dispose();
    scene.dispose();
    engine.dispose();
  });

  it("护盾视觉严格由 shield 数值正/零切换而非 shield_yao ID", async () => {
    const gameConfig = await config();
    const { scene, engine } = await nullScene();
    const { createMonsterInkView } = await load(monsterPath);
    const ordinary = createMonsterInkView(scene, gameConfig, view("normal_yaobing", { shield: 30, maxShield: 30 }));
    expect(ordinary.root.metadata.shielded).toBe(true);
    ordinary.update(view("normal_yaobing", { shield: 0, maxShield: 30 }));
    expect(ordinary.root.metadata.shielded).toBe(false);
    const namedShield = createMonsterInkView(scene, gameConfig, view("shield_yao", { entityId: 42, shield: 0 }));
    expect(namedShield.root.metadata.shielded).toBe(false);
    ordinary.dispose();
    namedShield.dispose();
    scene.dispose();
    engine.dispose();
  });

  it("update 消费真实画布位置，root 的 X/Z 与 canvasToWorld 一致", async () => {
    const gameConfig = await config();
    const { scene, engine } = await nullScene();
    const { createMonsterInkView } = await load(monsterPath);
    const { canvasToWorld } = await load(mappingPath);
    const position = { x: 125, y: 875 };
    const handle = createMonsterInkView(scene, gameConfig, view("fast_yao", { position }));
    handle.update(view("fast_yao", { position }));
    const expected = canvasToWorld(position, {
      canvas: gameConfig.maps.canvas,
      worldUnitsPerCanvasUnit: gameConfig.visual.scene.worldUnitsPerCanvasUnit,
    });
    expect(handle.root.position.x).toBeCloseTo(expected.x, 5);
    expect(handle.root.position.z).toBeCloseTo(expected.z, 5);
    handle.dispose();
    scene.dispose();
    engine.dispose();
  });

  it("dispose 删除该实体全部节点，未知 monsterId/element 不允许 fallback", async () => {
    const gameConfig = await config();
    const { scene, engine } = await nullScene();
    const { createMonsterInkView } = await load(monsterPath);
    const warm = createMonsterInkView(scene, gameConfig, view("elite_yaojiang", { entityId: 40 }));
    warm.dispose();
    const before = scene.transformNodes.length + scene.meshes.length;
    const handle = createMonsterInkView(scene, gameConfig, view("elite_yaojiang"));
    const ownedNodes = [handle.root, ...handle.root.getDescendants()];
    expect(scene.getNodeByName("monster-41")).toBeTruthy();
    handle.dispose();
    expect(scene.getNodeByName("monster-41")).toBeNull();
    expect(ownedNodes.every((node: any) => node.isDisposed())).toBe(true);
    expect(scene.transformNodes.length + scene.meshes.length).toBe(before);
    expect(() => createMonsterInkView(scene, gameConfig, view("unknown_monster"))).toThrow();
    expect(() => createMonsterInkView(scene, gameConfig, view("normal_yaobing", { element: "thunder" }))).toThrow();
    scene.dispose();
    engine.dispose();
  });
});

describe("BATTLE-VISUAL-MVP-01 · 战场、阵眼与生命周期", () => {
  it("seed 1/2/8 仍精确对应折线/双入口/直进且 production scene 均含水墨环境", async () => {
    const gameConfig = await config();
    const expected = new Map([[1, "zigzag_path"], [2, "dual_entry_merge"], [8, "straight_pressure"]]);
    const BAB = await import("@babylonjs/core");
    const { createBattleScene } = await load(battleScenePath);
    for (const [seed, templateId] of expected) {
      const map = await mapFor(gameConfig, seed);
      expect(map.templateId).toBe(templateId);
      const engine = new BAB.NullEngine({ renderWidth: 390, renderHeight: 844 });
      const scene = createBattleScene(engine, { config: gameConfig, map });
      expect(scene.getNodeByName("paper")).toBeTruthy();
      expect(scene.getNodeByName("ink-mountain-layer-0")).toBeTruthy();
      expect(scene.getNodeByName("ink-mountain-layer-1")).toBeTruthy();
      expect(scene.getNodeByName("ink-mountain-layer-2")).toBeTruthy();
      scene.dispose();
      engine.dispose();
    }
  });

  it("所有 route-i 继续携带原始 points，一级视觉阻隔明确 gameplayEffect=false", async () => {
    const gameConfig = await config();
    const map = await mapFor(gameConfig, 2);
    const BAB = await import("@babylonjs/core");
    const engine = new BAB.NullEngine();
    const { createBattleScene } = await load(battleScenePath);
    const scene = createBattleScene(engine, { config: gameConfig, map });
    for (const [index, route] of map.routes.entries()) {
      expect(scene.getNodeByName(`route-${index}`)?.metadata?.points).toEqual(route);
    }
    const obstacles = scene.meshes.filter((mesh: any) => mesh.name.startsWith("ink-visual-obstacle-"));
    expect(obstacles.length).toBeGreaterThan(0);
    expect(obstacles.every((mesh: any) => mesh.metadata?.gameplayEffect === false)).toBe(true);
    scene.dispose();
    engine.dispose();
  });

  it("开放符位保留身份/元素并使用五种 shape 字典而非通用加号", async () => {
    const gameConfig = await config();
    const map = await mapFor(gameConfig, 8);
    const BAB = await import("@babylonjs/core");
    const engine = new BAB.NullEngine();
    const { createBattleScene } = await load(battleScenePath);
    const { elementGlyphShape } = await load(glyphPath);
    const scene = createBattleScene(engine, { config: gameConfig, map });
    for (const slot of map.openSlots) {
      const node = scene.getNodeByName(`slot-${slot.slotTypeId}`);
      expect(node?.metadata?.slotTypeId).toBe(slot.slotTypeId);
      expect(node?.metadata?.element).toBe(slot.element);
      expect(node?.metadata?.elementGlyphShape).toBe(elementGlyphShape(slot.element));
    }
    scene.dispose();
    engine.dispose();
  });

  it("真实 CombatSimulation 的 core.damaged 接入 production scene，阵眼三态均由 HP ratio 映射", async () => {
    const gameConfig = await config();
    const map = await mapFor(gameConfig, 1);
    const BAB = await import("@babylonjs/core");
    const engine = new BAB.NullEngine();
    const { createBattleScene } = await load(battleScenePath);
    const { updateGuardianCoreState } = await load(battlefieldPath);
    const { CombatSimulation } = await load(simulationPath);
    const { EventBus } = await load(eventBusPath);
    const bus = new EventBus();
    const coreDamageEvents: any[] = [];
    bus.on("core.damaged", (payload: any) => coreDamageEvents.push(structuredClone(payload)));
    const simulation = new CombatSimulation({
      config: gameConfig,
      map,
      bus,
      rng: () => 0,
      loadout: [],
      requiredPower: 2_000,
      waveTemplateId: "normal_7_wave",
    });
    simulation.spawnWave(1);
    const scene = createBattleScene(engine, { config: gameConfig, map, simulation, bus, loadout: [] });
    scene.render();
    for (let step = 0; step < 50_000 && coreDamageEvents.length === 0; step += 1) simulation.step();
    expect(coreDamageEvents.length).toBeGreaterThan(0);
    scene.render();
    const actual = simulation.snapshot();
    expect(actual.coreHp).toBeLessThan(actual.coreMaxHp);
    expect(scene.getNodeByName("core")?.metadata?.coreHpRatio).toBeCloseTo(actual.coreHp / actual.coreMaxHp, 5);
    expect(updateGuardianCoreState(scene, 100, 100)).toBe("healthy");
    expect(scene.getNodeByName("core")?.metadata?.coreState).toBe("healthy");
    expect(updateGuardianCoreState(scene, 50, 100)).toBe("damaged");
    expect(scene.getNodeByName("core-ink")?.metadata?.coreState).toBe("damaged");
    expect(updateGuardianCoreState(scene, 10, 100)).toBe("critical");
    expect(scene.getNodeByName("core")?.metadata?.coreState).toBe("critical");
    expect(() => updateGuardianCoreState(scene, 1, 0)).toThrow();
    scene.dispose();
    engine.dispose();
  });

  it("三拓扑反复创建/销毁后 scene 与 engine 都可释放且不跨 scene 复用已销毁节点", async () => {
    const gameConfig = await config();
    const BAB = await import("@babylonjs/core");
    const { createBattleScene } = await load(battleScenePath);
    for (const seed of [1, 2, 8, 1, 2, 8]) {
      const engine = new BAB.NullEngine();
      const scene = createBattleScene(engine, { config: gameConfig, map: await mapFor(gameConfig, seed) });
      expect(scene.isDisposed).toBe(false);
      expect(scene.getNodeByName("ink-mountain-layer-0")).toBeTruthy();
      scene.dispose();
      expect(scene.isDisposed).toBe(true);
      engine.dispose();
    }
  });

  it("production 接线真实使用新模块，新增渲染代码无 DOM/DynamicTexture/裸色或旧球怪 fallback", () => {
    const combatLayer = readFileSync(resolve(root, "src/render/combatLayer.ts"), "utf8");
    const battleScene = readFileSync(resolve(root, "src/render/battleScene.ts"), "utf8");
    expect(combatLayer).toContain("createMonsterInkView");
    expect(battleScene).toContain("createInkBattlefield");
    expect(combatLayer).not.toMatch(/CreateSphere\s*\(\s*[`'"]monster-/);
    for (const relative of [
      "src/render/elementGlyphs.ts",
      "src/render/inkBattlefield.ts",
      "src/render/inkGeometry.ts",
      "src/render/monsterInkView.ts",
    ]) {
      const source = readFileSync(resolve(root, relative), "utf8");
      expect(source).not.toMatch(/\b(?:window|document|DynamicTexture|CanvasTexture)\b/);
      expect(source).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\s*\(/i);
    }
  });
});
