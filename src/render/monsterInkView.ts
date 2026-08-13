import {
  CreateCylinder,
  CreateSphere,
  CreateTorus,
  Mesh,
  Scene,
  TransformNode,
  Vector3,
} from "../app/babylon";
import type { GameConfig } from "../config";
import type { CombatMonsterView } from "../game/battle/combat/CombatSimulation";
import { canvasToWorld } from "./mapping";
import { createElementGlyph, elementGlyphShape } from "./elementGlyphs";
import { createBrushStroke, createInkBody, inkMaterial, setNodeEnabled } from "./inkGeometry";

export const MONSTER_INK_PROFILE_IDS = [
  "normal_yaobing",
  "swarm_xiaoyao",
  "fast_yao",
  "armored_yao",
  "shield_yao",
  "split_yao",
  "elite_yaojiang",
  "chapter_boss",
] as const;

export interface MonsterInkViewHandle {
  root: TransformNode;
  update(view: CombatMonsterView): void;
  dispose(): void;
}

export function createMonsterInkView(
  scene: Scene,
  config: GameConfig,
  initialView: CombatMonsterView,
): MonsterInkViewHandle {
  assertMonsterId(initialView.monsterId);
  const profile = config.visual.scene.monsterInk.profiles[initialView.monsterId];
  if (profile === undefined) throw new Error(`monsterInk profile missing "${initialView.monsterId}"`);
  elementGlyphShape(initialView.element);

  const visual = config.visual.scene.monsterInk;
  const root = new TransformNode(`monster-${initialView.entityId}`, scene);
  const baseRadius = config.visual.scene.combat.monsterRadiusCanvasUnits *
    config.visual.scene.worldUnitsPerCanvasUnit;
  const ink = inkMaterial(scene, "monster-ink-material", { color: visual.inkColor });
  const eye = inkMaterial(scene, "monster-eye-material", { color: visual.eyeColor });
  const warningEye = inkMaterial(scene, "monster-warning-eye-material", {
    color: config.visual.scene.inkBattlefield.colors.warning,
  });
  const shieldMaterial = inkMaterial(scene, "monster-shield-material", {
    color: visual.shieldColor,
    alpha: visual.shieldOpacity,
  });
  const elementMaterials = new Map<string, ReturnType<typeof inkMaterial>>();
  for (const element of ["metal", "wood", "water", "fire", "earth"] as const) {
    const palette = config.visual.palette.elements[element];
    elementMaterials.set(
      element,
      inkMaterial(scene, `monster-element-${element}-material`, {
        color: palette.primary,
        alpha: visual.elementWashOpacity,
      }),
    );
  }

  const body = createInkBody(
    scene,
    `${root.name}-body`,
    new Vector3(baseRadius * profile.bodyLength, baseRadius * profile.bodyHeight, baseRadius * 0.78),
    ink,
    root,
  );
  body.position.y = baseRadius * profile.bodyHeight;
  const wash = createInkBody(
    scene,
    `${root.name}-element-wash`,
    new Vector3(baseRadius * profile.bodyLength * 0.72, baseRadius * profile.bodyHeight * 0.62, baseRadius * 0.82),
    requiredElementMaterial(elementMaterials, initialView.element),
    root,
  );
  wash.position.copyFrom(body.position);
  wash.position.y += baseRadius * 0.04;

  addAnatomy(
    scene,
    root,
    initialView.monsterId,
    profile,
    baseRadius,
    visual.strokeRadiusRatio,
    ink,
    initialView.monsterId === "elite_yaojiang" || initialView.monsterId === "chapter_boss" ? warningEye : eye,
  );

  const glyphs = new Map<string, TransformNode>();
  for (const element of ["metal", "wood", "water", "fire", "earth"] as const) {
    const glyph = createElementGlyph(scene, `${root.name}-element-${element}`, element, {
      radius: baseRadius * 0.72,
      strokeRadius: baseRadius * visual.strokeRadiusRatio,
      material: requiredElementMaterial(elementMaterials, element),
      parent: root,
    });
    glyph.position.y = baseRadius * (profile.bodyHeight * 2.35 + 0.52);
    glyph.rotation.x = Math.PI / 2;
    glyphs.set(element, glyph);
  }

  const shield = CreateTorus(
    `${root.name}-shield`,
    { diameter: baseRadius * 3.2, thickness: baseRadius * 0.18, tessellation: 32 },
    scene,
  );
  shield.parent = root;
  shield.position.y = baseRadius * profile.bodyHeight;
  shield.rotation.x = Math.PI / 2;
  shield.material = shieldMaterial;

  root.scaling.setAll(profile.scale);
  root.rotation.z = profile.posture;
  root.metadata = monsterMetadata(initialView, profile.silhouette, profile.eyeCount, profile.limbCount);

  let disposed = false;
  const update = (view: CombatMonsterView): void => {
    if (disposed) throw new Error(`${root.name} is disposed`);
    if (view.entityId !== initialView.entityId || view.monsterId !== initialView.monsterId) {
      throw new Error(`${root.name} identity cannot change`);
    }
    const shape = elementGlyphShape(view.element);
    wash.material = requiredElementMaterial(elementMaterials, view.element);
    for (const [element, glyph] of glyphs) setNodeEnabled(glyph, element === view.element);
    shield.setEnabled(view.shield > 0);
    const mapped = canvasToWorld(view.position, {
      canvas: config.maps.canvas,
      worldUnitsPerCanvasUnit: config.visual.scene.worldUnitsPerCanvasUnit,
    });
    root.position.set(
      mapped.x,
      config.visual.scene.combat.monsterLiftCanvasUnits * config.visual.scene.worldUnitsPerCanvasUnit,
      mapped.z,
    );
    root.metadata = monsterMetadata(view, profile.silhouette, profile.eyeCount, profile.limbCount);
    root.metadata.elementGlyphShape = shape;
  };

  update(initialView);
  return {
    root,
    update,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      root.dispose(false, false);
    },
  };
}

function addAnatomy(
  scene: Scene,
  root: TransformNode,
  monsterId: (typeof MONSTER_INK_PROFILE_IDS)[number],
  profile: GameConfig["visual"]["scene"]["monsterInk"]["profiles"][string],
  radius: number,
  strokeRadiusRatio: number,
  ink: ReturnType<typeof inkMaterial>,
  eye: ReturnType<typeof inkMaterial>,
): void {
  const headCount = monsterId === "split_yao" ? 2 : monsterId === "swarm_xiaoyao" ? 3 : 1;
  for (let index = 0; index < headCount; index += 1) {
    const head = CreateSphere(`${root.name}-head-${index}`, { diameter: radius * profile.headScale * 2, segments: 9 }, scene);
    head.parent = root;
    head.position.set(
      (index - (headCount - 1) / 2) * radius * 1.22,
      radius * (profile.bodyHeight * 2 + 0.35 - (monsterId === "fast_yao" ? 0.75 : 0)),
      monsterId === "fast_yao" ? -radius * 0.82 : 0,
    );
    head.material = ink;
  }
  for (let index = 0; index < profile.eyeCount; index += 1) {
    const eyesPerHead = Math.max(1, Math.floor(profile.eyeCount / headCount));
    const headIndex = Math.min(headCount - 1, Math.floor(index / eyesPerHead));
    const localIndex = index % eyesPerHead;
    const pupil = CreateSphere(`${root.name}-eye-${index}`, { diameter: radius * 0.3, segments: 8 }, scene);
    pupil.parent = root;
    pupil.position.set(
      (headIndex - (headCount - 1) / 2) * radius * 1.22 + (localIndex - (eyesPerHead - 1) / 2) * radius * 0.28,
      radius * (profile.bodyHeight * 2 + 0.4 - (monsterId === "fast_yao" ? 0.75 : 0)),
      -radius * (profile.headScale + 0.1),
    );
    pupil.material = eye;
  }
  for (let index = 0; index < profile.limbCount; index += 1) {
    const side = index % 2 === 0 ? -1 : 1;
    const tier = Math.floor(index / 2);
    const y = radius * (profile.bodyHeight * (0.45 + tier * 0.42));
    createBrushStroke(
      scene,
      `${root.name}-limb-${index}`,
      [
        new Vector3(side * radius * profile.bodyLength * 0.64, y + radius * 0.25, 0),
        new Vector3(side * radius * (profile.bodyLength + 0.52), Math.max(radius * 0.08, y - radius * 0.55), side * radius * 0.18),
      ],
      radius * Math.max(0.18, strokeRadiusRatio),
      ink,
      root,
    );
  }
  addProfileMarks(scene, root, monsterId, radius, profile, ink, eye);
}

function addProfileMarks(
  scene: Scene,
  root: TransformNode,
  monsterId: (typeof MONSTER_INK_PROFILE_IDS)[number],
  radius: number,
  profile: GameConfig["visual"]["scene"]["monsterInk"]["profiles"][string],
  ink: ReturnType<typeof inkMaterial>,
  eye: ReturnType<typeof inkMaterial>,
): void {
  const stroke = (name: string, points: Vector3[], width = 0.18, material = ink): void => {
    createBrushStroke(scene, `${root.name}-${name}`, points, radius * width, material, root);
  };
  if (monsterId === "normal_yaobing") {
    stroke("club", [new Vector3(radius, radius * 1.7, 0), new Vector3(radius * 1.55, radius * 0.05, 0)], 0.2);
    addEarStroke(scene, root, "ear-left", -0.34, radius, ink);
    addEarStroke(scene, root, "ear-right", 0.18, radius, ink);
  } else if (monsterId === "swarm_xiaoyao") {
    for (const [index, x] of [-0.92, 0.92].entries()) {
      const satellite = createInkBody(
        scene,
        `${root.name}-swarm-body-${index}`,
        new Vector3(radius * 0.62, radius * 0.48, radius * 0.5),
        ink,
        root,
      );
      satellite.position.set(x * radius, radius * (0.66 + index * 0.18), (index === 0 ? -0.2 : 0.18) * radius);
      stroke(
        `swarm-tail-${index}`,
        [
          new Vector3(x * radius, radius * (0.68 + index * 0.18), 0),
          new Vector3((x + (index === 0 ? -0.92 : 0.92)) * radius, radius * 0.28, radius * 0.2),
        ],
        0.12,
      );
    }
    stroke("tail", [new Vector3(0, radius, 0), new Vector3(radius * 2.2, radius * 0.5, radius * 0.3)], 0.12);
  } else if (monsterId === "fast_yao") {
    stroke("tail", [new Vector3(radius, radius * 1.1, 0), new Vector3(radius * 2.45, radius * 1.45, 0)], 0.12);
    stroke("speed-trail-high", [new Vector3(radius * 0.7, radius * 1.4, 0), new Vector3(radius * 2.8, radius * 1.85, 0)], 0.09);
    stroke("speed-trail-low", [new Vector3(radius * 0.65, radius * 0.78, 0), new Vector3(radius * 2.5, radius * 0.55, 0)], 0.07);
    const snout = createInkBody(
      scene,
      `${root.name}-snout`,
      new Vector3(radius * 0.62, radius * 0.28, radius * 0.34),
      ink,
      root,
    );
    snout.position.set(-radius * 0.88, radius * (profile.bodyHeight * 2 - 0.36), -radius * 0.24);
    addEarStroke(scene, root, "runner-ear", -0.14, radius * 0.82, ink);
  } else if (monsterId === "armored_yao") {
    for (let index = 0; index < 3; index += 1) {
      const y = radius * (profile.bodyHeight * (1.08 + index * 0.24));
      stroke(
        `armor-${index}`,
        [
          new Vector3(-radius * (0.9 - index * 0.08), y - radius * 0.12, -radius * 0.6),
          new Vector3(0, y + radius * 0.22, -radius * 0.76),
          new Vector3(radius * (0.9 - index * 0.08), y - radius * 0.12, -radius * 0.6),
        ],
        0.17,
      );
    }
  } else if (monsterId === "shield_yao") {
    stroke("staff", [new Vector3(radius * 0.9, radius * 0.1, 0), new Vector3(radius * 0.9, radius * 3.4, 0)], 0.1);
    stroke("robe-left", [new Vector3(-radius * 0.2, radius * 2.2, 0), new Vector3(-radius * 1.15, radius * 0.06, 0)], 0.24);
    stroke("robe-right", [new Vector3(radius * 0.2, radius * 2.2, 0), new Vector3(radius * 1.15, radius * 0.06, 0)], 0.24);
    stroke("staff-ring", [
      new Vector3(radius * 0.64, radius * 3.32, 0),
      new Vector3(radius * 0.9, radius * 3.62, 0),
      new Vector3(radius * 1.16, radius * 3.32, 0),
    ], 0.1);
  } else if (monsterId === "split_yao") {
    stroke("seam", [new Vector3(0, radius * 0.38, -radius * 0.82), new Vector3(0, radius * 2.76, -radius * 0.82)], 0.12, eye);
    stroke("split-left", [new Vector3(-radius * 0.25, radius * 1.72, 0), new Vector3(-radius * 1.34, radius * 0.82, 0)], 0.22);
    stroke("split-right", [new Vector3(radius * 0.25, radius * 1.72, 0), new Vector3(radius * 1.34, radius * 0.82, 0)], 0.22);
  } else if (monsterId === "elite_yaojiang") {
    stroke("blade", [new Vector3(radius * 0.75, radius * 2.1, 0), new Vector3(radius * 1.5, 0, 0)], 0.22);
    stroke("shoulder-left", [new Vector3(-radius * 0.28, radius * 2.15, 0), new Vector3(-radius * 1.08, radius * 1.82, 0)], 0.32);
    stroke("shoulder-right", [new Vector3(radius * 0.28, radius * 2.15, 0), new Vector3(radius * 1.08, radius * 1.82, 0)], 0.32);
    stroke("cloak", [new Vector3(-radius * 0.55, radius * 1.8, radius * 0.18), new Vector3(-radius * 1.22, radius * 0.08, radius * 0.26)], 0.28);
    addHorn(scene, root, "horn-left", -0.45, radius, ink);
    addHorn(scene, root, "horn-right", 0.45, radius, ink);
  } else {
    addHorn(scene, root, "boss-horn", 0, radius * 1.4, ink);
    stroke("pressure-left", [new Vector3(-radius * 1.6, radius * 0.05, 0), new Vector3(-radius * 2.25, radius * 0.02, 0)], 0.26);
    stroke("pressure-right", [new Vector3(radius * 1.6, radius * 0.05, 0), new Vector3(radius * 2.25, radius * 0.02, 0)], 0.26);
    stroke("grounded-arm-left", [new Vector3(-radius * 0.72, radius * 1.7, 0), new Vector3(-radius * 1.72, radius * 0.04, 0)], 0.38);
    stroke("grounded-arm-right", [new Vector3(radius * 0.72, radius * 1.7, 0), new Vector3(radius * 1.72, radius * 0.04, 0)], 0.38);
    stroke("crack-left", [new Vector3(-radius * 0.34, radius * 2.2, -radius * 0.84), new Vector3(-radius * 0.08, radius * 1.46, -radius * 0.86)], 0.1, eye);
    stroke("crack-right", [new Vector3(radius * 0.3, radius * 2.14, -radius * 0.84), new Vector3(radius * 0.08, radius * 1.3, -radius * 0.86)], 0.1, eye);
  }
}

function addEarStroke(
  scene: Scene,
  root: TransformNode,
  name: string,
  x: number,
  radius: number,
  material: ReturnType<typeof inkMaterial>,
): void {
  createBrushStroke(
    scene,
    `${root.name}-${name}`,
    [
      new Vector3(x * radius, radius * 2.62, 0),
      new Vector3((x < 0 ? x - 0.42 : x + 0.42) * radius, radius * 3.28, radius * 0.06),
    ],
    radius * 0.15,
    material,
    root,
  );
}

function addHorn(
  scene: Scene,
  root: TransformNode,
  name: string,
  x: number,
  radius: number,
  material: ReturnType<typeof inkMaterial>,
): void {
  const horn = CreateCylinder(`${root.name}-${name}`, { diameterTop: 0, diameterBottom: radius * 0.34, height: radius, tessellation: 6 }, scene);
  horn.parent = root;
  horn.position.set(x * radius, radius * 3, 0);
  horn.material = material;
}

function requiredElementMaterial(
  materials: ReadonlyMap<string, ReturnType<typeof inkMaterial>>,
  element: string,
): ReturnType<typeof inkMaterial> {
  const material = materials.get(element);
  if (material === undefined) throw new Error(`unknown element material "${element}"`);
  return material;
}

function monsterMetadata(
  view: CombatMonsterView,
  silhouette: string,
  eyeCount: number,
  limbCount: number,
): Record<string, unknown> {
  return {
    entityId: view.entityId,
    monsterId: view.monsterId,
    visualProfileId: view.monsterId,
    element: view.element,
    silhouette,
    anatomy: { head: true, eyeCount, limbCount },
    shielded: view.shield > 0,
    elementGlyphShape: elementGlyphShape(view.element),
  };
}

function assertMonsterId(value: string): asserts value is (typeof MONSTER_INK_PROFILE_IDS)[number] {
  if (!MONSTER_INK_PROFILE_IDS.includes(value as (typeof MONSTER_INK_PROFILE_IDS)[number])) {
    throw new Error(`unknown monster ink profile "${value}"`);
  }
}
