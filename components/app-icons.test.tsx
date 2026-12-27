import { cleanup, render } from "@testing-library/react";
import { existsSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { AppIcon, OwnerMark } from "./app-icons";

describe("application icon family", () => {
  afterEach(cleanup);

  const apps = ["work", "experience", "contact", "products"] as const;

  it("has a drawing for large sizes and a simpler one for 16 px, for every app", () => {
    for (const app of apps) {
      const parts = (["large", "small"] as const).map((variant) => {
        const { container } = render(<AppIcon app={app} variant={variant} />);
        const svg = container.querySelector("svg")!;
        expect(svg.getAttribute("viewBox"), app).toBe(variant === "large" ? "0 0 32 32" : "0 0 16 16");
        expect(svg.getAttribute("aria-hidden"), app).toBe("true");
        return Array.from(svg.querySelectorAll("path"), (path) => path.getAttribute("d"));
      });
      expect(parts[0].length, app).toBeGreaterThan(0);
      expect(parts[1].length, app).toBeGreaterThan(0);
      expect(parts[1], app).not.toEqual(parts[0]);
    }
  });

  it("keeps upright edges crisp on whole units and smooths only slanted ones", () => {
    for (const app of apps) for (const variant of ["large", "small"] as const) {
      const { container } = render(<AppIcon app={app} variant={variant} />);
      expect(container.querySelector("svg")!.getAttribute("shape-rendering")).toBe("crispEdges");
      for (const path of container.querySelectorAll("path:not([shape-rendering])")) expect(path.getAttribute("d"), `${app} ${variant}`).not.toContain(".");
    }
  });

  it("draws the small tag's string in the colour of the text beside it, so it shows on a cobalt bar", () => {
    const { container } = render(<AppIcon app="products" variant="small" />);
    expect(container.querySelectorAll('[stroke="currentColor"]')).toHaveLength(1);
  });

  it("shows the owner's portrait as a sized picture that is there, silent beside the name", () => {
    const { container } = render(<OwnerMark className="who-mark" />);
    const portrait = container.querySelector("img")!;
    expect(portrait.className).toBe("owner-mark who-mark");
    expect([portrait.alt, portrait.getAttribute("aria-hidden")]).toEqual(["", "true"]);
    expect([portrait.width, portrait.height]).toEqual([288, 288]);
    expect(existsSync(`public${portrait.getAttribute("src")}`)).toBe(true);
  });
});
