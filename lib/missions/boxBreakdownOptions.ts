import type { ScuBoxSplits } from "@/lib/missions/catalogMission";
import {
  emptyScuBoxSplits,
  incrementScuBoxSplit,
  scuBoxSplitsForScu,
  normalizeScuBoxSplits,
} from "@/lib/missions/catalogMission";
import {
  CARGO_BOX_SCU,
  DEFAULT_MAX_CARGO_BOX_SCU,
  type CargoBoxScu,
} from "@/lib/ships/cargoBoxSizes";

/** UI option for crate-mix pickers (`breakdown` = `ScuBoxSplits`). */
export type BoxBreakdownOption = {
  id: string;
  breakdown: ScuBoxSplits;
  /** Total physical crates. */
  boxCount: number;
  boxCounts: Array<{ size: CargoBoxScu; count: number }>;
  label: string;
  isDefault: boolean;
};

function breakdownBoxCount(breakdown: ScuBoxSplits): number {
  const b = normalizeScuBoxSplits(breakdown);
  return (
    b.scuOne +
    b.scuTwo +
    b.scuFour +
    b.scuEight +
    b.scuSixteen +
    b.scuThirtyTwo
  );
}

export function breakdownKey(breakdown: ScuBoxSplits): string {
  const b = normalizeScuBoxSplits(breakdown);
  return [
    `32:${b.scuThirtyTwo}`,
    `16:${b.scuSixteen}`,
    `8:${b.scuEight}`,
    `4:${b.scuFour}`,
    `2:${b.scuTwo}`,
    `1:${b.scuOne}`,
  ].join("|");
}

export function boxCountsFromBreakdown(
  breakdown: ScuBoxSplits,
): Array<{ size: CargoBoxScu; count: number }> {
  const b = normalizeScuBoxSplits(breakdown);
  const counts: Array<{ size: CargoBoxScu; count: number }> = [];
  if (b.scuThirtyTwo > 0) counts.push({ size: 32, count: b.scuThirtyTwo });
  if (b.scuSixteen > 0) counts.push({ size: 16, count: b.scuSixteen });
  if (b.scuEight > 0) counts.push({ size: 8, count: b.scuEight });
  if (b.scuFour > 0) counts.push({ size: 4, count: b.scuFour });
  if (b.scuTwo > 0) counts.push({ size: 2, count: b.scuTwo });
  if (b.scuOne > 0) counts.push({ size: 1, count: b.scuOne });
  return counts;
}

export function expandBreakdownToBoxSizes(
  breakdown: ScuBoxSplits,
): CargoBoxScu[] {
  const b = normalizeScuBoxSplits(breakdown);
  const boxes: CargoBoxScu[] = [];
  for (let i = 0; i < b.scuThirtyTwo; i += 1) boxes.push(32);
  for (let i = 0; i < b.scuSixteen; i += 1) boxes.push(16);
  for (let i = 0; i < b.scuEight; i += 1) boxes.push(8);
  for (let i = 0; i < b.scuFour; i += 1) boxes.push(4);
  for (let i = 0; i < b.scuTwo; i += 1) boxes.push(2);
  for (let i = 0; i < b.scuOne; i += 1) boxes.push(1);
  return boxes;
}

export function breakdownFromBoxSizes(boxes: CargoBoxScu[]): ScuBoxSplits {
  const counts = emptyScuBoxSplits();
  for (const size of boxes) {
    incrementScuBoxSplit(counts, size);
  }
  return counts;
}

export function formatBreakdownLabel(breakdown: ScuBoxSplits): string {
  const parts = boxCountsFromBreakdown(breakdown).map(
    ({ size, count }) => `${count}×${size}`,
  );
  return parts.length > 0 ? parts.join(" + ") : "empty";
}

/** Hover title with explicit SCU units (`16 SCU × 10 + 1 SCU × 4`). */
export function formatBreakdownTitle(breakdown: ScuBoxSplits): string {
  const parts = boxCountsFromBreakdown(breakdown).map(
    ({ size, count }) => `${size} SCU × ${count}`,
  );
  return parts.length > 0 ? parts.join(" + ") : "empty";
}

/** Largest crate size present in a mix (0 when empty). */
export function largestBoxSizeInBreakdown(
  breakdown: ScuBoxSplits,
): CargoBoxScu | 0 {
  const counts = boxCountsFromBreakdown(breakdown);
  return counts[0]?.size ?? 0;
}

/** How many crates of `size` are in the mix. */
export function countOfSizeInBreakdown(
  breakdown: ScuBoxSplits,
  size: CargoBoxScu,
): number {
  const entry = boxCountsFromBreakdown(breakdown).find(
    (row) => row.size === size,
  );
  return entry?.count ?? 0;
}

/**
 * True when the mix has exactly `count` crates of `size`.
 * Pass null size or non-finite count to skip.
 */
export function matchesSizeCountFilter(
  breakdown: ScuBoxSplits,
  size: CargoBoxScu | null | undefined,
  count: number | null | undefined,
): boolean {
  if (size == null || count == null || !Number.isFinite(count)) return true;
  const want = Math.max(0, Math.floor(count));
  return countOfSizeInBreakdown(breakdown, size) === want;
}

/**
 * Multi-select box-type filter.
 * Empty `sizes` skips.
 * Without `negate` (allowlist): every crate in the mix must be a selected
 * size — unselected sizes (e.g. 8/4/2 when only 16+1 are picked) hide the mix.
 * With `negate` (denylist): none of the selected sizes may appear.
 */
export function matchesBoxTypesFilter(
  breakdown: ScuBoxSplits,
  sizes: readonly CargoBoxScu[] | null | undefined,
  negate = false,
): boolean {
  if (sizes == null || sizes.length === 0) return true;
  if (negate) {
    return sizes.every((size) => countOfSizeInBreakdown(breakdown, size) === 0);
  }
  const allowed = new Set(sizes);
  return boxCountsFromBreakdown(breakdown).every((row) => allowed.has(row.size));
}

/**
 * Safety cap on coin-change combinations (powers-of-two crate sizes stay
 * modest; still bound worst-case SCU totals).
 */
export const BOX_BREAKDOWN_SEARCH_CAP = 5000;

/**
 * Ways to fill `scu` with crates of size ≤ maxContainer (from allowed set).
 * Without a max, uses deprecated `DEFAULT_MAX_CARGO_BOX_SCU` (8). Prefer
 * passing an explicit contract/catalog max.
 *
 * Collects combinations with largest-first DFS up to
 * {@link BOX_BREAKDOWN_SEARCH_CAP}, then sorts fewest crates first. `limit`
 * only trims the returned list after a full search — do not use a small
 * limit as a search budget (that dropped valid mixes like 5×4+1 for 21 SCU).
 * Pass a high limit (or {@link BOX_BREAKDOWN_SEARCH_CAP}) when the UI filters
 * by box count and needs the complete set.
 */
export function enumerateBoxBreakdowns(
  scu: number,
  scuMaxContainerSize?: number | null,
  limit = 10,
  /** When set, DFS only uses these crate sizes (allowlist / denylist remainder). */
  allowedSizes?: readonly CargoBoxScu[] | null,
): BoxBreakdownOption[] {
  const total = Math.max(0, Math.floor(scu));
  if (total === 0) return [];

  const maxAllowed =
    typeof scuMaxContainerSize === "number" && scuMaxContainerSize > 0
      ? Math.max(
          ...CARGO_BOX_SCU.filter((size) => size <= scuMaxContainerSize),
          1,
        )
      : DEFAULT_MAX_CARGO_BOX_SCU;

  const allowedSet =
    allowedSizes != null && allowedSizes.length > 0
      ? new Set(allowedSizes)
      : null;
  const sizes = CARGO_BOX_SCU.filter((size) =>
    allowedSet
      ? allowedSet.has(size)
      : size <= maxAllowed,
  );
  if (sizes.length === 0) return [];
  const found: ScuBoxSplits[] = [];
  const searchTarget = BOX_BREAKDOWN_SEARCH_CAP;
  const returnLimit = Math.max(1, Math.floor(limit));

  function walk(remaining: number, startIndex: number, current: ScuBoxSplits) {
    if (found.length >= searchTarget) return;
    if (remaining === 0) {
      found.push({ ...current });
      return;
    }
    for (let i = startIndex; i < sizes.length; i += 1) {
      if (found.length >= searchTarget) return;
      const size = sizes[i]!;
      if (size > remaining) continue;
      const next = { ...current };
      incrementScuBoxSplit(next, size);
      walk(remaining - size, i, next);
    }
  }

  walk(total, 0, emptyScuBoxSplits());

  const defaultBreakdown = scuBoxSplitsForScu(total, scuMaxContainerSize);
  const defaultKey = breakdownKey(defaultBreakdown);

  found.sort((a, b) => {
    const countDelta = breakdownBoxCount(a) - breakdownBoxCount(b);
    if (countDelta !== 0) return countDelta;
    if (a.scuThirtyTwo !== b.scuThirtyTwo) {
      return b.scuThirtyTwo - a.scuThirtyTwo;
    }
    if (a.scuSixteen !== b.scuSixteen) return b.scuSixteen - a.scuSixteen;
    if (a.scuEight !== b.scuEight) return b.scuEight - a.scuEight;
    if (a.scuFour !== b.scuFour) return b.scuFour - a.scuFour;
    if (a.scuTwo !== b.scuTwo) return b.scuTwo - a.scuTwo;
    return a.scuOne - b.scuOne;
  });

  const capped = found.slice(0, returnLimit);
  // Ensure greedy default is present even if beyond the cap (and allowed).
  const defaultAllowed =
    !allowedSet ||
    boxCountsFromBreakdown(defaultBreakdown).every((row) =>
      allowedSet.has(row.size),
    );
  if (
    defaultAllowed &&
    !capped.some((row) => breakdownKey(row) === defaultKey)
  ) {
    capped.unshift(defaultBreakdown);
  }

  return capped.map((breakdown) => {
    const boxCounts = boxCountsFromBreakdown(breakdown);
    return {
      id: breakdownKey(breakdown),
      breakdown,
      boxCount: breakdownBoxCount(breakdown),
      boxCounts,
      label: formatBreakdownLabel(breakdown),
      isDefault: breakdownKey(breakdown) === defaultKey,
    };
  });
}

/**
 * Pull an exact set of crates summing to `lineScu` from a shared pool
 * (largest first). Returns null if the pool cannot make that total.
 */
export function takeBoxesForScu(
  pool: CargoBoxScu[],
  lineScu: number,
): CargoBoxScu[] | null {
  const need = Math.max(0, Math.floor(lineScu));
  if (need === 0) return [];
  const remaining = [...pool];
  const taken: CargoBoxScu[] = [];
  let sum = 0;

  // Prefer exact subset greedy: largest that still fits.
  while (sum < need) {
    const nextIndex = remaining.findIndex((size) => size <= need - sum);
    if (nextIndex < 0) return null;
    const [size] = remaining.splice(nextIndex, 1);
    if (size == null) return null;
    taken.push(size);
    sum += size;
  }
  if (sum !== need) return null;

  // Mutate caller's pool to match remaining.
  pool.length = 0;
  pool.push(...remaining);
  return taken;
}

/** Assign explicit crate sizes to each cargo line from a mission breakdown. */
export function assignBoxSizesFromBreakdown(
  cargoLines: Array<{ commoditySlug: string; scu: number }>,
  breakdown: ScuBoxSplits,
): Array<{ commoditySlug: string; scu: number; boxSizes: CargoBoxScu[] }> {
  const pool = expandBreakdownToBoxSizes(breakdown);
  const out: Array<{
    commoditySlug: string;
    scu: number;
    boxSizes: CargoBoxScu[];
  }> = [];

  for (const line of cargoLines) {
    const taken = takeBoxesForScu(pool, line.scu);
    out.push({
      commoditySlug: line.commoditySlug,
      scu: line.scu,
      boxSizes: taken ?? [],
    });
  }
  return out;
}

/**
 * Partition mission crate sizes across delivery SCU chunks (route order).
 * Largest-first into the first chunk that still has room. Null if exact
 * fill is impossible (caller should fall back to greedy per chunk).
 */
export function partitionBoxSizesAcrossScuAmounts(
  boxSizes: CargoBoxScu[],
  amounts: number[],
): CargoBoxScu[][] | null {
  if (boxSizes.length === 0 || amounts.length === 0) return null;
  const ordered = [...boxSizes].sort((a, b) => b - a);
  const alloc = amounts.map((scu) => ({
    remaining: Math.max(0, Math.floor(scu)),
    sizes: [] as CargoBoxScu[],
  }));
  for (const box of ordered) {
    const hit = alloc.find((entry) => entry.remaining >= box);
    if (!hit) return null;
    hit.sizes.push(box);
    hit.remaining -= box;
  }
  if (alloc.some((entry) => entry.remaining !== 0)) return null;
  return alloc.map((entry) => entry.sizes);
}
