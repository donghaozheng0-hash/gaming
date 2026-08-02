/**
 * T8-INF-02 锁定验收尺子 · 移动竖屏完整战场（微信目标预适配）
 * supervisor 所有，engineer 绝对只读。恰好 6 个用例，不得 skip/todo/only。
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const framingPath = resolve(root, "src/render/battlefieldFraming.ts");
const scenePath = resolve(root, "src/render/battleScene.ts");
const battleUiPath = resolve(root, "src/ui/BattleInteractionUI.ts");
const infiniteUiPath = resolve(root, "src/ui/InfiniteRunUI.ts");
const stylePath = resolve(root, "src/style.css");
const configPath = resolve(root, "src/config/index.ts");
const mapPath = resolve(root, "src/game/battle/map/MapGenerator.ts");
const battlefieldEdgeMarginPx = 8;
const fixedSeeds = [1, 2, 8] as const;

async function load(path: string): Promise<any> {
  return import(path);
}

async function fixture(width: number, height: number, seed = 8): Promise<any> {
  const BAB = await import("@babylonjs/core");
  const { loadGameConfig } = await load(configPath);
  const { generateMap } = await load(mapPath);
  const { createBattleScene } = await load(scenePath);
  const { calculateBattlefieldFraming } = await load(framingPath);
  const config = loadGameConfig();
  const map = generateMap({ config, seed });
  const engineOptions = {
    renderWidth: width,
    renderHeight: height,
    textureSize: 512,
    deterministicLockstep: false,
    lockstepMaxSteps: 4,
  };
  const engine = new BAB.NullEngine(engineOptions);
  const scene = createBattleScene(engine, { config, map });
  scene.render();
  return { BAB, calculateBattlefieldFraming, config, map, engine, engineOptions, scene, seed };
}

function projectionProof(f: any, margin = battlefieldEdgeMarginPx): any {
  const { BAB, engine, scene, map } = f;
  const camera = scene.activeCamera;
  expect(camera).toBeTruthy();
  const width = engine.getRenderWidth();
  const height = engine.getRenderHeight();
  const viewport = camera.viewport.toGlobal(width, height);
  expect(camera.alpha).toBeCloseTo(f.config.visual.scene.camera.alphaDeg * Math.PI / 180, 10);
  expect(camera.beta).toBeCloseTo(f.config.visual.scene.camera.betaDeg * Math.PI / 180, 10);
  expect(camera.fov).toBeCloseTo(0.8, 10);
  expect(camera.getTarget().equalsWithEpsilon(BAB.Vector3.Zero(), 1e-10)).toBe(true);
  expect(camera.radius).toBeGreaterThanOrEqual(f.config.visual.scene.camera.radiusWorldUnits);
  const project = (point: any) => BAB.Vector3.Project(
    point,
    BAB.Matrix.Identity(),
    scene.getTransformMatrix(),
    viewport,
  );
  const paper = scene.getMeshByName("paper");
  expect(paper).toBeTruthy();
  paper.computeWorldMatrix(true);
  const paperBounds = paper.getBoundingInfo().boundingBox;
  const expectedPaperWidth = (f.config.maps.canvas.widthUnits + f.config.visual.scene.paperMarginCanvasUnits * 2) *
    f.config.visual.scene.worldUnitsPerCanvasUnit;
  const expectedPaperHeight = (f.config.maps.canvas.heightUnits + f.config.visual.scene.paperMarginCanvasUnits * 2) *
    f.config.visual.scene.worldUnitsPerCanvasUnit;
  expect(paperBounds.maximumWorld.x - paperBounds.minimumWorld.x).toBeCloseTo(expectedPaperWidth, 10);
  expect(paperBounds.maximumWorld.z - paperBounds.minimumWorld.z).toBeCloseTo(expectedPaperHeight, 10);
  const expectedFraming = f.calculateBattlefieldFraming({
    baseRadiusWorldUnits: f.config.visual.scene.camera.radiusWorldUnits,
    paperWidthWorldUnits: expectedPaperWidth,
    paperHeightWorldUnits: expectedPaperHeight,
    cameraAlphaRadians: f.config.visual.scene.camera.alphaDeg * Math.PI / 180,
    cameraBetaRadians: f.config.visual.scene.camera.betaDeg * Math.PI / 180,
    verticalFovRadians: camera.fov,
    renderWidthPx: width,
    renderHeightPx: height,
  });
  expect(camera.radius).toBeCloseTo(expectedFraming.radiusWorldUnits, 10);
  const expectedNames = [
    "paper",
    "core",
    "core-ink",
    ...map.routes.map((_: any, index: number) => `route-${index}`),
    ...map.openSlots.map((slot: any) => `slot-${slot.slotTypeId}`),
  ];
  for (const name of expectedNames) expect(scene.getMeshByName(name), name).toBeTruthy();
  const meshes = scene.meshes.filter((mesh: any) =>
    expectedNames.includes(mesh.name) ||
    mesh.name.startsWith("paper-border-") ||
    mesh.name.startsWith("slot-"),
  );
  expect(meshes.filter((mesh: any) => mesh.name.startsWith("paper-border-"))).toHaveLength(4);
  const meshProofs = meshes.map((mesh: any) => {
    mesh.computeWorldMatrix(true);
    return {
      name: mesh.name,
      renderable: mesh.isEnabled() && mesh.isVisible && mesh.visibility > 0 && mesh.getTotalVertices() > 0,
      points: mesh.getBoundingInfo().boundingBox.vectorsWorld.map(project),
    };
  });
  const paperPoints = meshProofs.find((mesh: any) => mesh.name === "paper")!.points;
  const paperRect = {
    left: Math.min(...paperPoints.map((point: any) => point.x)),
    right: Math.max(...paperPoints.map((point: any) => point.x)),
    top: Math.min(...paperPoints.map((point: any) => point.y)),
    bottom: Math.max(...paperPoints.map((point: any) => point.y)),
  };
  const points = meshProofs.flatMap((mesh: any) => mesh.points);
  const inside = (point: any) =>
    point.x >= margin && point.x <= width - margin &&
    point.y >= margin && point.y <= height - margin &&
    point.z >= 0 && point.z <= 1;
  return {
    width,
    height,
    radius: camera.radius,
    paperRect,
    paperWidthRatio: (paperRect.right - paperRect.left) / width,
    paperHeightRatio: (paperRect.bottom - paperRect.top) / height,
    meshes: meshProofs,
    complete: meshProofs.every((mesh: any) => mesh.renderable) && points.every(inside),
  };
}

describe("T8-INF-02 · framing 纯函数", () => {
  it("桌面以配置半径为下限，同输入确定性复现且不会过度缩远", async () => {
    const { calculateBattlefieldFraming } = await load(framingPath);
    const input = {
      baseRadiusWorldUnits: 17,
      paperWidthWorldUnits: 11.6,
      paperHeightWorldUnits: 11.6,
      cameraAlphaRadians: 55 * Math.PI / 180,
      cameraBetaRadians: 48 * Math.PI / 180,
      verticalFovRadians: 0.8,
      renderWidthPx: 1280,
      renderHeightPx: 720,
    };
    const first = calculateBattlefieldFraming(input);
    expect(calculateBattlefieldFraming(input)).toEqual(first);
    expect(first.radiusWorldUnits).toBeGreaterThanOrEqual(input.baseRadiusWorldUnits);
    expect(first.radiusWorldUnits).toBeLessThan(input.baseRadiusWorldUnits * 1.35);
    const sensitivity = { ...input, baseRadiusWorldUnits: 1 };
    const fitted = calculateBattlefieldFraming(sensitivity);
    expect(calculateBattlefieldFraming({ ...sensitivity, paperWidthWorldUnits: 30 }).radiusWorldUnits)
      .toBeGreaterThan(fitted.radiusWorldUnits);
    expect(calculateBattlefieldFraming({ ...sensitivity, verticalFovRadians: 0.4 }).radiusWorldUnits)
      .toBeGreaterThan(fitted.radiusWorldUnits);
  });

  it("竖屏扩大观察距离、旋转可恢复且非法尺寸失败快而响", async () => {
    const { calculateBattlefieldFraming } = await load(framingPath);
    const base = {
      baseRadiusWorldUnits: 17,
      paperWidthWorldUnits: 11.6,
      paperHeightWorldUnits: 11.6,
      cameraAlphaRadians: 55 * Math.PI / 180,
      cameraBetaRadians: 48 * Math.PI / 180,
      verticalFovRadians: 0.8,
    };
    const portrait = calculateBattlefieldFraming({ ...base, renderWidthPx: 390, renderHeightPx: 844 });
    const landscape = calculateBattlefieldFraming({ ...base, renderWidthPx: 844, renderHeightPx: 390 });
    expect(portrait.radiusWorldUnits).toBeGreaterThan(base.baseRadiusWorldUnits);
    expect(landscape.radiusWorldUnits).toBeGreaterThanOrEqual(base.baseRadiusWorldUnits);
    expect(portrait.radiusWorldUnits).toBeGreaterThan(landscape.radiusWorldUnits);
    expect(portrait.radiusWorldUnits).toBeLessThan(base.baseRadiusWorldUnits * 3);
    const invalidInputs = [
      { ...base, baseRadiusWorldUnits: 0, renderWidthPx: 390, renderHeightPx: 844 },
      { ...base, paperWidthWorldUnits: Number.POSITIVE_INFINITY, renderWidthPx: 390, renderHeightPx: 844 },
      { ...base, paperHeightWorldUnits: 0, renderWidthPx: 390, renderHeightPx: 844 },
      { ...base, cameraAlphaRadians: Number.NaN, renderWidthPx: 390, renderHeightPx: 844 },
      { ...base, cameraBetaRadians: 0, renderWidthPx: 390, renderHeightPx: 844 },
      { ...base, verticalFovRadians: 0, renderWidthPx: 390, renderHeightPx: 844 },
      { ...base, renderWidthPx: 0, renderHeightPx: 844 },
      { ...base, renderWidthPx: 390, renderHeightPx: Number.NaN },
    ];
    for (const input of invalidInputs) expect(() => calculateBattlefieldFraming(input)).toThrow();
  });
});

describe("T8-INF-02 · 真实场景投影", () => {
  it("390×844 三张地图完整且保持可读占用率", async () => {
    for (const seed of fixedSeeds) {
      const f = await fixture(390, 844, seed);
      const proof = projectionProof(f);
      expect(proof.complete, `seed ${seed}`).toBe(true);
      expect(proof.paperWidthRatio, `seed ${seed}`).toBeGreaterThanOrEqual(0.65);
      f.scene.dispose();
      f.engine.dispose();
    }
  });

  it("1280×720 桌面构图完整、可读且不低于配置基准", async () => {
    const f = await fixture(1280, 720);
    const proof = projectionProof(f);
    expect(proof.complete).toBe(true);
    expect(proof.radius).toBeGreaterThanOrEqual(f.config.visual.scene.camera.radiusWorldUnits);
    expect(proof.paperWidthRatio).toBeGreaterThanOrEqual(0.45);
    expect(proof.paperHeightRatio).toBeGreaterThanOrEqual(0.55);
    f.scene.dispose();
    f.engine.dispose();
  });

  it("同一 scene 横竖往返会重算并持续完整", async () => {
    const f = await fixture(1280, 720);
    const radii: number[] = [];
    for (const [width, height] of [[390, 844], [844, 390], [390, 844]]) {
      f.engineOptions.renderWidth = width;
      f.engineOptions.renderHeight = height;
      f.engine.onResizeObservable.notifyObservers(f.engine);
      f.scene.render();
      const proof = projectionProof(f);
      expect(proof.complete).toBe(true);
      radii.push(proof.radius);
    }
    expect(radii[0]).toBeGreaterThan(radii[1]);
    expect(radii[2]).toBeCloseTo(radii[0], 10);
    f.scene.dispose();
    f.engine.dispose();
  });
});

describe("T8-INF-02 · 微信目标平台边界", () => {
  it("五个可写文件无精确设备特判、平台 API 或禁用模式", () => {
    const paths = [scenePath, framingPath, battleUiPath, infiniteUiPath, stylePath];
    const combined = paths.map((path) => readFileSync(path, "utf8")).join("\n");
    const framing = [scenePath, framingPath].map((path) => readFileSync(path, "utf8")).join("\n");
    const sceneSource = readFileSync(scenePath, "utf8");
    expect(sceneSource).toMatch(/import\s*\{[^}]*\bcalculateBattlefieldFraming\b[^}]*\}\s*from\s*["']\.\/battlefieldFraming["']/s);
    expect(sceneSource).toMatch(/\bcalculateBattlefieldFraming\s*\(/);
    expect(sceneSource).not.toMatch(/\.attachControl\s*\(/);
    expect(combined).not.toMatch(/\b(?:390|844|1280|720)\b/);
    expect(combined).not.toMatch(/\b(?:navigator|userAgent|localStorage|sessionStorage)\b|\bwx\s*\./);
    expect(framing).not.toMatch(/\b(?:window|document)\b/);
    expect(combined).not.toMatch(/\bMath\.random\s*\(|\b(?:Date|performance)\.now\s*\(|\bas\s+any\b|@ts-ignore|\b(?:TODO|FIXME)\b/);
  });
});
