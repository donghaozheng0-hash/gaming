import {
  assertArray,
  assertBoolean,
  assertElementId,
  assertExactKeys,
  fail,
  assertNumber,
  assertPlainObject,
  assertString,
  requireField,
  type ElementId,
} from "./common";

const SUPPORTED_MAP_GEN_VERSIONS = [1, 2] as const;
const MAP_RNG_DOMAINS = [
  "mapFamily",
  "pathTopology",
  "obstacleLayout",
  "transform",
  "slot",
  "leyline",
  "specialLayer",
] as const;
const MAP_ID_KINDS = [
  "mapPool",
  "pathTopology",
  "slotType",
  "mapFamily",
  "obstacleLayout",
  "transform",
  "leyline",
  "specialLayer",
] as const;

export type MapGenVersion = (typeof SUPPORTED_MAP_GEN_VERSIONS)[number];
export type MapRngDomain = (typeof MAP_RNG_DOMAINS)[number];
export type MapIdKind = (typeof MAP_ID_KINDS)[number];

export interface MapConfig {
  generation: MapGenerationConfig;
  randomization: {
    pathTemplateSelection: string;
    openSlotCountRange: OpenSlotCountRange;
    elementAssignment: string;
    elementPool: ElementId[];
  };
  canvas: MapCanvas;
  candidateSlotTypes: CandidateSlotType[];
  mapFamilies: MapFamily[];
  obstacleLayouts: ObstacleLayout[];
  transforms: MapTransform[];
  leylineRules: LeylineRule[];
  specialLayerRules: SpecialLayerRule[];
  mapPools: MapPool[];
}

export interface MapGenerationConfig {
  currentMapGenVersion: MapGenVersion;
  supportedMapGenVersions: MapGenVersion[];
  rngDomains: MapRngDomain[];
  retiredIds: RetiredMapId[];
  v2: {
    poolId: string;
    mapFamilyIds: string[];
    obstacleLayoutIds: string[];
    transformIds: string[];
    leylineIds: string[];
    specialLayerRuleIds: string[];
  };
}

export interface RetiredMapId {
  kind: MapIdKind;
  id: string;
}

export interface MapFamily {
  id: string;
}

export interface ObstacleLayout {
  id: string;
  level: number;
  gameplayEffect: false;
}

export interface MapTransform {
  id: string;
  gameplayEffect: false;
}

export interface LeylineRule {
  id: string;
  gameplayEffect: false;
}

export interface SpecialLayerRule {
  id: string;
  gameplayEffect: false;
}

export interface OpenSlotCountRange {
  min: number;
  max: number;
}

export interface MapCanvas {
  widthUnits: number;
  heightUnits: number;
}

export interface CandidateSlotType {
  id: string;
  name: string;
  spatialPosition: string;
  rangeUnits: number;
  battleMeaning: string;
  recommendedRuneIds: string[];
}

export interface MapPool {
  id: string;
  name: string;
  pathLengthUnits: number;
  pathTemplates: PathTemplate[];
}

export interface PathTemplate {
  id: string;
  name: string;
  archetype: string;
  routeCount: number;
  /** R2:模板级开放格数 override(未声明时用全局 randomization.openSlotCountRange)。 */
  openSlotCountRange?: OpenSlotCountRange;
  routes: Vec2[][];
  candidateSlots: CandidateSlot[];
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface CandidateSlot {
  slotTypeId: string;
  position: Vec2;
}

export function validateMapConfig(value: unknown): MapConfig {
  const obj = assertPlainObject(value, "maps");
  assertExactKeys(obj, "maps", [
    "generation",
    "randomization",
    "canvas",
    "candidateSlotTypes",
    "mapFamilies",
    "obstacleLayouts",
    "transforms",
    "leylineRules",
    "specialLayerRules",
    "mapPools",
  ]);

  const randomization = validateRandomization(requireField(obj, "randomization", "maps"));
  const canvas = validateCanvas(requireField(obj, "canvas", "maps"));
  const candidateSlotTypes = requireNonEmptyArray(
    requireField(obj, "candidateSlotTypes", "maps"),
    "maps.candidateSlotTypes",
    validateCandidateSlotType,
  );
  const mapFamilies = requireNonEmptyArray(
    requireField(obj, "mapFamilies", "maps"),
    "maps.mapFamilies",
    validateMapFamily,
  );
  const obstacleLayouts = requireNonEmptyArray(
    requireField(obj, "obstacleLayouts", "maps"),
    "maps.obstacleLayouts",
    validateObstacleLayout,
  );
  const transforms = requireNonEmptyArray(
    requireField(obj, "transforms", "maps"),
    "maps.transforms",
    validateEffectlessIdentity,
  );
  const leylineRules = requireNonEmptyArray(
    requireField(obj, "leylineRules", "maps"),
    "maps.leylineRules",
    validateEffectlessIdentity,
  );
  const specialLayerRules = requireNonEmptyArray(
    requireField(obj, "specialLayerRules", "maps"),
    "maps.specialLayerRules",
    validateEffectlessIdentity,
  );

  assertUniqueIds(candidateSlotTypes, "maps.candidateSlotTypes");
  assertUniqueIds(mapFamilies, "maps.mapFamilies");
  assertUniqueIds(obstacleLayouts, "maps.obstacleLayouts");
  assertUniqueIds(transforms, "maps.transforms");
  assertUniqueIds(leylineRules, "maps.leylineRules");
  assertUniqueIds(specialLayerRules, "maps.specialLayerRules");
  assertSingleCurrentIdentity(mapFamilies, "maps.mapFamilies");
  assertSingleCurrentIdentity(obstacleLayouts, "maps.obstacleLayouts");
  assertSingleCurrentIdentity(transforms, "maps.transforms");
  assertSingleCurrentIdentity(leylineRules, "maps.leylineRules");
  assertSingleCurrentIdentity(specialLayerRules, "maps.specialLayerRules");

  const candidateSlotTypeIds = new Set(candidateSlotTypes.map((slotType) => slotType.id));
  const mapPools = requireNonEmptyArray(
    requireField(obj, "mapPools", "maps"),
    "maps.mapPools",
    (item, path) => validateMapPool(item, path, {
      canvas,
      candidateSlotTypeIds,
      openSlotCountRange: randomization.openSlotCountRange,
    }),
  );
  assertUniqueIds(mapPools, "maps.mapPools");
  assertUniqueIds(mapPools.flatMap((pool) => pool.pathTemplates), "maps.mapPools[*].pathTemplates");

  const activeIds: Record<MapIdKind, ReadonlySet<string>> = {
    mapPool: new Set(mapPools.map((entry) => entry.id)),
    pathTopology: new Set(mapPools.flatMap((pool) => pool.pathTemplates.map((entry) => entry.id))),
    slotType: candidateSlotTypeIds,
    mapFamily: new Set(mapFamilies.map((entry) => entry.id)),
    obstacleLayout: new Set(obstacleLayouts.map((entry) => entry.id)),
    transform: new Set(transforms.map((entry) => entry.id)),
    leyline: new Set(leylineRules.map((entry) => entry.id)),
    specialLayer: new Set(specialLayerRules.map((entry) => entry.id)),
  };

  return {
    generation: validateGeneration(requireField(obj, "generation", "maps"), activeIds),
    randomization,
    canvas,
    candidateSlotTypes,
    mapFamilies,
    obstacleLayouts,
    transforms,
    leylineRules,
    specialLayerRules,
    mapPools,
  };
}

function validateGeneration(
  value: unknown,
  activeIds: Readonly<Record<MapIdKind, ReadonlySet<string>>>,
): MapGenerationConfig {
  const path = "maps.generation";
  const obj = assertPlainObject(value, path);
  assertExactKeys(obj, path, [
    "currentMapGenVersion",
    "supportedMapGenVersions",
    "rngDomains",
    "retiredIds",
    "v2",
  ]);

  const currentMapGenVersion = assertMapGenVersion(obj.currentMapGenVersion, `${path}.currentMapGenVersion`);
  if (currentMapGenVersion !== 2) fail(`${path}.currentMapGenVersion`, "the active generation version must be 2");
  const supportedMapGenVersions = assertArray(
    obj.supportedMapGenVersions,
    `${path}.supportedMapGenVersions`,
    assertMapGenVersion,
  );
  assertExactSequence(supportedMapGenVersions, SUPPORTED_MAP_GEN_VERSIONS, `${path}.supportedMapGenVersions`);

  const rngDomains = assertArray(obj.rngDomains, `${path}.rngDomains`, assertMapRngDomain);
  assertExactSequence(rngDomains, MAP_RNG_DOMAINS, `${path}.rngDomains`);

  const retiredIds = assertArray(obj.retiredIds, `${path}.retiredIds`, validateRetiredMapId);
  const retiredKeys = new Set<string>();
  retiredIds.forEach((entry, index) => {
    const key = `${entry.kind}:${entry.id}`;
    if (retiredKeys.has(key)) fail(`${path}.retiredIds[${index}]`, `duplicate tombstone "${key}"`);
    retiredKeys.add(key);
    if (activeIds[entry.kind].has(entry.id)) {
      fail(`${path}.retiredIds[${index}]`, `retired ID "${key}" is still active`);
    }
  });

  return {
    currentMapGenVersion,
    supportedMapGenVersions,
    rngDomains,
    retiredIds,
    v2: validateV2Generation(obj.v2, activeIds, retiredKeys),
  };
}

function validateV2Generation(
  value: unknown,
  activeIds: Readonly<Record<MapIdKind, ReadonlySet<string>>>,
  retiredKeys: ReadonlySet<string>,
): MapGenerationConfig["v2"] {
  const path = "maps.generation.v2";
  const obj = assertPlainObject(value, path);
  assertExactKeys(obj, path, [
    "poolId",
    "mapFamilyIds",
    "obstacleLayoutIds",
    "transformIds",
    "leylineIds",
    "specialLayerRuleIds",
  ]);

  const poolId = assertString(obj.poolId, `${path}.poolId`);
  assertActiveReference(poolId, "mapPool", activeIds, retiredKeys, `${path}.poolId`);
  return {
    poolId,
    mapFamilyIds: validateIdentityReferences(
      obj.mapFamilyIds, "mapFamily", activeIds, retiredKeys, `${path}.mapFamilyIds`,
    ),
    obstacleLayoutIds: validateIdentityReferences(
      obj.obstacleLayoutIds, "obstacleLayout", activeIds, retiredKeys, `${path}.obstacleLayoutIds`,
    ),
    transformIds: validateIdentityReferences(
      obj.transformIds, "transform", activeIds, retiredKeys, `${path}.transformIds`,
    ),
    leylineIds: validateIdentityReferences(
      obj.leylineIds, "leyline", activeIds, retiredKeys, `${path}.leylineIds`,
    ),
    specialLayerRuleIds: validateIdentityReferences(
      obj.specialLayerRuleIds, "specialLayer", activeIds, retiredKeys, `${path}.specialLayerRuleIds`,
    ),
  };
}

function validateIdentityReferences(
  value: unknown,
  kind: MapIdKind,
  activeIds: Readonly<Record<MapIdKind, ReadonlySet<string>>>,
  retiredKeys: ReadonlySet<string>,
  path: string,
): string[] {
  const ids = requireNonEmptyArray(value, path, assertString);
  if (ids.length !== 1) fail(path, "this iteration permits exactly one active identity");
  const seen = new Set<string>();
  ids.forEach((id, index) => {
    if (seen.has(id)) fail(`${path}[${index}]`, `duplicate ID "${id}"`);
    seen.add(id);
    assertActiveReference(id, kind, activeIds, retiredKeys, `${path}[${index}]`);
  });
  return ids;
}

function assertActiveReference(
  id: string,
  kind: MapIdKind,
  activeIds: Readonly<Record<MapIdKind, ReadonlySet<string>>>,
  retiredKeys: ReadonlySet<string>,
  path: string,
): void {
  if (retiredKeys.has(`${kind}:${id}`)) fail(path, `references retired ${kind} ID "${id}"`);
  if (!activeIds[kind].has(id)) fail(path, `unknown ${kind} ID "${id}"`);
}

function validateRetiredMapId(value: unknown, path: string): RetiredMapId {
  const obj = assertPlainObject(value, path);
  assertExactKeys(obj, path, ["kind", "id"]);
  return {
    kind: assertMapIdKind(obj.kind, `${path}.kind`),
    id: assertString(obj.id, `${path}.id`),
  };
}

function validateRandomization(value: unknown): MapConfig["randomization"] {
  const obj = assertPlainObject(value, "maps.randomization");
  assertExactKeys(obj, "maps.randomization", [
    "pathTemplateSelection",
    "openSlotCountRange",
    "elementAssignment",
    "elementPool",
  ]);

  const openSlotCountRange = validateOpenSlotCountRange(
    obj.openSlotCountRange,
    "maps.randomization.openSlotCountRange",
  );
  if (openSlotCountRange.min !== 2 || openSlotCountRange.max !== 3) {
    fail("maps.randomization.openSlotCountRange", "ordinary maps must open exactly 2 to 3 slots");
  }

  return {
    pathTemplateSelection: assertString(obj.pathTemplateSelection, "maps.randomization.pathTemplateSelection"),
    openSlotCountRange,
    elementAssignment: assertString(obj.elementAssignment, "maps.randomization.elementAssignment"),
    elementPool: assertArray(obj.elementPool, "maps.randomization.elementPool", assertElementId),
  };
}

function validateOpenSlotCountRange(value: unknown, path: string): OpenSlotCountRange {
  const obj = assertPlainObject(value, path);
  assertExactKeys(obj, path, ["min", "max"]);

  const min = assertPositiveInteger(obj.min, `${path}.min`);
  const max = assertPositiveInteger(obj.max, `${path}.max`);
  if (min > max) {
    fail(path, "min must be less than or equal to max");
  }
  if (min < 2 || max > 3) {
    fail(path, "must remain inside the locked 2 to 3 slot range");
  }

  return { min, max };
}

function validateCanvas(value: unknown): MapCanvas {
  const obj = assertPlainObject(value, "maps.canvas");
  assertExactKeys(obj, "maps.canvas", ["widthUnits", "heightUnits"]);

  return {
    widthUnits: assertPositiveNumber(obj.widthUnits, "maps.canvas.widthUnits"),
    heightUnits: assertPositiveNumber(obj.heightUnits, "maps.canvas.heightUnits"),
  };
}

function validateCandidateSlotType(value: unknown, path: string): CandidateSlotType {
  const obj = assertPlainObject(value, path);
  assertExactKeys(obj, path, [
    "id",
    "name",
    "spatialPosition",
    "rangeUnits",
    "battleMeaning",
    "recommendedRuneIds",
  ]);

  return {
    id: assertString(obj.id, `${path}.id`),
    name: assertString(obj.name, `${path}.name`),
    spatialPosition: assertString(obj.spatialPosition, `${path}.spatialPosition`),
    rangeUnits: assertNumber(obj.rangeUnits, `${path}.rangeUnits`),
    battleMeaning: assertString(obj.battleMeaning, `${path}.battleMeaning`),
    recommendedRuneIds: assertArray(obj.recommendedRuneIds, `${path}.recommendedRuneIds`, assertString),
  };
}

function validateMapFamily(value: unknown, path: string): MapFamily {
  const obj = assertPlainObject(value, path);
  assertExactKeys(obj, path, ["id"]);
  return { id: assertString(obj.id, `${path}.id`) };
}

function validateObstacleLayout(value: unknown, path: string): ObstacleLayout {
  const obj = assertPlainObject(value, path);
  assertExactKeys(obj, path, ["id", "level", "gameplayEffect"]);
  const level = assertPositiveInteger(obj.level, `${path}.level`);
  if (level !== 1) fail(`${path}.level`, "only level-1 visual obstacles are allowed");
  assertNoGameplayEffect(obj.gameplayEffect, `${path}.gameplayEffect`);
  return { id: assertString(obj.id, `${path}.id`), level, gameplayEffect: false };
}

function validateEffectlessIdentity(
  value: unknown,
  path: string,
): MapTransform | LeylineRule | SpecialLayerRule {
  const obj = assertPlainObject(value, path);
  assertExactKeys(obj, path, ["id", "gameplayEffect"]);
  assertNoGameplayEffect(obj.gameplayEffect, `${path}.gameplayEffect`);
  return { id: assertString(obj.id, `${path}.id`), gameplayEffect: false };
}

interface MapValidationContext {
  canvas: MapCanvas;
  candidateSlotTypeIds: ReadonlySet<string>;
  openSlotCountRange: OpenSlotCountRange;
}

function validateMapPool(value: unknown, path: string, context: MapValidationContext): MapPool {
  const obj = assertPlainObject(value, path);
  assertExactKeys(obj, path, ["id", "name", "pathLengthUnits", "pathTemplates"]);

  return {
    id: assertString(obj.id, `${path}.id`),
    name: assertString(obj.name, `${path}.name`),
    pathLengthUnits: assertNumber(obj.pathLengthUnits, `${path}.pathLengthUnits`),
    pathTemplates: requireNonEmptyArray(obj.pathTemplates, `${path}.pathTemplates`, (item, itemPath) =>
      validatePathTemplate(item, itemPath, context),
    ),
  };
}

function validatePathTemplate(value: unknown, path: string, context: MapValidationContext): PathTemplate {
  const obj = assertPlainObject(value, path);
  const hasOverride = obj.openSlotCountRange !== undefined;
  assertExactKeys(
    obj,
    path,
    hasOverride
      ? ["id", "name", "archetype", "routeCount", "openSlotCountRange", "routes", "candidateSlots"]
      : ["id", "name", "archetype", "routeCount", "routes", "candidateSlots"],
  );

  const id = assertString(obj.id, `${path}.id`);
  const openSlotCountRange = hasOverride
    ? validateOpenSlotCountRange(obj.openSlotCountRange, `${path}.openSlotCountRange`)
    : undefined;
  if (id === "dual_entry_merge" && (openSlotCountRange?.min !== 3 || openSlotCountRange.max !== 3)) {
    fail(`${path}.openSlotCountRange`, "dual_entry_merge must open exactly 3 slots");
  }
  const routeCount = assertPositiveInteger(obj.routeCount, `${path}.routeCount`);
  if (routeCount > 2) {
    fail(`${path}.routeCount`, "ordinary maps may have at most two active routes");
  }
  const routes = assertArray(obj.routes, `${path}.routes`, (route, routePath) =>
    validateRoute(route, routePath, context.canvas),
  );
  if (routes.length !== routeCount) {
    fail(`${path}.routes`, "length must equal routeCount");
  }

  const candidateSlots = assertArray(obj.candidateSlots, `${path}.candidateSlots`, (slot, slotPath) =>
    validateCandidateSlot(slot, slotPath, context),
  );
  const effectiveRange = openSlotCountRange ?? context.openSlotCountRange;
  if (candidateSlots.length < effectiveRange.max + 2) {
    fail(`${path}.candidateSlots`, "must contain at least openSlotCountRange.max + 2 slots");
  }

  validateUniqueCandidateSlots(candidateSlots, `${path}.candidateSlots`);

  return {
    id,
    name: assertString(obj.name, `${path}.name`),
    archetype: assertString(obj.archetype, `${path}.archetype`),
    routeCount,
    ...(openSlotCountRange ? { openSlotCountRange } : {}),
    routes,
    candidateSlots,
  };
}

function validateRoute(value: unknown, path: string, canvas: MapCanvas): Vec2[] {
  const route = assertArray(value, path, (point, pointPath) => validateVec2(point, pointPath, canvas));
  if (route.length < 2) {
    fail(path, "must contain at least two points");
  }

  return route;
}

function validateCandidateSlot(
  value: unknown,
  path: string,
  context: MapValidationContext,
): CandidateSlot {
  const obj = assertPlainObject(value, path);
  assertExactKeys(obj, path, ["slotTypeId", "position"]);

  const slotTypeId = assertString(obj.slotTypeId, `${path}.slotTypeId`);
  if (!context.candidateSlotTypeIds.has(slotTypeId)) {
    fail(`${path}.slotTypeId`, `unknown candidate slot type "${slotTypeId}"`);
  }

  return {
    slotTypeId,
    position: validateVec2(obj.position, `${path}.position`, context.canvas),
  };
}

function validateVec2(value: unknown, path: string, canvas: MapCanvas): Vec2 {
  const obj = assertPlainObject(value, path);
  assertExactKeys(obj, path, ["x", "y"]);

  const point = {
    x: assertNumber(obj.x, `${path}.x`),
    y: assertNumber(obj.y, `${path}.y`),
  };

  if (point.x < 0 || point.x > canvas.widthUnits) {
    fail(`${path}.x`, "must be inside canvas width");
  }
  if (point.y < 0 || point.y > canvas.heightUnits) {
    fail(`${path}.y`, "must be inside canvas height");
  }

  return point;
}

function validateUniqueCandidateSlots(slots: CandidateSlot[], path: string): void {
  const slotTypeIds = new Set<string>();
  const positions = new Set<string>();

  slots.forEach((slot, index) => {
    if (slotTypeIds.has(slot.slotTypeId)) {
      fail(`${path}[${index}].slotTypeId`, "duplicate slotTypeId");
    }
    slotTypeIds.add(slot.slotTypeId);

    const positionKey = `${slot.position.x}:${slot.position.y}`;
    if (positions.has(positionKey)) {
      fail(`${path}[${index}].position`, "duplicate position");
    }
    positions.add(positionKey);
  });
}

function requireNonEmptyArray<T>(
  value: unknown,
  path: string,
  itemValidator: (item: unknown, path: string) => T,
): T[] {
  const items = assertArray(value, path, itemValidator);
  if (items.length === 0) fail(path, "must not be empty");
  return items;
}

function assertUniqueIds(items: readonly { id: string }[], path: string): void {
  const ids = new Set<string>();
  items.forEach((item, index) => {
    if (ids.has(item.id)) fail(`${path}[${index}].id`, `duplicate ID "${item.id}"`);
    ids.add(item.id);
  });
}

function assertSingleCurrentIdentity(items: readonly { id: string }[], path: string): void {
  if (items.length !== 1) fail(path, "this iteration permits exactly one current identity");
}

function assertMapGenVersion(value: unknown, path: string): MapGenVersion {
  const version = assertPositiveInteger(value, path);
  if (!SUPPORTED_MAP_GEN_VERSIONS.includes(version as MapGenVersion)) {
    fail(path, `unsupported map generation version ${version}`);
  }
  return version as MapGenVersion;
}

function assertMapRngDomain(value: unknown, path: string): MapRngDomain {
  const domain = assertString(value, path);
  if (!MAP_RNG_DOMAINS.includes(domain as MapRngDomain)) {
    fail(path, `unknown map RNG domain "${domain}"`);
  }
  return domain as MapRngDomain;
}

function assertMapIdKind(value: unknown, path: string): MapIdKind {
  const kind = assertString(value, path);
  if (!MAP_ID_KINDS.includes(kind as MapIdKind)) fail(path, `unknown map ID kind "${kind}"`);
  return kind as MapIdKind;
}

function assertExactSequence<T>(actual: readonly T[], expected: readonly T[], path: string): void {
  if (actual.length !== expected.length || actual.some((item, index) => item !== expected[index])) {
    fail(path, `expected exact sequence ${expected.join(", ")}`);
  }
}

function assertNoGameplayEffect(value: unknown, path: string): void {
  if (assertBoolean(value, path)) fail(path, "gameplay effects are forbidden in this iteration");
}

function assertPositiveInteger(value: unknown, path: string): number {
  const number = assertNumber(value, path);
  if (!Number.isInteger(number) || number <= 0) {
    fail(path, "expected positive integer");
  }

  return number;
}

function assertPositiveNumber(value: unknown, path: string): number {
  const number = assertNumber(value, path);
  if (number <= 0) {
    fail(path, "expected positive number");
  }

  return number;
}
