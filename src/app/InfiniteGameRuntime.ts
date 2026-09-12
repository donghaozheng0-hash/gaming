import { BabylonApp } from "./BabylonApp";
import { LocalInfiniteProgressStore } from "./LocalInfiniteProgressStore";
import type { GameConfig } from "../config";
import { assembleBattle } from "../game/battle/combat/assembleBattle";
import {
  deriveMapGenerationSpec,
  InfiniteRunController,
  requiredPowerAtDepth,
  type InfiniteBattleSpec,
} from "../game/infinite/InfiniteRunController";
import { createBattleScene } from "../render/battleScene";
import { preloadCloudBackgroundAssets, waitForCloudBackgroundReady, type CloudBackgroundLease } from "../render/cloudBackground";
import { mountBattleInteractionUi } from "../ui/BattleInteractionUI";
import {
  mountInfiniteRunUi,
  type InfiniteRunUiHandle,
  type InfiniteRunUiPhase,
} from "../ui/InfiniteRunUI";

interface InfiniteGameRuntimeDeps {
  canvas: HTMLCanvasElement;
  config: GameConfig;
  baseSeed: number;
  storage: Pick<Storage, "getItem" | "setItem">;
}

export class InfiniteGameRuntime {
  private readonly app: BabylonApp;
  private readonly config: GameConfig;
  private readonly controller: InfiniteRunController;
  private infiniteUi: InfiniteRunUiHandle | undefined;
  private cleanupBattleUi: (() => void) | undefined;
  private unsubscribeSettlement: (() => void) | undefined;
  private battleTick: (() => void) | undefined;
  private activeBattleId: string | null = null;
  private transitioning = false;
  private disposed = false;
  private backgroundAbort: AbortController | undefined;
  private pendingBattleSpec: InfiniteBattleSpec | undefined;

  constructor(deps: InfiniteGameRuntimeDeps) {
    this.app = new BabylonApp(deps.canvas);
    this.config = deps.config;
    const store = new LocalInfiniteProgressStore(deps.storage);
    this.controller = new InfiniteRunController({
      config: deps.config,
      baseSeed: deps.baseSeed,
      progress: store.load(deps.config),
      persist: (progress) => store.save(progress),
    });
  }

  start(): void {
    if (this.infiniteUi !== undefined) return;
    this.app.start();
    const snapshot = this.controller.snapshot();
    this.infiniteUi = mountInfiniteRunUi({
      config: this.config,
      initial: {
        progress: snapshot,
        requiredPower: requiredPowerAtDepth(this.config, snapshot.currentDepth),
        phase: "ready",
      },
      onStart: () => this.beginSession(),
      onContinue: () => this.beginSession(),
      onRetry: () => this.beginSession(),
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.backgroundAbort?.abort();
    this.backgroundAbort = undefined;
    this.pendingBattleSpec = undefined;
    this.clearBattleSession();
    this.infiniteUi?.dispose();
    this.infiniteUi = undefined;
    this.app.dispose();
  }

  private async beginSession(): Promise<void> {
    if (this.disposed || this.transitioning) return;
    this.transitioning = true;
    const abort = new AbortController();
    this.backgroundAbort = abort;
    let lease: CloudBackgroundLease | undefined;
    let assembling = false;
    try {
      lease = await preloadCloudBackgroundAssets(this.app.engine, this.config, { signal: abort.signal });
      if (this.disposed || abort.signal.aborted) return;
      this.clearBattleSession();
      // A failed scene preparation retries the already registered battle, not a new one.
      const spec = this.pendingBattleSpec ?? this.controller.beginBattle();
      this.pendingBattleSpec = spec;
      assembling = true;
      const mapGeneration = deriveMapGenerationSpec(this.config, spec);
      const assembly = assembleBattle({
        config: this.config,
        seed: spec.seed,
        poolId: mapGeneration.poolId,
        mapGeneration,
        levelId: spec.battleId,
        requiredPower: spec.encounterPower,
        playerPower: spec.playerPower,
      });
      await this.app.load((app) =>
        createBattleScene(app.engine, {
          config: this.config,
          map: assembly.map,
          simulation: assembly.simulation,
          bus: assembly.bus,
          loadout: assembly.loadout,
        }),
      );
      if (this.disposed) return;
      const scene = this.app.scene;
      if (!scene) throw new Error("Battle scene was not created");
      await waitForCloudBackgroundReady(scene, abort.signal);
      if (this.disposed) return;

      this.activeBattleId = spec.battleId;
      this.cleanupBattleUi = mountBattleInteractionUi({
        config: this.config,
        bus: assembly.bus,
        simulation: assembly.simulation,
        run: assembly.run,
        loadout: assembly.loadout,
      });
      this.unsubscribeSettlement = assembly.bus.on("battle.settled", ({ victory }) => {
        this.onSettled(spec, victory);
      });
      this.battleTick = () => {
        assembly.battle.tick(this.app.engine.getDeltaTime());
      };
      this.app.engine.runRenderLoop(this.battleTick);
      assembly.battle.start();
      this.renderInfiniteUi("battle");
      this.pendingBattleSpec = undefined;
    } catch (error: unknown) {
      if (assembling) this.clearBattleSession();
      throw error;
    } finally {
      lease?.dispose();
      if (this.backgroundAbort === abort) this.backgroundAbort = undefined;
      this.transitioning = false;
    }
  }

  private onSettled(spec: InfiniteBattleSpec, victory: boolean): void {
    if (this.activeBattleId !== spec.battleId) return;
    this.stopBattleTick();
    this.unsubscribeSettlement?.();
    this.unsubscribeSettlement = undefined;
    this.activeBattleId = null;
    this.controller.settle({ battleId: spec.battleId, victory });
    this.renderInfiniteUi(victory ? "victory" : "defeat");
  }

  private renderInfiniteUi(phase: InfiniteRunUiPhase): void {
    const progress = this.controller.snapshot();
    this.infiniteUi?.render({
      progress,
      requiredPower: requiredPowerAtDepth(this.config, progress.currentDepth),
      phase,
    });
  }

  private clearBattleSession(): void {
    this.stopBattleTick();
    this.unsubscribeSettlement?.();
    this.unsubscribeSettlement = undefined;
    this.cleanupBattleUi?.();
    this.cleanupBattleUi = undefined;
    this.activeBattleId = null;
    this.app.scene?.dispose();
    this.app.scene = undefined;
  }

  private stopBattleTick(): void {
    if (this.battleTick === undefined) return;
    this.app.engine.stopRenderLoop(this.battleTick);
    this.battleTick = undefined;
  }
}
