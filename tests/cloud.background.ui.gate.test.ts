/** CLOUD-BACKGROUND-UI-01 supervisor draft: 12 behavior topics. No engineering authorization. */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const family = "cloud-mountain-talisman-realm";
const layout = "level-1-visual";
const layers = ["paper", "far", "mid", "near"];
async function load(path: string): Promise<any> { const specifier = resolve(root, path); return import(specifier); }
async function config(): Promise<any> { return (await load("src/config/index.ts")).loadGameConfig(); }
async function generated(c: any, seed = 1, version = 2): Promise<any> {
  const { generateMap } = await load("src/game/battle/map/MapGenerator.ts");
  return version === 1 ? generateMap({ config: c, seed }) : generateMap({ config: c, mapGeneration: { mapGenVersion: 2, seed, poolId: c.maps.generation.v2.poolId } });
}
async function sceneFor(c: any, map: any, action: (scene: any, engine: any) => any): Promise<void> {
  const BAB = await import("@babylonjs/core");
  const engine = new BAB.NullEngine({ renderWidth: 390, renderHeight: 844 });
  let scene: any;
  try { scene = (await load("src/render/battleScene.ts")).createBattleScene(engine, { config: c, map }); await action(scene, engine); }
  finally { scene?.dispose(); engine.dispose(); }
}
function background(c: any): any { const value = c.visual.scene.mapBackground; expect(value).toBeTruthy(); return value; }
function layerMesh(scene: any, key: string): any {
  const mesh = scene.getMeshByName(`cloud-background-${key}`);
  expect(mesh, `missing real layer ${key}`).toBeTruthy();
  expect(mesh.getTotalVertices()).toBeGreaterThan(0);
  return mesh;
}
function checkEndpoint(node: any, point: any, c: any): void {
  expect(node).toBeTruthy(); node.computeWorldMatrix(true);
  const position = node.getAbsolutePosition();
  expect(position.x).toBeCloseTo((point.x - c.maps.canvas.widthUnits / 2) * c.visual.scene.worldUnitsPerCanvasUnit, 5);
  expect(position.z).toBeCloseTo((c.maps.canvas.heightUnits / 2 - point.y) * c.visual.scene.worldUnitsPerCanvasUnit, 5);
  expect(node.getChildMeshes().reduce((n: number, mesh: any) => n + mesh.getTotalVertices(), 0) + (node.getTotalVertices?.() ?? 0)).toBeGreaterThan(0);
}

describe("CLOUD-BACKGROUND-UI-01 · data and actual scene behavior", () => {
  it("01 strict four-layer schema rejects missing, extra and invalid numeric fields", async () => {
    const c = await config(); const bg = background(c);
    expect(Object.keys(bg.profiles)).toEqual([family]);
    expect(Object.keys(bg.profiles[family].layers).sort()).toEqual([...layers].sort());
    const { createGameConfig } = await load("src/config/ConfigService.ts");
    const mutate = (fn: (value: any) => void) => { const copy = structuredClone(c); fn(background(copy)); expect(() => createGameConfig(copy)).toThrow(); };
    mutate((value) => { value.unknown = true; });
    mutate((value) => { delete value.profiles[family].layers.far; });
    mutate((value) => { value.profiles[family].layers.mid.unknown = 1; });
    for (const bad of [-.1, 1.1, NaN, Infinity, "0.2"]) mutate((value) => { value.profiles[family].layers.far.opacity = bad; });
    mutate((value) => { value.profiles[family].layers.near.sizeRatio.width = 0; });
    mutate((value) => { value.profiles[family].layers.mid.assetKey = value.profiles[family].layers.far.assetKey; });
    expect(Object.isFrozen(bg.profiles[family].layers.far)).toBe(true);
  });
  it("02 cross-table validation rejects missing and orphan family/layout/pool references", async () => {
    const c = await config(); background(c);
    const { createGameConfig } = await load("src/config/ConfigService.ts");
    for (const change of [
      (bg: any) => { delete bg.profiles[family]; },
      (bg: any) => { delete bg.obstacleLayouts[layout]; },
      (bg: any) => { bg.profiles.orphan = structuredClone(bg.profiles[family]); },
      (bg: any) => { bg.legacyVisualBindings.orphan = structuredClone(Object.values(bg.legacyVisualBindings)[0]); },
      (bg: any) => { delete bg.legacyVisualBindings[c.maps.generation.v2.poolId]; },
      (bg: any) => { bg.legacyVisualBindings[c.maps.generation.v2.poolId].mapFamilyId = "unknown"; },
    ]) { const copy = structuredClone(c); change(background(copy)); expect(() => createGameConfig(copy)).toThrow(); }
  });
  it("03 v2 resolves actual identity and selected records without changing map", async () => {
    const c = await config(); const bg = background(c); const map = await generated(c); const before = structuredClone(map);
    const { resolveMapVisualSpec } = await load("src/render/mapVisualSpec.ts");
    const result = resolveMapVisualSpec(c, map);
    expect(result.mapGenVersion).toBe(2); expect(result.mapFamilyId).toBe(map.generation.mapFamilyId);
    expect(result.obstacleLayoutId).toBe(map.generation.obstacleLayoutId);
    expect(result.profile).toEqual(bg.profiles[result.mapFamilyId]);
    expect(result.obstacleLayout).toEqual(bg.obstacleLayouts[result.obstacleLayoutId]);
    await sceneFor(c, map, (scene) => { expect(scene.getMeshByName("paper").metadata.visualFamily).toBe(result.mapFamilyId); layers.forEach((key) => layerMesh(scene, key)); });
    expect(map).toEqual(before);
  });
  it("04 v1 uses explicit pool binding and preserves legacy payload", async () => {
    const c = await config(); const bg = background(c); const map = await generated(c, 2, 1); const before = structuredClone(map);
    const { resolveMapVisualSpec } = await load("src/render/mapVisualSpec.ts");
    const result = resolveMapVisualSpec(c, map);
    expect(result.mapGenVersion).toBe(1); expect(result.mapFamilyId).toBe(bg.legacyVisualBindings[map.poolId].mapFamilyId);
    const missing = structuredClone(c); delete missing.visual.scene.mapBackground.legacyVisualBindings[map.poolId];
    expect(() => resolveMapVisualSpec(missing, map)).toThrow();
    await sceneFor(c, map, (scene) => expect(scene.getMeshByName("paper")).toBeTruthy());
    expect(map).toEqual(before); expect(Object.hasOwn(map, "generation")).toBe(false);
  });
  it("05 malformed v2 is rejected, never silently treated as v1", async () => {
    const c = await config(); background(c); const map = await generated(c);
    const { resolveMapVisualSpec } = await load("src/render/mapVisualSpec.ts");
    const envelopes = [null, {}, { ...map.generation, unknown: true }];
    for (const key of Object.keys(map.generation)) { const broken = { ...map.generation }; delete broken[key]; envelopes.push(broken); }
    for (const [key, value] of Object.entries({ mapGenVersion: 1, mapFamilyId: "unknown", obstacleLayoutId: "unknown", pathTopologyId: "wrong", transformId: "mirror", leylineId: "earth", specialLayerRuleId: "boss" })) envelopes.push({ ...map.generation, [key]: value });
    for (const generation of envelopes) expect(() => resolveMapVisualSpec(c, { ...map, generation })).toThrow();
  });
  it("06 invalid identity allocates no Scene, textures or resize observers", async () => {
    const c = await config(); background(c); const map = await generated(c);
    const BAB = await import("@babylonjs/core"); const engine = new BAB.NullEngine();
    const counts = () => [engine.scenes.length, engine.getLoadedTexturesCache().length, engine.onResizeObservable.observers.length];
    try {
      const { createBattleScene } = await load("src/render/battleScene.ts"); const before = counts();
      for (let i = 0; i < 5; i++) { expect(() => createBattleScene(engine, { config: c, map: { ...map, generation: { ...map.generation, mapFamilyId: "unknown" } } })).toThrow(); expect(counts()).toEqual(before); }
    } finally { engine.dispose(); }
  });
  it("07 entry gates and deduplicated goals use real endpoints for all fixed seeds", async () => {
    const c = await config(); background(c);
    for (const seed of [1, 2, 8]) {
      const map = await generated(c, seed);
      await sceneFor(c, map, (scene) => {
        expect(scene.transformNodes.filter((n: any) => /^map-entry-\d+$/.test(n.name))).toHaveLength(map.routes.length);
        map.routes.forEach((route: any[], i: number) => {
          const node = scene.getTransformNodeByName(`map-entry-${i}`); checkEndpoint(node, route[0], c);
          const dx = route[1].x - route[0].x; const dz = -(route[1].y - route[0].y);
          expect(node.rotation.y).toBeCloseTo(Math.atan2(dx, dz), 5);
        });
        expect(scene.transformNodes.filter((n: any) => /^map-goal-\d+$/.test(n.name))).toHaveLength(1);
        checkEndpoint(scene.getTransformNodeByName("map-goal-0"), map.routes[0].at(-1), c);
      });
    }
  });
  it("08 changing selected visual parameters changes real materials and transforms", async () => {
    const c = structuredClone(await config()); background(c); const map = await generated(c);
    let before: any;
    await sceneFor(c, map, (scene) => { const mesh = layerMesh(scene, "far"); before = { alpha: mesh.material.alpha, matrix: mesh.computeWorldMatrix(true).asArray().slice() }; });
    const layer = c.visual.scene.mapBackground.profiles[family].layers.far;
    layer.opacity = .37; layer.centerRatio.x += .07; layer.sizeRatio.width *= .85;
    await sceneFor(c, map, (scene) => { const mesh = layerMesh(scene, "far"); expect(mesh.material.alpha).toBeCloseTo(.37, 6); expect(mesh.computeWorldMatrix(true).asArray()).not.toEqual(before.matrix); });
  });
  it("09 endpoint perturbation moves real gates without template/seed branches", async () => {
    const c = await config(); background(c); const map = structuredClone(await generated(c, 2));
    map.routes[0][0] = { x: 135, y: 315 }; map.routes[1][0] = { x: 170, y: 660 };
    for (const route of map.routes) route[route.length - 1] = { x: 830, y: 550 };
    await sceneFor(c, map, (scene) => { map.routes.forEach((route: any[], i: number) => checkEndpoint(scene.getTransformNodeByName(`map-entry-${i}`), route[0], c)); checkEndpoint(scene.getTransformNodeByName("map-goal-0"), map.routes[0].at(-1), c); });
  });
  it("10 background meshes have real textures, cannot receive picking or affect gameplay", async () => {
    const c = await config(); background(c); const map = await generated(c); const before = structuredClone(map);
    await sceneFor(c, map, (scene) => {
      const urls = layers.map((key) => { const mesh = layerMesh(scene, key); expect(mesh.isPickable).toBe(false); expect(mesh.checkCollisions).toBe(false); const textures = mesh.material.getActiveTextures(); expect(textures.length).toBeGreaterThan(0); return textures[0].url; });
      expect(new Set(urls).size).toBe(4);
      const obstacles = scene.meshes.filter((mesh: any) => mesh.metadata?.visualObstacleLevel !== undefined || mesh.metadata?.obstacleLayoutId !== undefined);
      expect(obstacles.length).toBeGreaterThan(0); obstacles.forEach((mesh: any) => expect(mesh.metadata.gameplayEffect).toBe(false));
    }); expect(map).toEqual(before);
  });
  it("11 resize restores camera and layer geometry without accumulating observers", async () => {
    const c = await config(); background(c); const map = await generated(c);
    await sceneFor(c, map, (scene, engine) => {
      let width = 390; let height = 844;
      engine.getRenderWidth = () => width; engine.getRenderHeight = () => height;
      const apply = () => { scene.onBeforeRenderObservable.notifyObservers(scene); engine.onResizeObservable.notifyObservers(engine); return { radius: scene.activeCamera.radius, matrices: layers.map((key) => layerMesh(scene, key).computeWorldMatrix(true).asArray().slice()), observers: engine.onResizeObservable.observers.length }; };
      const before = apply(); width = 844; height = 390; apply(); width = 390; height = 844; expect(apply()).toEqual(before);
    });
  });
  it("12 repeated scenes dispose every owned node/material/texture and restore engine baseline", async () => {
    const c = await config(); background(c); const map = await generated(c); const BAB = await import("@babylonjs/core");
    const engine = new BAB.NullEngine({ renderWidth: 390, renderHeight: 844 });
    const { createBattleScene } = await load("src/render/battleScene.ts");
    const baseline = [engine.scenes.length, engine.getLoadedTexturesCache().length, engine.onResizeObservable.observers.length];
    try { for (let i = 0; i < 6; i++) { const scene = createBattleScene(engine, { config: c, map }); const nodes = [...scene.meshes, ...scene.transformNodes]; scene.dispose(); expect(nodes.every((node: any) => node.isDisposed())).toBe(true); expect([engine.scenes.length, engine.getLoadedTexturesCache().length, engine.onResizeObservable.observers.length]).toEqual(baseline); } }
    finally { engine.dispose(); }
  });
});
