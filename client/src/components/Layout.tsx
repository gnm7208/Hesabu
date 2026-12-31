import { LogOut, UserRound, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { AppearanceToggle } from "./ui/AppearanceToggle";
import { LookToggle } from "./ui/LookToggle";

export function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate("/login");
  }

  return (
    <div className="min-h-screen">
      {/* Translucent chrome rather than an opaque strip: content passes under it,
          so the page reads as one surface with a floating layer over it. The
          saturate() keeps colour from going flat behind the blur. */}
      <header className="sticky top-0 z-20 border-b border-ink-200/60 bg-surface/70 backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link
            to="/dashboard"
            className="flex items-center gap-2 rounded-md font-semibold tracking-[-0.011em] text-chama-700 transition-opacity duration-150 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chama-500/40"
          >
            <Wallet size={19} strokeWidth={2.1} />
            Hesabu
          </Link>
          <div className="flex items-center gap-1 text-sm sm:gap-2">
            <LookToggle />
            <AppearanceToggle />
            {user && (
              <div className="flex items-center gap-1">
              <Link
                to="/account"
                aria-label={`${user.full_name}, account`}
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-ink-600 transition-[background-color,color] duration-150 hover:bg-ink-100 hover:text-ink-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chama-500/40"
              >
                <UserRound size={15} />
                <span className="hidden sm:inline">{user.full_name}</span>
                <span className="hidden min-[24rem]:inline sm:hidden">Account</span>
              </Link>
              <button
                onClick={handleLogout}
                aria-label="Log out"
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-ink-500 transition-[transform,background-color,color] duration-150 ease-out-strong hover:bg-ink-100 hover:text-ink-800 active:scale-[0.97] active:duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chama-500/40"
              >
                <LogOut size={15} />
                <span className="hidden sm:inline">Log out</span>
              </button>
              </div>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-7">{children}</main>
    </div>
  );
}
