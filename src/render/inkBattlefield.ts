import {
  CreateBox,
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
import type { ResolvedMapVisualSpec } from "./mapVisualSpec";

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
  deps: { config: GameConfig; map: GeneratedMap; visualSpec: ResolvedMapVisualSpec },
): InkBattlefieldHandle {
  const { config, map, visualSpec } = deps;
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
  paper.metadata = { visualFamily: visualSpec.mapFamilyId };
  try {
    addPaperBorder(scene, config, paperWidth, paperHeight);
    addPaperFibers(scene, config, paperWidth, paperHeight);
    addMistBands(scene, config, paperWidth, paperHeight);
    addVisualObstacles(scene, config, visualSpec, paperWidth, paperHeight);
    addPlatformEdge(scene, config, visualSpec, paperWidth, paperHeight);
    addMapMarkers(scene, config, map, visualSpec);
    addRoutes(scene, config, map, routeRadius);
    const core = addCore(scene, config, map, routeRadius);
    addOpenSlots(scene, config, map, routeRadius);
    updateGuardianCoreState(scene, 1, 1);
    scene.onDisposeObservable.addOnce(() => coreRenderers.delete(scene));
    return { paper, core };
  } catch (error: unknown) {
    scene.dispose();
    throw error;
  }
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

function addVisualObstacles(scene: Scene, config: GameConfig, visualSpec: ResolvedMapVisualSpec, width: number, height: number): void {
  const visual = config.visual.scene.inkBattlefield;
  const radius = visual.obstacleRadiusCanvasUnits * config.visual.scene.worldUnitsPerCanvasUnit;
  const material = inkMaterial(scene, "ink-visual-obstacle-material", {
    color: visual.colors.ink,
    alpha: visual.obstacleOpacity,
  });
  visualSpec.obstacleLayout.clusters.forEach(({ xRatio, zRatio, scale }, index) => {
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
    obstacle.position.set(xRatio * width, radius * 0.08, zRatio * height);
    obstacle.scaling.setAll(scale);
    obstacle.rotation.y = index * 0.47;
    obstacle.metadata = { gameplayEffect: false, obstacleLayoutId: visualSpec.obstacleLayoutId };
    decorative(obstacle);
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
    detail.metadata = { gameplayEffect: false, obstacleLayoutId: visualSpec.obstacleLayoutId };
    decorative(detail);
  });
}

function decorative(mesh: Mesh): Mesh {
  mesh.isPickable = false;
  mesh.checkCollisions = false;
  return mesh;
}

function addPlatformEdge(scene: Scene, config: GameConfig, visualSpec: ResolvedMapVisualSpec, width: number, height: number): void {
  const edge = visualSpec.profile.platformEdge;
  const depth = edge.depthCanvasUnits * config.visual.scene.worldUnitsPerCanvasUnit;
  const material = inkMaterial(scene, "cloud-platform-edge-material", { color: edge.color, alpha: edge.opacity });
  const corners = [[-width / 2, height / 2], [width / 2, height / 2], [width / 2, -height / 2], [-width / 2, -height / 2]];
  corners.forEach(([x, z], index) => {
    const [nextX, nextZ] = corners[(index + 1) % corners.length];
    const mesh = decorative(CreateBox(`cloud-platform-edge-${index}`, {
      width: Math.hypot(nextX - x, nextZ - z), height: depth, depth: depth * 0.22,
    }, scene));
    mesh.position.set((x + nextX) / 2, -depth / 2, (z + nextZ) / 2);
    mesh.rotation.y = Math.atan2(z - nextZ, nextX - x);
    mesh.material = material;
    mesh.metadata = { gameplayEffect: false };
  });
}

function addMapMarkers(scene: Scene, config: GameConfig, map: GeneratedMap, visualSpec: ResolvedMapVisualSpec): void {
  const spec = visualSpec.profile.markers;
  const units = config.visual.scene.worldUnitsPerCanvasUnit;
  const width = spec.widthCanvasUnits * units;
  const height = spec.heightCanvasUnits * units;
  const stroke = spec.strokeCanvasUnits * units;
  const ink = inkMaterial(scene, "map-marker-ink-material", { color: spec.inkColor });
  const accent = inkMaterial(scene, "map-marker-accent-material", { color: spec.accentColor });
  const goals: Vec2[] = [];
  map.routes.forEach((route, index) => {
    const start = route[0];
    const next = route[1];
    const root = new TransformNode(`map-entry-${index}`, scene);
    root.position.copyFrom(worldPoint(start, config, 0));
    root.rotation.y = Math.atan2(next.x - start.x, start.y - next.y);
    for (const side of [-1, 1]) {
      decorative(createBrushStroke(scene, `${root.name}-post-${side}`, [
        new Vector3(side * width / 2, 0, 0), new Vector3(side * width * 0.46, height, 0),
      ], stroke, ink, root));
    }
    decorative(createBrushStroke(scene, `${root.name}-lintel`, [
      new Vector3(-width * 0.68, height, 0), new Vector3(0, height * 0.94, 0), new Vector3(width * 0.68, height, 0),
    ], stroke * 1.5, ink, root));
    decorative(createBrushStroke(scene, `${root.name}-roof`, [
      new Vector3(-width * 0.73, height * 1.12, 0), new Vector3(0, height * 1.06, 0), new Vector3(width * 0.73, height * 1.12, 0),
    ], stroke * 1.4, accent, root));
    const endpoint = route[route.length - 1];
    if (!goals.some((point) => point.x === endpoint.x && point.y === endpoint.y)) goals.push(endpoint);
  });
  goals.forEach((point, index) => {
    const root = new TransformNode(`map-goal-${index}`, scene);
    root.position.copyFrom(worldPoint(point, config, 0));
    const poleX = width * 0.85;
    const poleZ = -width * 0.85;
    decorative(createBrushStroke(scene, `${root.name}-post`, [
      new Vector3(poleX, 0, poleZ), new Vector3(poleX, height * 1.25, poleZ),
    ], stroke, ink, root));
    const seal = decorative(CreateTorus(`${root.name}-seal`, { diameter: width * 0.5, thickness: stroke, tessellation: 4 }, scene));
    seal.parent = root;
    seal.position.set(poleX, height, poleZ);
    seal.rotation.x = Math.PI / 2;
    seal.material = accent;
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
