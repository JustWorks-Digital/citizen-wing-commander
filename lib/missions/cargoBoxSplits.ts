import {
  emptyScuBoxSplits,
  normalizeScuBoxSplits,
  scuBoxSplitsForScu,
  type ScuBoxSplits,
} from "@/lib/missions/catalogMission";
import {
  BOX_BREAKDOWN_SEARCH_CAP,
  boxCountsFromBreakdown,
  breakdownKey,
  enumerateBoxBreakdowns,
  expandBreakdownToBoxSizes,
  takeBoxesForScu,
  type BoxBreakdownOption,
} from "@/lib/missions/boxBreakdownOptions";
import { getCommodityBySlug } from "@/lib/fixtures";
import type { SessionMission } from "@/lib/missions/sessionMissions";
import { resolveCommoditySlug } from "@/lib/sessions/resolveRefs";
import {
  clampToCargoBoxScu,
  DEFAULT_MAX_CARGO_BOX_SCU,
  decomposeScuIntoBoxes,
  type CargoBoxScu,
} from "@/lib/ships/cargoBoxSizes";

/** Cargo line shape used by total-style option previews. */
export type CargoBoxSplitLine = {
  commoditySlug: string;
  scu: number;
};

/** Picker option for multi-cargo “Total” style (preview aggregate + primary value). */
export type TotalStyleBoxOption = BoxBreakdownOption & {
  /** Primary-line mix passed to `onSelect` (not the aggregate preview). */
  value: ScuBoxSplits;
};

/** Options when applying one commodity’s mix style to the rest. */
export type PropagatePreferredMaxOptions = {
  /**
   * Skip cargo lines the user already corrected (default true).
   * Source commodity is always left as-is.
   */
  onlyUncorrected?: boolean;
};

/** Selected / auto crate mixes keyed by commodity slug. */
export type ScuCargoBoxSplits = Record<string, ScuBoxSplits>;

function commoditySlugForLine(commodity: string): string {
  return (
    resolveCommoditySlug(commodity) ?? commodity.trim().toLowerCase()
  );
}

/** Fixture title-case name; never show raw `processed-food` slugs in UI. */
function commodityDisplayNameForLine(nameOrSlug: string): string {
  const slug = commoditySlugForLine(nameOrSlug);
  const fromFixture = getCommodityBySlug(slug)?.name;
  if (fromFixture) return fromFixture;
  const raw = nameOrSlug.trim();
  if (!raw || raw === slug || /^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(raw)) {
    return slug
      .split("-")
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  }
  return raw;
}

function missionCargoLines(
  mission: SessionMission,
): Array<{ commoditySlug: string; scu: number; commodity: string }> {
  return mission.cargo
    .map((line) => ({
      commodity: commodityDisplayNameForLine(line.commodity),
      commoditySlug: commoditySlugForLine(line.commodity),
      scu: Math.max(0, Math.floor(Number(line.scu) || 0)),
    }))
    .filter((line) => line.commoditySlug && line.scu > 0);
}

function sumScuBoxSplits(a: ScuBoxSplits, b: ScuBoxSplits): ScuBoxSplits {
  return {
    scuOne: a.scuOne + b.scuOne,
    scuTwo: a.scuTwo + b.scuTwo,
    scuFour: a.scuFour + b.scuFour,
    scuEight: a.scuEight + b.scuEight,
    scuSixteen: a.scuSixteen + b.scuSixteen,
    scuThirtyTwo: a.scuThirtyTwo + b.scuThirtyTwo,
  };
}

function mapsEqualEnough(
  a: ScuBoxSplits | null | undefined,
  b: ScuBoxSplits | null | undefined,
): boolean {
  if (!a || !b) return a == null && b == null;
  const left = normalizeScuBoxSplits(a);
  const right = normalizeScuBoxSplits(b);
  return (
    left.scuOne === right.scuOne &&
    left.scuTwo === right.scuTwo &&
    left.scuFour === right.scuFour &&
    left.scuEight === right.scuEight &&
    left.scuSixteen === right.scuSixteen &&
    left.scuThirtyTwo === right.scuThirtyTwo
  );
}

/**
 * Per-commodity crate-mix helpers (selected + auto-selected maps).
 * Mission rollups (`scuBoxSplits` / `scuBoxSplitsAutoSelected`) are derived via
 * `aggregate` / `selectedAggregate` — do not dual-write them on the session.
 */
export const cargoBoxSplits = {
  autoSelectedForMission(mission: SessionMission): ScuCargoBoxSplits {
    const max = mission.scuMaxContainerSize;
    const out: ScuCargoBoxSplits = {};
    for (const line of missionCargoLines(mission)) {
      out[line.commoditySlug] = scuBoxSplitsForScu(line.scu, max ?? null);
    }
    return out;
  },

  aggregate(map: ScuCargoBoxSplits | null | undefined): ScuBoxSplits {
    let total = emptyScuBoxSplits();
    if (!map) return total;
    for (const splits of Object.values(map)) {
      total = sumScuBoxSplits(total, normalizeScuBoxSplits(splits));
    }
    return total;
  },

  /** Mission selected mix = sum of per-cargo selected maps. */
  selectedAggregate(mission: SessionMission): ScuBoxSplits {
    const ready = cargoBoxSplits.withDefaults(mission);
    return cargoBoxSplits.aggregate(ready.scuCargoBoxSplits);
  },

  /** True when the selected aggregate has at least one crate. */
  hasSelected(mission: SessionMission): boolean {
    const a = cargoBoxSplits.selectedAggregate(mission);
    return (
      a.scuOne +
        a.scuTwo +
        a.scuFour +
        a.scuEight +
        a.scuSixteen +
        a.scuThirtyTwo >
      0
    );
  },

  /** Mission auto mix = sum of per-cargo auto maps. */
  autoSelectedAggregate(mission: SessionMission): ScuBoxSplits {
    const ready = cargoBoxSplits.withDefaults(mission);
    return cargoBoxSplits.aggregate(ready.scuCargoBoxSplitsAutoSelected);
  },

  forCommodity(
    mission: SessionMission,
    commoditySlug: string,
  ): ScuBoxSplits | null {
    const selected = mission.scuCargoBoxSplits?.[commoditySlug];
    if (selected) return normalizeScuBoxSplits(selected);
    const auto =
      mission.scuCargoBoxSplitsAutoSelected?.[commoditySlug] ??
      cargoBoxSplits.autoSelectedForMission(mission)[commoditySlug];
    return auto ? normalizeScuBoxSplits(auto) : null;
  },

  boxSizesForLine(
    mission: SessionMission,
    commoditySlug: string,
    scu: number,
  ): CargoBoxScu[] {
    const need = Math.max(0, Math.floor(scu));
    const contractMax =
      typeof mission.scuMaxContainerSize === "number" && mission.scuMaxContainerSize > 0
        ? (mission.scuMaxContainerSize as CargoBoxScu)
        : undefined;
    if (need === 0) return [];

    const splits = cargoBoxSplits.forCommodity(mission, commoditySlug);
    /**
     * When the mission mix cannot fill this stop amount exactly (e.g. only 2
     * SCU crates for a 5 SCU delivery), rebuild with the mix’s preferred max —
     * not the contract max alone — so a 2-only correction stays 2+2+1, not 4+1.
     */
    const decomposeMaxForMix = (mix: ScuBoxSplits | null): CargoBoxScu => {
      const preferred = cargoBoxSplits.preferredMaxFromSplits(mix);
      if (preferred != null) {
        return cargoBoxSplits.effectivePreferredMax(mission, preferred);
      }
      return contractMax ?? DEFAULT_MAX_CARGO_BOX_SCU;
    };

    if (splits) {
      const boxes = expandBreakdownToBoxSizes(splits);
      const total = boxes.reduce((sum, size) => sum + size, 0);
      // Full mission mix only when the line is the whole commodity amount.
      if (total === need && boxes.length > 0) return boxes;
      // Multi-stop split: take a subset when crates fit (e.g. 4 from 8+8+4).
      if (total > need && boxes.length > 0) {
        const pool = [...boxes];
        const taken = takeBoxesForScu(pool, need);
        if (taken) return taken;
        // e.g. 8 SCU crates cannot fill a 7 SCU outpost pickup — rebuild for the line.
        return decomposeScuIntoBoxes(need, decomposeMaxForMix(splits));
      }
    }
    return decomposeScuIntoBoxes(need, contractMax ?? DEFAULT_MAX_CARGO_BOX_SCU);
  },

  withDefaults(mission: SessionMission): SessionMission {
    const lines = missionCargoLines(mission);
    if (lines.length === 0) return mission;

    const autoFromCargo = cargoBoxSplits.autoSelectedForMission(mission);
    const existingAuto = mission.scuCargoBoxSplitsAutoSelected ?? {};
    const auto: ScuCargoBoxSplits = { ...autoFromCargo };
    for (const line of lines) {
      if (existingAuto[line.commoditySlug]) {
        auto[line.commoditySlug] = normalizeScuBoxSplits(
          existingAuto[line.commoditySlug],
        );
      }
    }

    let selected: ScuCargoBoxSplits = {
      ...(mission.scuCargoBoxSplits ?? {}),
    };
    for (const [slug, splits] of Object.entries(selected)) {
      selected[slug] = normalizeScuBoxSplits(splits);
    }

    const hasAnySelected = lines.some(
      (line) => selected[line.commoditySlug] != null,
    );
    const hasAnyAutoMap = lines.some(
      (line) => mission.scuCargoBoxSplitsAutoSelected?.[line.commoditySlug],
    );

    // @deprecated mission-level scuBoxSplits hydrate — single cargo only.
    // Remove once sessions always store scuCargoBoxSplits.
    if (
      !hasAnySelected &&
      !hasAnyAutoMap &&
      mission.scuBoxSplits &&
      lines.length === 1
    ) {
      const slug = lines[0]!.commoditySlug;
      selected[slug] = normalizeScuBoxSplits(mission.scuBoxSplits);
      if (mission.scuBoxSplitsAutoSelected) {
        auto[slug] = normalizeScuBoxSplits(mission.scuBoxSplitsAutoSelected);
      }
    }

    // Fill missing selected from auto (mission-level aggregate ignored for multi-cargo).
    for (const line of lines) {
      if (!selected[line.commoditySlug]) {
        selected[line.commoditySlug] = auto[line.commoditySlug]!;
      }
      if (!auto[line.commoditySlug]) {
        auto[line.commoditySlug] = scuBoxSplitsForScu(
          line.scu,
          mission.scuMaxContainerSize ?? null,
        );
      }
    }

    // Drop stale slugs no longer on the mission.
    const keep = new Set(lines.map((line) => line.commoditySlug));
    selected = Object.fromEntries(
      Object.entries(selected).filter(([slug]) => keep.has(slug)),
    );
    const autoKept: ScuCargoBoxSplits = Object.fromEntries(
      Object.entries(auto).filter(([slug]) => keep.has(slug)),
    );

    // Drop stored mission aggregates — readers use selectedAggregate().
    const {
      scuBoxSplits: _aggregateSelected,
      scuBoxSplitsAutoSelected: _aggregateAuto,
      ...rest
    } = mission;

    return {
      ...rest,
      scuCargoBoxSplitsAutoSelected: autoKept,
      scuCargoBoxSplits: selected,
    };
  },

  setCommodity(
    mission: SessionMission,
    commoditySlug: string,
    splits: ScuBoxSplits,
  ): SessionMission {
    const withAuto = cargoBoxSplits.withDefaults(mission);
    const lines = missionCargoLines(withAuto);
    const slug =
      resolveCommoditySlug(commoditySlug) ?? commoditySlug.trim().toLowerCase();
    const line = lines.find((entry) => entry.commoditySlug === slug);
    if (!line) {
      return withAuto;
    }
    const nextSelected: ScuCargoBoxSplits = {
      ...(withAuto.scuCargoBoxSplits ?? {}),
      [slug]: normalizeScuBoxSplits(splits),
    };
    return {
      ...withAuto,
      scuCargoBoxSplits: nextSelected,
    };
  },

  /** True when selected differs from auto for any cargo line. */
  isUserCorrected(mission: SessionMission, commoditySlug?: string): boolean {
    const withAuto = cargoBoxSplits.withDefaults(mission);
    if (commoditySlug) {
      const slug =
        resolveCommoditySlug(commoditySlug) ??
        commoditySlug.trim().toLowerCase();
      return !mapsEqualEnough(
        withAuto.scuCargoBoxSplits?.[slug],
        withAuto.scuCargoBoxSplitsAutoSelected?.[slug],
      );
    }
    for (const line of missionCargoLines(withAuto)) {
      if (
        !mapsEqualEnough(
          withAuto.scuCargoBoxSplits?.[line.commoditySlug],
          withAuto.scuCargoBoxSplitsAutoSelected?.[line.commoditySlug],
        )
      ) {
        return true;
      }
    }
    return false;
  },

  /**
   * Largest crate size used in a mix (null when empty).
   * Used as the “style” cap for other commodities.
   */
  preferredMaxFromSplits(
    splits: ScuBoxSplits | null | undefined,
  ): CargoBoxScu | null {
    if (!splits) return null;
    const n = normalizeScuBoxSplits(splits);
    if (n.scuThirtyTwo > 0) return 32;
    if (n.scuSixteen > 0) return 16;
    if (n.scuEight > 0) return 8;
    if (n.scuFour > 0) return 4;
    if (n.scuTwo > 0) return 2;
    if (n.scuOne > 0) return 1;
    return null;
  },

  /**
   * Cap for greedy fills: preferred style size, never above the contract max.
   */
  effectivePreferredMax(
    mission: SessionMission,
    preferredMax: CargoBoxScu,
  ): CargoBoxScu {
    const missionMax = clampToCargoBoxScu(mission.scuMaxContainerSize);
    if (missionMax == null) return preferredMax;
    return Math.min(missionMax, preferredMax) as CargoBoxScu;
  },

  /**
   * Re-greedy remaining cargo lines using the largest box from `sourceSlug`’s mix.
   * Leaves the source line unchanged; skips user-corrected lines by default.
   */
  propagatePreferredMax(
    mission: SessionMission,
    sourceSlug: string,
    options?: PropagatePreferredMaxOptions,
  ): SessionMission {
    const withAuto = cargoBoxSplits.withDefaults(mission);
    const slug =
      resolveCommoditySlug(sourceSlug) ?? sourceSlug.trim().toLowerCase();
    const preferred = cargoBoxSplits.preferredMaxFromSplits(
      withAuto.scuCargoBoxSplits?.[slug],
    );
    if (!preferred) return withAuto;

    const max = cargoBoxSplits.effectivePreferredMax(withAuto, preferred);
    const onlyUncorrected = options?.onlyUncorrected !== false;
    let next = withAuto;
    for (const line of missionCargoLines(next)) {
      if (line.commoditySlug === slug) continue;
      if (
        onlyUncorrected &&
        cargoBoxSplits.isUserCorrected(next, line.commoditySlug)
      ) {
        continue;
      }
      next = cargoBoxSplits.setCommodity(
        next,
        line.commoditySlug,
        scuBoxSplitsForScu(line.scu, max),
      );
    }
    return next;
  },

  /** How many other lines would still get a style fill (uncorrected, non-source). */
  remainingUncorrectedCount(
    mission: SessionMission,
    sourceSlug: string,
  ): number {
    const withAuto = cargoBoxSplits.withDefaults(mission);
    const slug =
      resolveCommoditySlug(sourceSlug) ?? sourceSlug.trim().toLowerCase();
    let count = 0;
    for (const line of missionCargoLines(withAuto)) {
      if (line.commoditySlug === slug) continue;
      if (!cargoBoxSplits.isUserCorrected(withAuto, line.commoditySlug)) {
        count += 1;
      }
    }
    return count;
  },

  commodityLines(mission: SessionMission) {
    return missionCargoLines(mission);
  },

  /**
   * Total crate mix for a style option: primary keeps the exact mix;
   * other cargo types use greedy fills under that preferred max.
   */
  aggregateStyleSplits(
    primarySlug: string,
    primaryBreakdown: ScuBoxSplits,
    lines: CargoBoxSplitLine[],
    styleMax: number,
  ): ScuBoxSplits {
    const map: ScuCargoBoxSplits = {};
    for (const line of lines) {
      map[line.commoditySlug] =
        line.commoditySlug === primarySlug
          ? primaryBreakdown
          : scuBoxSplitsForScu(line.scu, styleMax);
    }
    return cargoBoxSplits.aggregate(map);
  },

  /**
   * Multi-cargo “Total” picker options: each row previews the aggregate
   * after applying the primary mix’s preferred max to the other lines.
   */
  totalStyleOptions(
    mission: SessionMission,
    lines: CargoBoxSplitLine[],
    primary: CargoBoxSplitLine,
    optionLimit = 16,
  ): TotalStyleBoxOption[] {
    const isMultiCargo = lines.length > 1;
    const primaryAuto =
      mission.scuCargoBoxSplitsAutoSelected?.[primary.commoditySlug] ??
      scuBoxSplitsForScu(primary.scu, mission.scuMaxContainerSize ?? null);
    // Full enum; MissionBoxBreakdownPicker caps the unfiltered menu.
    const primaryOptions = enumerateBoxBreakdowns(
      primary.scu,
      mission.scuMaxContainerSize,
      BOX_BREAKDOWN_SEARCH_CAP,
    );
    return primaryOptions.map((option): TotalStyleBoxOption => {
      const preferredMax = cargoBoxSplits.preferredMaxFromSplits(
        option.breakdown,
      );
      const styleMax =
        preferredMax != null
          ? cargoBoxSplits.effectivePreferredMax(mission, preferredMax)
          : null;
      const total =
        styleMax != null && isMultiCargo
          ? cargoBoxSplits.aggregateStyleSplits(
              primary.commoditySlug,
              option.breakdown,
              lines,
              styleMax,
            )
          : option.breakdown;
      const boxCounts = boxCountsFromBreakdown(total);
      return {
        ...option,
        id: `total:${option.id}`,
        breakdown: total,
        boxCounts,
        boxCount: boxCounts.reduce((sum, entry) => sum + entry.count, 0),
        label: option.label,
        value: option.breakdown,
        isDefault: breakdownKey(option.breakdown) === breakdownKey(primaryAuto),
      };
    });
  },
};
