import { afterEach, describe, expect, it, vi } from "vitest";
import { capabilitiesForViewport } from "./device-capabilities";
import { firstPaintScript } from "./first-paint";
import { decodeWorkspaceRoute } from "./workspace-navigation";

const root = document.documentElement;

function visit(href: string, { width = 1280, height = 800, coarsePointer = false, hover = true } = {}) {
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(pointer: coarse)" ? coarsePointer : hover }));
  window.history.replaceState(null, "", href);
  window.eval(firstPaintScript);
  return { app: root.dataset.systemApp, mode: root.dataset.systemMode, surface: root.dataset.systemSurface };
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
  delete root.dataset.systemApp;
  delete root.dataset.systemMode;
  delete root.dataset.systemSurface;
});

describe("the script that runs before the first paint", () => {
  it("picks the device mode the workspace will pick", () => {
    const widths = [280, 390, 600, 601, 744, 844, 960, 961, 1024, 1100, 1101, 1280, 1920];
    const heights = [320, 390, 500, 501, 700, 1133];
    for (const width of widths) for (const height of heights) for (const coarsePointer of [false, true]) for (const hover of [false, true]) {
      const viewport = { coarsePointer, height, hover, width };
      expect(visit("/", viewport).mode, JSON.stringify(viewport)).toBe(capabilitiesForViewport(viewport).mode);
    }
  });

  it("names the app of every address that arrives with a window", () => {
    const addresses = [
      "/", "/brief", "/brief/", "/brief?from=cv", "/products", "/products/", "/evidence", "/evidence/",
      "/case", "/case/payflow", "/case/iyup/", "/case/trustgate?technical=1#evidence",
      "/projects", "/projects/Stock-Triage", "/projects/Stock-Triage/", "/briefing", "/unknown",
    ];
    for (const href of addresses) {
      const { app } = decodeWorkspaceRoute(href);
      expect(visit(href), href).toEqual({ app: app ?? "none", mode: "computer", surface: app ? "application" : "home" });
    }
  });

  it("keeps Home up for the two addresses whose window opens later", () => {
    for (const href of ["/#contact", "/#selected-work"]) {
      expect(decodeWorkspaceRoute(href).app).not.toBeNull();
      expect(visit(href)).toEqual({ app: "none", mode: "computer", surface: "home" });
    }
  });

  it("leaves the page as it was when the browser fails it", () => {
    vi.stubGlobal("matchMedia", () => { throw new Error("blocked"); });
    expect(() => window.eval(firstPaintScript)).not.toThrow();
    expect(root.dataset.systemMode).toBeUndefined();
  });
});
