import { APP_BASE_PATH } from "@/lib/app-url";

// Plain URLs (not next/image): public/ assets are served under the /app basePath.
const MARK_SRC = `${APP_BASE_PATH}/brand/skout-mark.png`;
const LOGO_SRC = `${APP_BASE_PATH}/brand/skout-logo-dark.png`;

/** Topographic contour lines: a quiet "scouting the territory" texture for the brand panel. */
function Contours() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 400 400"
      className="pointer-events-none absolute -bottom-36 -right-32 h-[38rem] w-[38rem] text-foreground opacity-[0.14]"
    >
      {[180, 150, 122, 96, 72, 50, 30].map((r, i) => (
        <ellipse
          key={r}
          cx={200 + i * 4}
          cy={200 - i * 3}
          rx={r}
          ry={r * 0.82}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.2}
          transform={`rotate(${-18 + i * 5} 200 200)`}
        />
      ))}
    </svg>
  );
}

/**
 * Shared frame for every auth page. On large screens: an ink brand panel on the left (always dark)
 * and the form on the page background on the right. On small screens the panel is dropped and the
 * mark sits above the form. The page follows the app's light/dark theme. The `auth-scope` class
 * scopes the form tweaks in globals.css to these pages only.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth-scope grid min-h-svh bg-background text-foreground lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside className="dark relative hidden overflow-hidden bg-sidebar p-10 text-foreground lg:flex lg:flex-col lg:justify-between xl:p-12">
        <Contours />
        {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset served from public/ under the /app basePath */}
        <img src={LOGO_SRC} alt="Skout" width={1040} height={237} className="relative h-7 w-auto self-start" />
        <div className="relative max-w-md">
          <p className="font-serif text-5xl leading-[1.02] tracking-tight xl:text-6xl">
            Find the accounts <em className="text-primary">ready to talk.</em>
          </p>
          <p className="mt-5 max-w-sm text-base leading-relaxed text-muted-foreground">
            Skout watches funding, hiring and buying intent across your market, and tells you who to
            call this week.
          </p>
        </div>
        <p className="relative text-xs text-muted-foreground">© {new Date().getFullYear()} Skout AI</p>
      </aside>

      <div className="flex min-h-svh flex-col items-center justify-center px-4 py-8 pb-[max(2rem,env(safe-area-inset-bottom))]">
        {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
        <img src={MARK_SRC} alt="" width={251} height={237} className="mb-6 h-10 w-auto lg:hidden" />
        {children}
      </div>
    </main>
  );
}
