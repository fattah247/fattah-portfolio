import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AppIcon, appIconPalette, OwnerMark, ownerPortrait } from "./app-icons";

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

  it("draws the owner as a framed pixel portrait with a face, not initials", () => {
    expect(ownerPortrait).toHaveLength(32);
    for (const row of ownerPortrait) {
      expect(row).toHaveLength(32);
      for (const pixel of row) expect(appIconPalette[pixel], `portrait uses ${pixel}`).toBeDefined();
    }
    // A print: ink outline on every edge, around a face (skin, hair, mouth) and a navy shirt.
    expect(ownerPortrait[0]).toBe("k".repeat(32));
    expect(ownerPortrait[31]).toBe("k".repeat(32));
    expect(ownerPortrait.every((row) => row[0] === "k" && row[31] === "k")).toBe(true);
    for (const pixel of ["f", "h", "m", "N"]) expect(ownerPortrait.join("")).toContain(pixel);

    const { container } = render(<OwnerMark />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("viewBox")).toBe("0 0 32 32");
    expect(svg.querySelector("text")).toBeNull();
    for (const path of svg.querySelectorAll("path")) expect(path.getAttribute("d")).toMatch(/^(M\d+ \d+h\d+v1h-\d+z)+$/);
  });
});
