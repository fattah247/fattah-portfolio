import { describe, expect, it } from "vitest";
import { openingRect, openingStyle, resizeFrame, windowResizeEdges, type FrameRect } from "./use-window-frame";

describe("window frame resize contract", () => {
  it("exposes every edge and corner exactly once", () => {
    expect(windowResizeEdges).toEqual([
      "top",
      "right",
      "bottom",
      "left",
      "top-left",
      "top-right",
      "bottom-left",
      "bottom-right",
    ]);
    expect(new Set(windowResizeEdges).size).toBe(8);
  });

  it("resizes from every side while preserving the opposite edge", () => {
    const rect: FrameRect = { x: 100, y: 80, width: 600, height: 420 };

    for (const edge of windowResizeEdges) {
      const resized = resizeFrame(rect, edge, 40, 30);
      if (edge.includes("left")) expect(resized.x + resized.width).toBe(rect.x + rect.width);
      if (edge.includes("right")) expect(resized.x).toBe(rect.x);
      if (edge.includes("top")) expect(resized.y + resized.height).toBe(rect.y + rect.height);
      if (edge.includes("bottom")) expect(resized.y).toBe(rect.y);
    }
  });

  it("supports inward resizing from every corner without changing the anchored corner", () => {
    const rect: FrameRect = { x: 120, y: 96, width: 760, height: 520 };
    const topLeft = resizeFrame(rect, "top-left", 80, 60);
    const bottomRight = resizeFrame(rect, "bottom-right", -80, -60);

    expect(topLeft).toEqual({ x: 200, y: 156, width: 680, height: 460 });
    expect(bottomRight).toEqual({ x: 120, y: 96, width: 680, height: 460 });
  });
});

/** Works out an `openingStyle` length the way a browser would. */
function pixels(style: Record<string, string>, name: string, screen: { height: number; width: number }): number {
  const length = style[name]
    .replace(/var\((--window-[a-z]+)\)/g, (_, other: string) => String(pixels(style, other, screen)))
    .replace(/var\(--os-topbar\)/g, "34")
    .replace(/var\(--os-taskbar\)/g, "40")
    .replace(/100vw/g, String(screen.width))
    .replace(/100vh/g, String(screen.height))
    .replace(/px/g, "");
  const clamp = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
  return new Function("min", "max", "clamp", `return ${length}`)(Math.min, Math.max, clamp) as number;
}

describe("where a window opens", () => {
  it("is the same in the server's CSS as measured in the browser, within a rounded half pixel", () => {
    const windows = [
      { appId: "work", defaultHeight: 780, defaultWidth: 1180 },
      { appId: "experience", defaultHeight: 760, defaultWidth: 980 },
      { appId: "products", defaultHeight: 660, defaultWidth: 820 },
      { defaultHeight: 820, defaultWidth: 1360 },
    ] as const;
    for (const opening of windows) for (const width of [1101, 1280, 1366, 1440, 1727, 1920, 2560, 3840]) for (const height of [480, 600, 720, 801, 900, 1080, 1440, 2160]) {
      const style = openingStyle(opening);
      const measured = openingRect(opening, width, { bottom: height - 50, top: 46 });
      for (const [side, name] of [["x", "--window-x"], ["y", "--window-y"], ["width", "--window-width"], ["height", "--window-height"]] as const) {
        expect(Math.abs(pixels(style, name, { height, width }) - measured[side]), `${JSON.stringify(opening)} ${name} at ${width}x${height}`).toBeLessThanOrEqual(0.5);
      }
    }
  });
});
