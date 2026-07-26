import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import {
  Color3,
  CreateSphere,
  CreateTorus,
  Mesh,
  Scene,
  StandardMaterial,
  Vector3,
} from "../app/babylon";
import type { GameConfig } from "../config";
import type { BattleEventMap, EventBus } from "../game/events/EventBus";
import { canvasToWorld } from "./mapping";

type CombatEffectEvent = BattleEventMap["combat.effect"];

interface CombatEffectsDeps {
  config: GameConfig;
  bus: EventBus;
}

interface LiveEffectGroup {
  meshes: Mesh[];
  materials: StandardMaterial[];
  remainingSeconds: number;
}

interface LiveEffect {
  groups: Map<number, LiveEffectGroup>;
}

export function addCombatEffects(
  scene: Scene,
  deps: CombatEffectsDeps,
): { dispose(): void } {
  const pending: CombatEffectEvent[] = [];
  const live = new Map<string, LiveEffect>();
  let disposed = false;

  const unsubscribe = deps.bus.on("combat.effect", (payload) => {
    if (!disposed) {
      pending.push(copyEvent(payload));
    }
  });

  const beforeRenderObserver = scene.onBeforeRenderObservable.add(() => {
    if (disposed) {
      return;
    }

    const frameSimulationSteps = new Map<string, number>();
    const terminalEffectIds = new Set<string>();

    while (pending.length > 0) {
      const event = pending.shift();
      if (event === undefined) {
        break;
      }
      if (event.stage === "expired" || event.stage === "cancelled") {
        terminalEffectIds.add(event.effectInstanceId);
        disposeEffect(live, event.effectInstanceId);
        continue;
      }
      if (terminalEffectIds.has(event.effectInstanceId)) {
        continue;
      }

      const frameSimulationStep = frameSimulationSteps.get(
        event.effectInstanceId,
      );
      if (
        frameSimulationStep === undefined ||
        frameSimulationStep !== event.simulationStep
      ) {
        disposeEffect(live, event.effectInstanceId);
        live.set(
          event.effectInstanceId,
          createLiveEffect(scene, deps.config, event),
        );
        frameSimulationSteps.set(
          event.effectInstanceId,
          event.simulationStep,
        );
        continue;
      }

      const effect = live.get(event.effectInstanceId);
      if (effect === undefined) {
        live.set(
          event.effectInstanceId,
          createLiveEffect(scene, deps.config, event),
        );
        continue;
      }
      replaceEffectGroup(
        effect,
        event.attackId,
        createEffectGroup(scene, deps.config, event),
      );
    }

    const deltaSeconds = scene.getEngine().getDeltaTime() / millisecondsPerSecond;
    for (const [effectInstanceId, effect] of live) {
      let remainingSeconds = 0;
      for (const group of effect.groups.values()) {
        group.remainingSeconds -= deltaSeconds;
        remainingSeconds = Math.max(
          remainingSeconds,
          group.remainingSeconds,
        );
      }
      if (remainingSeconds <= 0) {
        disposeEffect(live, effectInstanceId);
      }
    }
  });

  const sceneDisposeObserver = scene.onDisposeObservable.add(() => {
    dispose();
  });

  function dispose(): void {
    if (disposed) {
      return;
    }
    disposed = true;
    unsubscribe();
    scene.onBeforeRenderObservable.remove(beforeRenderObserver);
    scene.onDisposeObservable.remove(sceneDisposeObserver);
    pending.length = 0;
    for (const effectInstanceId of [...live.keys()]) {
      disposeEffect(live, effectInstanceId);
    }
  }

  return { dispose };
}

function createLiveEffect(
  scene: Scene,
  config: GameConfig,
  event: CombatEffectEvent,
): LiveEffect {
  return {
    groups: new Map([
      [event.attackId, createEffectGroup(scene, config, event)],
    ]),
  };
}

function createEffectGroup(
  scene: Scene,
  config: GameConfig,
  event: CombatEffectEvent,
): LiveEffectGroup {
  const color = effectColor(config, event);
  const material = new StandardMaterial(
    `combat-effect-material-${event.effectInstanceId}`,
    scene,
  );
  material.diffuseColor = color;
  material.emissiveColor = color;
  material.alpha = config.visual.scene.combat.effects.opacity;
  material.disableLighting = true;

  const meshes =
    event.effectKind === "fusion:thunder" ||
    event.effectKind === "pierce" ||
    event.effectKind === "multihit"
      ? createStrokeMeshes(scene, config, event, material)
      : event.effectKind === "fusion:poison"
        ? createInkDotMeshes(scene, config, event, material)
        : createRingMeshes(scene, config, event, material);
  const statusEffect =
    event.effectKind === "slow" ||
    event.effectKind === "aura" ||
    event.effectKind === "fusion:ice" ||
    event.effectKind === "fusion:poison";

  return {
    meshes,
    materials: [material],
    remainingSeconds: statusEffect
      ? config.visual.scene.combat.effects.statusPulseSeconds
      : config.visual.scene.combat.effects.burstLifetimeSeconds,
  };
}

function createRingMeshes(
  scene: Scene,
  config: GameConfig,
  event: CombatEffectEvent,
  material: StandardMaterial,
): Mesh[] {
  const units = config.visual.scene.worldUnitsPerCanvasUnit;
  const radius = effectRadiusCanvasUnits(config, event) * units;
  const thickness =
    config.visual.scene.combat.effects.ringWidthCanvasUnits * units;
  const mesh = CreateTorus(
    `combat-effect-ring-${event.effectInstanceId}`,
    {
      diameter: radius * 2,
      thickness,
      tessellation: config.visual.scene.combat.effects.segments,
    },
    scene,
  );
  mesh.position = effectAnchor(config, event);
  mesh.rotation.x = Math.PI / 2;
  bindEffectMesh(mesh, event);
  mesh.material = material;
  return [mesh];
}

function createStrokeMeshes(
  scene: Scene,
  config: GameConfig,
  event: CombatEffectEvent,
  material: StandardMaterial,
): Mesh[] {
  const units = config.visual.scene.worldUnitsPerCanvasUnit;
  const anchor = effectAnchor(config, event);
  const strokeWidth =
    config.visual.scene.combat.effects.strokeWidthCanvasUnits * units;
  const span =
    config.visual.scene.combat.effects.ringWidthCanvasUnits * units * 2;
  const pointCount = Math.max(2, event.targetEntityIds.length);
  const path: Vector3[] = [];

  for (let index = 0; index < pointCount; index += 1) {
    const centered = index - (pointCount - 1) / 2;
    path.push(
      new Vector3(
        anchor.x + centered * span,
        anchor.y,
        anchor.z + (index % 2 === 0 ? -span : span),
      ),
    );
  }

  const strokes =
    event.effectKind === "multihit"
      ? Math.max(1, event.results.length)
      : 1;
  const meshes: Mesh[] = [];
  for (let strokeIndex = 0; strokeIndex < strokes; strokeIndex += 1) {
    const offset = (strokeIndex - (strokes - 1) / 2) * strokeWidth * 2;
    const mesh = CreateTube(
      `combat-effect-stroke-${event.effectInstanceId}-${strokeIndex}`,
      {
        path: path.map(
          (point) => new Vector3(point.x, point.y + offset, point.z),
        ),
        radius: strokeWidth / 2,
        tessellation: config.visual.scene.combat.effects.segments,
        cap: Mesh.CAP_ALL,
      },
      scene,
    );
    bindEffectMesh(mesh, event);
    mesh.material = material;
    meshes.push(mesh);
  }
  return meshes;
}

function createInkDotMeshes(
  scene: Scene,
  config: GameConfig,
  event: CombatEffectEvent,
  material: StandardMaterial,
): Mesh[] {
  const units = config.visual.scene.worldUnitsPerCanvasUnit;
  const anchor = effectAnchor(config, event);
  const diameter =
    config.visual.scene.combat.effects.strokeWidthCanvasUnits * units * 2;
  const spread =
    config.visual.scene.combat.effects.ringWidthCanvasUnits * units * 2;
  const count = Math.max(1, event.targetEntityIds.length);
  const meshes: Mesh[] = [];

  for (let index = 0; index < count; index += 1) {
    const angle = (Math.PI * 2 * index) / count;
    const mesh = CreateSphere(
      `combat-effect-ink-dot-${event.effectInstanceId}-${index}`,
      {
        diameter,
        segments: config.visual.scene.combat.effects.segments,
      },
      scene,
    );
    mesh.position = new Vector3(
      anchor.x + Math.cos(angle) * spread,
      anchor.y,
      anchor.z + Math.sin(angle) * spread,
    );
    bindEffectMesh(mesh, event);
    mesh.material = material;
    meshes.push(mesh);
  }
  return meshes;
}

function bindEffectMesh(mesh: Mesh, event: CombatEffectEvent): void {
  mesh.metadata = {
    effectInstanceId: event.effectInstanceId,
    effectKind: event.effectKind,
    attackId: event.attackId,
  };
}

function effectAnchor(config: GameConfig, event: CombatEffectEvent): Vector3 {
  const point = event.anchor ?? {
    x: config.maps.canvas.widthUnits / 2,
    y: config.maps.canvas.heightUnits / 2,
  };
  const mapped = canvasToWorld(point, {
    canvas: config.maps.canvas,
    worldUnitsPerCanvasUnit: config.visual.scene.worldUnitsPerCanvasUnit,
  });
  return new Vector3(
    mapped.x,
    config.visual.scene.combat.effects.liftCanvasUnits *
      config.visual.scene.worldUnitsPerCanvasUnit,
    mapped.z,
  );
}

function effectRadiusCanvasUnits(
  config: GameConfig,
  event: CombatEffectEvent,
): number {
  const rune = config.runes.runes.find(
    (candidate) => candidate.id === event.sourceRuneId,
  );
  if (rune === undefined) {
    throw new Error(`runes.runes unknown rune "${event.sourceRuneId}"`);
  }

  if (event.effectKind === "fusion:ice") {
    const recipe = config.fusion.recipes.find(
      (candidate) => candidate.id === "ice",
    );
    const radius = recipe?.effect.radius;
    if (typeof radius !== "number") {
      throw new Error("fusion.ice.effect.radius must be a number");
    }
    return radius;
  }

  if (event.effectKind === "aoe" || event.effectKind === "delayed_aoe") {
    const native = rune.effects.find(
      (effect) => effect.kind === event.effectKind,
    );
    if (
      native === undefined ||
      (native.kind !== "aoe" && native.kind !== "delayed_aoe")
    ) {
      throw new Error(
        `runes.${rune.id}.effects missing ${event.effectKind}`,
      );
    }
    return native.radiusUnits;
  }

  if (event.effectKind === "aura" && rune.range.kind === "units") {
    return rune.range.value;
  }

  return config.visual.scene.slotRadiusCanvasUnits;
}

function effectColor(
  config: GameConfig,
  event: CombatEffectEvent,
): Color3 {
  if (event.effectKind.startsWith("fusion:")) {
    const fusedId = event.effectKind.slice("fusion:".length);
    const palette = config.visual.palette.fusedElements[fusedId];
    if (palette === undefined) {
      throw new Error(`visual.palette.fusedElements missing "${fusedId}"`);
    }
    return Color3.FromHexString(palette.primary);
  }

  const rune = config.runes.runes.find(
    (candidate) => candidate.id === event.sourceRuneId,
  );
  if (rune === undefined) {
    throw new Error(`runes.runes unknown rune "${event.sourceRuneId}"`);
  }
  const palette = config.visual.palette.elements[rune.element];
  if (palette === undefined) {
    throw new Error(`visual.palette.elements missing "${rune.element}"`);
  }
  return Color3.FromHexString(palette.secondary ?? palette.primary);
}

function disposeEffect(
  live: Map<string, LiveEffect>,
  effectInstanceId: string,
): void {
  const effect = live.get(effectInstanceId);
  if (effect === undefined) {
    return;
  }
  live.delete(effectInstanceId);
  for (const group of effect.groups.values()) {
    disposeEffectGroup(group);
  }
}

function replaceEffectGroup(
  effect: LiveEffect,
  attackId: number,
  group: LiveEffectGroup,
): void {
  const previous = effect.groups.get(attackId);
  if (previous !== undefined) {
    disposeEffectGroup(previous);
  }
  effect.groups.set(attackId, group);
}

function disposeEffectGroup(group: LiveEffectGroup): void {
  for (const mesh of group.meshes) {
    mesh.dispose();
  }
  for (const material of group.materials) {
    material.dispose();
  }
}

function copyEvent(event: CombatEffectEvent): CombatEffectEvent {
  return {
    ...event,
    targetEntityIds: [...event.targetEntityIds],
    anchor: event.anchor === null ? null : { ...event.anchor },
    results: event.results.map((result) => ({ ...result })),
  };
}

const millisecondsPerSecond = 1000;
