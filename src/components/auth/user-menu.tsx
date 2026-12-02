"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bell, KeyRound, LogOut, Settings, Sparkles, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import type { User } from "@/lib/auth";
import { useProductTourOptional } from "@/components/onboarding/product-tour-provider";
import { useProfile } from "@/lib/profile";
import { UserAvatar } from "./user-avatar";

const LINKS = [
  { href: "/profile", label: "Profile", icon: UserRound },
  { href: "/settings/account", label: "Password & sessions", icon: KeyRound },
  { href: "/settings/notifications", label: "Notifications", icon: Bell },
  { href: "/settings/workspace", label: "Workspace settings", icon: Settings },
] as const;

const ITEM = "flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm hover:bg-accent";

/**
 * AUTH-FE-13 — account menu. Takes the signed-in user and a sign-out action as props (rather than
 * calling useAuthAdapter itself) so each adapter can wire its own UserMenu slot without an import
 * cycle back into lib/auth.
 */
export function UserMenu({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const tour = useProductTourOptional();
  const { data: profile } = useProfile();

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const name = profile?.fullName ?? user.name;
  const src = profile?.avatarUrl ?? user.imageUrl;
  const close = () => setOpen(false);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        className="flex rounded-full transition-opacity hover:opacity-90"
      >
        <UserAvatar name={name} email={user.email} src={src} className="h-8 w-8 text-xs" />
      </button>

      {open && (
        <div
          role="menu"
          className={cn(
            "absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-xl border bg-popover shadow-lg",
            "animate-in fade-in-0 zoom-in-95"
          )}
        >
          <div className="flex items-center gap-3 border-b px-4 py-3">
            <UserAvatar name={name} email={user.email} src={src} className="h-9 w-9 text-sm" />
            <div className="min-w-0">
              {name && <p className="truncate text-sm font-medium">{name}</p>}
              <p className="truncate text-xs text-muted-foreground">{user.email}</p>
            </div>
          </div>
          <div className="py-1">
            {LINKS.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} role="menuitem" onClick={close} className={ITEM}>
                <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
                {label}
              </Link>
            ))}
            {tour && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  close();
                  tour.restartTour();
                }}
                className={ITEM}
              >
                <Sparkles className="h-4 w-4 text-muted-foreground" aria-hidden />
                Take product tour
              </button>
            )}
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              onSignOut();
            }}
            className="flex w-full items-center gap-2.5 border-t px-4 py-2.5 text-left text-sm text-destructive hover:bg-destructive/10"
          >
            <LogOut className="h-4 w-4" aria-hidden />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
