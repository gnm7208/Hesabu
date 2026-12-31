import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  APPEARANCE_KEY,
  AppearanceContext,
  LOOK_KEY,
  type Appearance,
  type Look,
} from "./appearance";

function readStored(): Appearance {
  try {
    const raw = localStorage.getItem(APPEARANCE_KEY);
    return raw === "light" || raw === "dark" ? raw : "system";
  } catch {
    // Private browsing / blocked storage — following the device is a sane default.
    return "system";
  }
}

function readLook(): Look {
  try {
    return localStorage.getItem(LOOK_KEY) === "ledger" ? "ledger" : "classic";
  } catch {
    return "classic";
  }
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearanceState] = useState<Appearance>(readStored);
  const [look, setLookState] = useState<Look>(readLook);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false,
  );

  // Track the device setting even while an explicit preference is active, so
  // switching back to "system" lands on the right appearance immediately.
  useEffect(() => {
    const mql = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mql) return;
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  const resolved: "light" | "dark" =
    appearance === "system" ? (systemDark ? "dark" : "light") : appearance;

  // The attribute is the single source of truth the stylesheet reads; colorScheme
  // makes native controls (selects, date pickers, scrollbars) follow along.
  useEffect(() => {
    document.documentElement.dataset.appearance = resolved;
    document.documentElement.style.colorScheme = resolved;
  }, [resolved]);

  useEffect(() => {
    document.documentElement.dataset.look = look;
  }, [look]);

  const setAppearance = useCallback((next: Appearance) => {
    setAppearanceState(next);
    try {
      if (next === "system") localStorage.removeItem(APPEARANCE_KEY);
      else localStorage.setItem(APPEARANCE_KEY, next);
    } catch {
      // Preference just won't survive a reload; the session still works.
    }
  }, []);

  const setLook = useCallback((next: Look) => {
    setLookState(next);
    try {
      if (next === "classic") localStorage.removeItem(LOOK_KEY);
      else localStorage.setItem(LOOK_KEY, next);
    } catch {
      // As above: it lasts for this visit only.
    }
  }, []);

  return (
    <AppearanceContext.Provider value={{ appearance, resolved, setAppearance, look, setLook }}>
      {children}
    </AppearanceContext.Provider>
  );
}
