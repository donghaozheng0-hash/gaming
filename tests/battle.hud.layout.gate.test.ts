import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import visual from "../src/config/visual.json";
import { loadGameConfig } from "../src/config";
import { validateVisualConfig } from "../src/config/schema/visual";
import contract from "../acceptance/iterations/BATTLE-HUD-LAYOUT-01/contract.json";

describe("BATTLE-HUD-LAYOUT-01", () => {
  it("compact dimensions stay inside approved ranges", () => {
    for (const [key, [min, max]] of Object.entries(contract.configRanges)) {
      const value = (visual.battleUi as Record<string, number>)[key];
      expect(value, key).toBeGreaterThanOrEqual(min);
      expect(value, key).toBeLessThanOrEqual(max);
    }
    expect(visual.battleUi.runeCardHeightPx / visual.battleUi.runeCardWidthPx).toBeGreaterThanOrEqual(1.25);
    expect(visual.battleUi.runeCardWidthPx * 3 + visual.battleUi.panelGapPx * 2).toBeLessThanOrEqual(244);
  });
  it("all other visual data stay identical to the published source", () => {
    const projection = structuredClone(visual);
    for (const key of Object.keys(contract.configRanges)) delete (projection.battleUi as Record<string, number>)[key];
    expect(createHash("sha256").update(JSON.stringify(projection)).digest("hex")).toBe(contract.frozenVisualProjectionSha256);
  });
  it("existing schema still rejects invalid dimensions and unknown keys", () => {
    for (const key of Object.keys(contract.configRanges)) {
      for (const value of [0, -1, NaN, Infinity, "48"]) {
        const broken = structuredClone(visual);
        (broken.battleUi as Record<string, unknown>)[key] = value;
        expect(() => validateVisualConfig(broken)).toThrow();
      }
    }
    const broken = structuredClone(visual);
    Object.assign(broken.battleUi, { unknownHudOverride: 1 });
    expect(() => validateVisualConfig(broken)).toThrow();
  });
  it("runtime consumes validated frozen UI config and retains gameplay baselines", () => {
    const config = loadGameConfig();
    expect(config.visual.battleUi).toEqual(visual.battleUi);
    expect(Object.isFrozen(config.visual.battleUi)).toBe(true);
    expect(config.infinite.lootCompensation.byOpenSlotCount).toEqual({ "2": 1.25, "3": 1 });
    expect(config.maps.randomization.openSlotCountRange).toEqual({ min: 2, max: 3 });
  });
});
