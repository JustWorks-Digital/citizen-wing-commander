import { describe, expect, it } from "vitest";
import { buildRouteStopTimeline } from "@/lib/missions/routeStopTimeline";
import type { HaulingChecklistRow } from "@/lib/missions/sessionChecklist";

function stop(
  id: string,
  locationSlug: string,
  isCompleted: boolean,
): HaulingChecklistRow {
  return {
    id,
    locationSlug,
    locationName: locationSlug,
    routeAction: "delivery",
    isCompleted,
    cargo: [],
    distanceToNext: null,
  } as HaulingChecklistRow;
}

describe("buildRouteStopTimeline current vs next", () => {
  it("marks the working stop Current and the following stop Next", () => {
    // Session-style: Everus done, Magnolia current, Farnesway next.
    const timeline = buildRouteStopTimeline({
      rows: [
        stop("s1", "everus-harbor", true),
        stop("s2", "magnolia", false),
        stop("s3", "hdpc-farnesway", false),
        stop("s4", "lorville", false),
      ],
      startLocationSlug: "everus-harbor",
    });
    const byId = Object.fromEntries(
      timeline.nodes.map((node) => [node.id, node]),
    );
    expect(byId.s1?.isCurrent).toBe(false);
    expect(byId.s1?.isNext).toBe(false);
    expect(byId.s2?.isCurrent).toBe(true);
    expect(byId.s2?.isNext).toBe(false);
    expect(byId.s3?.isCurrent).toBe(false);
    expect(byId.s3?.isNext).toBe(true);
    expect(byId.s4?.isNext).toBe(false);
  });

  it("treats pending start as Current and first cargo stop as Next", () => {
    const timeline = buildRouteStopTimeline({
      rows: [
        stop("s1", "magnolia", false),
        stop("s2", "lorville", false),
      ],
      startLocationSlug: "everus-harbor",
      isStartCompleted: false,
    });
    const start = timeline.nodes.find((node) => node.kind === "start");
    const first = timeline.nodes.find((node) => node.id === "s1");
    expect(start?.isCurrent).toBe(true);
    expect(start?.isNext).toBe(false);
    expect(first?.isCurrent).toBe(false);
    expect(first?.isNext).toBe(true);
  });
});
