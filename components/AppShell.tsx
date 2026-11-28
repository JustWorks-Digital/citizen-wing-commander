import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { appPaths } from "@/lib/appPaths";

export type AppShellNav = "sessions" | "missions" | "capture" | "marketing";

export type AppShellProps = {
  children: ReactNode;
  /** Highlights the active primary nav item. */
  activeNav?: AppShellNav;
};

/** Full wordmark emblem (`public/brand/site-logo.png`) — replaces header title text. */
export const SITE_LOGO_SRC = "/brand/site-logo.png";

/** Per-item parallelogram; label counters so text stays upright. */
const NAV_SKEW = "skew-x-[-28deg]";
const NAV_UNSKEW = "skew-x-[28deg]";

const navLinkClass = (active: boolean) =>
  [
    "relative inline-flex items-center border border-rsi-border/90 px-3.5 py-1.5 shadow-rsi-panel transition-colors",
    NAV_SKEW,
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rsi-ring)]",
    active
      ? "border-rsi-accent/50 bg-rsi-surface-raised text-rsi-accent"
      : "bg-rsi-surface/50 text-rsi-text-muted hover:border-rsi-border hover:bg-rsi-surface hover:text-rsi-text",
  ].join(" ");

const navLinkLabelClass =
  `inline-block ${NAV_UNSKEW} font-mono text-[0.65rem] uppercase tracking-[0.18em]`;

function NavLinkLabel({ children }: { children: ReactNode }) {
  return <span className={navLinkLabelClass}>{children}</span>;
}

/** Shared chrome for checklist session and catalog routes. */
export function AppShell({ children, activeNav }: AppShellProps) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-rsi-border/80 bg-rsi-bg-deep/70 px-4 py-3 backdrop-blur sm:px-6 sm:py-4">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Link
            href={appPaths.sessions}
            className="inline-flex min-w-0 items-center rounded-rsi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rsi-ring)]"
          >
            <Image
              src={SITE_LOGO_SRC}
              alt="Citizen Commander"
              width={788}
              height={636}
              priority
              unoptimized
              className="h-[4.5rem] w-auto max-w-[min(100%,11rem)] object-contain object-left sm:h-24 sm:max-w-[14rem]"
            />
          </Link>
          <nav
            aria-label="Primary"
            className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto"
          >
            <Link
              href={appPaths.sessions}
              className={navLinkClass(activeNav === "sessions")}
              aria-current={activeNav === "sessions" ? "page" : undefined}
            >
              <NavLinkLabel>Trips</NavLinkLabel>
            </Link>
            <Link
              href={appPaths.missionsCatalog}
              className={navLinkClass(activeNav === "missions")}
              aria-current={activeNav === "missions" ? "page" : undefined}
            >
              <NavLinkLabel>Contracts</NavLinkLabel>
            </Link>
            <Link
              href={appPaths.capture}
              className={navLinkClass(activeNav === "capture")}
              aria-current={activeNav === "capture" ? "page" : undefined}
            >
              <NavLinkLabel>Capture</NavLinkLabel>
            </Link>
            <Link
              href={appPaths.marketing}
              className={navLinkClass(activeNav === "marketing")}
              aria-current={activeNav === "marketing" ? "page" : undefined}
            >
              <NavLinkLabel>Marketing</NavLinkLabel>
            </Link>
          </nav>
        </div>
      </header>

      <main
        className={[
          "mx-auto w-full min-w-0 flex-1 overflow-x-clip px-4 py-6 sm:px-6 sm:py-10",
          // Trips need room for the pushable trip panel + checklist.
          activeNav === "sessions" ? "max-w-7xl" : "max-w-6xl",
        ].join(" ")}
      >
        {children}
      </main>
    </div>
  );
}
