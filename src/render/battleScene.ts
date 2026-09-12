import type { Engine } from "@babylonjs/core";
import {
  ArcRotateCamera,
  Color3,
  Color4,
  HemisphericLight,
  Scene,
  Vector3,
} from "../app/babylon";
import type { GameConfig } from "../config";
import type { CombatLoadoutEntry, CombatSimulation } from "../game/battle/combat/CombatSimulation";
import type { GeneratedMap } from "../game/battle/map/MapGenerator";
import type { EventBus } from "../game/events/EventBus";
import { addCombatLayer } from "./combatLayer";
import { calculateBattlefieldFraming } from "./battlefieldFraming";
import { createInkBattlefield } from "./inkBattlefield";
import { resolveMapVisualSpec } from "./mapVisualSpec";
import { createCloudBackground } from "./cloudBackground";

type SceneConfig = GameConfig["visual"]["scene"];

export function createBattleScene(
  engine: Engine,
  deps: {
    config: GameConfig;
    map: GeneratedMap;
    simulation?: CombatSimulation;
    bus?: EventBus;
    loadout?: readonly CombatLoadoutEntry[];
  },
): Scene {
  const { config, map } = deps;
  const visualSpec = resolveMapVisualSpec(config, map);
  const scene = new Scene(engine);
  const paperColor = Color3.FromHexString(config.visual.scene.inkBattlefield.colors.paper);
  scene.clearColor = Color4.FromColor3(paperColor);

  const paperSize = paperWorldSize(config.maps.canvas, config.visual.scene);
  createInkBattlefield(scene, { config, map, visualSpec });
  try {
    if (deps.simulation !== undefined && deps.bus !== undefined && deps.loadout !== undefined) {
      addCombatLayer(scene, {
        config,
        map,
        simulation: deps.simulation,
        bus: deps.bus,
        loadout: deps.loadout,
      });
    }
    addCamera(scene, config.visual.scene, paperSize);
    createCloudBackground(scene, config, visualSpec);
    new HemisphericLight("light", new Vector3(0, 1, 0), scene);
    return scene;
  } catch (error: unknown) {
    scene.dispose();
    throw error;
  }
}

function addCamera(
  scene: Scene,
  visualScene: SceneConfig,
  paperSize: { width: number; height: number },
): void {
  const camera = new ArcRotateCamera(
    "camera",
    toRadians(visualScene.camera.alphaDeg),
    toRadians(visualScene.camera.betaDeg),
    visualScene.camera.radiusWorldUnits,
    Vector3.Zero(),
    scene,
  );
  camera.fov = 0.8;
  camera.setTarget(Vector3.Zero());

  const engine = scene.getEngine();
  let framedWidth = -1;
  let framedHeight = -1;
  const applyFraming = (): void => {
    const renderWidth = engine.getRenderWidth();
    const renderHeight = engine.getRenderHeight();
    if (renderWidth === framedWidth && renderHeight === framedHeight) return;
    if (renderWidth <= 16 || renderHeight <= 16) return;
    camera.radius = calculateBattlefieldFraming({
      baseRadiusWorldUnits: visualScene.camera.radiusWorldUnits,
      paperWidthWorldUnits: paperSize.width,
      paperHeightWorldUnits: paperSize.height,
      cameraAlphaRadians: camera.alpha,
      cameraBetaRadians: camera.beta,
      verticalFovRadians: camera.fov,
      renderWidthPx: renderWidth,
      renderHeightPx: renderHeight,
    }).radiusWorldUnits;
    framedWidth = renderWidth;
    framedHeight = renderHeight;
  };
  applyFraming();
  scene.onBeforeRenderObservable.add(applyFraming);
}

function paperWorldSize(
  canvas: GameConfig["maps"]["canvas"],
  visualScene: SceneConfig,
): { width: number; height: number } {
  const margin = visualScene.paperMarginCanvasUnits * 2;
  return {
    width: (canvas.widthUnits + margin) * visualScene.worldUnitsPerCanvasUnit,
    height: (canvas.heightUnits + margin) * visualScene.worldUnitsPerCanvasUnit,
  };
}

function toRadians(degrees: number): number {
  return degrees * Math.PI / 180;
}
