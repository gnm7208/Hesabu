import { createContext } from "react";

export type Appearance = "system" | "light" | "dark";

export const APPEARANCE_KEY = "hesabu.appearance";

/** The whole design, apart from light and dark. "classic" is the main one; "ledger" is a paper account book. */
export type Look = "classic" | "ledger";

export const LOOK_KEY = "hesabu.look";

export interface AppearanceValue {
  /** What the user chose. */
  appearance: Appearance;
  /** What that resolves to right now — "system" follows the device. */
  resolved: "light" | "dark";
  setAppearance: (next: Appearance) => void;
  look: Look;
  setLook: (next: Look) => void;
}

export const AppearanceContext = createContext<AppearanceValue>({
  appearance: "system",
  resolved: "light",
  setAppearance: () => {},
  look: "classic",
  setLook: () => {},
});
