import { describe, expect, it } from "vitest";
import {
  BOX_BREAKDOWN_SEARCH_CAP,
  countOfSizeInBreakdown,
  enumerateBoxBreakdowns,
  largestBoxSizeInBreakdown,
  matchesBoxTypesFilter,
  matchesSizeCountFilter,
} from "@/lib/missions/boxBreakdownOptions";
import type { ScuBoxSplits } from "@/lib/missions/catalogMission";

function splits(partial: Partial<ScuBoxSplits>): ScuBoxSplits {
  return {
    scuOne: 0,
    scuTwo: 0,
    scuFour: 0,
    scuEight: 0,
    scuSixteen: 0,
    scuThirtyTwo: 0,
    ...partial,
  };
}

describe("largestBoxSizeInBreakdown", () => {
  it("returns the largest crate size present", () => {
    // 2×8 + 1×4 → largest is 8
    expect(
      largestBoxSizeInBreakdown(splits({ scuEight: 2, scuFour: 1 })),
    ).toBe(8);
  });
});

describe("matchesSizeCountFilter", () => {
  it("requires an exact count of the chosen size", () => {
    // Session-style 21 SCU hangar mix: 5×4 + 1×1
    const mix = splits({ scuFour: 5, scuOne: 1 });
    expect(countOfSizeInBreakdown(mix, 4)).toBe(5);
    expect(matchesSizeCountFilter(mix, 4, 5)).toBe(true);
    expect(matchesSizeCountFilter(mix, 4, 4)).toBe(false);
    expect(matchesSizeCountFilter(mix, 8, 0)).toBe(true);
    expect(matchesSizeCountFilter(mix, null, 5)).toBe(true);
  });
});

describe("matchesBoxTypesFilter", () => {
  it("allowlists selected sizes; NOT denylists them", () => {
    // 10×16 + 4×1 — only 16 and 1
    const only16And1 = splits({ scuSixteen: 10, scuOne: 4 });
    // 2×8 + 1×4 — uses unselected sizes when allowlist is 16+1
    const with8And4 = splits({ scuEight: 2, scuFour: 1 });
    expect(matchesBoxTypesFilter(only16And1, [16, 1], false)).toBe(true);
    expect(matchesBoxTypesFilter(with8And4, [16, 1], false)).toBe(false);
    // Subset of allowlist is fine (all 16s, no 1s)
    expect(
      matchesBoxTypesFilter(splits({ scuSixteen: 2 }), [16, 1], false),
    ).toBe(true);
    // NOT: selected sizes must be absent
    expect(matchesBoxTypesFilter(with8And4, [16], true)).toBe(true);
    expect(matchesBoxTypesFilter(only16And1, [16], true)).toBe(false);
    expect(matchesBoxTypesFilter(only16And1, [16, 1], true)).toBe(false);
    expect(matchesBoxTypesFilter(with8And4, [], false)).toBe(true);
  });
});

describe("enumerateBoxBreakdowns with allowlist", () => {
  it("only produces 16+1 mixes when those sizes are allowed", () => {
    // Session 8433aee4… — 164 SCU; allowlist 16+1 must not include 8/4/2
    const options = enumerateBoxBreakdowns(
      164,
      16,
      BOX_BREAKDOWN_SEARCH_CAP,
      [16, 1],
    );
    expect(options.length).toBeGreaterThan(0);
    expect(
      options.every((o) => matchesBoxTypesFilter(o.breakdown, [16, 1], false)),
    ).toBe(true);
    expect(options.some((o) => o.label === "10×16 + 4×1")).toBe(true);
  });
});

// Session 8433aee4… — Hydrogen Fuel 164 SCU; Size×count for 8s needs
// re-enumeration under max 8 (filtering a max-16 list finds none).
describe("164 SCU size count filter", () => {
  it("finds 20×8 mixes by enumerating under max 8, not filtering max 16", () => {
    const with16 = enumerateBoxBreakdowns(164, 16, BOX_BREAKDOWN_SEARCH_CAP);
    const with8 = enumerateBoxBreakdowns(164, 8, BOX_BREAKDOWN_SEARCH_CAP);
    const twentyEightsFrom16 = with16.filter((o) =>
      matchesSizeCountFilter(o.breakdown, 8, 20),
    );
    const twentyEightsFrom8 = with8.filter((o) =>
      matchesSizeCountFilter(o.breakdown, 8, 20),
    );
    expect(twentyEightsFrom16.length).toBe(0);
    expect(twentyEightsFrom8.some((o) => o.label === "20×8 + 1×4")).toBe(true);
  });
});
