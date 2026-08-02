/**
 * T8-INF-01 锁定验收尺子 · 无限爬塔最小主循环
 *
 * supervisor 所有，engineer 绝对只读。恰好 10 个用例，不得 skip/todo/only。
 * 产品语义只认 docs/iterations/T8/PROJECT_BOOK.md 与 R9。
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const configPath = resolve(root, "src/config/index.ts");
const controllerPath = resolve(root, "src/game/infinite/InfiniteRunController.ts");
const storePath = resolve(root, "src/app/LocalInfiniteProgressStore.ts");
const assemblyPath = resolve(root, "src/game/battle/combat/assembleBattle.ts");

async function load(path: string): Promise<any> {
  const specifier = path;
  return import(specifier);
}

async function loadConfig(): Promise<any> {
  const { loadGameConfig } = await load(configPath);
  return loadGameConfig();
}

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear() {
      values.clear();
    },
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    key(index: number) {
      return [...values.keys()][index] ?? null;
    },
    removeItem(key: string) {
      values.delete(key);
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
  };
}

async function controllerHarness(baseSeed = 8): Promise<{
  config: any;
  controller: any;
  saves: any[];
}> {
  const config = await loadConfig();
  const module = await load(controllerPath);
  const progress = module.createInitialInfiniteProgress(config);
  const saves: any[] = [];
  const controller = new module.InfiniteRunController({
    config,
    baseSeed,
    progress,
    persist: (value: any) => saves.push(structuredClone(value)),
  });
  return { config, controller, saves };
}

describe("T8-INF-01 · 深度公式与确定性", () => {
  it("R(d) 只读 infinite 配置，d=1/d=10 精确且非法深度失败", async () => {
    const config = await loadConfig();
    const { requiredPowerAtDepth } = await load(controllerPath);
    const { baseRequiredPower: r0, depthGrowth: g } = config.infinite.depthWall;

    expect(requiredPowerAtDepth(config, 1)).toBe(r0);
    expect(requiredPowerAtDepth(config, 10)).toBe(r0 * Math.pow(g, 9));
    expect(() => requiredPowerAtDepth(config, 0)).toThrow();
    expect(() => requiredPowerAtDepth(config, 1.5)).toThrow();
  });

  it("深度 seed 同输入复现，不同深度区分且不依赖调用顺序", async () => {
    const { deriveDepthSeed } = await load(controllerPath);
    const first = [1, 2, 3, 100].map((depth) => deriveDepthSeed(8, depth));
    deriveDepthSeed(99, 7);
    const replay = [1, 2, 3, 100].map((depth) => deriveDepthSeed(8, depth));

    expect(replay).toEqual(first);
    expect(new Set(first).size).toBe(first.length);
  });
});

describe("T8-INF-01 · 进度与存档", () => {
  it("初始进度固定为 schema v1、最高深度 0、玩家战力取 R0", async () => {
    const config = await loadConfig();
    const module = await load(controllerPath);
    expect(module.INFINITE_PROGRESS_SCHEMA_VERSION).toBe(1);
    expect(module.createInitialInfiniteProgress(config)).toEqual({
      schemaVersion: 1,
      highestClearedDepth: 0,
      playerPower: config.infinite.depthWall.baseRequiredPower,
    });
  });

  it("本地存档可往返；坏 JSON、错版本和非法字段失败快而响", async () => {
    const config = await loadConfig();
    const { LocalInfiniteProgressStore, T8_INFINITE_PROGRESS_KEY } = await load(storePath);
    const storage = memoryStorage();
    const store = new LocalInfiniteProgressStore(storage);
    const initial = store.load(config);
    expect(initial.highestClearedDepth).toBe(0);

    const saved = { ...initial, highestClearedDepth: 4 };
    store.save(saved);
    expect(store.load(config)).toEqual(saved);

    storage.setItem(T8_INFINITE_PROGRESS_KEY, "{");
    expect(() => store.load(config)).toThrow();
    storage.setItem(T8_INFINITE_PROGRESS_KEY, JSON.stringify({ ...saved, schemaVersion: 2 }));
    expect(() => store.load(config)).toThrow();
    storage.setItem(T8_INFINITE_PROGRESS_KEY, JSON.stringify({ ...saved, highestClearedDepth: -1 }));
    expect(() => store.load(config)).toThrow();
  });

  it("beginBattle 产生 infinite:<depth>，战力、seed 与当前进度绑定", async () => {
    const { config, controller } = await controllerHarness(8);
    const spec = controller.beginBattle();
    expect(spec).toEqual({
      mode: "infinite",
      depth: 1,
      battleId: "infinite:1",
      seed: 8,
      encounterPower: config.infinite.depthWall.baseRequiredPower,
      playerPower: config.infinite.depthWall.baseRequiredPower,
    });
    expect(controller.snapshot().phase).toBe("battle");
  });

  it("胜利只推进一层并持久化；下一局身份是 infinite:2", async () => {
    const { controller, saves } = await controllerHarness();
    const first = controller.beginBattle();
    controller.settle({ battleId: first.battleId, victory: true });
    expect(controller.snapshot()).toMatchObject({
      phase: "settled",
      currentDepth: 2,
      highestClearedDepth: 1,
      lastVictory: true,
    });
    expect(saves).toHaveLength(1);
    expect(saves[0].highestClearedDepth).toBe(1);
    expect(controller.beginBattle().battleId).toBe("infinite:2");
  });

  it("失败不推进且重试同层同 seed；失败不伪造永久进度", async () => {
    const { controller, saves } = await controllerHarness();
    const first = controller.beginBattle();
    controller.settle({ battleId: first.battleId, victory: false });
    expect(controller.snapshot()).toMatchObject({
      phase: "settled",
      currentDepth: 1,
      highestClearedDepth: 0,
      lastVictory: false,
    });
    expect(saves).toHaveLength(0);
    expect(controller.beginBattle()).toMatchObject({
      battleId: first.battleId,
      seed: first.seed,
      depth: first.depth,
    });
  });

  it("重复结算与过期 battleId 均抛错，不能双推进", async () => {
    const { controller } = await controllerHarness();
    const first = controller.beginBattle();
    expect(() => controller.settle({ battleId: "infinite:99", victory: true })).toThrow();
    controller.settle({ battleId: first.battleId, victory: true });
    expect(() => controller.settle({ battleId: first.battleId, victory: true })).toThrow();
    expect(controller.snapshot().highestClearedDepth).toBe(1);
  });
});

describe("T8-INF-01 · 真实战斗装配", () => {
  it("assembleBattle 透传 infinite battleId，并把玩家战力与敌方 R(d) 解耦", async () => {
    const config = await loadConfig();
    const { assembleBattle } = await load(assemblyPath);
    const r0 = config.infinite.depthWall.baseRequiredPower;
    const low = assembleBattle({
      config,
      seed: 8,
      levelId: "infinite:1",
      requiredPower: r0,
      playerPower: r0,
    });
    const high = assembleBattle({
      config,
      seed: 8,
      levelId: "infinite:2",
      requiredPower: r0 * 2,
      playerPower: r0,
    });
    let prepId = "";
    high.bus.on("battle.prepStarted", ({ levelId }: any) => {
      prepId = levelId;
    });
    high.battle.start();
    expect(prepId).toBe("infinite:2");
    expect(high.simulation.snapshot().coreMaxHp).toBe(low.simulation.snapshot().coreMaxHp);

    low.simulation.spawnWave(1);
    high.simulation.spawnWave(1);
    low.simulation.step();
    high.simulation.step();
    expect(high.simulation.getMonsterViews()[0].maxHp).toBe(
      low.simulation.getMonsterViews()[0].maxHp * 2,
    );
  });

  it("seed 8 真实第一层可胜并由同一 controller 生成第二层 spec", async () => {
    const { config, controller } = await controllerHarness(8);
    const { assembleBattle } = await load(assemblyPath);
    const first = controller.beginBattle();
    const assembly = assembleBattle({
      config,
      seed: first.seed,
      levelId: first.battleId,
      requiredPower: first.encounterPower,
      playerPower: first.playerPower,
      loadout: [
        { slotIndex: 0, runeId: "fen_tian" },
        { slotIndex: 1, runeId: "zhan_jin" },
        { slotIndex: 2, runeId: "qing_teng" },
      ],
    });
    let settled: any;
    assembly.bus.on("battle.settled", (payload: any) => {
      settled = payload;
    });
    assembly.battle.start();
    const stepMs = 1000 / config.balance.battle.simulationFps;
    const maxSteps = config.balance.battle.simulationFps * 60 * 30;
    for (let step = 0; step < maxSteps && assembly.battle.phase !== "settle"; step += 1) {
      assembly.battle.tick(stepMs);
    }
    expect(settled?.victory).toBe(true);
    controller.settle({ battleId: first.battleId, victory: true });
    expect(controller.beginBattle()).toMatchObject({
      mode: "infinite",
      depth: 2,
      battleId: "infinite:2",
    });
  });
});
