"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

export type RotatableTopBayProps = {
  /** CSS degrees; 90° snaps only for the top grid. */
  degrees: number;
  className?: string;
  children: ReactNode;
};

/** Layout box for a rotated top bay — swap axes on 90° / 270°. */
export function rotatableTopBayBoxSize(
  contentWidth: number,
  contentHeight: number,
  degrees: number,
): { width: number; height: number } {
  const normalized = ((degrees % 360) + 360) % 360;
  const quarterTurn = normalized === 90 || normalized === 270;
  return quarterTurn
    ? { width: contentHeight, height: contentWidth }
    : { width: contentWidth, height: contentHeight };
}

/**
 * Rotates 2D bay content in square increments and swaps the layout box
 * on quarter turns so Front/Rear rails stay inside the scroll area.
 *
 * Outer size is applied in `useLayoutEffect` (DOM, not React state) so parent
 * wheel-zoom cursor anchoring can read the correct content rect in the same
 * frame the bay cells grow/shrink.
 */
export function RotatableTopBay({
  degrees,
  className,
  children,
}: RotatableTopBayProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const normalized = ((degrees % 360) + 360) % 360;

  useLayoutEffect(() => {
    const inner = innerRef.current;
    const outer = outerRef.current;
    if (!inner || !outer) return;

    const apply = () => {
      const next = rotatableTopBayBoxSize(
        inner.offsetWidth,
        inner.offsetHeight,
        normalized,
      );
      if (next.width <= 0 || next.height <= 0) return;
      outer.style.width = `${next.width}px`;
      outer.style.height = `${next.height}px`;
    };

    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(inner);
    return () => observer.disconnect();
  }, [children, normalized]);

  return (
    <div
      ref={outerRef}
      className={["relative flex items-center justify-center", className]
        .filter(Boolean)
        .join(" ")}
    >
      <div
        ref={innerRef}
        className="origin-center"
        style={{ transform: `rotate(${normalized}deg)` }}
      >
        {children}
      </div>
    </div>
  );
}
