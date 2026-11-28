import { getLocationBySlug } from "@/lib/fixtures";
import { isQuantumTravelRow, type DistanceToNext, type HaulingChecklistRow, type RouteAction } from "@/lib/missions/sessionChecklist";
import { quantumStopDistance } from "@/lib/missions/quantumTravel";
import {
  distanceBetweenLocationSlugs,
  sumDistanceToNext,
} from "@/lib/starmap/distance";

export type RouteTimelineNodeKind = "start" | "stop";

export type RouteTimelineNode = {
  id: string;
  kind: RouteTimelineNodeKind;
  locationSlug: string;
  locationName: string;
  routeAction: RouteAction | null;
  /** 1-based stop number; null for start. */
  stopNumber: number | null;
  isCompleted: boolean;
  /** Active stop (first incomplete — where the player is working). */
  isCurrent: boolean;
  /** Stop after current (upcoming hop destination). */
  isNext: boolean;
  /** Distance from this node to the next node (null on final cargo; quantum keeps hop). */
  distanceToNext: DistanceToNext | null;
};

export type RouteStopTimeline = {
  nodes: RouteTimelineNode[];
  /** Distance along completed → next legs (from completed nodes). */
  traveled: DistanceToNext | null;
  /** Distance still ahead (from incomplete nodes that have a next). */
  remaining: DistanceToNext | null;
  /** Full route distance (all legs with a known length). */
  total: DistanceToNext | null;
  completedStopCount: number;
  totalStopCount: number;
};

function locationName(slug: string): string {
  return getLocationBySlug(slug)?.name ?? slug;
}

function resolveLegDistance(
  fromSlug: string,
  toSlug: string,
  fallback: DistanceToNext | null | undefined,
): DistanceToNext | null {
  return distanceBetweenLocationSlugs(fromSlug, toSlug) ?? fallback ?? null;
}

function sameSlug(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Build a vertical route timeline for the session stops modal.
 * Start is included only when it differs from the first stop (avoids duplicates).
 */
export function buildRouteStopTimeline(input: {
  rows: HaulingChecklistRow[];
  startLocationSlug?: string | null;
  /**
   * Synthetic start → first-stop quantum origin marked done (UI-only until a
   * cargo stop is completed). Counts start distance as traveled.
   */
  isStartCompleted?: boolean;
}): RouteStopTimeline {
  const rows = input.rows;
  const startSlug = input.startLocationSlug?.trim() || null;
  const firstSlug = rows[0]?.locationSlug ?? null;
  const includeStart = Boolean(
    startSlug && (!firstSlug || !sameSlug(startSlug, firstSlug)),
  );
  const lastCompletedIndex = (() => {
    let last = -1;
    for (let i = 0; i < rows.length; i += 1) {
      if (rows[i]?.isCompleted) last = i;
    }
    return last;
  })();
  const anyStopCompleted = lastCompletedIndex >= 0;
  const startLegCompleted = Boolean(
    input.isStartCompleted || anyStopCompleted,
  );
  const currentStopIndex = rows.findIndex((row) => !row.isCompleted);
  const nextStopIndex =
    currentStopIndex >= 0
      ? rows.findIndex(
          (row, index) => index > currentStopIndex && !row.isCompleted,
        )
      : -1;
  /** Start node is the working point until its leg is done. */
  const routeHasPendingStart = includeStart && !startLegCompleted;

  const nodes: RouteTimelineNode[] = [];

  if (includeStart && startSlug) {
    const first = rows[0];
    nodes.push({
      id: "route-start",
      kind: "start",
      locationSlug: startSlug,
      locationName: locationName(startSlug),
      routeAction: null,
      stopNumber: null,
      isCompleted: startLegCompleted,
      isCurrent: routeHasPendingStart,
      // While still at start, the first cargo stop is "Next".
      isNext: false,
      distanceToNext: first
        ? resolveLegDistance(startSlug, first.locationSlug, null)
        : null,
    });
  }

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i]!;
    const next = rows[i + 1];
    const isCurrent = !routeHasPendingStart && i === currentStopIndex;
    const isNext = routeHasPendingStart
      ? i === currentStopIndex
      : i === nextStopIndex;
    nodes.push({
      id: row.id,
      kind: "stop",
      locationSlug: row.locationSlug,
      locationName: locationName(row.locationSlug),
      routeAction: row.routeAction,
      stopNumber: i + 1,
      isCompleted: row.isCompleted,
      isCurrent,
      isNext,
      distanceToNext: isQuantumTravelRow(row)
        ? quantumStopDistance(row, next)
        : next
          ? resolveLegDistance(
              row.locationSlug,
              next.locationSlug,
              row.distanceToNext,
            )
          : null,
    });
  }

  const traveledParts: Array<DistanceToNext | null> = [];
  const remainingParts: Array<DistanceToNext | null> = [];
  const totalParts: Array<DistanceToNext | null> = [];

  for (const node of nodes) {
    if (!node.distanceToNext) continue;
    totalParts.push(node.distanceToNext);
    if (node.kind === "start") {
      if (startLegCompleted) traveledParts.push(node.distanceToNext);
      else remainingParts.push(node.distanceToNext);
      continue;
    }
    const stopIndex = rows.findIndex((row) => row.id === node.id);
    if (stopIndex < 0) continue;
    if (rows[stopIndex]?.isCompleted) {
      traveledParts.push(node.distanceToNext);
    } else {
      remainingParts.push(node.distanceToNext);
    }
  }

  const total = sumDistanceToNext(totalParts);
  const traveled = sumDistanceToNext(traveledParts);
  return {
    nodes,
    // Before any leg is done, show 0 in the total’s unit (not "—").
    traveled:
      traveled ?? (total ? { value: 0, unit: total.unit } : null),
    remaining: sumDistanceToNext(remainingParts),
    total,
    completedStopCount: rows.filter((row) => row.isCompleted).length,
    totalStopCount: rows.length,
  };
}
