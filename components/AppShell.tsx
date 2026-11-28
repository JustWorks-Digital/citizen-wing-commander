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

const navLinkClass = (active: boolean) =>
  [
    "rounded-rsi px-2.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.18em] transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rsi-ring)]",
    active
      ? "bg-rsi-surface text-rsi-accent"
      : "text-rsi-text-muted hover:text-rsi-text",
  ].join(" ");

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
            className="flex flex-wrap items-center gap-1"
          >
            <Link
              href={appPaths.sessions}
              className={navLinkClass(activeNav === "sessions")}
              aria-current={activeNav === "sessions" ? "page" : undefined}
            >
              Trips
            </Link>
            <Link
              href={appPaths.missionsCatalog}
              className={navLinkClass(activeNav === "missions")}
              aria-current={activeNav === "missions" ? "page" : undefined}
            >
              Contracts
            </Link>
            <Link
              href={appPaths.capture}
              className={navLinkClass(activeNav === "capture")}
              aria-current={activeNav === "capture" ? "page" : undefined}
            >
              Capture
            </Link>
            <Link
              href={appPaths.marketing}
              className={navLinkClass(activeNav === "marketing")}
              aria-current={activeNav === "marketing" ? "page" : undefined}
            >
              Marketing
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
