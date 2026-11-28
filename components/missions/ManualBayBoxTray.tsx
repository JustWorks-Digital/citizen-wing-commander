"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CommodityIcon } from "@/components/missions/CommodityIcon";
import { CargoBoxSizeIcon } from "@/components/ships/CargoBoxSizeIcon";
import {
  ImageLightbox,
  type ImageLightboxItem,
} from "@/components/ui/ImageLightbox";
import { SourceIcon } from "@/components/ui/SourceIcon";
import { resolveCommodityColorHex } from "@/lib/fixtures/commodityColors";
import { screenshotUrlFromLogicalPath } from "@/lib/missions/catalogScreenshotUrl";
import { missionTotalScu } from "@/lib/missions/sessionMissionObjectives";
import type { SessionMission } from "@/lib/missions/sessionMissions";
import { SCU_TITLE } from "@/lib/ui/abbrevTitles";
import {
  cargoBoxOrientations,
  type CargoBoxScu,
} from "@/lib/ships/cargoBoxSizes";
import type { PlacedCargoBox } from "@/lib/ships/cargoGridPlacement";
import {
  bulkFillSpecFromCommodity,
  commodityGroupsFromMission,
  missionFillSpecFromGroup,
  missionPlacedScu,
  missionRemainingScu,
  shortMissionDisplayId,
  type ManualBayInventoryMissionGroup,
} from "@/lib/ships/manualBayInventory";
import type {
  ManualBayAddBoxSpec,
  ManualBayBulkFillSpec,
  ManualBayMissionFillSpec,
} from "@/lib/ships/manualBayMove";

export type ManualBayBoxTrayProps = {
  groups: ManualBayInventoryMissionGroup[];
  /** Session contracts — screenshots + box-edit lookup. */
  missions?: SessionMission[];
  sessionId?: string | null;
  /** Open crate-mix / box-types modal for this contract. */
  onEditMissionBoxes?: (missionId: string) => void;
  onClearBay?: () => void;
  /** Pull one cargo type off the bay back into Cargo (Reset Fill). */
  onResetCommodity?: (
    missionId: string | null,
    commoditySlug: string,
  ) => void;
  /** Pull every cargo type for one mission off the bay into Cargo. */
  onResetMission?: (missionId: string | null) => void;
  /** Line currently pointer-dragged (source chip dims; ghost follows cursor). */
  draggingLineKey?: string | null;
  /** Orientation index for the dragging crate (R cycles). */
  orientationIndex?: number;
  /**
   * Pointer drag past threshold starts drag-and-drop.
   * `onTrayDragMove` / `onTrayDragEnd` follow until pointer up.
   */
  onTrayDragStart?: (spec: ManualBayAddBoxSpec, lineKey: string) => void;
  onTrayDragMove?: (clientX: number, clientY: number) => void;
  onTrayDragEnd?: (clientX: number, clientY: number) => void;
  /** Bulk: drag full remaining cargo type onto a bay section. */
  onTrayBulkDragStart?: (
    fill: ManualBayBulkFillSpec,
    lineKey: string,
  ) => void;
  /** Mission parent: drag all remaining cargo types as one block. */
  onTrayMissionDragStart?: (
    fill: ManualBayMissionFillSpec,
    lineKey: string,
  ) => void;
  /** Cancel an in-progress drag (e.g. Esc). */
  onTrayDragCancel?: () => void;
  className?: string;
};

/** Base pixels per 1 SCU cell (bay top-down aspect). */
const TRAY_CELL_PX = 10;
/** Short side must fit icon + size + count without clipping. */
const TRAY_MIN_SHORT_SIDE_PX = 32;
/** Pointer travel before a press becomes drag-and-drop. */
const TRAY_DRAG_THRESHOLD_PX = 10;

function screenshotUrlForSession(
  logicalPath: string,
  sessionId: string,
): string | null {
  const parts = logicalPath.trim().split("/").filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length === 1) {
    return screenshotUrlFromLogicalPath(`${sessionId}/${parts[0]}`);
  }
  return screenshotUrlFromLogicalPath(logicalPath);
}

function missionSourceGalleryItems(
  mission: SessionMission,
  sessionId: string,
): ImageLightboxItem[] {
  const caption = `${mission.title}\n${missionTotalScu(mission)} SCU`;
  const items: ImageLightboxItem[] = [];
  for (const logicalPath of mission.screenshots ?? []) {
    if (!logicalPath.trim()) continue;
    const url = screenshotUrlForSession(logicalPath, sessionId);
    if (!url) continue;
    const filename =
      logicalPath.split("/").filter(Boolean).at(-1) ?? logicalPath;
    items.push({
      src: url,
      alt: filename,
      title: filename,
      caption,
    });
  }
  return items;
}

/** Fixed 8 SCU glyph — chrome control, not per-mission mix. */
const TRAY_BOX_TYPES_ICON_SIZE: CargoBoxScu = 8;

function TrayEllipsisIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className="size-2.5"
      fill="currentColor"
    >
      <circle cx="5" cy="12" r="1.75" />
      <circle cx="12" cy="12" r="1.75" />
      <circle cx="19" cy="12" r="1.75" />
    </svg>
  );
}

/**
 * ⋯ menu on a Manual Cargo contract: Source + Box breakdown.
 */
function TrayMissionActionsMenu({
  mission,
  sessionId,
  onEditMissionBoxes,
}: {
  mission: SessionMission;
  sessionId: string | null;
  onEditMissionBoxes?: (missionId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(
    null,
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const galleryItems = useMemo(
    () =>
      sessionId ? missionSourceGalleryItems(mission, sessionId) : [],
    [mission, sessionId],
  );
  const canOpenSource = galleryItems.length > 0;
  const showBoxBreakdown = Boolean(onEditMissionBoxes);
  const showSource = Boolean(sessionId);
  const showMenu = showSource || showBoxBreakdown;

  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }
    const button = rootRef.current?.querySelector("button");
    if (!button) return;
    const place = () => {
      const rect = button.getBoundingClientRect();
      setMenuPos({
        top: rect.bottom + 2,
        right: window.innerWidth - rect.right,
      });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!showMenu) return null;

  const itemClass = [
    "flex w-full items-center gap-2 px-2.5 py-1.5 text-left font-mono text-[0.55rem] uppercase tracking-[0.1em]",
    "transition-colors hover:bg-rsi-bg-deep/70",
    "focus-visible:outline-none focus-visible:bg-rsi-bg-deep/70",
  ].join(" ");
  /** Fixed icon column so Source / Box breakdown labels share one left edge. */
  const itemIconClass =
    "inline-flex size-3.5 shrink-0 items-center justify-center text-current";

  const menu =
    open && menuPos && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            style={{ top: menuPos.top, right: menuPos.right }}
            className="fixed z-[120] min-w-[9.5rem] overflow-hidden rounded-rsi border border-rsi-border bg-rsi-surface shadow-rsi-panel"
          >
            {showSource ? (
              <button
                type="button"
                role="menuitem"
                disabled={!canOpenSource}
                title={
                  canOpenSource
                    ? galleryItems.length > 1
                      ? `View ${galleryItems.length} source screenshots`
                      : "View source screenshot"
                    : "No source screenshot on file"
                }
                className={[
                  itemClass,
                  canOpenSource
                    ? "text-rsi-text-secondary"
                    : "cursor-not-allowed text-rsi-text-muted opacity-50",
                ].join(" ")}
                onClick={() => {
                  if (!canOpenSource) return;
                  setOpen(false);
                  setGalleryIndex(0);
                  setGalleryOpen(true);
                }}
              >
                <span className={itemIconClass}>
                  <SourceIcon className="size-3" />
                </span>
                Source
              </button>
            ) : null}
            {showBoxBreakdown ? (
              <button
                type="button"
                role="menuitem"
                className={[itemClass, "text-rsi-text-secondary"].join(" ")}
                onClick={() => {
                  setOpen(false);
                  onEditMissionBoxes?.(mission.id);
                }}
              >
                <span className={itemIconClass}>
                  <CargoBoxSizeIcon
                    size={TRAY_BOX_TYPES_ICON_SIZE}
                    color="currentColor"
                    className="h-3 w-auto max-w-full"
                    title="Box breakdown"
                  />
                </span>
                Box breakdown
              </button>
            ) : null}
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <div ref={rootRef} className="relative shrink-0">
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={menuId}
          aria-label={`More actions for ${mission.title}`}
          title="Contract actions"
          onClick={(event) => {
            event.stopPropagation();
            setOpen((value) => !value);
          }}
          className={[
            "inline-flex size-5 shrink-0 items-center justify-center rounded-[2px]",
            "text-rsi-text-muted transition-colors hover:bg-rsi-accent-muted/30 hover:text-rsi-text-secondary",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rsi-ring)]",
            open ? "bg-rsi-accent-muted/30 text-rsi-accent" : "",
          ].join(" ")}
        >
          <TrayEllipsisIcon />
        </button>
      </div>
      {menu}
      {galleryOpen && galleryItems.length > 0 ? (
        <ImageLightbox
          src={galleryItems[galleryIndex]?.src ?? galleryItems[0]!.src}
          alt={galleryItems[galleryIndex]?.alt}
          title={galleryItems[galleryIndex]?.title}
          caption={galleryItems[galleryIndex]?.caption}
          items={galleryItems}
          index={galleryIndex}
          onIndexChange={setGalleryIndex}
          onClose={() => setGalleryOpen(false)}
        />
      ) : null}
    </>
  );
}

export function trayFootprintStyle(
  size: CargoBoxScu,
  orientationIndex = 0,
): {
  width: number;
  height: number;
  dx: number;
  dy: number;
} {
  const orientations = cargoBoxOrientations(size);
  const footprint =
    orientations[
      ((orientationIndex % orientations.length) + orientations.length) %
        orientations.length
    ] ?? orientations[0]!;
  const shortSide = Math.min(footprint.dx, footprint.dy);
  const cellPx = Math.max(
    TRAY_CELL_PX,
    Math.ceil(TRAY_MIN_SHORT_SIDE_PX / shortSide),
  );
  return {
    width: footprint.dx * cellPx,
    height: footprint.dy * cellPx,
    dx: footprint.dx,
    dy: footprint.dy,
  };
}


function specFromLine(line: {
  missionId: string | null;
  commoditySlug: string;
  commodityName: string;
  size: number;
  color: string | null;
  color2: string | null;
}): ManualBayAddBoxSpec {
  return {
    size: line.size as ManualBayAddBoxSpec["size"],
    commoditySlug: line.commoditySlug,
    commodityName: line.commodityName,
    color: line.color,
    color2: line.color2,
    missionId: line.missionId,
    action: "pickup",
  };
}

type PendingPointer =
  | {
      kind: "single";
      pointerId: number;
      startX: number;
      startY: number;
      lineKey: string;
      spec: ManualBayAddBoxSpec;
      dragging: boolean;
    }
  | {
      kind: "bulk";
      pointerId: number;
      startX: number;
      startY: number;
      lineKey: string;
      fill: ManualBayBulkFillSpec;
      dragging: boolean;
    }
  | {
      kind: "mission";
      pointerId: number;
      startX: number;
      startY: number;
      lineKey: string;
      fill: ManualBayMissionFillSpec;
      dragging: boolean;
    };

function missionLineKey(missionId: string | null): string {
  return `${missionId ?? "_"}:mission`;
}

export type ManualBayTrayDragGhostProps = {
  spec: ManualBayAddBoxSpec;
  orientationIndex?: number;
  clientX: number;
  clientY: number;
};

/**
 * Floating crate under the pointer while tray drag-and-drop is active.
 */
export function ManualBayTrayDragGhost({
  spec,
  orientationIndex = 0,
  clientX,
  clientY,
}: ManualBayTrayDragGhostProps) {
  const footprint = trayFootprintStyle(spec.size, orientationIndex);
  return (
    <div
      role="presentation"
      aria-hidden
      className="pointer-events-none fixed z-[200] box-border flex -translate-x-1/2 -translate-y-[110%] flex-col items-center justify-center gap-0.5 rounded-[2px] border-2 border-rsi-accent bg-rsi-accent-muted/90 px-0.5 py-0.5 font-mono text-[0.5rem] leading-none text-rsi-accent shadow-rsi-panel tabular-nums"
      style={{
        left: clientX,
        top: clientY,
        width: footprint.width,
        height: footprint.height,
      }}
    >
      <span className="flex max-w-full items-center justify-center gap-0.5">
        <CommodityIcon
          commoditySlug={spec.commoditySlug}
          label={spec.commodityName}
          color={spec.color}
          color2={spec.color2}
          size="sm"
          showTooltip={false}
        />
        <span className="shrink-0">{spec.size}</span>
      </span>
      <span className="shrink-0 uppercase tracking-[0.08em] text-rsi-text">
        Drop
      </span>
    </div>
  );
}

export type ManualBayTrayBulkDragGhostProps = {
  fill: ManualBayBulkFillSpec;
  remainingScu: number;
  clientX: number;
  clientY: number;
};

/** Ghost while dragging a full cargo type onto a bay section. */
export function ManualBayTrayBulkDragGhost({
  fill,
  remainingScu,
  clientX,
  clientY,
}: ManualBayTrayBulkDragGhostProps) {
  const hex =
    resolveCommodityColorHex(fill.color, fill.color2, fill.commoditySlug) ??
    "var(--rsi-accent)";
  return (
    <div
      role="presentation"
      aria-hidden
      className="pointer-events-none fixed z-[200] box-border flex min-w-[5.5rem] -translate-x-1/2 -translate-y-[110%] flex-col items-center justify-center gap-0.5 rounded-[2px] border-2 border-rsi-accent px-1.5 py-1 font-mono text-[0.5rem] leading-none text-rsi-bg-deep shadow-rsi-panel tabular-nums"
      style={{
        left: clientX,
        top: clientY,
        backgroundColor: hex,
        opacity: 0.95,
      }}
    >
      <span className="flex max-w-full items-center justify-center gap-0.5">
        <CommodityIcon
          commoditySlug={fill.commoditySlug}
          label={fill.commodityName}
          color={fill.color}
          color2={fill.color2}
          size="xs"
          showTooltip={false}
        />
        <span className="max-w-[6rem] truncate font-semibold">
          {fill.commodityName}
        </span>
      </span>
      <span className="uppercase tracking-[0.08em]">
        Fill · {remainingScu}
        <span className="normal-case tracking-normal" title={SCU_TITLE}>
          scu
        </span>
      </span>
    </div>
  );
}

export type ManualBayTrayMissionDragGhostProps = {
  fill: ManualBayMissionFillSpec;
  remainingScu: number;
  clientX: number;
  clientY: number;
};

/** Ghost while dragging a whole mission onto a bay section. */
export function ManualBayTrayMissionDragGhost({
  fill,
  remainingScu,
  clientX,
  clientY,
}: ManualBayTrayMissionDragGhostProps) {
  return (
    <div
      role="presentation"
      aria-hidden
      className="pointer-events-none fixed z-[200] box-border flex min-w-[6.5rem] max-w-[10rem] -translate-x-1/2 -translate-y-[110%] flex-col items-center justify-center gap-0.5 rounded-[2px] border-2 border-rsi-accent bg-rsi-accent-muted/90 px-1.5 py-1 font-mono text-[0.5rem] leading-none text-rsi-text shadow-rsi-panel tabular-nums"
      style={{
        left: clientX,
        top: clientY,
        opacity: 0.95,
      }}
    >
      <span className="max-w-full truncate font-semibold uppercase tracking-[0.08em]">
        {fill.missionTitle}
      </span>
      <span className="uppercase tracking-[0.08em] text-rsi-text-secondary">
        Mission · {remainingScu}
        <span className="normal-case tracking-normal" title={SCU_TITLE}>
          scu
        </span>
      </span>
    </div>
  );
}

export type ManualBayPlacedBoxDragGhostProps = {
  box: PlacedCargoBox;
  clientX: number;
  clientY: number;
};

/** Pixels per cell for the placed-crate cursor ghost (screen overlay). */
const PLACED_DRAG_GHOST_CELL_PX = 14;

/**
 * Floating placed crate that follows the cursor through gaps / invalid cells.
 * Drop commits only when the pointer is over a legal cargo cell.
 */
export function ManualBayPlacedBoxDragGhost({
  box,
  clientX,
  clientY,
}: ManualBayPlacedBoxDragGhostProps) {
  const hex =
    resolveCommodityColorHex(box.color, box.color2, box.commoditySlug) ??
    "var(--rsi-accent)";
  const width = Math.max(1, box.footprint.dx) * PLACED_DRAG_GHOST_CELL_PX;
  const height = Math.max(1, box.footprint.dy) * PLACED_DRAG_GHOST_CELL_PX;
  return (
    <div
      role="presentation"
      aria-hidden
      className="pointer-events-none fixed z-[200] box-border flex -translate-x-1/2 -translate-y-1/2 items-center justify-center overflow-hidden rounded-[2px] border-2 border-rsi-text/80 px-0.5 font-mono text-[0.55rem] leading-none text-rsi-bg-deep shadow-rsi-panel tabular-nums"
      style={{
        left: clientX,
        top: clientY,
        width,
        height,
        backgroundColor: hex,
        opacity: 0.92,
      }}
    >
      <span className="flex max-w-full items-center justify-center gap-0.5">
        <CommodityIcon
          commoditySlug={box.commoditySlug}
          label={box.commodityName}
          color={box.color}
          color2={box.color2}
          size="sm"
          showTooltip={false}
        />
        <span className="shrink-0 font-semibold">{box.size}</span>
      </span>
    </div>
  );
}

/**
 * Manual Cargo panel: remaining crates by mission × commodity × SCU size.
 * Drag a mission header to pack all remaining types as one block; drag Fill
 * for one cargo type (two chips per row). Size chips + per-type Reset open
 * under the chevron (full width). R rotates single-crate drag; Esc cancels.
 */
export function ManualBayBoxTray({
  groups,
  missions = [],
  sessionId = null,
  onEditMissionBoxes,
  onClearBay,
  onResetCommodity,
  onResetMission,
  draggingLineKey = null,
  orientationIndex = 0,
  onTrayDragStart,
  onTrayDragMove,
  onTrayDragEnd,
  onTrayBulkDragStart,
  onTrayMissionDragStart,
  onTrayDragCancel,
  className,
}: ManualBayBoxTrayProps) {
  const pendingRef = useRef<PendingPointer | null>(null);
  /** Commodity keys with size chips expanded (Fill-only by default). */
  const [expandedSizeKeys, setExpandedSizeKeys] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const toggleSizesExpanded = (commodityKey: string) => {
    setExpandedSizeKeys((prev) => {
      const next = new Set(prev);
      if (next.has(commodityKey)) next.delete(commodityKey);
      else next.add(commodityKey);
      return next;
    });
  };

  const totalRemainingScu = groups.reduce(
    (sum, group) =>
      sum +
      group.lines.reduce(
        (lineSum, line) => lineSum + line.remaining * line.size,
        0,
      ),
    0,
  );
  const totalDemandedScu = groups.reduce(
    (sum, group) =>
      sum +
      group.lines.reduce(
        (lineSum, line) => lineSum + line.demanded * line.size,
        0,
      ),
    0,
  );

  if (groups.length === 0) {
    return null;
  }

  return (
    <div
      className={[
        "flex min-h-0 flex-col rounded-rsi border border-rsi-border/80 bg-rsi-bg-deep/50 px-1.5 py-1.5",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="mb-1 flex min-w-0 items-center gap-1">
        <p
          className="shrink-0 pr-0.5 font-mono text-[0.5rem] uppercase tracking-[0.14em] text-rsi-text"
          title="Drag a mission header to pack all its cargo together (by type). Drag Fill for one cargo type. Expand Sizes for one-crate chips. R rotates. Esc cancels."
        >
          Cargo:
        </p>
        <p className="min-w-0 flex-1 truncate font-mono text-[0.5rem] tabular-nums tracking-wide text-rsi-text-muted">
          {totalRemainingScu}/{totalDemandedScu}
          <span title={SCU_TITLE}>scu</span>
        </p>
        {onClearBay ? (
          <button
            type="button"
            title="Remove all crates from the bay so you can place from Cargo"
            aria-label="Clear bay"
            onClick={onClearBay}
            className="shrink-0 rounded border border-rsi-border/70 px-1 py-px font-mono text-[0.45rem] uppercase tracking-[0.1em] text-rsi-text-muted transition-colors hover:border-rsi-border-strong hover:text-rsi-text-secondary"
          >
            Clear
          </button>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 basis-0 space-y-2 overflow-y-auto [scrollbar-width:thin]">
        {groups.map((group) => {
          const idShort = shortMissionDisplayId(
            group.missionId,
            group.catalogMissionId,
          );
          const commodities = commodityGroupsFromMission(group);
          const missionKey = missionLineKey(group.missionId);
          const missionFill = missionFillSpecFromGroup(group);
          const missionScu = missionRemainingScu(group);
          const missionOnBayScu = missionPlacedScu(group);
          const canMissionFill = Boolean(missionFill) && missionScu > 0;
          const canMissionReset =
            Boolean(onResetMission) && missionOnBayScu > 0;
          const missionDragging = draggingLineKey === missionKey;
          return (
            <div
              key={group.missionId ?? "_"}
              className={[
                "rounded-[2px] border bg-rsi-bg-deep/40 px-1 py-1",
                missionDragging
                  ? "border-dashed border-rsi-accent/60 opacity-50"
                  : "border-rsi-border/60",
              ].join(" ")}
            >
              <div className="mb-0.5 flex min-w-0 items-stretch rounded-[2px]">
              <button
                type="button"
                disabled={!canMissionFill}
                title={
                  canMissionFill
                    ? `Drag onto a bay section to pack all remaining cargo for ${group.missionTitle} (by cargo type)`
                    : group.missionTitle
                }
                aria-label={
                  canMissionFill
                    ? `Fill mission ${group.missionTitle}, ${missionScu}scu`
                    : group.missionTitle
                }
                onPointerDown={(event) => {
                  if (!canMissionFill || !missionFill || event.button !== 0) {
                    return;
                  }
                  event.preventDefault();
                  pendingRef.current = {
                    kind: "mission",
                    pointerId: event.pointerId,
                    startX: event.clientX,
                    startY: event.clientY,
                    lineKey: missionKey,
                    fill: missionFill,
                    dragging: false,
                  };
                  try {
                    event.currentTarget.setPointerCapture(event.pointerId);
                  } catch {
                    // Synthetic / already-captured pointers still drag.
                  }
                }}
                onPointerMove={(event) => {
                  const pending = pendingRef.current;
                  if (
                    !pending ||
                    pending.kind !== "mission" ||
                    pending.pointerId !== event.pointerId
                  ) {
                    return;
                  }
                  const dx = event.clientX - pending.startX;
                  const dy = event.clientY - pending.startY;
                  if (
                    !pending.dragging &&
                    Math.hypot(dx, dy) >= TRAY_DRAG_THRESHOLD_PX
                  ) {
                    pending.dragging = true;
                    onTrayMissionDragStart?.(pending.fill, pending.lineKey);
                  }
                  if (pending.dragging) {
                    onTrayDragMove?.(event.clientX, event.clientY);
                  }
                }}
                onPointerUp={(event) => {
                  const pending = pendingRef.current;
                  if (
                    !pending ||
                    pending.kind !== "mission" ||
                    pending.pointerId !== event.pointerId
                  ) {
                    return;
                  }
                  pendingRef.current = null;
                  try {
                    event.currentTarget.releasePointerCapture(event.pointerId);
                  } catch {
                    // Already released.
                  }
                  if (pending.dragging) {
                    onTrayDragEnd?.(event.clientX, event.clientY);
                  }
                }}
                onPointerCancel={(event) => {
                  const pending = pendingRef.current;
                  if (
                    !pending ||
                    pending.kind !== "mission" ||
                    pending.pointerId !== event.pointerId
                  ) {
                    return;
                  }
                  pendingRef.current = null;
                  if (pending.dragging) {
                    onTrayDragCancel?.();
                  }
                }}
                className={[
                  "flex min-w-0 flex-1 items-center gap-1 rounded-[2px] px-0.5 py-0.5 text-left font-mono text-[0.45rem] uppercase tracking-[0.1em] transition-colors",
                  canMissionFill
                    ? "cursor-grab text-rsi-text-secondary hover:bg-rsi-accent-muted/20 hover:text-rsi-accent active:cursor-grabbing"
                    : "cursor-default text-rsi-text-muted",
                ].join(" ")}
              >
                <span
                  aria-hidden
                  className={[
                    "inline-flex shrink-0 flex-col justify-center gap-0.5",
                    canMissionFill
                      ? "text-rsi-text-muted"
                      : "text-rsi-text-muted/40",
                  ].join(" ")}
                  title={canMissionFill ? "Drag whole contract" : undefined}
                >
                  <span className="flex gap-0.5">
                    <span className="size-[2px] rounded-full bg-current" />
                    <span className="size-[2px] rounded-full bg-current" />
                  </span>
                  <span className="flex gap-0.5">
                    <span className="size-[2px] rounded-full bg-current" />
                    <span className="size-[2px] rounded-full bg-current" />
                  </span>
                  <span className="flex gap-0.5">
                    <span className="size-[2px] rounded-full bg-current" />
                    <span className="size-[2px] rounded-full bg-current" />
                  </span>
                </span>
                <span className="min-w-0 truncate">{group.missionTitle}</span>
                {idShort ? (
                  <span className="shrink-0 normal-case tracking-normal text-rsi-text-muted/80">
                    · {idShort}
                  </span>
                ) : null}
                {canMissionFill ? (
                  <span className="ml-auto shrink-0 tabular-nums text-rsi-accent/80">
                    {missionScu}
                    <span title={SCU_TITLE}>scu</span>
                  </span>
                ) : null}
              </button>
              {(() => {
                const mission =
                  group.missionId == null
                    ? undefined
                    : missions.find((entry) => entry.id === group.missionId);
                if (!mission) return null;
                return (
                  <TrayMissionActionsMenu
                    mission={mission}
                    sessionId={sessionId}
                    onEditMissionBoxes={onEditMissionBoxes}
                  />
                );
              })()}
              {canMissionReset ? (
                <button
                  type="button"
                  title={`Reset · pull all ${group.missionTitle} cargo off the bay into Cargo`}
                  aria-label={`Reset mission ${group.missionTitle}`}
                  onClick={() => onResetMission?.(group.missionId)}
                  className="inline-flex w-5 shrink-0 items-center justify-center text-rsi-text-muted transition-colors hover:bg-rsi-accent-muted/30 hover:text-rsi-text-secondary"
                >
                  <svg
                    aria-hidden
                    viewBox="0 0 12 12"
                    className="size-2.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3.5 4.5H8a2 2 0 0 1 0 4H5.5" />
                    <path d="M5 2.5 3 4.5 5 6.5" />
                  </svg>
                </button>
              ) : null}
              </div>
              {/* Two equal chips per row; per-type Reset lives under Sizes. */}
              <div className="grid grid-cols-2 gap-1">
                {commodities.map((commodity) => {
                  const bulkDragging = draggingLineKey === commodity.key;
                  const sizesExpanded = expandedSizeKeys.has(commodity.key);
                  const sizeChipCount = commodity.lines.length;
                  const sizesId = `tray-sizes-${commodity.key.replace(/:/g, "-")}`;
                  const canFill = commodity.remainingScu > 0;
                  const canReset =
                    Boolean(onResetCommodity) && commodity.placedScu > 0;
                  return (
                    <div
                      key={commodity.key}
                      className={[
                        "min-w-0 space-y-0.5",
                        sizesExpanded ? "col-span-2" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <div
                        className={[
                          "flex min-w-0 overflow-hidden rounded-[2px] border font-mono text-[0.5rem] leading-none tabular-nums",
                          bulkDragging
                            ? "border-dashed border-rsi-accent/60 bg-rsi-bg-deep/30 opacity-40"
                            : canFill
                              ? "border-rsi-accent/40 bg-rsi-accent-muted/15"
                              : "border-rsi-border/60 bg-rsi-bg-deep/40",
                        ].join(" ")}
                      >
                      <button
                        type="button"
                        disabled={!canFill}
                        title={
                          canFill
                            ? `Fill · drag onto a bay section to pack all remaining ${commodity.commodityName} (largest first)`
                            : `${commodity.commodityName} is on the bay — open Sizes to Reset`
                        }
                        aria-label={`Fill ${commodity.commodityName}, ${commodity.remainingScu}scu`}
                        onPointerDown={(event) => {
                          if (!canFill || event.button !== 0) return;
                          event.preventDefault();
                          pendingRef.current = {
                            kind: "bulk",
                            pointerId: event.pointerId,
                            startX: event.clientX,
                            startY: event.clientY,
                            lineKey: commodity.key,
                            fill: bulkFillSpecFromCommodity(commodity),
                            dragging: false,
                          };
                          try {
                            event.currentTarget.setPointerCapture(
                              event.pointerId,
                            );
                          } catch {
                            // Synthetic / already-captured pointers still drag.
                          }
                        }}
                        onPointerMove={(event) => {
                          const pending = pendingRef.current;
                          if (
                            !pending ||
                            pending.kind !== "bulk" ||
                            pending.pointerId !== event.pointerId
                          ) {
                            return;
                          }
                          const dx = event.clientX - pending.startX;
                          const dy = event.clientY - pending.startY;
                          if (
                            !pending.dragging &&
                            Math.hypot(dx, dy) >= TRAY_DRAG_THRESHOLD_PX
                          ) {
                            pending.dragging = true;
                            onTrayBulkDragStart?.(
                              pending.fill,
                              pending.lineKey,
                            );
                          }
                          if (pending.dragging) {
                            onTrayDragMove?.(event.clientX, event.clientY);
                          }
                        }}
                        onPointerUp={(event) => {
                          const pending = pendingRef.current;
                          if (
                            !pending ||
                            pending.kind !== "bulk" ||
                            pending.pointerId !== event.pointerId
                          ) {
                            return;
                          }
                          try {
                            event.currentTarget.releasePointerCapture(
                              event.pointerId,
                            );
                          } catch {
                            // already released
                          }
                          if (pending.dragging) {
                            onTrayDragEnd?.(event.clientX, event.clientY);
                          }
                          pendingRef.current = null;
                        }}
                        onPointerCancel={(event) => {
                          const pending = pendingRef.current;
                          if (
                            !pending ||
                            pending.kind !== "bulk" ||
                            pending.pointerId !== event.pointerId
                          ) {
                            return;
                          }
                          if (pending.dragging) {
                            onTrayDragCancel?.();
                          }
                          pendingRef.current = null;
                        }}
                        className={[
                          "flex min-w-0 flex-1 touch-none items-center gap-1 px-1.5 py-[0.3rem] text-left transition-colors",
                          !canFill
                            ? "cursor-default text-rsi-text-muted"
                            : bulkDragging
                              ? "cursor-grabbing text-rsi-text-muted"
                              : "cursor-grab text-rsi-text hover:bg-rsi-accent-muted/25",
                        ].join(" ")}
                      >
                        <CommodityIcon
                          commoditySlug={commodity.commoditySlug}
                          label={commodity.commodityName}
                          color={commodity.color}
                          color2={commodity.color2}
                          size="xs"
                          showTooltip={false}
                        />
                        <span className="min-w-0 flex-1 truncate text-rsi-text-secondary">
                          {commodity.commodityName}
                        </span>
                        <span className="shrink-0 text-rsi-text-muted">
                          {commodity.remainingScu}
                          <span title={SCU_TITLE}>scu</span>
                        </span>
                      </button>
                      {sizeChipCount > 0 ? (
                      <button
                        type="button"
                        aria-expanded={sizesExpanded}
                        aria-controls={sizesId}
                        aria-label={
                          sizesExpanded
                            ? `Hide ${commodity.commodityName} size chips`
                            : `Show ${sizeChipCount} ${commodity.commodityName} size chips`
                        }
                        title={
                          sizesExpanded
                            ? "Hide size chips"
                            : `Sizes (${sizeChipCount}) — one-at-a-time place`
                        }
                        onClick={() => toggleSizesExpanded(commodity.key)}
                        className={[
                          "inline-flex w-5 shrink-0 items-center justify-center border-l border-rsi-accent/30 text-rsi-text-muted transition-colors hover:bg-rsi-accent-muted/30 hover:text-rsi-text-secondary",
                          sizesExpanded ? "bg-rsi-accent-muted/20 text-rsi-accent" : "",
                        ].join(" ")}
                      >
                        <svg
                          aria-hidden
                          viewBox="0 0 12 12"
                          className={[
                            "size-2.5 transition-transform",
                            sizesExpanded ? "rotate-180" : "",
                          ].join(" ")}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <polyline points="2 4 6 8 10 4" />
                        </svg>
                      </button>
                      ) : null}
                      </div>
                      {sizesExpanded ? (
                      <div className="space-y-0.5 pl-0.5">
                      {canReset ? (
                        <button
                          type="button"
                          title={`Reset · pull ${commodity.commodityName} off the bay into Cargo`}
                          aria-label={`Reset ${commodity.commodityName}`}
                          onClick={() =>
                            onResetCommodity?.(
                              commodity.missionId,
                              commodity.commoditySlug,
                            )
                          }
                          className="rounded border border-rsi-border/70 px-1.5 py-0.5 font-mono text-[0.45rem] uppercase tracking-[0.1em] text-rsi-text-muted transition-colors hover:border-rsi-border-strong hover:text-rsi-text-secondary"
                        >
                          Reset to Cargo
                        </button>
                      ) : null}
                      <ul
                        id={sizesId}
                        className="flex flex-wrap items-end gap-1"
                      >
                        {commodity.lines.map((line) => {
                          const canPlace = line.remaining > 0;
                          const dragging = draggingLineKey === line.key;
                          const footprint = trayFootprintStyle(
                            line.size,
                            dragging ? orientationIndex : 0,
                          );
                          return (
                            <li key={line.key}>
                              <button
                                type="button"
                                disabled={!canPlace}
                                title={
                                  canPlace
                                    ? `Drag onto the 2D grid · ${line.size} ${SCU_TITLE} ${line.commodityName} · R rotates`
                                    : `All ${line.size} ${SCU_TITLE} ${line.commodityName} placed`
                                }
                                onPointerDown={(event) => {
                                  if (!canPlace || event.button !== 0) return;
                                  event.preventDefault();
                                  const spec = specFromLine(line);
                                  pendingRef.current = {
                                    kind: "single",
                                    pointerId: event.pointerId,
                                    startX: event.clientX,
                                    startY: event.clientY,
                                    lineKey: line.key,
                                    spec,
                                    dragging: false,
                                  };
                                  try {
                                    event.currentTarget.setPointerCapture(
                                      event.pointerId,
                                    );
                                  } catch {
                                    // Synthetic / already-captured pointers still drag.
                                  }
                                }}
                                onPointerMove={(event) => {
                                  const pending = pendingRef.current;
                                  if (
                                    !pending ||
                                    pending.kind !== "single" ||
                                    pending.pointerId !== event.pointerId
                                  ) {
                                    return;
                                  }
                                  const dx = event.clientX - pending.startX;
                                  const dy = event.clientY - pending.startY;
                                  if (
                                    !pending.dragging &&
                                    Math.hypot(dx, dy) >=
                                      TRAY_DRAG_THRESHOLD_PX
                                  ) {
                                    pending.dragging = true;
                                    onTrayDragStart?.(
                                      pending.spec,
                                      pending.lineKey,
                                    );
                                  }
                                  if (pending.dragging) {
                                    onTrayDragMove?.(
                                      event.clientX,
                                      event.clientY,
                                    );
                                  }
                                }}
                                onPointerUp={(event) => {
                                  const pending = pendingRef.current;
                                  if (
                                    !pending ||
                                    pending.kind !== "single" ||
                                    pending.pointerId !== event.pointerId
                                  ) {
                                    return;
                                  }
                                  try {
                                    event.currentTarget.releasePointerCapture(
                                      event.pointerId,
                                    );
                                  } catch {
                                    // already released
                                  }
                                  if (pending.dragging) {
                                    onTrayDragEnd?.(
                                      event.clientX,
                                      event.clientY,
                                    );
                                  }
                                  pendingRef.current = null;
                                }}
                                onPointerCancel={(event) => {
                                  const pending = pendingRef.current;
                                  if (
                                    !pending ||
                                    pending.kind !== "single" ||
                                    pending.pointerId !== event.pointerId
                                  ) {
                                    return;
                                  }
                                  if (pending.dragging) {
                                    onTrayDragCancel?.();
                                  }
                                  pendingRef.current = null;
                                }}
                                style={{
                                  width: footprint.width,
                                  height: footprint.height,
                                }}
                                className={[
                                  "box-border flex touch-none flex-col items-center justify-center gap-0.5 rounded-[2px] border px-0.5 py-0.5 font-mono text-[0.5rem] leading-none tabular-nums transition-colors",
                                  !canPlace
                                    ? "cursor-default border-rsi-border/50 bg-rsi-bg-deep/40 text-rsi-text-muted opacity-60"
                                    : dragging
                                      ? "cursor-grabbing border-dashed border-rsi-accent/60 bg-rsi-bg-deep/30 text-rsi-text-muted opacity-40"
                                      : "cursor-grab border-rsi-border bg-rsi-surface text-rsi-text hover:border-rsi-border-strong",
                                ].join(" ")}
                              >
                                <span className="flex max-w-full items-center justify-center gap-0.5">
                                  <CommodityIcon
                                    commoditySlug={line.commoditySlug}
                                    label={line.commodityName}
                                    color={line.color}
                                    color2={line.color2}
                                    size="sm"
                                    showTooltip={false}
                                  />
                                  <span className="shrink-0 text-rsi-accent">
                                    {line.size}
                                  </span>
                                </span>
                                <span className="shrink-0 text-rsi-text-muted">
                                  {line.remaining}/{line.demanded}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                      </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
