import {
  CreateCylinder,
  CreateGround,
  CreateSphere,
  CreateTorus,
  Mesh,
  Scene,
  TransformNode,
  Vector3,
} from "../app/babylon";
import type { GameConfig } from "../config";
import type { GeneratedMap, Vec2 } from "../game/battle/map/MapGenerator";
import { createElementGlyph, elementGlyphShape } from "./elementGlyphs";
import { createBrushStroke, inkMaterial } from "./inkGeometry";
import { canvasToWorld } from "./mapping";

export type GuardianCoreState = "healthy" | "damaged" | "critical";

interface CoreRenderer {
  core: Mesh;
  coreInk: Mesh;
  ring: Mesh;
  center: Mesh;
  seal: Mesh;
  healthyMaterial: ReturnType<typeof inkMaterial>;
  warningMaterial: ReturnType<typeof inkMaterial>;
  criticalMaxRatio: number;
  damagedMaxRatio: number;
}

export interface InkBattlefieldHandle {
  paper: Mesh;
  core: TransformNode;
}

const coreRenderers = new WeakMap<Scene, CoreRenderer>();

export function createInkBattlefield(
  scene: Scene,
  deps: { config: GameConfig; map: GeneratedMap },
): InkBattlefieldHandle {
  const { config, map } = deps;
  const visual = config.visual.scene;
  const ink = visual.inkBattlefield;
  const units = visual.worldUnitsPerCanvasUnit;
  const routeRadius = visual.routeWidthCanvasUnits * units / 2;
  const paperMargin = visual.paperMarginCanvasUnits * 2;
  const paperWidth = (config.maps.canvas.widthUnits + paperMargin) * units;
  const paperHeight = (config.maps.canvas.heightUnits + paperMargin) * units;

  const paperMaterial = inkMaterial(scene, "ink-paper-material", { color: ink.colors.paper });
  const paper = CreateGround("paper", { width: paperWidth, height: paperHeight }, scene);
  paper.material = paperMaterial;
  paper.metadata = { visualFamily: "cloud-mountain-talisman-realm" };

  addPaperBorder(scene, config, paperWidth, paperHeight);
  addPaperFibers(scene, config, paperWidth, paperHeight);
  addMountainLayers(scene, config, paperWidth, paperHeight);
  addMistBands(scene, config, paperWidth, paperHeight);
  addVisualObstacles(scene, config, paperWidth, paperHeight);
  addRoutes(scene, config, map, routeRadius);
  const core = addCore(scene, config, map, routeRadius);
  addOpenSlots(scene, config, map, routeRadius);
  updateGuardianCoreState(scene, 1, 1);
  scene.onDisposeObservable.addOnce(() => coreRenderers.delete(scene));
  return { paper, core };
}

export function updateGuardianCoreState(
  scene: Scene,
  currentHp: number,
  maxHp: number,
): GuardianCoreState {
  if (!Number.isFinite(currentHp) || !Number.isFinite(maxHp) || maxHp <= 0) {
    throw new Error("guardian core requires finite HP and maxHp > 0");
  }
  const renderer = coreRenderers.get(scene);
  if (renderer === undefined || renderer.core.isDisposed()) {
    throw new Error("guardian core renderer is not attached to scene");
  }
  const ratio = Math.max(0, Math.min(1, currentHp / maxHp));
  const state: GuardianCoreState = ratio <= renderer.criticalMaxRatio
    ? "critical"
    : ratio <= renderer.damagedMaxRatio
      ? "damaged"
      : "healthy";
  renderer.ring.material = state === "critical" ? renderer.warningMaterial : renderer.healthyMaterial;
  renderer.center.material = state === "healthy" ? renderer.healthyMaterial : renderer.warningMaterial;
  renderer.seal.material = state === "critical" ? renderer.warningMaterial : renderer.healthyMaterial;
  renderer.center.scaling.setAll(state === "healthy" ? 1 : state === "damaged" ? 0.82 : 0.62);
  renderer.seal.scaling.setAll(state === "critical" ? 1.18 : 1);
  const metadata = { coreState: state, coreHpRatio: ratio };
  renderer.core.metadata = metadata;
  renderer.coreInk.metadata = metadata;
  renderer.ring.metadata = metadata;
  renderer.center.metadata = metadata;
  return state;
}

function addRoutes(
  scene: Scene,
  config: GameConfig,
  map: GeneratedMap,
  routeRadius: number,
): void {
  const colors = config.visual.scene.inkBattlefield.colors;
  const primary = inkMaterial(scene, "dry-route-ink-material", { color: colors.ink });
  const wash = inkMaterial(scene, "dry-route-wash-material", {
    color: colors.routeWash,
    alpha: config.visual.scene.inkBattlefield.routeWashOpacity,
  });
  map.routes.forEach((route, routeIndex) => {
    const points = route.map((point) => worldPoint(point, config, routeRadius));
    const routeMesh = createBrushStroke(scene, `route-${routeIndex}`, points, routeRadius, wash);
    routeMesh.metadata = { points: route };
    for (let index = 1; index < points.length; index += 1) {
      const from = points[index - 1];
      const to = points[index];
      const center = Vector3.Lerp(from, to, 0.5);
      const start = Vector3.Lerp(from, center, 0.82);
      const end = Vector3.Lerp(center, to, 0.78);
      const dry = createBrushStroke(
        scene,
        `route-${routeIndex}-dry-${index - 1}`,
        [start.add(new Vector3(routeRadius * 0.16, routeRadius * 0.18, 0)), end],
        routeRadius * config.visual.scene.inkBattlefield.routeDryBrushWidthRatio,
        primary,
      );
      dry.parent = routeMesh;
      const direction = to.subtract(from);
      const planarLength = Math.hypot(direction.x, direction.z);
      if (planarLength > 0) {
        const offset = new Vector3(-direction.z / planarLength, 0, direction.x / planarLength)
          .scale(routeRadius * 0.22);
        const feather = createBrushStroke(
          scene,
          `route-${routeIndex}-feather-${index - 1}`,
          [
            Vector3.Lerp(from, center, 0.16).add(offset),
            Vector3.Lerp(center, to, 0.12).add(offset.scale(-0.32)),
          ],
          routeRadius * config.visual.scene.inkBattlefield.routeDryBrushWidthRatio * 0.42,
          primary,
        );
        feather.parent = routeMesh;
      }
    }
  });
}

function addCore(scene: Scene, config: GameConfig, map: GeneratedMap, routeRadius: number): Mesh {
  const route = map.routes[0];
  const endpoint = route[route.length - 1];
  const radius = config.visual.scene.coreRadiusCanvasUnits * config.visual.scene.worldUnitsPerCanvasUnit;
  const position = worldPoint(endpoint, config, routeRadius + radius * 0.34);
  const colors = config.visual.scene.inkBattlefield.colors;
  const healthyMaterial = inkMaterial(scene, "guardian-core-ink-material", { color: colors.ink });
  const warningMaterial = inkMaterial(scene, "guardian-core-warning-material", { color: colors.warning });
  const core = CreateTorus(
    "core",
    { diameter: radius * 2.25, thickness: routeRadius * 0.72, tessellation: 48 },
    scene,
  );
  core.position.copyFrom(position);
  core.rotation.x = Math.PI / 2;
  core.material = healthyMaterial;
  const coreInk = CreateSphere("core-ink", { diameter: radius * 1.08, segments: 20 }, scene);
  coreInk.position.copyFrom(position);
  coreInk.position.y += routeRadius * 0.7;
  coreInk.material = healthyMaterial;
  const seal = CreateTorus(
    "core-seal",
    { diameter: radius * 1.46, thickness: routeRadius * 0.24, tessellation: 5 },
    scene,
  );
  seal.parent = coreInk;
  seal.position.y = routeRadius * 0.34;
  seal.rotation.x = Math.PI / 2;
  seal.rotation.y = Math.PI / 4;
  seal.material = healthyMaterial;
  const stateConfig = config.visual.scene.inkBattlefield;
  coreRenderers.set(scene, {
    core,
    coreInk,
    ring: core,
    center: coreInk,
    seal,
    healthyMaterial,
    warningMaterial,
    criticalMaxRatio: stateConfig.coreCriticalMaxRatio,
    damagedMaxRatio: stateConfig.coreDamagedMaxRatio,
  });
  return core;
}

function addOpenSlots(scene: Scene, config: GameConfig, map: GeneratedMap, routeRadius: number): void {
  const radius = config.visual.scene.slotRadiusCanvasUnits * config.visual.scene.worldUnitsPerCanvasUnit;
  const inkColor = config.visual.scene.inkBattlefield.colors.ink;
  const outline = inkMaterial(scene, "slot-ink-outline-material", { color: inkColor });
  for (const slot of map.openSlots) {
    const palette = config.visual.palette.elements[slot.element];
    if (palette === undefined) throw new Error(`visual.palette.elements missing "${slot.element}"`);
    const shape = elementGlyphShape(slot.element);
    const elementMaterial = inkMaterial(scene, `slot-${slot.element}-wash-material`, {
      color: palette.primary,
      alpha: config.visual.scene.monsterInk.elementWashOpacity,
    });
    const root = CreateCylinder(
      `slot-${slot.slotTypeId}`,
      { diameter: radius * 2, height: routeRadius * 0.54, tessellation: 32 },
      scene,
    );
    root.position.copyFrom(worldPoint(slot.position, config, routeRadius * 0.52));
    root.metadata = { slotTypeId: slot.slotTypeId, element: slot.element, elementGlyphShape: shape };
    root.material = elementMaterial;
    const ring = CreateTorus(
      `${root.name}-ink-ring`,
      { diameter: radius * 2.04, thickness: routeRadius * 0.32, tessellation: 32 },
      scene,
    );
    ring.parent = root;
    ring.position.y = routeRadius * 0.42;
    ring.rotation.x = Math.PI / 2;
    ring.material = outline;
    const glyph = createElementGlyph(scene, `${root.name}-glyph`, slot.element, {
      radius: radius * 0.62,
      strokeRadius: routeRadius * 0.18,
      material: outline,
      parent: root,
    });
    glyph.position.y = routeRadius * 0.52;
  }
}

function addMountainLayers(scene: Scene, config: GameConfig, width: number, height: number): void {
  const visual = config.visual.scene.inkBattlefield;
  const units = config.visual.scene.worldUnitsPerCanvasUnit;
  const peakWeights = [0.74, 1, 0.62, 0.86] as const;
  const peakPositions = [-0.4, -0.15, 0.11, 0.36] as const;
  visual.mountainLayerOpacities.forEach((opacity, layerIndex) => {
    const root = new TransformNode(`ink-mountain-layer-${layerIndex}`, scene);
    const wash = inkMaterial(scene, `ink-mountain-layer-${layerIndex}-wash-material`, {
      color: visual.colors.mountain,
      alpha: opacity,
    });
    const bone = inkMaterial(scene, `ink-mountain-layer-${layerIndex}-bone-material`, {
      color: visual.colors.mountain,
      alpha: Math.min(0.46, opacity * 1.85),
    });
    for (const [peakIndex, peakWeight] of peakWeights.entries()) {
      const peakHeight = visual.mountainHeightCanvasUnits * units * peakWeight * (1 - layerIndex * 0.1);
      const halfWidth = visual.mountainDepthCanvasUnits * units * (1.12 + peakIndex * 0.08);
      const peakX = peakPositions[peakIndex] * width + layerIndex * width * 0.018;
      const z = height * (0.27 + layerIndex * 0.085) + (peakIndex % 2 === 0 ? halfWidth * 0.16 : 0);
      const baseY = units * (4 + layerIndex * 2);
      const outline = createBrushStroke(
        scene,
        `${root.name}-peak-${peakIndex}`,
        [
          new Vector3(peakX - halfWidth, baseY, z),
          new Vector3(peakX - halfWidth * 0.36, baseY + peakHeight * 0.44, z - halfWidth * 0.08),
          new Vector3(peakX, baseY + peakHeight, z),
          new Vector3(peakX + halfWidth * 0.31, baseY + peakHeight * 0.38, z + halfWidth * 0.08),
          new Vector3(peakX + halfWidth, baseY, z),
        ],
        halfWidth * 0.075,
        bone,
      );
      outline.parent = root;
      outline.metadata = { gameplayEffect: false, inkLayer: layerIndex };
      const leftWash = createBrushStroke(
        scene,
        `${root.name}-wash-left-${peakIndex}`,
        [
          new Vector3(peakX, baseY + peakHeight * 0.94, z + halfWidth * 0.02),
          new Vector3(peakX - halfWidth * 0.44, baseY + peakHeight * 0.2, z),
          new Vector3(peakX - halfWidth * 0.78, baseY, z),
        ],
        halfWidth * 0.17,
        wash,
      );
      leftWash.parent = root;
      leftWash.metadata = { gameplayEffect: false, inkLayer: layerIndex };
      const rightWash = createBrushStroke(
        scene,
        `${root.name}-wash-right-${peakIndex}`,
        [
          new Vector3(peakX + halfWidth * 0.06, baseY + peakHeight * 0.82, z),
          new Vector3(peakX + halfWidth * 0.38, baseY + peakHeight * 0.18, z + halfWidth * 0.04),
          new Vector3(peakX + halfWidth * 0.72, baseY, z),
        ],
        halfWidth * 0.13,
        wash,
      );
      rightWash.parent = root;
      rightWash.metadata = { gameplayEffect: false, inkLayer: layerIndex };
    }
  });
}

function addMistBands(scene: Scene, config: GameConfig, width: number, height: number): void {
  const visual = config.visual.scene.inkBattlefield;
  const material = inkMaterial(scene, "ink-mist-material", {
    color: visual.colors.mist,
    alpha: visual.mistOpacity,
  });
  for (let index = 0; index < 5; index += 1) {
    const mist = CreateSphere(`ink-mist-${index}`, { diameter: 1, segments: 10 }, scene);
    mist.scaling.set(width * (0.12 + index * 0.012), 0.035, height * 0.035);
    mist.position.set(-width * 0.38 + index * width * 0.19, 0.08 + index * 0.018, height * (0.18 + index * 0.075));
    mist.material = material;
    mist.metadata = { gameplayEffect: false };
  }
}

function addVisualObstacles(scene: Scene, config: GameConfig, width: number, height: number): void {
  const visual = config.visual.scene.inkBattlefield;
  const radius = visual.obstacleRadiusCanvasUnits * config.visual.scene.worldUnitsPerCanvasUnit;
  const material = inkMaterial(scene, "ink-visual-obstacle-material", {
    color: visual.colors.ink,
    alpha: visual.obstacleOpacity,
  });
  const positions = [
    [-0.39, -0.35],
    [0.4, -0.28],
    [-0.42, 0.03],
    [0.39, 0.12],
    [-0.34, 0.34],
  ] as const;
  positions.forEach(([x, z], index) => {
    const obstacle = createBrushStroke(
      scene,
      `ink-visual-obstacle-${index}`,
      [
        new Vector3(-radius * 0.88, 0, 0),
        new Vector3(-radius * 0.12, radius * (1.45 + index * 0.08), -radius * 0.08),
        new Vector3(radius * 0.76, 0, radius * 0.08),
      ],
      radius * 0.16,
      material,
    );
    obstacle.position.set(x * width, radius * 0.08, z * height);
    obstacle.rotation.y = index * 0.47;
    obstacle.metadata = { gameplayEffect: false, visualObstacleLevel: 1 };
    const detail = createBrushStroke(
      scene,
      `visual-obstacle-detail-${index}`,
      [
        new Vector3(-radius * 0.44, radius * 0.28, radius * 0.02),
        new Vector3(radius * 0.04, radius * 0.92, -radius * 0.04),
        new Vector3(radius * 0.38, radius * 0.2, radius * 0.04),
      ],
      radius * 0.09,
      material,
      obstacle,
    );
    detail.metadata = { gameplayEffect: false, visualObstacleLevel: 1 };
  });
}

function addPaperFibers(scene: Scene, config: GameConfig, width: number, height: number): void {
  const visual = config.visual.scene;
  const material = inkMaterial(scene, "paper-fiber-material", {
    color: visual.inkBattlefield.colors.paperShadow,
    alpha: visual.inkBattlefield.paperFiberOpacity,
  });
  const fibers = [
    [-0.46, -0.42, -0.08, -0.39, 0.27, -0.43],
    [-0.36, -0.28, 0.02, -0.31, 0.43, -0.26],
    [-0.44, -0.12, -0.18, -0.08, 0.17, -0.13],
    [-0.31, 0.04, 0.09, 0.01, 0.45, 0.06],
    [-0.45, 0.19, -0.03, 0.23, 0.32, 0.18],
    [-0.35, 0.36, 0.04, 0.33, 0.44, 0.38],
    [-0.18, -0.47, 0.16, -0.44, 0.46, -0.46],
    [-0.46, 0.47, -0.11, 0.43, 0.23, 0.46],
  ] as const;
  fibers.forEach(([x1, z1, x2, z2, x3, z3], index) => {
    const fiber = createBrushStroke(
      scene,
      `paper-fiber-${index}`,
      [
        new Vector3(x1 * width, visual.worldUnitsPerCanvasUnit * 1.6, z1 * height),
        new Vector3(x2 * width, visual.worldUnitsPerCanvasUnit * 1.9, z2 * height),
        new Vector3(x3 * width, visual.worldUnitsPerCanvasUnit * 1.5, z3 * height),
      ],
      visual.worldUnitsPerCanvasUnit * 1.1,
      material,
    );
    fiber.metadata = { gameplayEffect: false };
  });
}

function addPaperBorder(scene: Scene, config: GameConfig, width: number, height: number): void {
  const visual = config.visual.scene;
  const y = visual.routeWidthCanvasUnits * visual.worldUnitsPerCanvasUnit * 0.24;
  const material = inkMaterial(scene, "paper-border-material", {
    color: visual.inkBattlefield.colors.paperShadow,
    alpha: 0.72,
  });
  const corners = [
    new Vector3(-width / 2, y, height / 2),
    new Vector3(width / 2, y, height / 2),
    new Vector3(width / 2, y, -height / 2),
    new Vector3(-width / 2, y, -height / 2),
  ];
  corners.forEach((corner, index) => {
    createBrushStroke(
      scene,
      `paper-border-${index}`,
      [corner, corners[(index + 1) % corners.length]],
      y * 0.42,
      material,
    );
  });
}

function worldPoint(point: Vec2, config: GameConfig, y: number): Vector3 {
  const mapped = canvasToWorld(point, {
    canvas: config.maps.canvas,
    worldUnitsPerCanvasUnit: config.visual.scene.worldUnitsPerCanvasUnit,
  });
  return new Vector3(mapped.x, y, mapped.z);
}
