import type { GameConfig } from "../../../config";
import type { FusionRecipe } from "../../../config/schema/fusion";
import { coreDamage } from "../../formulas/core";
import { runeDamage } from "../../formulas/damage";
import { relation } from "../../formulas/elements";
import { combatPower } from "../../formulas/power";
import type {
  CombatEffectKind,
  CombatEffectPayload,
  CombatEffectResult,
  EventBus,
} from "../../events/EventBus";
import { drawBonusForScore, type DrawTier } from "../draw/scoring";
import type { GeneratedMap, OpenSlot, Vec2 } from "../map/MapGenerator";
import { createEffectEngine } from "./effectEngine";
import {
  resolveTargetingStrategy,
  type TargetableMonster,
  type TargetingStrategy,
} from "./targeting";

export interface CombatLoadoutEntry {
  slotIndex: number;
  runeId: string;
}

export interface CombatSnapshot {
  coreHp: number;
  coreMaxHp: number;
  kills: number;
  leaks: number;
  monstersAlive: number;
  lootMultiplier: number;
  wavesCleared: number;
}

export interface DrawCooldownState {
  ready: boolean;
  remainingSteps: number;
  remainingSeconds: number;
  globalSteps: number;
  perRuneSteps: number;
}

export interface CombatSimulationDeps {
  config: GameConfig;
  map: GeneratedMap;
  bus: EventBus;
  rng: () => number;
  loadout: readonly CombatLoadoutEntry[];
  requiredPower: number;
  playerPower?: number;
  waveTemplateId?: string;
}

export interface CombatMonsterView extends TargetableMonster {
  monsterId: string;
  element: string;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  routeIndex: number;
}

type MonsterTemplate = GameConfig["monsters"]["monsters"][number];
type RuneTemplate = GameConfig["runes"]["runes"][number];
type WaveDefinition = GameConfig["waves"]["waveTemplates"][number]["waves"][number];
type WaveEntry = WaveDefinition["entries"][number];
type CandidateSlotType = GameConfig["maps"]["candidateSlotTypes"][number];

interface RouteGeometry {
  points: Vec2[];
  lengthUnits: number;
}

interface PendingSpawn {
  monsterPoolIds: readonly string[];
  waveIndex: number;
}

interface ActiveWave {
  waveIndex: number;
  spawnIntervalSteps: number;
  elapsedSteps: number;
  nextSpawnIndex: number;
  queue: PendingSpawn[];
}

interface RuneTower {
  slotIndex: number;
  rune: RuneTemplate;
  slot: OpenSlot;
  slotType: CandidateSlotType;
  effectiveRangeUnits: number;
  cooldownSteps: number;
  cooldownRemainingSteps: number;
  xiangshengMultiplier: number;
  strategy: TargetingStrategy;
  attackBase: number;
  upgradeLevel: number;
  fusionRecipe: FusionRecipe | null;
  pendingDrawBonus: number | null;
}

interface MonsterEntity {
  entityId: number;
  monsterId: string;
  waveIndex: number;
  routeIndex: number;
  route: RouteGeometry;
  distanceUnits: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  attack: number;
  speedUnitsPerSecond: number;
  element: string;
  alive: boolean;
  template: MonsterTemplate;
}

interface EffectCandidate {
  entityId: number;
  position: Vec2;
  remainingDistanceUnits: number;
  routeIndex: number;
  tags: readonly string[];
}

interface PlannedNativeEffect {
  effectIndex: number;
  kind: RuneTemplate["effects"][number]["kind"];
  targetEntityIds: number[];
  slowPct?: number;
  durationSteps?: number;
  intervalSteps?: number;
  pctMaxHp?: number;
  coreDefBonusPct?: number;
}

interface PlannedFusionEffect {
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

interface PlannedDamageTarget {
  targetEntityId: number;
  damageRatio: number;
  damageMultiplier: number;
  shieldMultiplier: number;
  ownerEffectIndex: number | null;
  fusionOwns: boolean;
}

interface PlannedAttack {
  nativeEffects: PlannedNativeEffect[];
  fusionEffect: PlannedFusionEffect | null;
  nativeTargetEntityIds: number[];
  damageTargets: PlannedDamageTarget[];
  multihit: {
    effectIndex: number;
    hitCount: number;
    splitTargets: boolean;
    candidateEntityIds: number[];
  } | null;
  delayed: {
    effectIndex: number;
    delaySteps: number;
    radiusUnits: number;
  } | null;
}

interface EffectPlanner {
  steps(seconds: number): number;
  planAttack(input: {
    effects: readonly RuneTemplate["effects"][number][];
    fusionRecipe: FusionRecipe | null;
    primary: EffectCandidate;
    fusionAnchor?: Vec2;
    candidates: readonly EffectCandidate[];
    inRangeCandidates: readonly EffectCandidate[];
    presetNativeTargetEntityIds?: readonly number[];
    delayedImpact?: boolean;
  }): PlannedAttack;
  planDelayedImpact(input: {
    anchor: Vec2;
    radiusUnits: number;
    candidates: readonly EffectCandidate[];
  }): number[];
}

interface AttackSnapshot {
  sourceSlotIndex: number;
  sourceRuneId: string;
  towerPosition: Vec2;
  effectiveRangeUnits: number;
  attackBase: number;
  qualityMultiplier: number;
  xiangshengMultiplier: number;
  drawBonus: number;
  fusionRecipe: FusionRecipe | null;
  effects: RuneTemplate["effects"];
}

interface SlowState {
  key: string;
  targetEntityId: number;
  sourceSlotIndex: number;
  sourceRuneId: string;
  origin: string;
  effectKind: "slow" | "aura" | "fusion:ice";
  slowPct: number;
  startStep: number;
  endStepInclusive: number | null;
  outsideSinceStep: number | null;
  attackId: number;
  lifecycleAttackId: number;
  effectInstanceId: string;
}

interface PoisonState {
  key: string;
  targetEntityId: number;
  sourceSlotIndex: number;
  sourceRuneId: string;
  origin: string;
  effectKind: "fusion:poison";
  attackId: number;
  lifecycleAttackId: number;
  effectInstanceId: string;
  snapshot: AttackSnapshot;
  damageRatio: number;
  nextTickStep: number;
  endStepInclusive: number;
  tickIntervalSteps: number;
  createdSequence: number;
}

interface PoisonMount {
  state: PoisonState;
  created: boolean;
}

interface PoisonTickAggregate {
  state: PoisonState;
  targetEntityIds: number[];
  results: DamageApplication[];
  anchor: Vec2 | null;
  terminalStates: PoisonState[];
  cancelled: boolean;
}

type StatusLifecycleState = SlowState | PoisonState;

interface StatusTerminalAccumulator {
  attackId: number;
  effectInstanceId: string;
  sourceSlotIndex: number;
  sourceRuneId: string;
  effectKind: StatusLifecycleState["effectKind"];
  targetEntityIds: Set<number>;
  stage: "expired" | "cancelled";
}

interface PendingDelayedAoe {
  dueStep: number;
  createdSequence: number;
  attackId: number;
  effectIndex: number;
  effectInstanceId: string;
  anchor: Vec2;
  radiusUnits: number;
  snapshot: AttackSnapshot;
}

interface DamageApplication extends CombatEffectResult {
  targetEntityId: number;
  shieldDamage: number;
  hpDamage: number;
}

export class CombatSimulation {
  private readonly config: GameConfig;
  private readonly map: GeneratedMap;
  private readonly bus: EventBus;
  private readonly rng: () => number;
  private readonly requiredPower: number;
  private readonly waveTemplateId: string;
  private readonly routeGeometries: RouteGeometry[];
  private readonly towers: RuneTower[];
  private readonly coreMaxHpValue: number;
  private readonly coreDef: number;
  private readonly lootMultiplierValue: number;
  private readonly effectPlanner: EffectPlanner | null;
  private readonly activeWaves: ActiveWave[] = [];
  private readonly monsters: MonsterEntity[] = [];
  private readonly dispatchedWaveIndexes = new Set<number>();
  private readonly waveSpawnCounts = new Map<number, number>();
  private readonly waveResolvedCounts = new Map<number, number>();
  private readonly drawRuneReadySteps = new Map<number, number>();
  private readonly slowStates = new Map<string, SlowState>();
  private readonly poisonStates = new Map<string, PoisonState>();
  private readonly statusTerminalAccumulators =
    new Map<string, StatusTerminalAccumulator>();
  private readonly pendingDelayedAoes: PendingDelayedAoe[] = [];

  private nextEntityId = 1;
  private nextAttackId = 1;
  private nextEffectSequence = 1;
  private nextCreatedSequence = 1;
  private elapsedSteps = 0;
  private drawGlobalReadyStep = 0;
  private coreHpValue: number;
  private killsValue = 0;
  private leaksValue = 0;

  constructor(deps: CombatSimulationDeps) {
    this.config = deps.config;
    this.map = deps.map;
    this.bus = deps.bus;
    this.rng = deps.rng;
    this.requiredPower = deps.requiredPower;
    this.waveTemplateId = deps.waveTemplateId ?? this.defaultWaveTemplateId();
    this.routeGeometries = deps.map.routes.map(createRouteGeometry);
    this.towers = deps.loadout.map((entry) => this.createTower(entry, deps.loadout));
    const effectPlanner: unknown = createEffectEngine({
      simulationFps: deps.config.balance.battle.simulationFps,
      runes: deps.config.runes.runes,
      fusionRecipes: deps.config.fusion.recipes,
    });
    this.effectPlanner = isEffectPlanner(effectPlanner) ? effectPlanner : null;

    const coreStats = deriveCoreStats(deps.config, deps.playerPower ?? deps.requiredPower);
    this.coreMaxHpValue = coreStats.maxHp;
    this.coreHpValue = coreStats.maxHp;
    this.coreDef = coreStats.def;
    this.lootMultiplierValue =
      deps.config.infinite.lootCompensation.byOpenSlotCount[String(deps.map.openSlots.length)] ?? 1;
  }

  get coreHp(): number {
    return this.coreHpValue;
  }

  spawnWave(waveIndex: number): void {
    const wave = this.findWave(waveIndex);
    const queue = flattenWaveEntries(wave.entries, wave.index);
    const spawnIntervalSeconds = wave.spawnIntervalSeconds ?? 0;

    this.dispatchedWaveIndexes.add(wave.index);
    this.activeWaves.push({
      waveIndex: wave.index,
      spawnIntervalSteps: Math.round(spawnIntervalSeconds * this.config.balance.battle.simulationFps),
      elapsedSteps: 0,
      nextSpawnIndex: 0,
      queue,
    });
  }

  step(): void {
    this.elapsedSteps += 1;
    this.spawnDueMonsters();
    this.expireTimedSlowStates();
    this.expirePoisonStates();
    this.refreshAuraStates();
    this.advanceMonsters();
    if (this.coreHpValue <= 0) {
      this.cancelAllEffects();
      return;
    }
    this.resolveDueEffects();
    this.resolveCoreHealing();
    this.fireReadyRunes();
    this.cleanupInactiveTargetStates();
    if (this.isFieldCleared()) {
      this.cancelAllEffects();
    }
  }

  isFieldCleared(): boolean {
    return this.activeWaves.every((wave) => wave.nextSpawnIndex >= wave.queue.length) && this.monstersAlive() === 0;
  }

  snapshot(): CombatSnapshot {
    return {
      coreHp: this.coreHpValue,
      coreMaxHp: this.coreMaxHpValue,
      kills: this.killsValue,
      leaks: this.leaksValue,
      monstersAlive: this.monstersAlive(),
      lootMultiplier: this.lootMultiplierValue,
      wavesCleared: this.wavesCleared(),
    };
  }

  getMonsterViews(): CombatMonsterView[] {
    return this.monsters.filter(isAlive).map((monster) => this.toMonsterView(monster));
  }

  applyRuneUpgrade(slotIndex: number): void {
    const tower = this.requireTower(slotIndex);
    tower.upgradeLevel += 1;
    tower.attackBase =
      tower.rune.lv1Attack *
      Math.pow(1 + this.config.balance.battle.runeUpgradeAttackGrowthPerLevel, tower.upgradeLevel);
  }

  applyFusion(slotIndex: number, recipe: FusionRecipe): void {
    const tower = this.requireTower(slotIndex);
    tower.fusionRecipe = recipe;
  }

  submitDraw(slotIndex: number, score: number): { tier: DrawTier; bonus: number } {
    const tower = this.requireTower(slotIndex);
    const cooldown = this.getDrawCooldown(slotIndex);

    if (!cooldown.ready) {
      throw new Error(`draw rune is cooling down for slot ${slotIndex}`);
    }

    const result = drawBonusForScore(score, this.config.balance.damageFormula.drawBonus);
    const cooldownSeconds = this.config.balance.battle.drawRuneCooldownSeconds;
    this.drawGlobalReadyStep = this.elapsedSteps + Math.round(cooldownSeconds.global * this.config.balance.battle.simulationFps);
    this.drawRuneReadySteps.set(
      slotIndex,
      this.elapsedSteps + Math.round(cooldownSeconds.perRune * this.config.balance.battle.simulationFps),
    );
    tower.pendingDrawBonus = result.bonus;
    this.bus.emit("draw.scored", { slotIndex, score, tier: result.tier });

    return result;
  }

  getDrawCooldown(slotIndex: number): DrawCooldownState {
    this.requireTower(slotIndex);
    const globalSteps = Math.max(0, this.drawGlobalReadyStep - this.elapsedSteps);
    const perRuneSteps = Math.max(0, (this.drawRuneReadySteps.get(slotIndex) ?? 0) - this.elapsedSteps);
    const remainingSteps = Math.max(globalSteps, perRuneSteps);

    return {
      ready: remainingSteps === 0,
      remainingSteps,
      remainingSeconds: remainingSteps / this.config.balance.battle.simulationFps,
      globalSteps,
      perRuneSteps,
    };
  }

  private defaultWaveTemplateId(): string {
    const template = this.config.waves.waveTemplates[0];

    if (template === undefined) {
      throw new Error("waves.waveTemplates must contain at least one template");
    }

    return template.id;
  }

  private createTower(entry: CombatLoadoutEntry, loadout: readonly CombatLoadoutEntry[]): RuneTower {
    const slot = this.map.openSlots[entry.slotIndex];

    if (slot === undefined) {
      throw new Error(`loadout slotIndex ${entry.slotIndex} is outside map.openSlots`);
    }

    const rune = this.findRune(entry.runeId);
    const slotType = this.findSlotType(slot.slotTypeId);
    const rangeValue = rune.range.kind === "global" ? slotType.rangeUnits : Math.min(rune.range.value, slotType.rangeUnits);

    return {
      slotIndex: entry.slotIndex,
      rune,
      slot,
      slotType,
      effectiveRangeUnits: rangeValue,
      cooldownSteps: Math.max(1, Math.round(this.config.balance.battle.simulationFps / rune.attackSpeedPerSecond)),
      cooldownRemainingSteps: 0,
      xiangshengMultiplier: this.resolveXiangshengMultiplier(entry, rune, loadout),
      strategy: resolveTargetingStrategy(rune.targetingStrategyId),
      attackBase: rune.lv1Attack,
      upgradeLevel: 0,
      fusionRecipe: null,
      pendingDrawBonus: null,
    };
  }

  private resolveXiangshengMultiplier(
    entry: CombatLoadoutEntry,
    rune: RuneTemplate,
    loadout: readonly CombatLoadoutEntry[],
  ): number {
    let hasPresence = false;

    for (const other of loadout) {
      if (other === entry) {
        continue;
      }

      const otherSlot = this.map.openSlots[other.slotIndex];
      if (otherSlot === undefined) {
        throw new Error(`loadout slotIndex ${other.slotIndex} is outside map.openSlots`);
      }

      const otherRune = this.findRune(other.runeId);
      if (this.config.balance.elements.xiangshengCycle[otherRune.element] !== rune.element) {
        continue;
      }

      hasPresence = true;

      if (
        distance(otherSlot.position, this.map.openSlots[entry.slotIndex].position) <=
        this.config.balance.battle.xiangshengAdjacencyMaxCanvasUnits
      ) {
        return this.config.balance.damageFormula.xiangshengMultipliers.generated;
      }
    }

    return hasPresence
      ? this.config.balance.damageFormula.xiangshengMultipliers.presence
      : this.config.balance.damageFormula.xiangshengMultipliers.neutral;
  }

  private findWave(waveIndex: number): WaveDefinition {
    const template = this.config.waves.waveTemplates.find((candidate) => candidate.id === this.waveTemplateId);

    if (template === undefined) {
      throw new Error(`waves.waveTemplates unknown template "${this.waveTemplateId}"`);
    }

    const wave = template.waves.find((candidate) => candidate.index === waveIndex);

    if (wave === undefined) {
      throw new Error(`waves.waveTemplates.${template.id} missing wave index ${waveIndex}`);
    }

    return wave;
  }

  private findRune(runeId: string): RuneTemplate {
    const rune = this.config.runes.runes.find((candidate) => candidate.id === runeId);

    if (rune === undefined) {
      throw new Error(`runes.runes unknown rune "${runeId}"`);
    }

    return rune;
  }

  private findMonster(monsterId: string): MonsterTemplate {
    const monster = this.config.monsters.monsters.find((candidate) => candidate.id === monsterId);

    if (monster === undefined) {
      throw new Error(`monsters.monsters unknown monster "${monsterId}"`);
    }

    return monster;
  }

  private findSlotType(slotTypeId: string): CandidateSlotType {
    const slotType = this.config.maps.candidateSlotTypes.find((candidate) => candidate.id === slotTypeId);

    if (slotType === undefined) {
      throw new Error(`maps.candidateSlotTypes unknown slot type "${slotTypeId}"`);
    }

    return slotType;
  }

  private spawnDueMonsters(): void {
    for (const wave of this.activeWaves) {
      while (wave.nextSpawnIndex < wave.queue.length && isSpawnDue(wave)) {
        const pending = wave.queue[wave.nextSpawnIndex];
        const monsterId = choose(pending.monsterPoolIds, this.rng, "wave entry monsterPoolIds");
        const template = this.findMonster(monsterId);
        const routeIndex = chooseRouteIndex(this.routeGeometries.length, this.rng);
        const element = choose(template.defaultElements, this.rng, `monsters.${template.id}.defaultElements`);

        this.spawnMonster({
          template,
          waveIndex: pending.waveIndex,
          routeIndex,
          distanceUnits: 0,
          hpCoefficientR: template.hpCoefficientR,
          element,
        });
        wave.nextSpawnIndex += 1;
      }

      wave.elapsedSteps += 1;
    }
  }

  private spawnMonster({
    template,
    waveIndex,
    routeIndex,
    distanceUnits,
    hpCoefficientR,
    element,
  }: {
    template: MonsterTemplate;
    waveIndex: number;
    routeIndex: number;
    distanceUnits: number;
    hpCoefficientR: number;
    element: string;
  }): MonsterEntity {
    const route = this.routeGeometries[routeIndex];

    if (route === undefined) {
      throw new Error(`map.routes missing route index ${routeIndex}`);
    }

    const maxHp = hpCoefficientR * this.requiredPower;
    const maxShield = template.shieldCoefficientR * this.requiredPower;
    const monster: MonsterEntity = {
      entityId: this.nextEntityId,
      monsterId: template.id,
      waveIndex,
      routeIndex,
      route,
      distanceUnits,
      hp: maxHp,
      maxHp,
      shield: maxShield,
      maxShield,
      attack: template.attackCoefficientR * this.requiredPower,
      speedUnitsPerSecond: template.speedUnitsPerSecond,
      element,
      alive: true,
      template,
    };

    this.nextEntityId += 1;
    this.monsters.push(monster);
    this.waveSpawnCounts.set(waveIndex, (this.waveSpawnCounts.get(waveIndex) ?? 0) + 1);
    this.bus.emit("monster.spawned", {
      entityId: monster.entityId,
      monsterId: monster.monsterId,
      waveIndex: monster.waveIndex,
      routeIndex: monster.routeIndex,
    });

    return monster;
  }

  private advanceMonsters(): void {
    for (const monster of this.monsters) {
      if (!monster.alive) {
        continue;
      }

      const slowPct = this.strongestSlowPct(monster.entityId);
      monster.distanceUnits +=
        (monster.speedUnitsPerSecond * (1 - slowPct / percentScale)) /
        this.config.balance.battle.simulationFps;

      if (monster.distanceUnits < monster.route.lengthUnits) {
        continue;
      }

      monster.alive = false;
      this.leaksValue += 1;
      this.recordWaveResolution(monster.waveIndex);
      const amount = coreDamage({
        atk: monster.attack,
        def: this.effectiveCoreDef(),
        relK: this.config.balance.defense.relK,
      });
      this.coreHpValue -= amount;
      this.bus.emit("monster.leaked", {
        entityId: monster.entityId,
        monsterId: monster.monsterId,
      });
      this.bus.emit("core.damaged", {
        amount,
        remainingHp: this.coreHpValue,
      });
      this.cancelTargetStatuses(monster);
    }
  }

  private fireReadyRunes(): void {
    for (const tower of this.towers) {
      if (tower.cooldownRemainingSteps > 0) {
        tower.cooldownRemainingSteps -= 1;
        if (tower.cooldownRemainingSteps > 0) {
          continue;
        }
      }

      const target = this.pickTarget(tower);
      if (target === undefined) {
        continue;
      }

      const monster = this.monsters.find((candidate) => candidate.entityId === target.entityId && candidate.alive);
      if (monster === undefined) {
        continue;
      }

      const attackId = this.takeAttackId();
      const snapshot = this.createAttackSnapshot(tower);
      const candidates = this.effectCandidates();
      const primary = candidates.find((candidate) => candidate.entityId === monster.entityId);
      const inRangeCandidates = candidates.filter(
        (candidate) => distance(snapshot.towerPosition, candidate.position) <= snapshot.effectiveRangeUnits,
      );
      const plan =
        this.effectPlanner === null || primary === undefined
          ? null
          : this.effectPlanner.planAttack({
              effects: snapshot.effects,
              fusionRecipe: snapshot.fusionRecipe,
              primary,
              candidates,
              inRangeCandidates,
            });
      const primaryDamagePlan = plan?.damageTargets.find(
        (candidate) => candidate.targetEntityId === monster.entityId,
      );
      const damage = this.damageFor(
        snapshot,
        monster,
        primaryDamagePlan?.damageRatio ?? 1,
        primaryDamagePlan?.damageMultiplier ?? 1,
      );
      this.bus.emit("rune.fired", {
        slotIndex: tower.slotIndex,
        runeId: tower.rune.id,
        targetEntityId: monster.entityId,
        damage,
      });
      tower.pendingDrawBonus = null;
      tower.cooldownRemainingSteps = tower.cooldownSteps;

      if (plan === null) {
        this.applyDamage(monster, damage, 1);
        continue;
      }

      if (plan.delayed !== null) {
        this.scheduleDelayedAoe(attackId, snapshot, plan.delayed, monster);
        continue;
      }

      this.resolveAttackImpact({
        attackId,
        snapshot,
        plan,
        anchor: this.toMonsterView(monster).position,
      });
    }
  }

  private pickTarget(tower: RuneTower): TargetableMonster | undefined {
    const candidates = this.monsters
      .filter(isAlive)
      .map((monster) => this.toMonsterView(monster))
      .filter((monster) => distance(tower.slot.position, monster.position) <= tower.effectiveRangeUnits);

    return tower.strategy(candidates);
  }

  private damageFor(
    snapshot: AttackSnapshot,
    monster: MonsterEntity,
    baseRatio: number,
    damageMultiplier: number,
  ): number {
    const rune = this.findRune(snapshot.sourceRuneId);
    const elementRelation = relation(rune.element, monster.element);

    return runeDamage({
      base: snapshot.attackBase * baseRatio * damageMultiplier,
      qualityMul: snapshot.qualityMultiplier,
      xiangshengMul: snapshot.xiangshengMultiplier,
      kezhiMul:
        snapshot.fusionRecipe === null
          ? this.config.balance.damageFormula.elementalMultipliers[elementRelation]
          : fusionKezhiMultiplier(snapshot.fusionRecipe, monster.element),
      drawBonus: snapshot.drawBonus,
    });
  }

  private applyDamage(
    monster: MonsterEntity,
    damage: number,
    shieldMultiplier: number,
  ): DamageApplication {
    let shieldDamage = 0;
    let hpDamage = damage;

    if (monster.shield > 0) {
      shieldDamage = Math.min(monster.shield, damage * shieldMultiplier);
      const spentBaseBudget = shieldDamage / shieldMultiplier;
      hpDamage = Math.max(0, damage - spentBaseBudget);
      monster.shield -= shieldDamage;
    }

    hpDamage = Math.min(monster.hp, hpDamage);
    monster.hp -= hpDamage;

    if (monster.hp <= 0) {
      this.killMonster(monster);
    }

    return {
      targetEntityId: monster.entityId,
      shieldDamage,
      hpDamage,
    };
  }

  private createAttackSnapshot(tower: RuneTower): AttackSnapshot {
    return {
      sourceSlotIndex: tower.slotIndex,
      sourceRuneId: tower.rune.id,
      towerPosition: { ...tower.slot.position },
      effectiveRangeUnits: tower.effectiveRangeUnits,
      attackBase: tower.attackBase,
      qualityMultiplier: this.config.balance.damageFormula.qualityMultipliers.xia_pin,
      xiangshengMultiplier: tower.xiangshengMultiplier,
      drawBonus: tower.pendingDrawBonus ?? this.config.balance.damageFormula.drawBonus.base,
      fusionRecipe: tower.fusionRecipe === null ? null : cloneFusionRecipe(tower.fusionRecipe),
      effects: tower.rune.effects.map((effect) => ({ ...effect })),
    };
  }

  private effectCandidates(): EffectCandidate[] {
    return this.monsters.filter(isAlive).map((monster) => ({
      entityId: monster.entityId,
      position: pointAtDistance(monster.route, monster.distanceUnits),
      remainingDistanceUnits: Math.max(0, monster.route.lengthUnits - monster.distanceUnits),
      routeIndex: monster.routeIndex,
      tags: monster.template.tags,
    }));
  }

  private resolveAttackImpact({
    attackId,
    snapshot,
    plan,
    anchor,
    delayedEffectInstanceId,
  }: {
    attackId: number;
    snapshot: AttackSnapshot;
    plan: PlannedAttack;
    anchor: Vec2;
    delayedEffectInstanceId?: string;
  }): void {
    const nativeDamageResults = new Map<number, DamageApplication[]>();
    const fusionDamageResults: DamageApplication[] = [];
    const damagedTargetIds = new Set<number>();
    let multihitTargetIds: number[] = [];

    if (plan.multihit === null) {
      for (const targetPlan of plan.damageTargets) {
        this.applyPlannedDamage({
          snapshot,
          targetPlan,
          nativeDamageResults,
          fusionDamageResults,
          damagedTargetIds,
        });
      }
    } else {
      multihitTargetIds = this.resolveMultihit({
        snapshot,
        plan,
        nativeDamageResults,
        fusionDamageResults,
        damagedTargetIds,
      });
      const nativeTargets = new Set([
        ...plan.nativeTargetEntityIds,
        ...multihitTargetIds,
      ]);
      for (const targetPlan of plan.damageTargets) {
        if (!nativeTargets.has(targetPlan.targetEntityId)) {
          this.applyPlannedDamage({
            snapshot,
            targetPlan,
            nativeDamageResults,
            fusionDamageResults,
            damagedTargetIds,
          });
        }
      }
    }

    for (const nativeEffect of plan.nativeEffects) {
      const origin = `native:${nativeEffect.effectIndex}`;

      switch (nativeEffect.kind) {
        case "bonus_vs_tag":
        case "aoe":
        case "pierce":
        case "shield_damage_multiplier": {
          const results = nativeDamageResults.get(nativeEffect.effectIndex) ?? [];
          const targetEntityIds = uniqueNumbers([
            ...nativeEffect.targetEntityIds.filter((entityId) =>
              damagedTargetIds.has(entityId)
            ),
            ...results.map((result) => result.targetEntityId),
          ]);
          if (nativeEffect.kind === "bonus_vs_tag" && targetEntityIds.length === 0) {
            break;
          }
          this.emitEffect({
            simulationStep: this.elapsedSteps,
            attackId,
            effectInstanceId: this.newEffectInstanceId(
              attackId,
              snapshot.sourceSlotIndex,
              nativeEffect.kind,
            ),
            sourceSlotIndex: snapshot.sourceSlotIndex,
            sourceRuneId: snapshot.sourceRuneId,
            effectKind: nativeEffect.kind,
            stage: "applied",
            targetEntityIds,
            anchor: { ...anchor },
            results,
          });
          break;
        }
        case "multihit":
          this.emitEffect({
            simulationStep: this.elapsedSteps,
            attackId,
            effectInstanceId: this.newEffectInstanceId(
              attackId,
              snapshot.sourceSlotIndex,
              nativeEffect.kind,
            ),
            sourceSlotIndex: snapshot.sourceSlotIndex,
            sourceRuneId: snapshot.sourceRuneId,
            effectKind: nativeEffect.kind,
            stage: "applied",
            targetEntityIds: multihitTargetIds,
            anchor: { ...anchor },
            results: nativeDamageResults.get(nativeEffect.effectIndex) ?? [],
          });
          break;
        case "slow": {
          if (nativeEffect.slowPct === undefined || nativeEffect.durationSteps === undefined) {
            throw new Error("effect plan missing native slow fields");
          }
          const status = this.upsertSlowStates({
            attackId,
            snapshot,
            origin,
            effectKind: "slow",
            targetEntityIds: uniqueNumbers([
              ...nativeEffect.targetEntityIds,
              ...multihitTargetIds,
            ]),
            slowPct: nativeEffect.slowPct,
            durationSteps: nativeEffect.durationSteps,
          });
          if (
            status.targetEntityIds.length > 0 &&
            status.effectInstanceId !== null
          ) {
            this.emitEffect({
              simulationStep: this.elapsedSteps,
              attackId,
              effectInstanceId: status.effectInstanceId,
              sourceSlotIndex: snapshot.sourceSlotIndex,
              sourceRuneId: snapshot.sourceRuneId,
              effectKind: "slow",
              stage: "applied",
              targetEntityIds: status.targetEntityIds,
              anchor: status.anchor,
              results: status.results,
            });
          }
          break;
        }
        case "delayed_aoe":
          if (delayedEffectInstanceId !== undefined) {
            this.emitEffect({
              simulationStep: this.elapsedSteps,
              attackId,
              effectInstanceId: delayedEffectInstanceId,
              sourceSlotIndex: snapshot.sourceSlotIndex,
              sourceRuneId: snapshot.sourceRuneId,
              effectKind: "delayed_aoe",
              stage: "applied",
              targetEntityIds: nativeEffect.targetEntityIds.filter((entityId) =>
                damagedTargetIds.has(entityId)
              ),
              anchor: { ...anchor },
              results: nativeDamageResults.get(nativeEffect.effectIndex) ?? [],
            });
          }
          break;
        case "core_heal":
        case "aura":
          break;
      }
    }

    if (plan.fusionEffect === null) {
      return;
    }

    if (plan.fusionEffect.kind === "fusion:ice") {
      if (
        plan.fusionEffect.slowPct === undefined ||
        plan.fusionEffect.durationSteps === undefined
      ) {
        throw new Error("effect plan missing fusion ice fields");
      }
      const status = this.upsertSlowStates({
        attackId,
        snapshot,
        origin: `fusion:${snapshot.fusionRecipe?.id ?? "ice"}`,
        effectKind: "fusion:ice",
        targetEntityIds: plan.fusionEffect.targetEntityIds,
        slowPct: plan.fusionEffect.slowPct,
        durationSteps: plan.fusionEffect.durationSteps,
      });
      this.emitEffect({
        simulationStep: this.elapsedSteps,
        attackId,
        effectInstanceId:
          status.effectInstanceId ??
          this.newEffectInstanceId(attackId, snapshot.sourceSlotIndex, "fusion:ice"),
        sourceSlotIndex: snapshot.sourceSlotIndex,
        sourceRuneId: snapshot.sourceRuneId,
        effectKind: "fusion:ice",
        stage: "applied",
        targetEntityIds: plan.fusionEffect.targetEntityIds.filter((entityId) =>
          damagedTargetIds.has(entityId)
        ),
        anchor: { ...anchor },
        results: [...fusionDamageResults, ...status.results],
      });
      return;
    }

    if (plan.fusionEffect.kind === "fusion:poison") {
      if (plan.fusionEffect.poison === undefined) {
        throw new Error("effect plan missing fusion poison fields");
      }
      const poisonDefinition = plan.fusionEffect.poison;
      const mounts = new Map<
        string,
        {
          state: PoisonState;
          targetEntityIds: number[];
          results: DamageApplication[];
        }
      >();
      const refreshes = new Map<
        string,
        {
          state: PoisonState;
          attackId: number;
          targetEntityIds: number[];
          results: DamageApplication[];
        }
      >();
      const cancelledRefreshes: PoisonState[] = [];
      for (const entityId of uniqueNumbers([
        ...plan.fusionEffect.targetEntityIds,
        ...multihitTargetIds,
      ])) {
        const directResults = fusionDamageResults.filter(
          (result) => result.targetEntityId === entityId,
        );
        const existing = this.findPoisonState(entityId, snapshot);
        const monster = this.findAliveEntity(entityId);

        if (existing !== undefined) {
          if (directResults.length > 0) {
            const refreshKey = `${existing.effectInstanceId}|${attackId}`;
            const refresh = refreshes.get(refreshKey) ?? {
              state: existing,
              attackId,
              targetEntityIds: [],
              results: [],
            };
            refresh.targetEntityIds.push(entityId);
            refresh.results.push(...directResults);
            refreshes.set(refreshKey, refresh);
          }

          if (monster === undefined) {
            this.poisonStates.delete(existing.key);
            cancelledRefreshes.push(existing);
          } else {
            this.refreshPoisonState(
              existing,
              attackId,
              snapshot,
              poisonDefinition,
            );
          }
          continue;
        }

        if (monster === undefined) {
          if (directResults.length > 0) {
            this.emitCancelledPoisonMount({
              attackId,
              snapshot,
              targetEntityId: entityId,
              directResults,
            });
          }
          continue;
        }
        const mount = this.upsertPoisonState({
          attackId,
          snapshot,
          monster,
          definition: poisonDefinition,
        });
        if (!mount.created) {
          continue;
        }
        const group = mounts.get(mount.state.effectInstanceId) ?? {
          state: mount.state,
          targetEntityIds: [],
          results: [],
        };
        group.targetEntityIds.push(entityId);
        group.results.push(...directResults);
        mounts.set(mount.state.effectInstanceId, group);
      }
      for (const refresh of refreshes.values()) {
        const monster = this.monsters.find(
          (candidate) =>
            candidate.entityId === refresh.targetEntityIds[0],
        );
        this.emitEffect({
          simulationStep: this.elapsedSteps,
          attackId: refresh.attackId,
          effectInstanceId: refresh.state.effectInstanceId,
          sourceSlotIndex: refresh.state.sourceSlotIndex,
          sourceRuneId: refresh.state.sourceRuneId,
          effectKind: "fusion:poison",
          stage: "applied",
          targetEntityIds: refresh.targetEntityIds,
          anchor:
            monster === undefined
              ? null
              : pointAtDistance(monster.route, monster.distanceUnits),
          results: refresh.results,
        });
      }
      for (const mount of mounts.values()) {
        const monster = this.monsters.find(
          (candidate) =>
            candidate.entityId === mount.targetEntityIds[0],
        );
        this.emitEffect({
          simulationStep: this.elapsedSteps,
          attackId: mount.state.attackId,
          effectInstanceId: mount.state.effectInstanceId,
          sourceSlotIndex: mount.state.sourceSlotIndex,
          sourceRuneId: mount.state.sourceRuneId,
          effectKind: "fusion:poison",
          stage: "scheduled",
          targetEntityIds: mount.targetEntityIds,
          anchor:
            monster === undefined
              ? null
              : pointAtDistance(monster.route, monster.distanceUnits),
          results: mount.results,
        });
      }
      this.emitPoisonTerminals(cancelledRefreshes, "cancelled");
      return;
    }

    this.emitEffect({
      simulationStep: this.elapsedSteps,
      attackId,
      effectInstanceId: this.newEffectInstanceId(
        attackId,
        snapshot.sourceSlotIndex,
        plan.fusionEffect.kind,
      ),
      sourceSlotIndex: snapshot.sourceSlotIndex,
      sourceRuneId: snapshot.sourceRuneId,
      effectKind: plan.fusionEffect.kind,
      stage: "applied",
      targetEntityIds: [...plan.fusionEffect.targetEntityIds],
      anchor: { ...anchor },
      results: fusionDamageResults,
    });
  }

  private applyPlannedDamage({
    snapshot,
    targetPlan,
    nativeDamageResults,
    fusionDamageResults,
    damagedTargetIds,
  }: {
    snapshot: AttackSnapshot;
    targetPlan: PlannedDamageTarget;
    nativeDamageResults: Map<number, DamageApplication[]>;
    fusionDamageResults: DamageApplication[];
    damagedTargetIds: Set<number>;
  }): void {
    const monster = this.findAliveEntity(targetPlan.targetEntityId);
    if (monster === undefined) {
      return;
    }

    const damage = this.damageFor(
      snapshot,
      monster,
      targetPlan.damageRatio,
      targetPlan.damageMultiplier,
    );
    const result = this.applyDamage(monster, damage, targetPlan.shieldMultiplier);
    damagedTargetIds.add(monster.entityId);
    this.assignDamageResult(
      targetPlan,
      result,
      nativeDamageResults,
      fusionDamageResults,
    );
  }

  private resolveMultihit({
    snapshot,
    plan,
    nativeDamageResults,
    fusionDamageResults,
    damagedTargetIds,
  }: {
    snapshot: AttackSnapshot;
    plan: PlannedAttack;
    nativeDamageResults: Map<number, DamageApplication[]>;
    fusionDamageResults: DamageApplication[];
    damagedTargetIds: Set<number>;
  }): number[] {
    const multihit = plan.multihit;
    if (multihit === null) {
      return [];
    }

    const actualTargetIds: number[] = [];
    const usedDistinctTargets = new Set<number>();
    let repeatCursor = 0;

    for (let hitIndex = 0; hitIndex < multihit.hitCount; hitIndex += 1) {
      let targetEntityId: number | undefined;

      if (multihit.splitTargets && usedDistinctTargets.size < multihit.candidateEntityIds.length) {
        targetEntityId = multihit.candidateEntityIds.find(
          (entityId) =>
            !usedDistinctTargets.has(entityId) && this.findAliveEntity(entityId) !== undefined,
        );
        if (targetEntityId !== undefined) {
          usedDistinctTargets.add(targetEntityId);
        }
      } else if (!multihit.splitTargets) {
        targetEntityId = multihit.candidateEntityIds.find(
          (entityId) => this.findAliveEntity(entityId) !== undefined,
        );
      } else {
        for (
          let checked = 0;
          checked < multihit.candidateEntityIds.length;
          checked += 1
        ) {
          const index = (repeatCursor + checked) % multihit.candidateEntityIds.length;
          const candidateId = multihit.candidateEntityIds[index];
          if (this.findAliveEntity(candidateId) !== undefined) {
            targetEntityId = candidateId;
            repeatCursor = (index + 1) % multihit.candidateEntityIds.length;
            break;
          }
        }
      }

      if (targetEntityId === undefined) {
        break;
      }

      const plannedTarget = plan.damageTargets.find(
        (candidate) => candidate.targetEntityId === targetEntityId,
      );
      const monster = this.findAliveEntity(targetEntityId);
      if (monster === undefined) {
        continue;
      }
      const targetPlan =
        plan.nativeTargetEntityIds.includes(targetEntityId) &&
        plannedTarget !== undefined
          ? plannedTarget
          : this.multihitDamagePlan(snapshot, plan, monster);
      const damage = this.damageFor(
        snapshot,
        monster,
        targetPlan.damageRatio,
        targetPlan.damageMultiplier,
      );
      const result = this.applyDamage(monster, damage, targetPlan.shieldMultiplier);
      actualTargetIds.push(targetEntityId);
      damagedTargetIds.add(targetEntityId);
      this.assignDamageResult(
        targetPlan,
        result,
        nativeDamageResults,
        fusionDamageResults,
      );
    }

    return uniqueNumbers(actualTargetIds);
  }

  private multihitDamagePlan(
    snapshot: AttackSnapshot,
    plan: PlannedAttack,
    monster: MonsterEntity,
  ): PlannedDamageTarget {
    const multihit = plan.multihit;
    if (multihit === null) {
      throw new Error("effect plan missing multihit fields");
    }

    let damageMultiplier = 1;
    let shieldMultiplier = 1;
    let ownerEffectIndex = multihit.effectIndex;

    for (const [effectIndex, effect] of snapshot.effects.entries()) {
      const owns =
        (effect.kind === "bonus_vs_tag" &&
          monster.template.tags.includes(effect.tag)) ||
        effect.kind === "shield_damage_multiplier" ||
        effectIndex === multihit.effectIndex;
      if (owns) {
        ownerEffectIndex = Math.min(ownerEffectIndex, effectIndex);
      }
      if (
        effect.kind === "bonus_vs_tag" &&
        monster.template.tags.includes(effect.tag)
      ) {
        damageMultiplier *= 1 + effect.bonusPct / percentScale;
      }
      if (effect.kind === "shield_damage_multiplier") {
        shieldMultiplier *= effect.multiplier;
      }
    }

    return {
      targetEntityId: monster.entityId,
      damageRatio: 1,
      damageMultiplier,
      shieldMultiplier,
      ownerEffectIndex,
      fusionOwns:
        plan.fusionEffect?.targetEntityIds.includes(monster.entityId) === true,
    };
  }

  private assignDamageResult(
    targetPlan: PlannedDamageTarget,
    result: DamageApplication,
    nativeDamageResults: Map<number, DamageApplication[]>,
    fusionDamageResults: DamageApplication[],
  ): void {
    if (targetPlan.ownerEffectIndex !== null) {
      const results = nativeDamageResults.get(targetPlan.ownerEffectIndex) ?? [];
      results.push(result);
      nativeDamageResults.set(targetPlan.ownerEffectIndex, results);
      return;
    }

    if (targetPlan.fusionOwns) {
      fusionDamageResults.push(result);
    }
  }

  private scheduleDelayedAoe(
    attackId: number,
    snapshot: AttackSnapshot,
    delayed: NonNullable<PlannedAttack["delayed"]>,
    primary: MonsterEntity,
  ): void {
    const anchor = pointAtDistance(primary.route, primary.distanceUnits);
    const effectInstanceId = this.newEffectInstanceId(
      attackId,
      snapshot.sourceSlotIndex,
      "delayed_aoe",
    );
    this.pendingDelayedAoes.push({
      dueStep: this.elapsedSteps + delayed.delaySteps,
      createdSequence: this.takeCreatedSequence(),
      attackId,
      effectIndex: delayed.effectIndex,
      effectInstanceId,
      anchor: { ...anchor },
      radiusUnits: delayed.radiusUnits,
      snapshot,
    });
    this.emitEffect({
      simulationStep: this.elapsedSteps,
      attackId,
      effectInstanceId,
      sourceSlotIndex: snapshot.sourceSlotIndex,
      sourceRuneId: snapshot.sourceRuneId,
      effectKind: "delayed_aoe",
      stage: "scheduled",
      targetEntityIds: [primary.entityId],
      anchor: { ...anchor },
      results: [],
    });
  }

  private resolveDueEffects(): void {
    const due: Array<
      | {
          dueStep: number;
          createdSequence: number;
          kind: "delayed";
          delayed: PendingDelayedAoe;
        }
      | {
          dueStep: number;
          createdSequence: number;
          kind: "poison";
          poison: PoisonState;
        }
    > = [];

    for (const delayed of this.pendingDelayedAoes) {
      if (delayed.dueStep <= this.elapsedSteps) {
        due.push({
          dueStep: delayed.dueStep,
          createdSequence: delayed.createdSequence,
          kind: "delayed",
          delayed,
        });
      }
    }
    for (const poison of this.poisonStates.values()) {
      if (
        poison.nextTickStep <= this.elapsedSteps &&
        poison.nextTickStep <= poison.endStepInclusive
      ) {
        due.push({
          dueStep: poison.nextTickStep,
          createdSequence: poison.createdSequence,
          kind: "poison",
          poison,
        });
      }
    }

    due.sort(
      (left, right) =>
        left.dueStep - right.dueStep ||
        left.createdSequence - right.createdSequence,
    );
    const poisonWorkRemaining = new Map<string, number>();
    const poisonAggregates = new Map<string, PoisonTickAggregate>();
    for (const work of due) {
      if (work.kind === "poison") {
        const key = poisonTickGroupKey(
          work.dueStep,
          work.poison.effectInstanceId,
          work.poison.attackId,
        );
        poisonWorkRemaining.set(
          key,
          (poisonWorkRemaining.get(key) ?? 0) + 1,
        );
      }
    }

    for (const work of due) {
      if (work.kind === "delayed") {
        const pendingIndex = this.pendingDelayedAoes.indexOf(work.delayed);
        if (pendingIndex < 0) {
          continue;
        }
        this.pendingDelayedAoes.splice(pendingIndex, 1);
        this.resolveDelayedAoe(work.delayed);
        continue;
      }

      const key = poisonTickGroupKey(
        work.dueStep,
        work.poison.effectInstanceId,
        work.poison.attackId,
      );
      const aggregate = poisonAggregates.get(key) ?? {
        state: work.poison,
        targetEntityIds: [],
        results: [],
        anchor: null,
        terminalStates: [],
        cancelled: false,
      };
      if (this.poisonStates.get(work.poison.key) === work.poison) {
        this.resolvePoisonTick(work.poison, aggregate);
      }
      poisonAggregates.set(key, aggregate);

      const remaining = (poisonWorkRemaining.get(key) ?? 1) - 1;
      if (remaining > 0) {
        poisonWorkRemaining.set(key, remaining);
        continue;
      }
      poisonWorkRemaining.delete(key);
      poisonAggregates.delete(key);
      this.emitPoisonTickAggregate(aggregate);
    }
  }

  private resolveDelayedAoe(delayed: PendingDelayedAoe): void {
    if (this.effectPlanner === null) {
      return;
    }

    const candidates = this.effectCandidates();
    const targetEntityIds = this.effectPlanner.planDelayedImpact({
      anchor: delayed.anchor,
      radiusUnits: delayed.radiusUnits,
      candidates,
    });
    const primary = candidates.find(
      (candidate) => candidate.entityId === targetEntityIds[0],
    );

    if (primary === undefined) {
      this.emitEffect({
        simulationStep: this.elapsedSteps,
        attackId: delayed.attackId,
        effectInstanceId: delayed.effectInstanceId,
        sourceSlotIndex: delayed.snapshot.sourceSlotIndex,
        sourceRuneId: delayed.snapshot.sourceRuneId,
        effectKind: "delayed_aoe",
        stage: "applied",
        targetEntityIds: [],
        anchor: { ...delayed.anchor },
        results: [],
      });
      return;
    }

    const inRangeCandidates = candidates.filter(
      (candidate) =>
        distance(delayed.snapshot.towerPosition, candidate.position) <=
        delayed.snapshot.effectiveRangeUnits,
    );
    const plan = this.effectPlanner.planAttack({
      effects: delayed.snapshot.effects,
      fusionRecipe: delayed.snapshot.fusionRecipe,
      primary,
      fusionAnchor: delayed.anchor,
      candidates,
      inRangeCandidates,
      presetNativeTargetEntityIds: targetEntityIds,
      delayedImpact: true,
    });
    this.resolveAttackImpact({
      attackId: delayed.attackId,
      snapshot: delayed.snapshot,
      plan,
      anchor: delayed.anchor,
      delayedEffectInstanceId: delayed.effectInstanceId,
    });
  }

  private upsertPoisonState({
    attackId,
    snapshot,
    monster,
    definition,
  }: {
    attackId: number;
    snapshot: AttackSnapshot;
    monster: MonsterEntity;
    definition: NonNullable<PlannedFusionEffect["poison"]>;
  }): PoisonMount {
    const origin = `fusion:${snapshot.fusionRecipe?.id ?? "poison"}`;
    const key = this.poisonStatusKey(monster.entityId, snapshot);
    const existing = this.poisonStates.get(key);

    if (existing !== undefined) {
      this.refreshPoisonState(existing, attackId, snapshot, definition);
      return { state: existing, created: false };
    }

    const existingGroup = [...this.poisonStates.values()].find(
      (state) =>
        state.sourceSlotIndex === snapshot.sourceSlotIndex &&
        state.origin === origin,
    );
    const effectInstanceId =
      existingGroup?.effectInstanceId ??
      this.newEffectInstanceId(
        attackId,
        snapshot.sourceSlotIndex,
        "fusion:poison",
      );
    const state: PoisonState = {
      key,
      targetEntityId: monster.entityId,
      sourceSlotIndex: snapshot.sourceSlotIndex,
      sourceRuneId: snapshot.sourceRuneId,
      origin,
      effectKind: "fusion:poison",
      attackId,
      lifecycleAttackId: existingGroup?.lifecycleAttackId ?? attackId,
      effectInstanceId,
      snapshot,
      damageRatio: definition.damagePerSecondSkillAttackRatio,
      nextTickStep: this.elapsedSteps + definition.tickIntervalSteps,
      endStepInclusive: this.elapsedSteps + definition.durationSteps,
      tickIntervalSteps: definition.tickIntervalSteps,
      createdSequence: this.takeCreatedSequence(),
    };
    this.poisonStates.set(key, state);
    return { state, created: true };
  }

  private findPoisonState(
    targetEntityId: number,
    snapshot: AttackSnapshot,
  ): PoisonState | undefined {
    return this.poisonStates.get(
      this.poisonStatusKey(targetEntityId, snapshot),
    );
  }

  private poisonStatusKey(
    targetEntityId: number,
    snapshot: AttackSnapshot,
  ): string {
    return statusKey(
      targetEntityId,
      snapshot.sourceSlotIndex,
      `fusion:${snapshot.fusionRecipe?.id ?? "poison"}`,
      "poison",
    );
  }

  private refreshPoisonState(
    state: PoisonState,
    attackId: number,
    snapshot: AttackSnapshot,
    definition: NonNullable<PlannedFusionEffect["poison"]>,
  ): void {
    state.attackId = attackId;
    state.snapshot = snapshot;
    state.damageRatio = definition.damagePerSecondSkillAttackRatio;
    state.endStepInclusive = this.elapsedSteps + definition.durationSteps;
    state.tickIntervalSteps = definition.tickIntervalSteps;
  }

  private emitCancelledPoisonMount({
    attackId,
    snapshot,
    targetEntityId,
    directResults,
  }: {
    attackId: number;
    snapshot: AttackSnapshot;
    targetEntityId: number;
    directResults: DamageApplication[];
  }): void {
    const monster = this.monsters.find(
      (candidate) => candidate.entityId === targetEntityId,
    );
    const anchor =
      monster === undefined
        ? null
        : pointAtDistance(monster.route, monster.distanceUnits);
    const effectInstanceId = this.newEffectInstanceId(
      attackId,
      snapshot.sourceSlotIndex,
      "fusion:poison",
    );
    const payload = {
      simulationStep: this.elapsedSteps,
      attackId,
      effectInstanceId,
      sourceSlotIndex: snapshot.sourceSlotIndex,
      sourceRuneId: snapshot.sourceRuneId,
      effectKind: "fusion:poison" as const,
      targetEntityIds: [targetEntityId],
      anchor,
    };
    this.emitEffect({
      ...payload,
      stage: "scheduled",
      results: directResults,
    });
    this.emitEffect({
      ...payload,
      stage: "cancelled",
      results: [],
    });
  }

  private resolvePoisonTick(
    state: PoisonState,
    aggregate: PoisonTickAggregate,
  ): void {
    const monster = this.findAliveEntity(state.targetEntityId);
    if (monster === undefined) {
      this.poisonStates.delete(state.key);
      aggregate.terminalStates.push(state);
      aggregate.cancelled = true;
      return;
    }

    const targetAnchor = pointAtDistance(
      monster.route,
      monster.distanceUnits,
    );
    aggregate.anchor ??= targetAnchor;
    const damage = this.damageFor(
      state.snapshot,
      monster,
      state.damageRatio,
      1,
    );
    const result = this.applyDamage(monster, damage, 1);
    aggregate.targetEntityIds.push(state.targetEntityId);
    aggregate.results.push(result);
    state.nextTickStep += state.tickIntervalSteps;

    if (!monster.alive || this.elapsedSteps >= state.endStepInclusive) {
      this.poisonStates.delete(state.key);
      aggregate.terminalStates.push(state);
      aggregate.cancelled ||= !monster.alive;
    }
  }

  private emitPoisonTickAggregate(
    aggregate: PoisonTickAggregate,
  ): void {
    if (aggregate.results.length > 0) {
      this.emitEffect({
        simulationStep: this.elapsedSteps,
        attackId: aggregate.state.attackId,
        effectInstanceId: aggregate.state.effectInstanceId,
        sourceSlotIndex: aggregate.state.sourceSlotIndex,
        sourceRuneId: aggregate.state.sourceRuneId,
        effectKind: "fusion:poison",
        stage: "applied",
        targetEntityIds: aggregate.targetEntityIds,
        anchor: aggregate.anchor,
        results: aggregate.results,
      });
    }

    if (aggregate.terminalStates.length > 0) {
      this.emitPoisonTerminals(
        aggregate.terminalStates,
        aggregate.cancelled ? "cancelled" : "expired",
      );
    }
  }

  private expirePoisonStates(): void {
    const expired: PoisonState[] = [];
    for (const state of [...this.poisonStates.values()]) {
      if (this.elapsedSteps > state.endStepInclusive) {
        this.poisonStates.delete(state.key);
        expired.push(state);
      }
    }
    this.emitPoisonTerminals(expired, "expired");
  }

  private emitPoisonTerminals(
    states: readonly PoisonState[],
    stage: "expired" | "cancelled",
  ): void {
    this.emitStatusTerminals(states, stage);
  }

  private upsertSlowStates({
    attackId,
    snapshot,
    origin,
    effectKind,
    targetEntityIds,
    slowPct,
    durationSteps,
  }: {
    attackId: number;
    snapshot: AttackSnapshot;
    origin: string;
    effectKind: "slow" | "fusion:ice";
    targetEntityIds: readonly number[];
    slowPct: number;
    durationSteps: number;
  }): {
    effectInstanceId: string | null;
    targetEntityIds: number[];
    anchor: Vec2 | null;
    results: CombatEffectResult[];
  } {
    const targets = uniqueNumbers(targetEntityIds)
      .map((entityId) => this.findAliveEntity(entityId))
      .filter((monster): monster is MonsterEntity => monster !== undefined);
    const existingGroup = [...this.slowStates.values()].find(
      (state) =>
        state.sourceSlotIndex === snapshot.sourceSlotIndex &&
        state.origin === origin &&
        state.effectKind === effectKind,
    );
    const effectInstanceId =
      existingGroup?.effectInstanceId ??
      (targets.length === 0
        ? null
        : this.newEffectInstanceId(
            attackId,
            snapshot.sourceSlotIndex,
            effectKind,
          ));
    const lifecycleAttackId =
      existingGroup?.lifecycleAttackId ?? attackId;

    if (effectInstanceId === null) {
      return {
        effectInstanceId: null,
        targetEntityIds: [],
        anchor: null,
        results: [],
      };
    }

    for (const monster of targets) {
      const key = statusKey(
        monster.entityId,
        snapshot.sourceSlotIndex,
        origin,
        effectKind,
      );
      const existing = this.slowStates.get(key);
      if (existing === undefined) {
        this.slowStates.set(key, {
          key,
          targetEntityId: monster.entityId,
          sourceSlotIndex: snapshot.sourceSlotIndex,
          sourceRuneId: snapshot.sourceRuneId,
          origin,
          effectKind,
          slowPct,
          startStep: this.elapsedSteps + 1,
          endStepInclusive: this.elapsedSteps + durationSteps,
          outsideSinceStep: null,
          attackId,
          lifecycleAttackId,
          effectInstanceId,
        });
      } else {
        existing.slowPct = slowPct;
        existing.startStep = this.elapsedSteps + 1;
        existing.endStepInclusive = this.elapsedSteps + durationSteps;
        existing.outsideSinceStep = null;
        existing.attackId = attackId;
      }
    }

    return {
      effectInstanceId,
      targetEntityIds: targets.map((monster) => monster.entityId),
      anchor:
        targets[0] === undefined
          ? null
          : pointAtDistance(targets[0].route, targets[0].distanceUnits),
      results: targets.map((monster) => ({
        targetEntityId: monster.entityId,
        slowPct,
      })),
    };
  }

  private expireTimedSlowStates(): void {
    const expired: SlowState[] = [];

    for (const state of this.slowStates.values()) {
      if (
        state.endStepInclusive !== null &&
        this.elapsedSteps > state.endStepInclusive
      ) {
        this.slowStates.delete(state.key);
        expired.push(state);
      }
    }

    this.emitSlowTerminals(expired, "expired");
  }

  private refreshAuraStates(): void {
    if (this.effectPlanner === null) {
      return;
    }

    for (const tower of this.towers) {
      for (const [effectIndex, effect] of tower.rune.effects.entries()) {
        if (effect.kind !== "aura") {
          continue;
        }

        const origin = `native:${effectIndex}`;
        const existingStates = [...this.slowStates.values()].filter(
          (state) =>
            state.sourceSlotIndex === tower.slotIndex &&
            state.origin === origin &&
            state.effectKind === "aura",
        );
        const inside = this.monsters
          .filter(isAlive)
          .filter(
            (monster) =>
              distance(
                tower.slot.position,
                pointAtDistance(monster.route, monster.distanceUnits),
              ) <= tower.effectiveRangeUnits,
          );
        const insideIds = new Set(inside.map((monster) => monster.entityId));
        const expired: SlowState[] = [];

        for (const state of existingStates) {
          if (insideIds.has(state.targetEntityId)) {
            state.outsideSinceStep = null;
            continue;
          }
          if (state.outsideSinceStep === null) {
            state.outsideSinceStep = this.elapsedSteps;
            continue;
          }
          this.slowStates.delete(state.key);
          expired.push(state);
        }
        this.emitSlowTerminals(expired, "expired");

        const newTargets = inside.filter(
          (monster) =>
            !this.slowStates.has(
              statusKey(
                monster.entityId,
                tower.slotIndex,
                origin,
                "aura",
              ),
            ),
        );
        if (newTargets.length === 0) {
          continue;
        }

        const attackId = this.takeAttackId();
        const existingGroup = [...this.slowStates.values()].find(
          (state) =>
            state.sourceSlotIndex === tower.slotIndex &&
            state.origin === origin &&
            state.effectKind === "aura",
        );
        const effectInstanceId =
          existingGroup?.effectInstanceId ??
          this.newEffectInstanceId(attackId, tower.slotIndex, "aura");
        const lifecycleAttackId =
          existingGroup?.lifecycleAttackId ?? attackId;
        for (const monster of newTargets) {
          const key = statusKey(
            monster.entityId,
            tower.slotIndex,
            origin,
            "aura",
          );
          this.slowStates.set(key, {
            key,
            targetEntityId: monster.entityId,
            sourceSlotIndex: tower.slotIndex,
            sourceRuneId: tower.rune.id,
            origin,
            effectKind: "aura",
            slowPct: effect.slowPct,
            startStep: this.elapsedSteps,
            endStepInclusive: null,
            outsideSinceStep: null,
            attackId,
            lifecycleAttackId,
            effectInstanceId,
          });
        }
        this.emitEffect({
          simulationStep: this.elapsedSteps,
          attackId,
          effectInstanceId,
          sourceSlotIndex: tower.slotIndex,
          sourceRuneId: tower.rune.id,
          effectKind: "aura",
          stage: "applied",
          targetEntityIds: newTargets.map((monster) => monster.entityId),
          anchor: pointAtDistance(newTargets[0].route, newTargets[0].distanceUnits),
          results: newTargets.map((monster) => ({
            targetEntityId: monster.entityId,
            slowPct: effect.slowPct,
          })),
        });
      }
    }
  }

  private strongestSlowPct(targetEntityId: number): number {
    let strongest = 0;

    for (const state of this.slowStates.values()) {
      if (
        state.targetEntityId === targetEntityId &&
        this.elapsedSteps >= state.startStep &&
        (state.endStepInclusive === null ||
          this.elapsedSteps <= state.endStepInclusive)
      ) {
        strongest = Math.max(strongest, state.slowPct);
      }
    }

    return strongest;
  }

  private effectiveCoreDef(): number {
    if (this.effectPlanner === null) {
      return this.coreDef;
    }

    let highestBonusPct = 0;
    for (const tower of this.towers) {
      for (const effect of tower.rune.effects) {
        if (effect.kind === "aura") {
          highestBonusPct = Math.max(highestBonusPct, effect.coreDefBonusPct);
        }
      }
    }

    return this.coreDef * (1 + highestBonusPct / percentScale);
  }

  private resolveCoreHealing(): void {
    if (this.effectPlanner === null) {
      return;
    }

    const towers = [...this.towers].sort(
      (left, right) => left.slotIndex - right.slotIndex,
    );
    for (const tower of towers) {
      for (const effect of tower.rune.effects) {
        if (effect.kind !== "core_heal") {
          continue;
        }

        const intervalSteps = this.effectPlanner.steps(effect.intervalSeconds);
        if (this.elapsedSteps % intervalSteps !== 0) {
          continue;
        }

        const attackId = this.takeAttackId();
        const heal = Math.min(
          (this.coreMaxHpValue * effect.pctMaxHp) / percentScale,
          this.coreMaxHpValue - this.coreHpValue,
        );
        this.coreHpValue += heal;
        this.emitEffect({
          simulationStep: this.elapsedSteps,
          attackId,
          effectInstanceId: this.newEffectInstanceId(
            attackId,
            tower.slotIndex,
            "core_heal",
          ),
          sourceSlotIndex: tower.slotIndex,
          sourceRuneId: tower.rune.id,
          effectKind: "core_heal",
          stage: "applied",
          targetEntityIds: [],
          anchor: this.coreAnchor(),
          results: [{ heal }],
        });
      }
    }
  }

  private cleanupInactiveTargetStates(): void {
    const inactiveIds = new Set(
      this.monsters
        .filter((monster) => !monster.alive)
        .map((monster) => monster.entityId),
    );
    const slowStates: SlowState[] = [];

    for (const state of this.slowStates.values()) {
      if (inactiveIds.has(state.targetEntityId)) {
        this.slowStates.delete(state.key);
        slowStates.push(state);
      }
    }
    this.emitSlowTerminals(slowStates, "cancelled");

    const poisonStates: PoisonState[] = [];
    for (const state of [...this.poisonStates.values()]) {
      if (inactiveIds.has(state.targetEntityId)) {
        this.poisonStates.delete(state.key);
        poisonStates.push(state);
      }
    }
    this.emitPoisonTerminals(poisonStates, "cancelled");
  }

  private cancelTargetStatuses(monster: MonsterEntity): void {
    const slowStates: SlowState[] = [];
    for (const state of this.slowStates.values()) {
      if (state.targetEntityId === monster.entityId) {
        this.slowStates.delete(state.key);
        slowStates.push(state);
      }
    }
    this.emitSlowTerminals(slowStates, "cancelled");

    const poisonStates: PoisonState[] = [];
    for (const state of [...this.poisonStates.values()]) {
      if (state.targetEntityId === monster.entityId) {
        this.poisonStates.delete(state.key);
        poisonStates.push(state);
      }
    }
    this.emitPoisonTerminals(poisonStates, "cancelled");
  }

  private cancelAllEffects(): void {
    const delayed = [...this.pendingDelayedAoes].sort(
      (left, right) =>
        left.dueStep - right.dueStep ||
        left.createdSequence - right.createdSequence,
    );
    this.pendingDelayedAoes.length = 0;
    for (const pending of delayed) {
      this.emitEffect({
        simulationStep: this.elapsedSteps,
        attackId: pending.attackId,
        effectInstanceId: pending.effectInstanceId,
        sourceSlotIndex: pending.snapshot.sourceSlotIndex,
        sourceRuneId: pending.snapshot.sourceRuneId,
        effectKind: "delayed_aoe",
        stage: "cancelled",
        targetEntityIds: [],
        anchor: { ...pending.anchor },
        results: [],
      });
    }

    const slowStates = [...this.slowStates.values()];
    this.slowStates.clear();
    this.emitSlowTerminals(slowStates, "cancelled");

    const poisonStates = [...this.poisonStates.values()];
    this.poisonStates.clear();
    this.emitPoisonTerminals(poisonStates, "cancelled");
  }

  private emitSlowTerminals(
    states: readonly SlowState[],
    stage: "expired" | "cancelled",
  ): void {
    this.emitStatusTerminals(states, stage);
  }

  private emitStatusTerminals(
    states: readonly StatusLifecycleState[],
    stage: "expired" | "cancelled",
  ): void {
    const touchedEffectIds = new Set<string>();

    for (const state of states) {
      const accumulator =
        this.statusTerminalAccumulators.get(state.effectInstanceId) ?? {
          attackId: state.lifecycleAttackId,
          effectInstanceId: state.effectInstanceId,
          sourceSlotIndex: state.sourceSlotIndex,
          sourceRuneId: state.sourceRuneId,
          effectKind: state.effectKind,
          targetEntityIds: new Set<number>(),
          stage,
        };
      accumulator.targetEntityIds.add(state.targetEntityId);
      if (stage === "cancelled") {
        accumulator.stage = "cancelled";
      }
      this.statusTerminalAccumulators.set(
        state.effectInstanceId,
        accumulator,
      );
      touchedEffectIds.add(state.effectInstanceId);
    }

    for (const effectInstanceId of touchedEffectIds) {
      if (this.hasLiveStatusEffect(effectInstanceId)) {
        continue;
      }
      const accumulator =
        this.statusTerminalAccumulators.get(effectInstanceId);
      if (accumulator === undefined) {
        continue;
      }
      const targetEntityIds = [...accumulator.targetEntityIds].sort(
        (left, right) => left - right,
      );
      const anchorMonster = this.monsters.find(
        (monster) => monster.entityId === targetEntityIds[0],
      );

      this.statusTerminalAccumulators.delete(effectInstanceId);
      this.emitEffect({
        simulationStep: this.elapsedSteps,
        attackId: accumulator.attackId,
        effectInstanceId: accumulator.effectInstanceId,
        sourceSlotIndex: accumulator.sourceSlotIndex,
        sourceRuneId: accumulator.sourceRuneId,
        effectKind: accumulator.effectKind,
        stage: accumulator.stage,
        targetEntityIds,
        anchor:
          anchorMonster === undefined
            ? null
            : pointAtDistance(anchorMonster.route, anchorMonster.distanceUnits),
        results: [],
      });
    }
  }

  private hasLiveStatusEffect(effectInstanceId: string): boolean {
    for (const state of this.slowStates.values()) {
      if (state.effectInstanceId === effectInstanceId) {
        return true;
      }
    }
    for (const state of this.poisonStates.values()) {
      if (state.effectInstanceId === effectInstanceId) {
        return true;
      }
    }
    return false;
  }

  private findAliveEntity(entityId: number): MonsterEntity | undefined {
    return this.monsters.find(
      (monster) => monster.entityId === entityId && monster.alive,
    );
  }

  private coreAnchor(): Vec2 | null {
    const route = this.routeGeometries[0];
    return route === undefined ? null : { ...route.points[route.points.length - 1] };
  }

  private takeAttackId(): number {
    const attackId = this.nextAttackId;
    this.nextAttackId += 1;
    return attackId;
  }

  private takeCreatedSequence(): number {
    const sequence = this.nextCreatedSequence;
    this.nextCreatedSequence += 1;
    return sequence;
  }

  private newEffectInstanceId(
    attackId: number,
    sourceSlotIndex: number,
    effectKind: CombatEffectKind,
  ): string {
    const sequence = this.nextEffectSequence;
    this.nextEffectSequence += 1;
    return `combat-${attackId}-${sourceSlotIndex}-${sequence}-${effectKind}`;
  }

  private emitEffect(payload: CombatEffectPayload): void {
    this.bus.emit("combat.effect", payload);
  }

  private killMonster(monster: MonsterEntity): void {
    if (!monster.alive) {
      return;
    }

    monster.alive = false;
    this.killsValue += 1;
    this.recordWaveResolution(monster.waveIndex);
    this.bus.emit("monster.died", {
      entityId: monster.entityId,
      monsterId: monster.monsterId,
    });

    const onDeath = monster.template.onDeath;
    if (onDeath === null) {
      return;
    }

    const childTemplate = this.findMonster(onDeath.spawnMonsterId);
    for (let spawned = 0; spawned < onDeath.count; spawned += 1) {
      this.spawnMonster({
        template: childTemplate,
        waveIndex: monster.waveIndex,
        routeIndex: monster.routeIndex,
        distanceUnits: monster.distanceUnits,
        hpCoefficientR: onDeath.hpCoefficientR,
        element: choose(childTemplate.defaultElements, this.rng, `monsters.${childTemplate.id}.defaultElements`),
      });
    }
  }

  private toMonsterView(monster: MonsterEntity): CombatMonsterView {
    return {
      entityId: monster.entityId,
      monsterId: monster.monsterId,
      element: monster.element,
      hp: monster.hp,
      maxHp: monster.maxHp,
      shield: monster.shield,
      maxShield: monster.maxShield,
      remainingDistanceUnits: Math.max(0, monster.route.lengthUnits - monster.distanceUnits),
      position: pointAtDistance(monster.route, monster.distanceUnits),
      routeIndex: monster.routeIndex,
    };
  }

  private monstersAlive(): number {
    return this.monsters.filter(isAlive).length;
  }

  private wavesCleared(): number {
    let total = 0;

    for (const waveIndex of this.dispatchedWaveIndexes) {
      const spawned = this.waveSpawnCounts.get(waveIndex) ?? 0;
      const resolved = this.waveResolvedCounts.get(waveIndex) ?? 0;
      if (this.isWaveSpawnComplete(waveIndex) && resolved >= spawned) {
        total += 1;
      }
    }

    return total;
  }

  private isWaveSpawnComplete(waveIndex: number): boolean {
    const wave = this.activeWaves.find((candidate) => candidate.waveIndex === waveIndex);
    return wave !== undefined && wave.nextSpawnIndex >= wave.queue.length;
  }

  private recordWaveResolution(waveIndex: number): void {
    this.waveResolvedCounts.set(waveIndex, (this.waveResolvedCounts.get(waveIndex) ?? 0) + 1);
  }

  private requireTower(slotIndex: number): RuneTower {
    const tower = this.towers[slotIndex];

    if (tower === undefined) {
      throw new Error(`tower slotIndex ${slotIndex} is outside towers`);
    }

    return tower;
  }
}

function isEffectPlanner(value: unknown): value is EffectPlanner {
  return (
    typeof value === "object" &&
    value !== null &&
    "steps" in value &&
    typeof value.steps === "function" &&
    "planAttack" in value &&
    typeof value.planAttack === "function" &&
    "planDelayedImpact" in value &&
    typeof value.planDelayedImpact === "function"
  );
}

function cloneFusionRecipe(recipe: FusionRecipe): FusionRecipe {
  return {
    ...recipe,
    baseElements: [recipe.baseElements[0], recipe.baseElements[1]],
    cost: {
      lingjiPoints: recipe.cost.lingjiPoints,
      essences: { ...recipe.cost.essences },
    },
    effect: { ...recipe.effect },
    advantage: { ...recipe.advantage },
    disadvantage: { ...recipe.disadvantage },
  };
}

function statusKey(
  targetEntityId: number,
  sourceSlotIndex: number,
  origin: string,
  effectKey: string,
): string {
  return `${targetEntityId}|${sourceSlotIndex}|${origin}|${effectKey}`;
}

function poisonTickGroupKey(
  dueStep: number,
  effectInstanceId: string,
  attackId: number,
): string {
  return `${dueStep}|${effectInstanceId}|${attackId}`;
}

function uniqueNumbers(values: readonly number[]): number[] {
  return [...new Set(values)];
}

function fusionKezhiMultiplier(recipe: FusionRecipe, monsterElement: string): number {
  if (monsterElement === recipe.advantage.target) {
    return recipe.advantage.multiplier;
  }

  if (monsterElement === recipe.disadvantage.source) {
    return recipe.disadvantage.multiplier;
  }

  return 1;
}

function deriveCoreStats(config: GameConfig, requiredPower: number): { maxHp: number; def: number } {
  const ratio = config.balance.playerDerivation.statRatio;
  const basePower = requiredPower * config.balance.playerDerivation.basePowerFrac;
  const unit = basePower / combatPower(ratio);

  return {
    maxHp: unit * ratio.hp,
    def: unit * ratio.def,
  };
}

function flattenWaveEntries(entries: readonly WaveEntry[], waveIndex: number): PendingSpawn[] {
  const queue: PendingSpawn[] = [];

  for (const entry of entries) {
    for (let count = 0; count < entry.totalCount; count += 1) {
      queue.push({
        monsterPoolIds: entry.monsterPoolIds,
        waveIndex,
      });
    }
  }

  return queue;
}

function isSpawnDue(wave: ActiveWave): boolean {
  return wave.spawnIntervalSteps === 0 || wave.elapsedSteps >= wave.nextSpawnIndex * wave.spawnIntervalSteps;
}

function choose<T>(items: readonly T[], rng: () => number, path: string): T {
  if (items.length === 0) {
    throw new Error(`${path} must not be empty`);
  }

  if (items.length === 1) {
    return items[0];
  }

  return items[Math.floor(rng() * items.length)];
}

function chooseRouteIndex(routeCount: number, rng: () => number): number {
  if (routeCount <= 0) {
    throw new Error("map.routes must not be empty");
  }

  if (routeCount === 1) {
    return 0;
  }

  return Math.floor(rng() * routeCount);
}

function isAlive(monster: MonsterEntity): boolean {
  return monster.alive;
}

function createRouteGeometry(points: Vec2[]): RouteGeometry {
  return {
    points,
    lengthUnits: polylineLength(points),
  };
}

function polylineLength(points: readonly Vec2[]): number {
  let total = 0;

  for (let index = 1; index < points.length; index += 1) {
    total += distance(points[index - 1], points[index]);
  }

  return total;
}

function pointAtDistance(route: RouteGeometry, distanceUnits: number): Vec2 {
  if (distanceUnits <= 0) {
    return route.points[0];
  }

  let remaining = distanceUnits;

  for (let index = 1; index < route.points.length; index += 1) {
    const from = route.points[index - 1];
    const to = route.points[index];
    const segmentLength = distance(from, to);

    if (remaining <= segmentLength) {
      const t = segmentLength === 0 ? 0 : remaining / segmentLength;
      return {
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t,
      };
    }

    remaining -= segmentLength;
  }

  return route.points[route.points.length - 1];
}


function distanceToSegment(point: Vec2, from: Vec2, to: Vec2): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : clamp(0, 1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSq);
  const projected = {
    x: from.x + dx * t,
    y: from.y + dy * t,
  };

  return distance(point, projected);
}

function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp(min: number, max: number, value: number): number {
  return Math.max(min, Math.min(max, value));
}

const percentScale = 100; // iso-ok: percentage unit conversion.
