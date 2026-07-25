import type { ElementId, FusedElementId } from "../../config/schema/common";
import type { DrawTier } from "../battle/draw/scoring";

export type CombatEffectKind =
  | "bonus_vs_tag"
  | "aoe"
  | "slow"
  | "core_heal"
  | "pierce"
  | "shield_damage_multiplier"
  | "multihit"
  | "aura"
  | "delayed_aoe"
  | "fusion:thunder"
  | "fusion:ice"
  | "fusion:poison";

export type CombatEffectStage = "scheduled" | "applied" | "expired" | "cancelled";

export interface CombatEffectResult {
  targetEntityId?: number;
  shieldDamage?: number;
  hpDamage?: number;
  slowPct?: number;
  heal?: number;
}

export interface CombatEffectPayload {
  simulationStep: number;
  attackId: number;
  effectInstanceId: string;
  sourceSlotIndex: number;
  sourceRuneId: string;
  effectKind: CombatEffectKind;
  stage: CombatEffectStage;
  targetEntityIds: number[];
  anchor: { x: number; y: number } | null;
  results: CombatEffectResult[];
}

export interface BattleEventMap {
  "battle.prepStarted": { levelId: string };
  "wave.started": { index: number };
  "wave.ended": { index: number };
  "monster.spawned": { entityId: number; monsterId: string; waveIndex: number; routeIndex: number };
  "monster.died": { entityId: number; monsterId: string };
  "monster.leaked": { entityId: number; monsterId: string };
  "core.damaged": { amount: number; remainingHp: number };
  "rune.fired": { slotIndex: number; runeId: string; targetEntityId: number; damage: number };
  "lingji.granted": { waveIndex: number; total: number };
  "lingji.spent": { use: "upgrade"; slotIndex: number } | { use: "fusion"; slotIndex: number; recipeId: FusedElementId };
  "essence.dropped": { element: ElementId; waveIndex: number };
  "rune.upgraded": { slotIndex: number; level: number };
  "rune.fused": { slotIndex: number; recipeId: FusedElementId };
  "draw.scored": { slotIndex: number; score: number; tier: DrawTier };
  "combat.effect": CombatEffectPayload;
  "battle.settled": {
    victory: boolean;
    wavesCleared: number;
    wavesDispatched?: number;
    totalSteps: number;
    coreHp?: number;
    kills?: number;
    leaks?: number;
    lootMultiplier?: number;
  };
}

type EventHandler<K extends keyof BattleEventMap> = (payload: BattleEventMap[K]) => void;
type StoredEventHandler = (payload: unknown) => void;

export class EventBus {
  private readonly handlers = new Map<keyof BattleEventMap, Set<StoredEventHandler>>();

  on<K extends keyof BattleEventMap>(type: K, handler: EventHandler<K>): () => void {
    let handlers = this.handlers.get(type);

    if (!handlers) {
      handlers = new Set<StoredEventHandler>();
      this.handlers.set(type, handlers);
    }

    const storedHandler = (payload: unknown): void => {
      handler(payload as BattleEventMap[K]);
    };

    handlers.add(storedHandler);

    return () => {
      handlers.delete(storedHandler);
    };
  }

  emit<K extends keyof BattleEventMap>(type: K, payload: BattleEventMap[K]): void {
    const handlers = this.handlers.get(type);

    if (!handlers) {
      return;
    }

    for (const handler of handlers) {
      handler(payload);
    }
  }
}
