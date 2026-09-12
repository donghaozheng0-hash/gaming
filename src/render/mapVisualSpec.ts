import type { GameConfig } from "../config";
import { assertExactKeys, assertPlainObject, assertString } from "../config/schema/common";
import type { MapBackgroundProfile, MapVisualObstacleLayout } from "../config/schema/visual";
import type { GeneratedMap } from "../game/battle/map/MapGenerator";

export interface ResolvedMapVisualSpec {
  mapGenVersion: 1 | 2;
  mapFamilyId: string;
  obstacleLayoutId: string;
  profile: MapBackgroundProfile;
  obstacleLayout: MapVisualObstacleLayout;
}

/** Identity resolution is pure and must precede any Babylon allocation. */
export function resolveMapVisualSpec(config: GameConfig, map: GeneratedMap): ResolvedMapVisualSpec {
  const background = config.visual.scene.mapBackground;
  const pool = config.maps.mapPools.find((item) => item.id === map.poolId);
  if (!pool || !pool.pathTemplates.some((template) => template.id === map.templateId)) {
    throw new Error("map visual: unknown pool or topology");
  }
  let mapGenVersion: 1 | 2;
  let mapFamilyId: string;
  let obstacleLayoutId: string;
  if (!("generation" in map)) {
    const binding = Object.hasOwn(background.legacyVisualBindings, map.poolId)
      ? background.legacyVisualBindings[map.poolId] : undefined;
    if (!binding) throw new Error("map visual: legacy pool requires an explicit visual binding");
    mapGenVersion = 1;
    ({ mapFamilyId, obstacleLayoutId } = binding);
  } else {
    const envelope = assertPlainObject(map.generation, "map.generation");
    assertExactKeys(envelope, "map.generation", ["mapGenVersion", "mapFamilyId", "pathTopologyId", "obstacleLayoutId", "transformId", "leylineId", "specialLayerRuleId"]);
    if (envelope.mapGenVersion !== 2 || envelope.pathTopologyId !== map.templateId
      || envelope.transformId !== "identity" || envelope.leylineId !== "none" || envelope.specialLayerRuleId !== "none") {
      throw new Error("map visual: unsupported or incomplete v2 envelope");
    }
    mapGenVersion = 2;
    mapFamilyId = assertString(envelope.mapFamilyId, "map.generation.mapFamilyId");
    obstacleLayoutId = assertString(envelope.obstacleLayoutId, "map.generation.obstacleLayoutId");
  }
  const active = config.maps.generation.v2;
  if (!active.mapFamilyIds.includes(mapFamilyId) || !active.obstacleLayoutIds.includes(obstacleLayoutId)
    || !Object.hasOwn(background.profiles, mapFamilyId) || !Object.hasOwn(background.obstacleLayouts, obstacleLayoutId)) {
    throw new Error("map visual: unregistered family or obstacle layout");
  }
  return { mapGenVersion, mapFamilyId, obstacleLayoutId, profile: background.profiles[mapFamilyId], obstacleLayout: background.obstacleLayouts[obstacleLayoutId] };
}
