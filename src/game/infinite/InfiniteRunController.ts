import type { GameConfig } from "../../config";
import type { MapGenerationSpec } from "../battle/map/MapGenerationSpec";

export const INFINITE_PROGRESS_SCHEMA_VERSION = 1;

export interface InfiniteProgressV1 {
  schemaVersion: 1;
  highestClearedDepth: number;
  playerPower: number;
}

export interface InfiniteBattleSpec {
  mode: "infinite";
  depth: number;
  battleId: string;
  seed: number;
  encounterPower: number;
  playerPower: number;
}

export type InfiniteRunPhase = "ready" | "battle" | "settled";

export interface InfiniteRunSnapshot extends InfiniteProgressV1 {
  phase: InfiniteRunPhase;
  currentDepth: number;
  activeBattleId: string | null;
  lastVictory: boolean | null;
}

interface InfiniteRunControllerDeps {
  config: GameConfig;
  baseSeed: number;
  progress: InfiniteProgressV1;
  persist: (progress: InfiniteProgressV1) => void;
}

export function createInitialInfiniteProgress(config: GameConfig): InfiniteProgressV1 {
  return assertInfiniteProgressV1({
    schemaVersion: INFINITE_PROGRESS_SCHEMA_VERSION,
    highestClearedDepth: 0,
    playerPower: config.infinite.depthWall.baseRequiredPower,
  });
}

export function requiredPowerAtDepth(config: GameConfig, depth: number): number {
  assertDepth(depth);
  const { baseRequiredPower, depthGrowth } = config.infinite.depthWall;
  const requiredPower = baseRequiredPower * Math.pow(depthGrowth, depth - 1);

  if (!Number.isFinite(requiredPower) || requiredPower <= 0) {
    throw new Error(`infinite required power is invalid at depth ${depth}`);
  }

  return requiredPower;
}

export function deriveDepthSeed(baseSeed: number, depth: number): number {
  if (!Number.isSafeInteger(baseSeed)) {
    throw new Error("infinite baseSeed must be a safe integer");
  }
  assertDepth(depth);
  const seed = baseSeed + depth - 1;
  if (!Number.isSafeInteger(seed)) {
    throw new Error(`infinite seed overflow at depth ${depth}`);
  }
  return seed;
}

export function deriveMapGenerationSpec(
  config: GameConfig,
  spec: InfiniteBattleSpec,
): MapGenerationSpec {
  return {
    mapGenVersion: config.maps.generation.currentMapGenVersion,
    seed: spec.seed,
    poolId: config.maps.generation.v2.poolId,
  };
}

export function assertInfiniteProgressV1(value: unknown): InfiniteProgressV1 {
  if (!isRecord(value)) {
    throw new Error("infinite progress must be an object");
  }

  const keys = Object.keys(value).sort();
  const expectedKeys = ["highestClearedDepth", "playerPower", "schemaVersion"];
  if (keys.length !== expectedKeys.length || keys.some((key, index) => key !== expectedKeys[index])) {
    throw new Error("infinite progress contains unknown or missing fields");
  }
  if (value.schemaVersion !== INFINITE_PROGRESS_SCHEMA_VERSION) {
    throw new Error(`unsupported infinite progress schema ${String(value.schemaVersion)}`);
  }
  if (
    !Number.isSafeInteger(value.highestClearedDepth) ||
    typeof value.highestClearedDepth !== "number" ||
    value.highestClearedDepth < 0 ||
    value.highestClearedDepth >= Number.MAX_SAFE_INTEGER
  ) {
    throw new Error("infinite highestClearedDepth must be a non-negative safe integer");
  }
  if (typeof value.playerPower !== "number" || !Number.isFinite(value.playerPower) || value.playerPower <= 0) {
    throw new Error("infinite playerPower must be a positive finite number");
  }

  return {
    schemaVersion: INFINITE_PROGRESS_SCHEMA_VERSION,
    highestClearedDepth: value.highestClearedDepth,
    playerPower: value.playerPower,
  };
}

export class InfiniteRunController {
  private readonly config: GameConfig;
  private readonly baseSeed: number;
  private readonly persist: (progress: InfiniteProgressV1) => void;
  private progress: InfiniteProgressV1;
  private phaseValue: InfiniteRunPhase = "ready";
  private activeBattleIdValue: string | null = null;
  private lastVictoryValue: boolean | null = null;

  constructor(deps: InfiniteRunControllerDeps) {
    this.config = deps.config;
    this.baseSeed = deps.baseSeed;
    deriveDepthSeed(this.baseSeed, 1);
    this.progress = assertInfiniteProgressV1(deps.progress);
    this.persist = deps.persist;
  }

  snapshot(): InfiniteRunSnapshot {
    return {
      ...this.progress,
      phase: this.phaseValue,
      currentDepth: this.progress.highestClearedDepth + 1,
      activeBattleId: this.activeBattleIdValue,
      lastVictory: this.lastVictoryValue,
    };
  }

  beginBattle(): InfiniteBattleSpec {
    if (this.phaseValue === "battle") {
      throw new Error(`infinite battle ${String(this.activeBattleIdValue)} is already active`);
    }

    const depth = this.progress.highestClearedDepth + 1;
    const battleId = `infinite:${depth}`;
    const spec: InfiniteBattleSpec = {
      mode: "infinite",
      depth,
      battleId,
      seed: deriveDepthSeed(this.baseSeed, depth),
      encounterPower: requiredPowerAtDepth(this.config, depth),
      playerPower: this.progress.playerPower,
    };

    this.phaseValue = "battle";
    this.activeBattleIdValue = battleId;
    this.lastVictoryValue = null;
    return spec;
  }

  settle(result: { battleId: string; victory: boolean }): InfiniteRunSnapshot {
    if (this.phaseValue !== "battle" || this.activeBattleIdValue !== result.battleId) {
      throw new Error(`stale or duplicate infinite settlement for ${result.battleId}`);
    }

    if (result.victory) {
      const nextProgress = assertInfiniteProgressV1({
        ...this.progress,
        highestClearedDepth: this.progress.highestClearedDepth + 1,
      });
      this.persist(nextProgress);
      this.progress = nextProgress;
    }

    this.phaseValue = "settled";
    this.activeBattleIdValue = null;
    this.lastVictoryValue = result.victory;
    return this.snapshot();
  }
}

function assertDepth(depth: number): void {
  if (!Number.isSafeInteger(depth) || depth <= 0) {
    throw new Error(`infinite depth must be a positive safe integer, received ${depth}`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
