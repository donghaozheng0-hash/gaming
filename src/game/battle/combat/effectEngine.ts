import type { FusionRecipe } from "../../../config/schema/fusion";
import type { RuneEffect, RuneTemplate } from "../../../config/schema/runes";

export interface EffectCandidate {
  entityId: number;
  position: { x: number; y: number };
  remainingDistanceUnits: number;
  routeIndex: number;
  tags: readonly string[];
}

export type NativeEffectKind = RuneEffect["kind"];

export interface PlannedNativeEffect {
  effectIndex: number;
  kind: NativeEffectKind;
  targetEntityIds: number[];
  slowPct?: number;
  durationSteps?: number;
  intervalSteps?: number;
  pctMaxHp?: number;
  coreDefBonusPct?: number;
}

export interface PlannedFusionEffect {
  kind: "fusion:thunder" | "fusion:ice" | "fusion:poison";
  targetEntityIds: number[];
  damageRatios: Array<{ targetEntityId: number; ratio: number }>;
  slowPct?: number;
  durationSteps?: number;
  poison?: {
    durationSteps: number;
    tickIntervalSteps: number;
    damagePerSecondSkillAttackRatio: number;
  };
}

export interface PlannedDamageTarget {
  targetEntityId: number;
  damageRatio: number;
  damageMultiplier: number;
  shieldMultiplier: number;
  ownerEffectIndex: number | null;
  fusionOwns: boolean;
}

export interface PlannedMultihit {
  effectIndex: number;
  hitCount: number;
  splitTargets: boolean;
  candidateEntityIds: number[];
}

export interface PlannedDelayedAoe {
  effectIndex: number;
  delaySteps: number;
  radiusUnits: number;
}

export interface PlannedAttack {
  nativeEffects: PlannedNativeEffect[];
  fusionEffect: PlannedFusionEffect | null;
  nativeTargetEntityIds: number[];
  damageTargets: PlannedDamageTarget[];
  multihit: PlannedMultihit | null;
  delayed: PlannedDelayedAoe | null;
}

export interface PlanAttackInput {
  effects: readonly RuneEffect[];
  fusionRecipe: FusionRecipe | null;
  primary: EffectCandidate;
  fusionAnchor?: { x: number; y: number };
  candidates: readonly EffectCandidate[];
  inRangeCandidates: readonly EffectCandidate[];
  presetNativeTargetEntityIds?: readonly number[];
  delayedImpact?: boolean;
}

export interface CombatEffectEngine {
  steps(seconds: number): number;
  planAttack(input: PlanAttackInput): PlannedAttack;
  planDelayedImpact(input: {
    anchor: { x: number; y: number };
    radiusUnits: number;
    candidates: readonly EffectCandidate[];
  }): number[];
}

export function createEffectEngine(options: {
  simulationFps: number;
  runes: readonly RuneTemplate[];
  fusionRecipes: readonly FusionRecipe[];
}): CombatEffectEngine {
  assertFinitePositive(options.simulationFps, "balance.battle.simulationFps");

  for (const rune of options.runes) {
    for (const [effectIndex, effect] of rune.effects.entries()) {
      validateRuneEffect(effect, `runes.${rune.id}.effects.${effectIndex}`);
    }
  }

  for (const recipe of options.fusionRecipes) {
    validateFusionEffect(recipe);
  }

  const steps = (seconds: number): number => {
    assertFinitePositive(seconds, "effect duration seconds");
    return Math.max(1, Math.round(seconds * options.simulationFps));
  };

  return {
    steps,
    planAttack(input): PlannedAttack {
      return planAttack(input, steps);
    },
    planDelayedImpact(input): number[] {
      assertFinitePositive(input.radiusUnits, "delayed_aoe.radiusUnits");
      return radialTargets(input.anchor, input.candidates, input.radiusUnits).map(
        (candidate) => candidate.entityId,
      );
    },
  };
}

function planAttack(
  input: PlanAttackInput,
  steps: (seconds: number) => number,
): PlannedAttack {
  const candidateById = new Map(input.candidates.map((candidate) => [candidate.entityId, candidate]));
  const delayedImpact = input.delayedImpact === true;
  const aoeTargets = new Map<number, number[]>();
  const pierceTargets = new Map<number, number[]>();
  let delayed: PlannedDelayedAoe | null = null;
  let multihit: PlannedMultihit | null = null;

  const nativeTargetEntityIds = uniqueIds(
    input.presetNativeTargetEntityIds ?? [input.primary.entityId],
  ).filter((entityId) => candidateById.has(entityId));

  for (const [effectIndex, effect] of input.effects.entries()) {
    switch (effect.kind) {
      case "aoe": {
        const targets = radialTargets(
          input.primary.position,
          input.candidates,
          effect.radiusUnits,
          input.primary.entityId,
          effect.maxTargets,
        ).map((candidate) => candidate.entityId);
        aoeTargets.set(effectIndex, targets);
        appendUnique(nativeTargetEntityIds, targets);
        break;
      }
      case "pierce": {
        const targets = pierceCandidates(
          input.primary,
          input.inRangeCandidates,
          effect.targetCount,
        ).map((candidate) => candidate.entityId);
        pierceTargets.set(effectIndex, targets);
        appendUnique(nativeTargetEntityIds, targets);
        break;
      }
      case "multihit": {
        const candidates = stablePrimaryFirst(input.primary, input.inRangeCandidates);
        multihit = {
          effectIndex,
          hitCount: effect.hitCount,
          splitTargets: effect.splitTargets,
          candidateEntityIds: candidates.map((candidate) => candidate.entityId),
        };
        const predictedTargets = effect.splitTargets
          ? candidates.slice(0, effect.hitCount).map((candidate) => candidate.entityId)
          : [input.primary.entityId];
        appendUnique(nativeTargetEntityIds, predictedTargets);
        break;
      }
      case "delayed_aoe":
        delayed = {
          effectIndex,
          delaySteps: steps(effect.delaySeconds),
          radiusUnits: effect.radiusUnits,
        };
        break;
      default:
        break;
    }
  }

  const fusionEffect = planFusionEffect(
    input.fusionRecipe,
    input.primary,
    input.fusionAnchor,
    input.candidates,
    input.inRangeCandidates,
    nativeTargetEntityIds,
    steps,
  );
  const combinedTargetEntityIds = [...nativeTargetEntityIds];
  if (fusionEffect !== null) {
    appendUnique(combinedTargetEntityIds, fusionEffect.targetEntityIds);
  }

  const nativeEffects = input.effects.map((effect, effectIndex): PlannedNativeEffect => {
    switch (effect.kind) {
      case "bonus_vs_tag":
        return {
          effectIndex,
          kind: effect.kind,
          targetEntityIds: nativeTargetEntityIds.filter((entityId) =>
            candidateById.get(entityId)?.tags.includes(effect.tag) === true
          ),
        };
      case "aoe":
        return {
          effectIndex,
          kind: effect.kind,
          targetEntityIds: aoeTargets.get(effectIndex) ?? [],
        };
      case "slow":
        return {
          effectIndex,
          kind: effect.kind,
          targetEntityIds: [...nativeTargetEntityIds],
          slowPct: effect.slowPct,
          durationSteps: steps(effect.durationSeconds),
        };
      case "core_heal":
        return {
          effectIndex,
          kind: effect.kind,
          targetEntityIds: [],
          intervalSteps: steps(effect.intervalSeconds),
          pctMaxHp: effect.pctMaxHp,
        };
      case "pierce":
        return {
          effectIndex,
          kind: effect.kind,
          targetEntityIds: pierceTargets.get(effectIndex) ?? [],
        };
      case "shield_damage_multiplier":
        return {
          effectIndex,
          kind: effect.kind,
          targetEntityIds: [...nativeTargetEntityIds],
        };
      case "multihit":
        return {
          effectIndex,
          kind: effect.kind,
          targetEntityIds: multihit?.candidateEntityIds ?? [],
        };
      case "aura":
        return {
          effectIndex,
          kind: effect.kind,
          targetEntityIds: [],
          slowPct: effect.slowPct,
          coreDefBonusPct: effect.coreDefBonusPct,
        };
      case "delayed_aoe":
        return {
          effectIndex,
          kind: effect.kind,
          targetEntityIds: delayedImpact ? [...nativeTargetEntityIds] : [],
        };
    }
  });

  const nativeSet = new Set(nativeTargetEntityIds);
  const ratioByTarget = new Map(
    fusionEffect?.damageRatios.map((entry) => [entry.targetEntityId, entry.ratio]) ?? [],
  );
  const damageTargets = combinedTargetEntityIds.map((targetEntityId): PlannedDamageTarget => {
    const candidate = candidateById.get(targetEntityId);
    if (candidate === undefined) {
      throw new Error(`effect plan missing candidate ${targetEntityId}`);
    }

    let damageMultiplier = 1;
    let shieldMultiplier = 1;

    if (nativeSet.has(targetEntityId)) {
      for (const effect of input.effects) {
        if (effect.kind === "bonus_vs_tag" && candidate.tags.includes(effect.tag)) {
          damageMultiplier *= 1 + effect.bonusPct / percentScale;
        }
        if (effect.kind === "shield_damage_multiplier") {
          shieldMultiplier *= effect.multiplier;
        }
      }
    }

    return {
      targetEntityId,
      damageRatio: nativeSet.has(targetEntityId) ? 1 : (ratioByTarget.get(targetEntityId) ?? 1),
      damageMultiplier,
      shieldMultiplier,
      ownerEffectIndex: firstNativeDamageOwner(
        targetEntityId,
        nativeEffects,
        delayedImpact,
      ),
      fusionOwns: fusionEffect?.targetEntityIds.includes(targetEntityId) === true,
    };
  });

  return {
    nativeEffects,
    fusionEffect,
    nativeTargetEntityIds,
    damageTargets,
    multihit,
    delayed,
  };
}

function planFusionEffect(
  recipe: FusionRecipe | null,
  primary: EffectCandidate,
  fusionAnchor: { x: number; y: number } | undefined,
  candidates: readonly EffectCandidate[],
  inRangeCandidates: readonly EffectCandidate[],
  nativeTargetEntityIds: readonly number[],
  steps: (seconds: number) => number,
): PlannedFusionEffect | null {
  if (recipe === null) {
    return null;
  }

  switch (recipe.id) {
    case "thunder": {
      const chainTargets = requirePositiveInteger(
        recipe.effect,
        "chainTargets",
        `fusion.${recipe.id}.effect`,
      );
      const jumpDecay = requireOpenUnitNumber(
        recipe.effect,
        "jumpDecay",
        `fusion.${recipe.id}.effect`,
      );
      const path = thunderPath(primary, inRangeCandidates, chainTargets);
      return {
        kind: "fusion:thunder",
        targetEntityIds: path.map((candidate) => candidate.entityId),
        damageRatios: path.map((candidate, jumpIndex) => ({
          targetEntityId: candidate.entityId,
          ratio: Math.pow(1 - jumpDecay, jumpIndex),
        })),
      };
    }
    case "ice": {
      const radiusUnits = requireFinitePositive(recipe.effect, "radius", `fusion.${recipe.id}.effect`);
      const slowRatio = requireOpenUnitNumber(
        recipe.effect,
        "slowRatio",
        `fusion.${recipe.id}.effect`,
      );
      const durationSeconds = requireFinitePositive(
        recipe.effect,
        "durationSeconds",
        `fusion.${recipe.id}.effect`,
      );
      const targets = radialTargets(
        fusionAnchor ?? primary.position,
        candidates,
        radiusUnits,
        primary.entityId,
      );
      return {
        kind: "fusion:ice",
        targetEntityIds: targets.map((candidate) => candidate.entityId),
        damageRatios: targets.map((candidate) => ({
          targetEntityId: candidate.entityId,
          ratio: 1,
        })),
        slowPct: slowRatio * percentScale,
        durationSteps: steps(durationSeconds),
      };
    }
    case "poison": {
      const durationSeconds = requireFinitePositive(
        recipe.effect,
        "durationSeconds",
        `fusion.${recipe.id}.effect`,
      );
      const damageRatio = requireOpenUnitNumber(
        recipe.effect,
        "damagePerSecondSkillAttackRatio",
        `fusion.${recipe.id}.effect`,
      );
      return {
        kind: "fusion:poison",
        targetEntityIds: [...nativeTargetEntityIds],
        damageRatios: nativeTargetEntityIds.map((targetEntityId) => ({
          targetEntityId,
          ratio: 1,
        })),
        poison: {
          durationSteps: steps(durationSeconds),
          tickIntervalSteps: steps(1),
          damagePerSecondSkillAttackRatio: damageRatio,
        },
      };
    }
    default:
      return null;
  }
}

function firstNativeDamageOwner(
  targetEntityId: number,
  effects: readonly PlannedNativeEffect[],
  delayedImpact: boolean,
): number | null {
  for (const effect of effects) {
    if (!effect.targetEntityIds.includes(targetEntityId)) {
      continue;
    }

    if (
      effect.kind === "bonus_vs_tag" ||
      effect.kind === "aoe" ||
      effect.kind === "pierce" ||
      effect.kind === "shield_damage_multiplier" ||
      effect.kind === "multihit" ||
      (effect.kind === "delayed_aoe" && delayedImpact)
    ) {
      return effect.effectIndex;
    }
  }

  return null;
}

function radialTargets(
  anchor: { x: number; y: number },
  candidates: readonly EffectCandidate[],
  radiusUnits: number,
  primaryEntityId?: number,
  maxTargets?: number,
): EffectCandidate[] {
  const primary = primaryEntityId === undefined
    ? undefined
    : candidates.find((candidate) => candidate.entityId === primaryEntityId);
  const others = candidates
    .filter(
      (candidate) =>
        candidate.entityId !== primaryEntityId &&
        distance(anchor, candidate.position) <= radiusUnits,
    )
    .sort((left, right) =>
      distance(anchor, left.position) - distance(anchor, right.position) ||
      left.remainingDistanceUnits - right.remainingDistanceUnits ||
      left.entityId - right.entityId
    );
  const ordered = primary === undefined ? others : [primary, ...others];
  return maxTargets === undefined ? ordered : ordered.slice(0, maxTargets);
}

function pierceCandidates(
  primary: EffectCandidate,
  inRangeCandidates: readonly EffectCandidate[],
  targetCount: number,
): EffectCandidate[] {
  const others = inRangeCandidates
    .filter(
      (candidate) =>
        candidate.entityId !== primary.entityId &&
        candidate.routeIndex === primary.routeIndex,
    )
    .sort(compareRemainingThenId);
  return [primary, ...others].slice(0, targetCount);
}

function stablePrimaryFirst(
  primary: EffectCandidate,
  candidates: readonly EffectCandidate[],
): EffectCandidate[] {
  return [
    primary,
    ...candidates
      .filter((candidate) => candidate.entityId !== primary.entityId)
      .sort(compareRemainingThenId),
  ];
}

function thunderPath(
  primary: EffectCandidate,
  candidates: readonly EffectCandidate[],
  targetCount: number,
): EffectCandidate[] {
  const remaining = candidates.filter((candidate) => candidate.entityId !== primary.entityId);
  const path = [primary];

  while (path.length < targetCount && remaining.length > 0) {
    const previous = path[path.length - 1];
    remaining.sort((left, right) =>
      distance(previous.position, left.position) - distance(previous.position, right.position) ||
      left.remainingDistanceUnits - right.remainingDistanceUnits ||
      left.entityId - right.entityId
    );
    const next = remaining.shift();
    if (next !== undefined) {
      path.push(next);
    }
  }

  return path;
}

function validateRuneEffect(effect: RuneEffect, path: string): void {
  switch (effect.kind) {
    case "bonus_vs_tag":
      if (effect.tag.length === 0) {
        throw new Error(`${path}.tag must not be empty`);
      }
      assertFiniteNonNegative(effect.bonusPct, `${path}.bonusPct`);
      return;
    case "aoe":
      assertFinitePositive(effect.radiusUnits, `${path}.radiusUnits`);
      if (effect.maxTargets !== undefined) {
        assertPositiveInteger(effect.maxTargets, `${path}.maxTargets`);
      }
      return;
    case "slow":
      assertSlowPct(effect.slowPct, `${path}.slowPct`);
      assertFinitePositive(effect.durationSeconds, `${path}.durationSeconds`);
      return;
    case "core_heal":
      assertFinitePositive(effect.intervalSeconds, `${path}.intervalSeconds`);
      assertPctMaxHp(effect.pctMaxHp, `${path}.pctMaxHp`);
      return;
    case "pierce":
      assertPositiveInteger(effect.targetCount, `${path}.targetCount`);
      return;
    case "shield_damage_multiplier":
      assertFinitePositive(effect.multiplier, `${path}.multiplier`);
      return;
    case "multihit":
      assertPositiveInteger(effect.hitCount, `${path}.hitCount`);
      if (typeof effect.splitTargets !== "boolean") {
        throw new Error(`${path}.splitTargets must be boolean`);
      }
      return;
    case "aura":
      assertSlowPct(effect.slowPct, `${path}.slowPct`);
      assertFiniteNonNegative(effect.coreDefBonusPct, `${path}.coreDefBonusPct`);
      return;
    case "delayed_aoe":
      assertFinitePositive(effect.delaySeconds, `${path}.delaySeconds`);
      assertFinitePositive(effect.radiusUnits, `${path}.radiusUnits`);
      return;
  }
}

function validateFusionEffect(recipe: FusionRecipe): void {
  const path = `fusion.${recipe.id}.effect`;

  switch (recipe.id) {
    case "thunder":
      requirePositiveInteger(recipe.effect, "chainTargets", path);
      requireOpenUnitNumber(recipe.effect, "jumpDecay", path);
      return;
    case "ice":
      requireFinitePositive(recipe.effect, "radius", path);
      requireOpenUnitNumber(recipe.effect, "slowRatio", path);
      requireFinitePositive(recipe.effect, "durationSeconds", path);
      return;
    case "poison":
      requireFinitePositive(recipe.effect, "durationSeconds", path);
      requireOpenUnitNumber(recipe.effect, "damagePerSecondSkillAttackRatio", path);
      return;
    default:
      return;
  }
}

function requirePositiveInteger(
  record: Readonly<Record<string, number | string>>,
  key: string,
  path: string,
): number {
  const value = requireNumber(record, key, path);
  assertPositiveInteger(value, `${path}.${key}`);
  return value;
}

function requireFinitePositive(
  record: Readonly<Record<string, number | string>>,
  key: string,
  path: string,
): number {
  const value = requireNumber(record, key, path);
  assertFinitePositive(value, `${path}.${key}`);
  return value;
}

function requireOpenUnitNumber(
  record: Readonly<Record<string, number | string>>,
  key: string,
  path: string,
): number {
  const value = requireNumber(record, key, path);
  if (!Number.isFinite(value) || value <= 0 || value >= 1) {
    throw new Error(`${path}.${key} must be a finite number in (0,1)`);
  }
  return value;
}

function requireNumber(
  record: Readonly<Record<string, number | string>>,
  key: string,
  path: string,
): number {
  const value = record[key];
  if (typeof value !== "number") {
    throw new Error(`${path}.${key} must be a number`);
  }
  return value;
}

function assertPositiveInteger(value: number, path: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${path} must be a positive integer`);
  }
}

function assertFinitePositive(value: number, path: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${path} must be a finite positive number`);
  }
}

function assertFiniteNonNegative(value: number, path: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${path} must be a finite non-negative number`);
  }
}

function assertSlowPct(value: number, path: string): void {
  if (!Number.isFinite(value) || value < 0 || value >= percentScale) {
    throw new Error(`${path} must be in [0,100)`);
  }
}

function assertPctMaxHp(value: number, path: string): void {
  if (!Number.isFinite(value) || value <= 0 || value > percentScale) {
    throw new Error(`${path} must be in (0,100]`);
  }
}

function appendUnique(target: number[], additions: readonly number[]): void {
  const seen = new Set(target);
  for (const entityId of additions) {
    if (!seen.has(entityId)) {
      seen.add(entityId);
      target.push(entityId);
    }
  }
}

function uniqueIds(ids: readonly number[]): number[] {
  const unique: number[] = [];
  appendUnique(unique, ids);
  return unique;
}

function compareRemainingThenId(left: EffectCandidate, right: EffectCandidate): number {
  return (
    left.remainingDistanceUnits - right.remainingDistanceUnits ||
    left.entityId - right.entityId
  );
}

function distance(left: { x: number; y: number }, right: { x: number; y: number }): number {
  return Math.hypot(left.x - right.x, left.y - right.y);
}

const percentScale = 100; // iso-ok: percentage unit conversion.
