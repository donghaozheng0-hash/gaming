import type { GameConfig } from "../../../config";
import {
  type GeneratedMapOpenSlot,
  type GeneratedMapPoint,
  type GeneratedMapProjection,
  type GeneratedMapV2,
  type MapGenerationSpec,
} from "./MapGenerationSpec";
import { createMapDomainRng, createRng } from "./rng";

export type GeneratedMap = GeneratedMapProjection | GeneratedMapV2;
export type OpenSlot = GeneratedMapOpenSlot;
export type Vec2 = GeneratedMapPoint;
export type { GeneratedMapV2, MapGenerationEnvelope } from "./MapGenerationSpec";

type MapPool = GameConfig["maps"]["mapPools"][number];
type PathTemplate = MapPool["pathTemplates"][number];
type CandidateSlot = PathTemplate["candidateSlots"][number];
type OpenSlotCountRange = GameConfig["maps"]["randomization"]["openSlotCountRange"];

interface GenerateMapOptions {
  config: GameConfig;
  seed?: number;
  poolId?: string;
  mapGeneration?: MapGenerationSpec;
}

export function generateMap(opts: GenerateMapOptions): GeneratedMap {
  if (opts.mapGeneration?.mapGenVersion === 2) {
    return generateMapV2(opts);
  }
  const config = opts.config;
  const seed = resolveV1Seed(opts);
  const pool = resolveV1Pool(opts);
  const rng = createRng(seed);
  const template = choose(pool.pathTemplates, rng, `maps.mapPools.${pool.id}.pathTemplates`);
  const openSlotCountRange = template.openSlotCountRange ?? config.maps.randomization.openSlotCountRange;
  const openSlotCount = chooseOpenSlotCount(openSlotCountRange, rng);
  const selectedSlots = selectOpenSlots(template, openSlotCount, rng);
  const openSlots = assignElements(selectedSlots, config.maps.randomization.elementPool, rng);

  return {
    poolId: pool.id,
    templateId: template.id,
    archetype: template.archetype,
    routes: copyRoutes(template.routes),
    openSlots,
  };
}

function generateMapV2(opts: GenerateMapOptions): GeneratedMapV2 {
  const config = opts.config;
  const mapGeneration = requireV2Spec(opts);
  const pool = findPool(config, mapGeneration.poolId);
  const v2 = config.maps.generation.v2;
  const mapFamilyRng = createMapDomainRng(mapGeneration.seed, "mapFamily");
  const pathTopologyRng = createMapDomainRng(mapGeneration.seed, "pathTopology");
  const obstacleLayoutRng = createMapDomainRng(mapGeneration.seed, "obstacleLayout");
  const transformRng = createMapDomainRng(mapGeneration.seed, "transform");
  const slotRng = createMapDomainRng(mapGeneration.seed, "slot");
  const leylineRng = createMapDomainRng(mapGeneration.seed, "leyline");
  const specialLayerRng = createMapDomainRng(mapGeneration.seed, "specialLayer");
  const mapFamilyId = choose(v2.mapFamilyIds, mapFamilyRng, "maps.generation.v2.mapFamilyIds");
  const template = choose(pool.pathTemplates, pathTopologyRng, `maps.mapPools.${pool.id}.pathTemplates`);
  const obstacleLayoutId = choose(
    v2.obstacleLayoutIds,
    obstacleLayoutRng,
    "maps.generation.v2.obstacleLayoutIds",
  );
  const transformId = choose(v2.transformIds, transformRng, "maps.generation.v2.transformIds");
  const openSlotCount = chooseOpenSlotCount(
    template.openSlotCountRange ?? config.maps.randomization.openSlotCountRange,
    slotRng,
  );
  const selectedSlots = selectOpenSlots(template, openSlotCount, slotRng);
  const openSlots = assignElements(selectedSlots, config.maps.randomization.elementPool, slotRng);
  const leylineId = choose(v2.leylineIds, leylineRng, "maps.generation.v2.leylineIds");
  const specialLayerRuleId = choose(
    v2.specialLayerRuleIds,
    specialLayerRng,
    "maps.generation.v2.specialLayerRuleIds",
  );
  return {
    poolId: pool.id,
    templateId: template.id,
    archetype: template.archetype,
    routes: copyRoutes(template.routes),
    openSlots,
    generation: {
      mapGenVersion: 2,
      mapFamilyId,
      pathTopologyId: template.id,
      obstacleLayoutId,
      transformId,
      leylineId,
      specialLayerRuleId,
    },
  };
}

function resolveV1Seed(opts: GenerateMapOptions): number {
  const spec = opts.mapGeneration;
  if (spec !== undefined && spec.mapGenVersion !== 1) {
    throw new Error(`unsupported map generation version ${String(spec.mapGenVersion)}`);
  }
  const seed = spec?.seed ?? opts.seed;
  if (seed === undefined) throw new Error("map seed is required");
  if (opts.seed !== undefined && spec !== undefined && opts.seed !== spec.seed) {
    throw new Error(`map seed conflict: legacy ${opts.seed} != envelope ${spec.seed}`);
  }
  assertSafeSeed(seed);
  return seed;
}

function resolveV1Pool(opts: GenerateMapOptions): MapPool {
  const spec = opts.mapGeneration;
  if (opts.poolId !== undefined && spec !== undefined && opts.poolId !== spec.poolId) {
    throw new Error(`map pool conflict: legacy "${opts.poolId}" != envelope "${spec.poolId}"`);
  }
  const poolId = spec?.poolId ?? opts.poolId ?? opts.config.maps.mapPools[0]?.id;
  if (poolId === undefined) throw new Error("maps.mapPools must contain at least one pool");
  return findPool(opts.config, poolId);
}

function requireV2Spec(opts: GenerateMapOptions): MapGenerationSpec & { mapGenVersion: 2 } {
  const spec = opts.mapGeneration;
  if (spec === undefined || spec.mapGenVersion !== 2) {
    throw new Error(`unsupported map generation version ${String(spec?.mapGenVersion)}`);
  }
  if (opts.seed !== undefined && opts.seed !== spec.seed) {
    throw new Error(`map seed conflict: legacy ${opts.seed} != envelope ${spec.seed}`);
  }
  if (opts.poolId !== undefined && opts.poolId !== spec.poolId) {
    throw new Error(`map pool conflict: legacy "${opts.poolId}" != envelope "${spec.poolId}"`);
  }
  assertSafeSeed(spec.seed);
  return {
    mapGenVersion: 2,
    seed: spec.seed,
    poolId: spec.poolId,
  };
}

function findPool(config: GameConfig, poolId: string): MapPool {
  const pool = config.maps.mapPools.find((candidate) => candidate.id === poolId);
  if (pool === undefined) throw new Error(`maps.mapPools unknown pool "${poolId}"`);
  return pool;
}

function assertSafeSeed(seed: number): void {
  if (!Number.isSafeInteger(seed)) throw new Error("map seed must be a safe integer");
}

function chooseOpenSlotCount(range: OpenSlotCountRange, rng: () => number): number {
  return range.min + Math.floor(rng() * (range.max - range.min + 1));
}

function selectOpenSlots(template: PathTemplate, openSlotCount: number, rng: () => number): CandidateSlot[] {
  if (template.candidateSlots.length < openSlotCount) {
    throw new Error(`maps.pathTemplates.${template.id}.candidateSlots has too few slots`);
  }

  const candidates = [...template.candidateSlots];
  const selected: CandidateSlot[] = [];

  for (let index = 0; index < openSlotCount; index += 1) {
    const swapIndex = index + chooseIndex(candidates.length - index, rng);
    const chosen = candidates[swapIndex];
    candidates[swapIndex] = candidates[index];
    candidates[index] = chosen;
    selected.push(chosen);
  }

  return selected;
}

function assignElements(slots: CandidateSlot[], elementPool: readonly string[], rng: () => number): OpenSlot[] {
  return slots.map((slot) => ({
    slotTypeId: slot.slotTypeId,
    element: choose(elementPool, rng, "maps.randomization.elementPool"),
    position: copyVec2(slot.position),
  }));
}

function choose<T>(items: readonly T[], rng: () => number, path: string): T {
  if (items.length === 0) {
    throw new Error(`${path} must not be empty`);
  }

  return items[chooseIndex(items.length, rng)];
}

function chooseIndex(count: number, rng: () => number): number {
  if (count <= 0) {
    throw new Error("random selection count must be positive");
  }

  return Math.floor(rng() * count);
}

function copyRoutes(routes: readonly (readonly Vec2[])[]): Vec2[][] {
  return routes.map((route) => route.map(copyVec2));
}

function copyVec2(position: Vec2): Vec2 {
  return {
    x: position.x,
    y: position.y,
  };
}
