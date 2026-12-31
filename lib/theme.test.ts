import { afterEach, describe, expect, it, vi } from "vitest";
import { firstPaintScript } from "./first-paint";
import { shownTheme, themeStorageKey } from "./theme";

const root = document.documentElement;

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
  delete root.dataset.theme;
});

describe("light or dark", () => {
  it("is the same before the first paint and after it, for every choice on every device", () => {
    for (const saved of [null, "light", "dark", "device", "purple"]) for (const deviceDark of [false, true]) {
      vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("dark") && deviceDark }));
      window.localStorage.clear();
      if (saved) window.localStorage.setItem(themeStorageKey, saved);
      window.eval(firstPaintScript);
      const expected = saved === "light" || saved === "dark" ? saved : deviceDark ? "dark" : "light";
      expect([root.dataset.theme, shownTheme()], `${saved} on a ${deviceDark ? "dark" : "light"} device`).toEqual([expected, expected]);
    }
  });
});
