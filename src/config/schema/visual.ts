import {
  assertArray,
  assertExactKeys,
  assertNumber,
  assertPlainObject,
  assertRecord,
  assertString,
  fail,
  requireField,
} from "./common";

export interface VisualConfig {
  palette: {
    elements: Record<string, PaletteEntry>;
    fusedElements: Record<string, PaletteEntry>;
    surface: Record<string, string>;
    ink: Record<string, string>;
  };
  scene: VisualSceneConfig;
  battleUi: VisualBattleUiConfig;
  effectKeys: Record<string, string>;
  uiTokens: Record<string, string>;
}

export interface VisualSceneConfig {
  worldUnitsPerCanvasUnit: number;
  camera: {
    alphaDeg: number;
    betaDeg: number;
    radiusWorldUnits: number;
  };
  routeWidthCanvasUnits: number;
  slotRadiusCanvasUnits: number;
  coreRadiusCanvasUnits: number;
  paperMarginCanvasUnits: number;
  mapBackground: MapBackgroundConfig;
  inkBattlefield: InkBattlefieldVisualConfig;
  monsterInk: MonsterInkVisualConfig;
  combat: {
    monsterRadiusCanvasUnits: number;
    monsterLiftCanvasUnits: number;
    runeMarkerRadiusCanvasUnits: number;
    runeMarkerHeightCanvasUnits: number;
    fireLineWidthCanvasUnits: number;
    fireLineLiftCanvasUnits: number;
    fireLineLifetimeSeconds: number;
    coreHpBarWidthCanvasUnits: number;
    coreHpBarHeightCanvasUnits: number;
    coreHpBarLiftCanvasUnits: number;
    coreHpBarThicknessCanvasUnits: number;
    effects: {
      strokeWidthCanvasUnits: number;
      ringWidthCanvasUnits: number;
      liftCanvasUnits: number;
      burstLifetimeSeconds: number;
      statusPulseSeconds: number;
      opacity: number;
      segments: number;
    };
  };
}

export interface InkBattlefieldVisualConfig {
  colors: {
    paper: string;
    paperShadow: string;
    ink: string;
    routeWash: string;
    mountain: string;
    mist: string;
    warning: string;
  };
  mountainLayerOpacities: number[];
  mistOpacity: number;
  paperFiberOpacity: number;
  obstacleOpacity: number;
  routeWashOpacity: number;
  routeDryBrushWidthRatio: number;
  mountainHeightCanvasUnits: number;
  mountainDepthCanvasUnits: number;
  obstacleRadiusCanvasUnits: number;
  coreCriticalMaxRatio: number;
  coreDamagedMaxRatio: number;
}

export const cloudLayerAssets = {
  paper: "paper-grain",
  far: "far-mountains",
  mid: "mid-mountains",
  near: "near-ink",
} as const;
export type CloudLayerKey = keyof typeof cloudLayerAssets;
export type CloudAssetKey = (typeof cloudLayerAssets)[CloudLayerKey];
export interface CloudBackgroundLayer {
  assetKey: CloudAssetKey;
  tint: string;
  opacity: number;
  centerRatio: { x: number; y: number };
  sizeRatio: { width: number; height: number };
}
export interface MapBackgroundProfile {
  layers: Record<CloudLayerKey, CloudBackgroundLayer>;
  markers: { widthCanvasUnits: number; heightCanvasUnits: number; strokeCanvasUnits: number; inkColor: string; accentColor: string };
  platformEdge: { depthCanvasUnits: number; opacity: number; color: string };
}
export interface MapVisualObstacleLayout {
  gameplayEffect: false;
  clusters: { xRatio: number; zRatio: number; scale: number }[];
}
export interface MapBackgroundConfig {
  profiles: Record<string, MapBackgroundProfile>;
  obstacleLayouts: Record<string, MapVisualObstacleLayout>;
  legacyVisualBindings: Record<string, { mapFamilyId: string; obstacleLayoutId: string }>;
}

function backgroundRange(value: unknown, path: string, min: number, max: number): number {
  const number = assertNumber(value, path);
  if (number < min || number > max) fail(path, `expected range [${min}, ${max}]`);
  return number;
}

function backgroundColor(value: unknown, path: string): string {
  const color = assertString(value, path);
  if (!/^#[0-9a-f]{6}$/i.test(color)) fail(path, "expected six-digit hex color");
  return color;
}

function validateBackgroundLayer(value: unknown, path: string, key: CloudLayerKey): CloudBackgroundLayer {
  const obj = assertPlainObject(value, path);
  assertExactKeys(obj, path, ["assetKey", "tint", "opacity", "centerRatio", "sizeRatio"]);
  if (obj.assetKey !== cloudLayerAssets[key]) fail(`${path}.assetKey`, `expected ${cloudLayerAssets[key]}`);
  const center = assertPlainObject(obj.centerRatio, `${path}.centerRatio`);
  const size = assertPlainObject(obj.sizeRatio, `${path}.sizeRatio`);
  assertExactKeys(center, `${path}.centerRatio`, ["x", "y"]);
  assertExactKeys(size, `${path}.sizeRatio`, ["width", "height"]);
  return {
    assetKey: cloudLayerAssets[key],
    tint: backgroundColor(obj.tint, `${path}.tint`),
    opacity: backgroundRange(obj.opacity, `${path}.opacity`, 0, 1),
    centerRatio: { x: backgroundRange(center.x, `${path}.centerRatio.x`, 0, 1), y: backgroundRange(center.y, `${path}.centerRatio.y`, 0, 1) },
    sizeRatio: { width: backgroundRange(size.width, `${path}.sizeRatio.width`, 0.05, 4), height: backgroundRange(size.height, `${path}.sizeRatio.height`, 0.05, 4) },
  };
}

function validateMapBackground(value: unknown): MapBackgroundConfig {
  const path = "visual.scene.mapBackground";
  const obj = assertPlainObject(value, path);
  assertExactKeys(obj, path, ["profiles", "obstacleLayouts", "legacyVisualBindings"]);
  return {
    profiles: assertRecord(obj.profiles, `${path}.profiles`, (value, path) => {
      const profile = assertPlainObject(value, path);
      assertExactKeys(profile, path, ["layers", "markers", "platformEdge"]);
      const layers = assertPlainObject(profile.layers, `${path}.layers`);
      assertExactKeys(layers, `${path}.layers`, Object.keys(cloudLayerAssets));
      const markers = assertPlainObject(profile.markers, `${path}.markers`);
      assertExactKeys(markers, `${path}.markers`, ["widthCanvasUnits", "heightCanvasUnits", "strokeCanvasUnits", "inkColor", "accentColor"]);
      const edge = assertPlainObject(profile.platformEdge, `${path}.platformEdge`);
      assertExactKeys(edge, `${path}.platformEdge`, ["depthCanvasUnits", "opacity", "color"]);
      return {
        layers: {
          paper: validateBackgroundLayer(layers.paper, `${path}.layers.paper`, "paper"),
          far: validateBackgroundLayer(layers.far, `${path}.layers.far`, "far"),
          mid: validateBackgroundLayer(layers.mid, `${path}.layers.mid`, "mid"),
          near: validateBackgroundLayer(layers.near, `${path}.layers.near`, "near"),
        },
        markers: {
          widthCanvasUnits: backgroundRange(markers.widthCanvasUnits, `${path}.markers.widthCanvasUnits`, 20, 80),
          heightCanvasUnits: backgroundRange(markers.heightCanvasUnits, `${path}.markers.heightCanvasUnits`, 30, 100),
          strokeCanvasUnits: backgroundRange(markers.strokeCanvasUnits, `${path}.markers.strokeCanvasUnits`, 1, 6),
          inkColor: backgroundColor(markers.inkColor, `${path}.markers.inkColor`),
          accentColor: backgroundColor(markers.accentColor, `${path}.markers.accentColor`),
        },
        platformEdge: {
          depthCanvasUnits: backgroundRange(edge.depthCanvasUnits, `${path}.platformEdge.depthCanvasUnits`, 1, 30),
          opacity: backgroundRange(edge.opacity, `${path}.platformEdge.opacity`, 0, 0.6),
          color: backgroundColor(edge.color, `${path}.platformEdge.color`),
        },
      };
    }),
    obstacleLayouts: assertRecord(obj.obstacleLayouts, `${path}.obstacleLayouts`, (value, path) => {
      const layout = assertPlainObject(value, path);
      assertExactKeys(layout, path, ["gameplayEffect", "clusters"]);
      if (layout.gameplayEffect !== false) fail(`${path}.gameplayEffect`, "must be false");
      const clusters = assertArray(layout.clusters, `${path}.clusters`, (value, path) => {
        const cluster = assertPlainObject(value, path);
        assertExactKeys(cluster, path, ["xRatio", "zRatio", "scale"]);
        const xRatio = backgroundRange(cluster.xRatio, `${path}.xRatio`, -0.6, 0.6);
        const zRatio = backgroundRange(cluster.zRatio, `${path}.zRatio`, -0.6, 0.6);
        if (Math.abs(xRatio) < 0.38 && Math.abs(zRatio) < 0.38) fail(path, "cluster must remain peripheral");
        return { xRatio, zRatio, scale: backgroundRange(cluster.scale, `${path}.scale`, 0.1, 2) };
      });
      if (clusters.length > 8) fail(`${path}.clusters`, "at most eight clusters");
      return { gameplayEffect: false, clusters };
    }),
    legacyVisualBindings: assertRecord(obj.legacyVisualBindings, `${path}.legacyVisualBindings`, (value, path) => {
      const binding = assertPlainObject(value, path);
      assertExactKeys(binding, path, ["mapFamilyId", "obstacleLayoutId"]);
      return { mapFamilyId: assertString(binding.mapFamilyId, `${path}.mapFamilyId`), obstacleLayoutId: assertString(binding.obstacleLayoutId, `${path}.obstacleLayoutId`) };
    }),
  };
}

export interface MonsterInkProfile {
  silhouette: string;
  scale: number;
  eyeCount: number;
  limbCount: number;
  bodyLength: number;
  bodyHeight: number;
  headScale: number;
  posture: number;
}

export interface MonsterInkVisualConfig {
  inkColor: string;
  eyeColor: string;
  shieldColor: string;
  shieldOpacity: number;
  elementWashOpacity: number;
  strokeRadiusRatio: number;
  profiles: Record<string, MonsterInkProfile>;
}

export interface VisualBattleUiConfig {
  zIndex: number;
  hudMarginPx: number;
  panelPaddingPx: number;
  panelGapPx: number;
  controlRadiusPx: number;
  buttonHeightPx: number;
  iconSizePx: number;
  lingjiButtonSizePx: number;
  menuWidthPx: number;
  runeCardWidthPx: number;
  runeCardHeightPx: number;
  drawOverlayPaddingPx: number;
  drawPaperMaxWidthPx: number;
  drawPaperMaxHeightPx: number;
  drawStrokeWidthPx: number;
  drawTemplateStrokeWidthPx: number;
  feedbackDurationMs: number;
  cooldownRefreshMs: number;
  scrimOpacity: number;
  paperOpacity: number;
  disabledOpacity: number;
  intelCompactWidthPx: number;
}

export interface PaletteEntry {
  name: string;
  primary: string;
  secondary: string | null;
  usage: string;
}

export function validateVisualConfig(value: unknown): VisualConfig {
  const obj = assertPlainObject(value, "visual");
  assertExactKeys(obj, "visual", ["palette", "scene", "battleUi", "effectKeys", "uiTokens"]);

  return {
    palette: validatePalette(requireField(obj, "palette", "visual")),
    scene: validateSceneConfig(requireField(obj, "scene", "visual")),
    battleUi: validateBattleUiConfig(requireField(obj, "battleUi", "visual")),
    effectKeys: assertRecord(requireField(obj, "effectKeys", "visual"), "visual.effectKeys", (item, path) =>
      assertString(item, path),
    ),
    uiTokens: assertRecord(requireField(obj, "uiTokens", "visual"), "visual.uiTokens", (item, path) =>
      assertString(item, path),
    ),
  };
}

function validateBattleUiConfig(value: unknown): VisualBattleUiConfig {
  const obj = assertPlainObject(value, "visual.battleUi");
  assertExactKeys(obj, "visual.battleUi", [
    "zIndex",
    "hudMarginPx",
    "panelPaddingPx",
    "panelGapPx",
    "controlRadiusPx",
    "buttonHeightPx",
    "iconSizePx",
    "lingjiButtonSizePx",
    "menuWidthPx",
    "runeCardWidthPx",
    "runeCardHeightPx",
    "drawOverlayPaddingPx",
    "drawPaperMaxWidthPx",
    "drawPaperMaxHeightPx",
    "drawStrokeWidthPx",
    "drawTemplateStrokeWidthPx",
    "feedbackDurationMs",
    "cooldownRefreshMs",
    "scrimOpacity",
    "paperOpacity",
    "disabledOpacity",
    "intelCompactWidthPx",
  ]);

  return {
    zIndex: assertPositiveNumber(obj.zIndex, "visual.battleUi.zIndex"),
    hudMarginPx: assertPositiveNumber(obj.hudMarginPx, "visual.battleUi.hudMarginPx"),
    panelPaddingPx: assertPositiveNumber(obj.panelPaddingPx, "visual.battleUi.panelPaddingPx"),
    panelGapPx: assertPositiveNumber(obj.panelGapPx, "visual.battleUi.panelGapPx"),
    controlRadiusPx: assertPositiveNumber(obj.controlRadiusPx, "visual.battleUi.controlRadiusPx"),
    buttonHeightPx: assertPositiveNumber(obj.buttonHeightPx, "visual.battleUi.buttonHeightPx"),
    iconSizePx: assertPositiveNumber(obj.iconSizePx, "visual.battleUi.iconSizePx"),
    lingjiButtonSizePx: assertPositiveNumber(obj.lingjiButtonSizePx, "visual.battleUi.lingjiButtonSizePx"),
    menuWidthPx: assertPositiveNumber(obj.menuWidthPx, "visual.battleUi.menuWidthPx"),
    runeCardWidthPx: assertPositiveNumber(obj.runeCardWidthPx, "visual.battleUi.runeCardWidthPx"),
    runeCardHeightPx: assertPositiveNumber(obj.runeCardHeightPx, "visual.battleUi.runeCardHeightPx"),
    drawOverlayPaddingPx: assertPositiveNumber(obj.drawOverlayPaddingPx, "visual.battleUi.drawOverlayPaddingPx"),
    drawPaperMaxWidthPx: assertPositiveNumber(obj.drawPaperMaxWidthPx, "visual.battleUi.drawPaperMaxWidthPx"),
    drawPaperMaxHeightPx: assertPositiveNumber(obj.drawPaperMaxHeightPx, "visual.battleUi.drawPaperMaxHeightPx"),
    drawStrokeWidthPx: assertPositiveNumber(obj.drawStrokeWidthPx, "visual.battleUi.drawStrokeWidthPx"),
    drawTemplateStrokeWidthPx: assertPositiveNumber(
      obj.drawTemplateStrokeWidthPx,
      "visual.battleUi.drawTemplateStrokeWidthPx",
    ),
    feedbackDurationMs: assertPositiveNumber(obj.feedbackDurationMs, "visual.battleUi.feedbackDurationMs"),
    cooldownRefreshMs: assertPositiveNumber(obj.cooldownRefreshMs, "visual.battleUi.cooldownRefreshMs"),
    scrimOpacity: assertUnitNumber(obj.scrimOpacity, "visual.battleUi.scrimOpacity"),
    paperOpacity: assertUnitNumber(obj.paperOpacity, "visual.battleUi.paperOpacity"),
    disabledOpacity: assertUnitNumber(obj.disabledOpacity, "visual.battleUi.disabledOpacity"),
    intelCompactWidthPx: assertPositiveNumber(obj.intelCompactWidthPx, "visual.battleUi.intelCompactWidthPx"),
  };
}

function validateSceneConfig(value: unknown): VisualSceneConfig {
  const obj = assertPlainObject(value, "visual.scene");
  assertExactKeys(obj, "visual.scene", [
    "worldUnitsPerCanvasUnit",
    "camera",
    "routeWidthCanvasUnits",
    "slotRadiusCanvasUnits",
    "coreRadiusCanvasUnits",
    "paperMarginCanvasUnits",
    "mapBackground",
    "inkBattlefield",
    "monsterInk",
    "combat",
  ]);

  return {
    worldUnitsPerCanvasUnit: assertPositiveNumber(
      obj.worldUnitsPerCanvasUnit,
      "visual.scene.worldUnitsPerCanvasUnit",
    ),
    camera: validateSceneCamera(requireField(obj, "camera", "visual.scene")),
    routeWidthCanvasUnits: assertPositiveNumber(obj.routeWidthCanvasUnits, "visual.scene.routeWidthCanvasUnits"),
    slotRadiusCanvasUnits: assertPositiveNumber(obj.slotRadiusCanvasUnits, "visual.scene.slotRadiusCanvasUnits"),
    coreRadiusCanvasUnits: assertPositiveNumber(obj.coreRadiusCanvasUnits, "visual.scene.coreRadiusCanvasUnits"),
    paperMarginCanvasUnits: assertPositiveNumber(obj.paperMarginCanvasUnits, "visual.scene.paperMarginCanvasUnits"),
    mapBackground: validateMapBackground(requireField(obj, "mapBackground", "visual.scene")),
    inkBattlefield: validateInkBattlefieldConfig(
      requireField(obj, "inkBattlefield", "visual.scene"),
    ),
    monsterInk: validateMonsterInkConfig(requireField(obj, "monsterInk", "visual.scene")),
    combat: validateCombatSceneConfig(requireField(obj, "combat", "visual.scene")),
  };
}

function validateInkBattlefieldConfig(value: unknown): InkBattlefieldVisualConfig {
  const obj = assertPlainObject(value, "visual.scene.inkBattlefield");
  assertExactKeys(obj, "visual.scene.inkBattlefield", [
    "colors",
    "mountainLayerOpacities",
    "mistOpacity",
    "paperFiberOpacity",
    "obstacleOpacity",
    "routeWashOpacity",
    "routeDryBrushWidthRatio",
    "mountainHeightCanvasUnits",
    "mountainDepthCanvasUnits",
    "obstacleRadiusCanvasUnits",
    "coreCriticalMaxRatio",
    "coreDamagedMaxRatio",
  ]);
  const colorsObject = assertPlainObject(obj.colors, "visual.scene.inkBattlefield.colors");
  assertExactKeys(colorsObject, "visual.scene.inkBattlefield.colors", [
    "paper",
    "paperShadow",
    "ink",
    "routeWash",
    "mountain",
    "mist",
    "warning",
  ]);
  const colors = {
    paper: assertHexColor(colorsObject.paper, "visual.scene.inkBattlefield.colors.paper"),
    paperShadow: assertHexColor(colorsObject.paperShadow, "visual.scene.inkBattlefield.colors.paperShadow"),
    ink: assertHexColor(colorsObject.ink, "visual.scene.inkBattlefield.colors.ink"),
    routeWash: assertHexColor(colorsObject.routeWash, "visual.scene.inkBattlefield.colors.routeWash"),
    mountain: assertHexColor(colorsObject.mountain, "visual.scene.inkBattlefield.colors.mountain"),
    mist: assertHexColor(colorsObject.mist, "visual.scene.inkBattlefield.colors.mist"),
    warning: assertHexColor(colorsObject.warning, "visual.scene.inkBattlefield.colors.warning"),
  };
  const mountainLayerOpacities = assertArray(
    obj.mountainLayerOpacities,
    "visual.scene.inkBattlefield.mountainLayerOpacities",
    assertUnitNumber,
  );
  if (mountainLayerOpacities.length !== 3) {
    fail("visual.scene.inkBattlefield.mountainLayerOpacities", "expected exactly three layers");
  }
  const coreCriticalMaxRatio = assertUnitNumber(
    obj.coreCriticalMaxRatio,
    "visual.scene.inkBattlefield.coreCriticalMaxRatio",
  );
  const coreDamagedMaxRatio = assertUnitNumber(
    obj.coreDamagedMaxRatio,
    "visual.scene.inkBattlefield.coreDamagedMaxRatio",
  );
  if (coreCriticalMaxRatio >= coreDamagedMaxRatio) {
    fail("visual.scene.inkBattlefield", "coreCriticalMaxRatio must be below coreDamagedMaxRatio");
  }
  return {
    colors,
    mountainLayerOpacities,
    mistOpacity: assertUnitNumber(obj.mistOpacity, "visual.scene.inkBattlefield.mistOpacity"),
    paperFiberOpacity: assertUnitNumber(
      obj.paperFiberOpacity,
      "visual.scene.inkBattlefield.paperFiberOpacity",
    ),
    obstacleOpacity: assertUnitNumber(obj.obstacleOpacity, "visual.scene.inkBattlefield.obstacleOpacity"),
    routeWashOpacity: assertUnitNumber(obj.routeWashOpacity, "visual.scene.inkBattlefield.routeWashOpacity"),
    routeDryBrushWidthRatio: assertPositiveNumber(
      obj.routeDryBrushWidthRatio,
      "visual.scene.inkBattlefield.routeDryBrushWidthRatio",
    ),
    mountainHeightCanvasUnits: assertPositiveNumber(
      obj.mountainHeightCanvasUnits,
      "visual.scene.inkBattlefield.mountainHeightCanvasUnits",
    ),
    mountainDepthCanvasUnits: assertPositiveNumber(
      obj.mountainDepthCanvasUnits,
      "visual.scene.inkBattlefield.mountainDepthCanvasUnits",
    ),
    obstacleRadiusCanvasUnits: assertPositiveNumber(
      obj.obstacleRadiusCanvasUnits,
      "visual.scene.inkBattlefield.obstacleRadiusCanvasUnits",
    ),
    coreCriticalMaxRatio,
    coreDamagedMaxRatio,
  };
}

function validateMonsterInkConfig(value: unknown): MonsterInkVisualConfig {
  const obj = assertPlainObject(value, "visual.scene.monsterInk");
  assertExactKeys(obj, "visual.scene.monsterInk", [
    "inkColor",
    "eyeColor",
    "shieldColor",
    "shieldOpacity",
    "elementWashOpacity",
    "strokeRadiusRatio",
    "profiles",
  ]);
  return {
    inkColor: assertHexColor(obj.inkColor, "visual.scene.monsterInk.inkColor"),
    eyeColor: assertHexColor(obj.eyeColor, "visual.scene.monsterInk.eyeColor"),
    shieldColor: assertHexColor(obj.shieldColor, "visual.scene.monsterInk.shieldColor"),
    shieldOpacity: assertUnitNumber(obj.shieldOpacity, "visual.scene.monsterInk.shieldOpacity"),
    elementWashOpacity: assertUnitNumber(
      obj.elementWashOpacity,
      "visual.scene.monsterInk.elementWashOpacity",
    ),
    strokeRadiusRatio: assertPositiveNumber(obj.strokeRadiusRatio, "visual.scene.monsterInk.strokeRadiusRatio"),
    profiles: assertRecord(obj.profiles, "visual.scene.monsterInk.profiles", validateMonsterInkProfile),
  };
}

function validateMonsterInkProfile(value: unknown, path: string): MonsterInkProfile {
  const obj = assertPlainObject(value, path);
  assertExactKeys(obj, path, [
    "silhouette",
    "scale",
    "eyeCount",
    "limbCount",
    "bodyLength",
    "bodyHeight",
    "headScale",
    "posture",
  ]);
  const eyeCount = assertPositiveInteger(obj.eyeCount, `${path}.eyeCount`);
  const limbCount = assertPositiveInteger(obj.limbCount, `${path}.limbCount`);
  return {
    silhouette: assertString(obj.silhouette, `${path}.silhouette`),
    scale: assertPositiveNumber(obj.scale, `${path}.scale`),
    eyeCount,
    limbCount,
    bodyLength: assertPositiveNumber(obj.bodyLength, `${path}.bodyLength`),
    bodyHeight: assertPositiveNumber(obj.bodyHeight, `${path}.bodyHeight`),
    headScale: assertPositiveNumber(obj.headScale, `${path}.headScale`),
    posture: assertNumber(obj.posture, `${path}.posture`),
  };
}

function assertHexColor(value: unknown, path: string): string {
  const color = assertString(value, path);
  if (!/^#[0-9A-F]{6}$/i.test(color)) fail(path, "expected six-digit hex color");
  return color;
}

function assertPositiveInteger(value: unknown, path: string): number {
  const number = assertPositiveNumber(value, path);
  if (!Number.isInteger(number)) fail(path, "expected positive integer");
  return number;
}

function validateCombatSceneConfig(value: unknown): VisualSceneConfig["combat"] {
  const obj = assertPlainObject(value, "visual.scene.combat");
  assertExactKeys(obj, "visual.scene.combat", [
    "monsterRadiusCanvasUnits",
    "monsterLiftCanvasUnits",
    "runeMarkerRadiusCanvasUnits",
    "runeMarkerHeightCanvasUnits",
    "fireLineWidthCanvasUnits",
    "fireLineLiftCanvasUnits",
    "fireLineLifetimeSeconds",
    "coreHpBarWidthCanvasUnits",
    "coreHpBarHeightCanvasUnits",
    "coreHpBarLiftCanvasUnits",
    "coreHpBarThicknessCanvasUnits",
    "effects",
  ]);

  return {
    monsterRadiusCanvasUnits: assertPositiveNumber(
      obj.monsterRadiusCanvasUnits,
      "visual.scene.combat.monsterRadiusCanvasUnits",
    ),
    monsterLiftCanvasUnits: assertPositiveNumber(
      obj.monsterLiftCanvasUnits,
      "visual.scene.combat.monsterLiftCanvasUnits",
    ),
    runeMarkerRadiusCanvasUnits: assertPositiveNumber(
      obj.runeMarkerRadiusCanvasUnits,
      "visual.scene.combat.runeMarkerRadiusCanvasUnits",
    ),
    runeMarkerHeightCanvasUnits: assertPositiveNumber(
      obj.runeMarkerHeightCanvasUnits,
      "visual.scene.combat.runeMarkerHeightCanvasUnits",
    ),
    fireLineWidthCanvasUnits: assertPositiveNumber(
      obj.fireLineWidthCanvasUnits,
      "visual.scene.combat.fireLineWidthCanvasUnits",
    ),
    fireLineLiftCanvasUnits: assertPositiveNumber(
      obj.fireLineLiftCanvasUnits,
      "visual.scene.combat.fireLineLiftCanvasUnits",
    ),
    fireLineLifetimeSeconds: assertPositiveNumber(
      obj.fireLineLifetimeSeconds,
      "visual.scene.combat.fireLineLifetimeSeconds",
    ),
    coreHpBarWidthCanvasUnits: assertPositiveNumber(
      obj.coreHpBarWidthCanvasUnits,
      "visual.scene.combat.coreHpBarWidthCanvasUnits",
    ),
    coreHpBarHeightCanvasUnits: assertPositiveNumber(
      obj.coreHpBarHeightCanvasUnits,
      "visual.scene.combat.coreHpBarHeightCanvasUnits",
    ),
    coreHpBarLiftCanvasUnits: assertPositiveNumber(
      obj.coreHpBarLiftCanvasUnits,
      "visual.scene.combat.coreHpBarLiftCanvasUnits",
    ),
    coreHpBarThicknessCanvasUnits: assertPositiveNumber(
      obj.coreHpBarThicknessCanvasUnits,
      "visual.scene.combat.coreHpBarThicknessCanvasUnits",
    ),
    effects: validateCombatEffectsConfig(
      requireField(obj, "effects", "visual.scene.combat"),
    ),
  };
}

function validateCombatEffectsConfig(
  value: unknown,
): VisualSceneConfig["combat"]["effects"] {
  const obj = assertPlainObject(value, "visual.scene.combat.effects");
  assertExactKeys(obj, "visual.scene.combat.effects", [
    "strokeWidthCanvasUnits",
    "ringWidthCanvasUnits",
    "liftCanvasUnits",
    "burstLifetimeSeconds",
    "statusPulseSeconds",
    "opacity",
    "segments",
  ]);
  const opacity = assertUnitNumber(
    obj.opacity,
    "visual.scene.combat.effects.opacity",
  );
  if (opacity <= 0) {
    fail("visual.scene.combat.effects.opacity", "expected number in (0,1]");
  }
  const segments = assertPositiveNumber(
    obj.segments,
    "visual.scene.combat.effects.segments",
  );
  if (!Number.isInteger(segments)) {
    fail("visual.scene.combat.effects.segments", "expected positive integer");
  }

  return {
    strokeWidthCanvasUnits: assertPositiveNumber(
      obj.strokeWidthCanvasUnits,
      "visual.scene.combat.effects.strokeWidthCanvasUnits",
    ),
    ringWidthCanvasUnits: assertPositiveNumber(
      obj.ringWidthCanvasUnits,
      "visual.scene.combat.effects.ringWidthCanvasUnits",
    ),
    liftCanvasUnits: assertPositiveNumber(
      obj.liftCanvasUnits,
      "visual.scene.combat.effects.liftCanvasUnits",
    ),
    burstLifetimeSeconds: assertPositiveNumber(
      obj.burstLifetimeSeconds,
      "visual.scene.combat.effects.burstLifetimeSeconds",
    ),
    statusPulseSeconds: assertPositiveNumber(
      obj.statusPulseSeconds,
      "visual.scene.combat.effects.statusPulseSeconds",
    ),
    opacity,
    segments,
  };
}

function validateSceneCamera(value: unknown): VisualSceneConfig["camera"] {
  const obj = assertPlainObject(value, "visual.scene.camera");
  assertExactKeys(obj, "visual.scene.camera", ["alphaDeg", "betaDeg", "radiusWorldUnits"]);

  return {
    alphaDeg: assertPositiveNumber(obj.alphaDeg, "visual.scene.camera.alphaDeg"),
    betaDeg: assertPositiveNumber(obj.betaDeg, "visual.scene.camera.betaDeg"),
    radiusWorldUnits: assertPositiveNumber(obj.radiusWorldUnits, "visual.scene.camera.radiusWorldUnits"),
  };
}

function validatePalette(value: unknown): VisualConfig["palette"] {
  const obj = assertPlainObject(value, "visual.palette");
  assertExactKeys(obj, "visual.palette", ["elements", "fusedElements", "surface", "ink"]);

  return {
    elements: assertRecord(obj.elements, "visual.palette.elements", validatePaletteEntry),
    fusedElements: assertRecord(obj.fusedElements, "visual.palette.fusedElements", validatePaletteEntry),
    surface: assertRecord(obj.surface, "visual.palette.surface", (item, path) => assertString(item, path)),
    ink: assertRecord(obj.ink, "visual.palette.ink", (item, path) => assertString(item, path)),
  };
}

function validatePaletteEntry(value: unknown, path: string): PaletteEntry {
  const obj = assertPlainObject(value, path);
  assertExactKeys(obj, path, ["name", "primary", "secondary", "usage"]);

  return {
    name: assertString(obj.name, `${path}.name`),
    primary: assertString(obj.primary, `${path}.primary`),
    secondary: obj.secondary === null ? null : assertString(obj.secondary, `${path}.secondary`),
    usage: assertString(obj.usage, `${path}.usage`),
  };
}

function assertPositiveNumber(value: unknown, path: string): number {
  const number = assertNumber(value, path);
  if (number <= 0) {
    fail(path, "expected positive number");
  }

  return number;
}

function assertUnitNumber(value: unknown, path: string): number {
  const number = assertNumber(value, path);
  if (number < 0 || number > 1) {
    fail(path, "expected number in [0,1]");
  }

  return number;
}
