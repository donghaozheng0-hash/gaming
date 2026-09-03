export const MAP_GEN_VERSIONS = [1, 2] as const;

export type MapGenVersion = (typeof MAP_GEN_VERSIONS)[number];

/** Explicit, replayable request passed through the infinite battle runtime. */
export interface MapGenerationSpec {
  mapGenVersion: MapGenVersion;
  seed: number;
  poolId: string;
}

/** Identities produced by map generation v2 without changing legacy geometry. */
export interface MapGenerationEnvelope {
  mapGenVersion: 2;
  mapFamilyId: string;
  pathTopologyId: string;
  obstacleLayoutId: string;
  transformId: string;
  leylineId: string;
  specialLayerRuleId: string;
}

export interface GeneratedMapPoint {
  x: number;
  y: number;
}

export interface GeneratedMapOpenSlot {
  slotTypeId: string;
  element: string;
  position: GeneratedMapPoint;
}

/** The complete observable v1 payload; v2 deliberately preserves this projection. */
export interface GeneratedMapProjection {
  poolId: string;
  templateId: string;
  archetype: string;
  routes: GeneratedMapPoint[][];
  openSlots: GeneratedMapOpenSlot[];
}

export interface GeneratedMapV2 extends GeneratedMapProjection {
  generation: MapGenerationEnvelope;
}
