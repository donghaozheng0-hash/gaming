import type { GameConfig } from "../../../config";
import { EventBus } from "../../events/EventBus";
import { BattleController } from "../BattleController";
import { generateMap, type GeneratedMap } from "../map/MapGenerator";
import type { MapGenerationSpec } from "../map/MapGenerationSpec";
import { createRng } from "../map/rng";
import { RunProgression } from "../run/RunProgression";
import { CombatSimulation, type CombatLoadoutEntry } from "./CombatSimulation";
import { buildDefaultLoadout } from "./defaultLoadout";

export interface BattleAssembly {
  map: GeneratedMap;
  bus: EventBus;
  loadout: readonly CombatLoadoutEntry[];
  simulation: CombatSimulation;
  battle: BattleController;
  run: RunProgression;
}

/**
 * 一局战斗的标准装配:地图生成 → 默认/指定摆位 → 注入式模拟 → 控制器。
 * main.ts(真实对局)与 src/debug/replay.ts(回放校准)必须共用本工厂,
 * 保证两侧装配永远同构——回放数据才有资格校准真实对局。
 * 返回时尚未 start(),调用方可先订阅 bus 再启动。
 */
export function assembleBattle(opts: {
  config: GameConfig;
  seed: number;
  requiredPower: number;
  playerPower?: number;
  levelId?: string;
  poolId?: string;
  mapGeneration?: MapGenerationSpec;
  loadout?: readonly CombatLoadoutEntry[];
  waveTemplateId?: string;
}): BattleAssembly {
  const { config, seed, requiredPower } = opts;
  if (opts.mapGeneration !== undefined && opts.mapGeneration.seed !== seed) {
    throw new Error(`map seed conflict: legacy ${seed} != envelope ${opts.mapGeneration.seed}`);
  }
  if (
    opts.mapGeneration !== undefined &&
    opts.poolId !== undefined &&
    opts.mapGeneration.poolId !== opts.poolId
  ) {
    throw new Error(`map pool conflict: legacy "${opts.poolId}" != envelope "${opts.mapGeneration.poolId}"`);
  }
  const map = generateMap({ config, seed, poolId: opts.poolId, mapGeneration: opts.mapGeneration });
  const bus = new EventBus();
  const loadout = opts.loadout ?? buildDefaultLoadout(config, map);
  const simulation = new CombatSimulation({
    config,
    map,
    bus,
    rng: createRng(seed),
    loadout,
    requiredPower,
    playerPower: opts.playerPower,
    waveTemplateId: opts.waveTemplateId,
  });
  const run = new RunProgression({ config, bus, rng: createRng(seed), simulation, loadout });
  const battle = new BattleController({ config, bus, levelId: opts.levelId, simulation });

  return { map, bus, loadout, simulation, battle, run };
}
