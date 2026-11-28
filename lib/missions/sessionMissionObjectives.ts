import { getCommodityBySlug, getLocationBySlug } from "@/lib/fixtures";
import {
  auecFromRewards,
  formatAuecAmount,
  formatRewardsLabel,
  type ScuSplit,
} from "@/lib/missions/catalogMission";
import type { HaulingIntakeCargoLine } from "@/lib/missions/haulingIntake";
import type { CargoDelivery, HaulingChecklistRow } from "@/lib/missions/sessionChecklist";

import type { SessionMission } from "@/lib/missions/sessionMissions";
import {
  resolveCommoditySlug,
  resolveLocationSlug,
} from "@/lib/sessions/resolveRefs";

export type MissionObjectiveLine = {
  /** Station / pad name (parent bullet). */
  locationLabel: string;
  /** Cargo lines under the station (e.g. "4 SCU Quartz"). */
  cargoItems: string[];
};

function locationLabel(nameOrSlug: string): string {
  const bySlug = getLocationBySlug(nameOrSlug);
  if (bySlug) return bySlug.name;
  return nameOrSlug;
}

function cargoItemLabels(
  lines: Array<{ commodity: string; scu: number }>,
): string[] {
  return lines
    .filter((line) => line.scu > 0)
    .map((line) => `${line.scu} SCU ${line.commodity}`);
}

function mergeCargoItems(
  lines: Array<{ commodity: string; scu: number }>,
): string[] {
  const byCommodity = new Map<string, number>();
  for (const line of lines) {
    if (line.scu <= 0) continue;
    byCommodity.set(
      line.commodity,
      (byCommodity.get(line.commodity) ?? 0) + line.scu,
    );
  }
  return [...byCommodity.entries()].map(
    ([commodity, scu]) => `${scu} SCU ${commodity}`,
  );
}

export function missionTotalScu(mission: SessionMission): number {
  return mission.cargo.reduce((sum, line) => sum + Math.max(0, line.scu), 0);
}

/** Numeric aUEC from rewards / rewardAuec / rewardDisplay (0 when unknown). */
export function missionAuecAmount(mission: SessionMission): number {
  const fromRewards = auecFromRewards(mission.rewards);
  if (fromRewards > 0) return fromRewards;
  if (mission.rewardAuec > 0) return mission.rewardAuec;
  const fromDisplay = mission.rewardDisplay?.match(/([\d,]+)\s*aUEC/i);
  if (fromDisplay?.[1]) {
    const parsed = Number(fromDisplay[1].replace(/,/g, ""));
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

export function missionRewardLabel(mission: SessionMission): string {
  if (mission.rewards?.length) {
    const label = formatRewardsLabel(mission.rewards);
    if (label !== "—") return label;
  }
  if (mission.rewardDisplay?.trim()) return mission.rewardDisplay.trim();
  if (mission.rewardAuec > 0) {
    return formatAuecAmount(mission.rewardAuec);
  }
  return "—";
}

/**
 * Session payout progress: earned from completed contracts vs projected
 * total across visible (non-hidden) contracts.
 */
export function sessionMissionsAuecProgress(missions: SessionMission[]): {
  auecEarned: number;
  auecProjected: number;
} {
  let auecEarned = 0;
  let auecProjected = 0;
  for (const mission of missions) {
    if (mission.isHidden) continue;
    const amount = missionAuecAmount(mission);
    auecProjected += amount;
    if (mission.isCompleted) auecEarned += amount;
  }
  return { auecEarned, auecProjected };
}

function locationMatchesRow(
  locationNameOrSlug: string,
  rowLocationSlug: string,
): boolean {
  const resolved = resolveLocationSlug(locationNameOrSlug);
  if (resolved && resolved === rowLocationSlug) return true;
  return (
    locationNameOrSlug.trim().toLowerCase() === rowLocationSlug.toLowerCase()
  );
}

function missionCommoditySlugs(mission: SessionMission): Set<string> {
  const slugs = new Set<string>();
  for (const line of mission.cargo) {
    const slug =
      resolveCommoditySlug(line.commodity) ??
      line.commodity.trim().toLowerCase();
    if (slug) slugs.add(slug);
  }
  for (const split of mission.scuSplits ?? []) {
    const slug =
      split.commoditySlug ||
      resolveCommoditySlug(split.commodityName) ||
      split.commodityName.trim().toLowerCase();
    if (slug) slugs.add(slug);
  }
  return slugs;
}

function commodityDisplayName(
  mission: SessionMission,
  commoditySlug: string,
): string {
  const fromFixture = getCommodityBySlug(commoditySlug)?.name;
  if (fromFixture) return fromFixture;
  for (const line of mission.cargo) {
    const slug =
      resolveCommoditySlug(line.commodity) ??
      line.commodity.trim().toLowerCase();
    if (slug === commoditySlug) {
      const raw = line.commodity.trim();
      if (raw && raw !== slug && !/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(raw)) {
        return raw;
      }
    }
  }
  for (const split of mission.scuSplits ?? []) {
    const slug =
      split.commoditySlug ||
      resolveCommoditySlug(split.commodityName) ||
      split.commodityName.trim().toLowerCase();
    if (slug === commoditySlug) {
      const raw = split.commodityName.trim();
      if (raw && raw !== slug && !/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(raw)) {
        return raw;
      }
    }
  }
  return commoditySlug
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function rowCargoForRole(
  row: HaulingChecklistRow,
  role: "pickup" | "delivery",
): CargoDelivery[] {
  if (row.routeAction === role) return row.cargoDeliveries;
  if (row.routeAction === "pickup_delivery") {
    return row.cargoDeliveries.filter(
      (cargo) => cargo.role === role || cargo.role == null,
    );
  }
  return [];
}

function cargoBelongsToMission(
  mission: SessionMission,
  cargo: CargoDelivery,
): boolean {
  if (cargo.missionId === mission.id) return true;
  if (cargo.missionId) return false;
  return missionCommoditySlugs(mission).has(cargo.commoditySlug);
}

function defaultFromLocation(mission: SessionMission): string {
  return mission.from[0] ?? "";
}

/**
 * Prefer stored `scuSplits`; otherwise rebuild from route cargo lines
 * (per-stop SCU already on the checklist).
 */
export function resolveMissionDeliverySplits(
  mission: SessionMission,
  rows?: HaulingChecklistRow[] | null,
): ScuSplit[] | null {
  if (mission.scuSplits && mission.scuSplits.length > 0) {
    return mission.scuSplits;
  }
  if (!rows?.length) return null;

  const fromDefault = defaultFromLocation(mission);
  const derived: ScuSplit[] = [];

  for (const row of rows) {
    const deliversHere =
      mission.to.length === 0 ||
      mission.to.some((loc) => locationMatchesRow(loc, row.locationSlug));
    if (!deliversHere) continue;

    const deliveries = rowCargoForRole(row, "delivery");
    for (const cargo of deliveries) {
      if (!cargoBelongsToMission(mission, cargo)) continue;
      if (cargo.scu <= 0) continue;
      const commodityName = commodityDisplayName(mission, cargo.commoditySlug);
      derived.push({
        kind: "deliver",
        fromLocationSlug:
          resolveLocationSlug(fromDefault) ?? fromDefault.trim().toLowerCase(),
        toLocationSlug: row.locationSlug,
        commoditySlug: cargo.commoditySlug,
        commodityName,
        scu: cargo.scu,
      });
    }
  }

  return derived.length > 0 ? derived : null;
}

function objectivesFromDeliverySplits(
  splits: ScuSplit[],
  field: "fromLocationSlug" | "toLocationSlug",
): MissionObjectiveLine[] | null {
  if (splits.length === 0) return null;
  const byLocation = new Map<
    string,
    Array<{ commodity: string; scu: number }>
  >();
  for (const split of splits) {
    const key = split[field]?.trim();
    if (!key || split.scu <= 0) continue;
    const bucket = byLocation.get(key) ?? [];
    bucket.push({ commodity: split.commodityName, scu: split.scu });
    byLocation.set(key, bucket);
  }
  if (byLocation.size === 0) return null;
  return [...byLocation.entries()].map(([location, lines]) => ({
    locationLabel: locationLabel(location),
    cargoItems: mergeCargoItems(lines),
  }));
}

function collectFromPickupRows(
  mission: SessionMission,
  rows: HaulingChecklistRow[],
): MissionObjectiveLine[] | null {
  const byLocation = new Map<
    string,
    Array<{ commodity: string; scu: number }>
  >();

  for (const row of rows) {
    const pickups = rowCargoForRole(row, "pickup");
    for (const cargo of pickups) {
      if (!cargoBelongsToMission(mission, cargo)) continue;
      if (cargo.scu <= 0) continue;
      if (
        mission.from.length > 0 &&
        !mission.from.some((loc) => locationMatchesRow(loc, row.locationSlug))
      ) {
        continue;
      }
      const name =
        getLocationBySlug(row.locationSlug)?.name ?? row.locationSlug;
      const bucket = byLocation.get(name) ?? [];
      bucket.push({
        commodity: commodityDisplayName(mission, cargo.commoditySlug),
        scu: cargo.scu,
      });
      byLocation.set(name, bucket);
    }
  }

  if (byLocation.size === 0) return null;
  return [...byLocation.entries()].map(([location, lines]) => ({
    locationLabel: location,
    cargoItems: mergeCargoItems(lines),
  }));
}

function fallbackCargoItems(mission: SessionMission): string[] {
  return cargoItemLabels(
    mission.cargo.map((line) => ({
      commodity: line.commodity,
      scu: line.scu,
    })),
  );
}

/** Collect: station → sub-bullets for each cargo type. */
export function missionCollectObjectives(
  mission: SessionMission,
  rows?: HaulingChecklistRow[] | null,
): MissionObjectiveLine[] {
  const splits = resolveMissionDeliverySplits(mission, rows);
  if (splits) {
    const fromSplits = objectivesFromDeliverySplits(splits, "fromLocationSlug");
    if (fromSplits) return fromSplits;
  }

  if (rows?.length) {
    const fromRows = collectFromPickupRows(mission, rows);
    if (fromRows) return fromRows;
  }

  const pickupSplits = mission.pickupSplits;
  if (pickupSplits && Object.keys(pickupSplits).length > 0) {
    return Object.entries(pickupSplits).map(([location, lines]) => ({
      locationLabel: locationLabel(location),
      cargoItems: cargoItemLabels(lines),
    }));
  }
  const cargoItems = fallbackCargoItems(mission);
  return mission.from.map((location) => ({
    locationLabel: locationLabel(location),
    cargoItems,
  }));
}

/** Deliver: station → sub-bullets for each cargo type + amount. */
export function missionDeliverObjectives(
  mission: SessionMission,
  rows?: HaulingChecklistRow[] | null,
): MissionObjectiveLine[] {
  const splits = resolveMissionDeliverySplits(mission, rows);
  if (splits) {
    const toSplits = objectivesFromDeliverySplits(splits, "toLocationSlug");
    if (toSplits) return toSplits;
  }

  const cargoItems = fallbackCargoItems(mission);
  return mission.to.map((location) => ({
    locationLabel: locationLabel(location),
    cargoItems,
  }));
}

/**
 * True when every checklist stop for this mission at `locationLabel`
 * (pickup or delivery) is completed — or the whole contract is done.
 */
export function isMissionLocationCompleted(
  mission: SessionMission,
  rows: HaulingChecklistRow[],
  locationNameOrSlug: string,
  role: "pickup" | "delivery",
): boolean {
  if (mission.isCompleted) return true;

  const matching = rows.filter((row) => {
    if (!locationMatchesRow(locationNameOrSlug, row.locationSlug)) {
      const name =
        getLocationBySlug(row.locationSlug)?.name ?? row.locationSlug;
      if (
        name.trim().toLowerCase() !==
        locationNameOrSlug.trim().toLowerCase()
      ) {
        return false;
      }
    }
    const cargos = rowCargoForRole(row, role);
    if (cargos.some((cargo) => cargoBelongsToMission(mission, cargo))) {
      return true;
    }
    // Fallback when cargo isn’t mission-tagged: honor from/to / splits.
    if (role === "pickup") {
      if (
        mission.from.some((loc) =>
          locationMatchesRow(loc, row.locationSlug),
        )
      ) {
        return row.routeAction === "pickup" || row.routeAction === "pickup_delivery";
      }
      return Boolean(
        mission.scuSplits?.some((split) =>
          locationMatchesRow(split.fromLocationSlug, row.locationSlug),
        ) &&
          (row.routeAction === "pickup" || row.routeAction === "pickup_delivery"),
      );
    }
    if (
      mission.to.some((loc) => locationMatchesRow(loc, row.locationSlug))
    ) {
      return row.routeAction === "delivery" || row.routeAction === "pickup_delivery";
    }
    return Boolean(
      mission.scuSplits?.some((split) =>
        locationMatchesRow(split.toLocationSlug, row.locationSlug),
      ) &&
        (row.routeAction === "delivery" || row.routeAction === "pickup_delivery"),
    );
  });

  return matching.length > 0 && matching.every((row) => row.isCompleted);
}
