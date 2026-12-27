import { act, cleanup, renderHook } from "@testing-library/react";
import type { PointerEvent } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { desktopReturnRect, openingRect, openingStyle, resizeFrame, useWindowFrame, windowResizeEdges, type FrameRect } from "./use-window-frame";
import { WorkspaceManagerProvider } from "./workspace-manager";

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

  it("gives a window back its default size on the desktop unless the visitor sized it", () => {
    const kept: FrameRect = { x: 40, y: 90, width: 600, height: 420 };
    const fresh: FrameRect = { x: 160, y: 100, width: 1080, height: 720 };
    expect(desktopReturnRect(kept, fresh, { moved: false, sized: false })).toEqual(fresh);
    expect(desktopReturnRect(null, fresh, { moved: true, sized: true })).toEqual(fresh);
    // Moved but never sized: it stays where it was put, at the default size.
    expect(desktopReturnRect(kept, fresh, { moved: true, sized: false })).toEqual({ x: 40, y: 90, width: 1080, height: 720 });
    expect(desktopReturnRect(kept, fresh, { moved: false, sized: true })).toEqual(kept);
  });
});

describe("a window back on the desktop from a tablet", () => {
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const resizeTo = (width: number, height: number) => act(() => {
    Object.assign(window, { innerWidth: width, innerHeight: height });
    window.dispatchEvent(new Event("resize"));
  });
  const box = (rect: Partial<DOMRect>) => ({ bottom: 0, height: 0, left: 0, right: 0, top: 0, width: 0, x: 0, y: 0, ...rect }) as DOMRect;
  const openWork = () => renderHook(
    () => useWindowFrame({ appId: "work", defaultHeight: 780, defaultWidth: 1180, minHeight: 420, minWidth: 420 }),
    { wrapper: WorkspaceManagerProvider },
  );
  const frameOf = (frame: ReturnType<typeof useWindowFrame>) => {
    const style = frame.style as Record<string, string>;
    return Object.fromEntries(["x", "y", "width", "height"].map((key) => [key, parseFloat(style[`--window-${key}`])]));
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
    // The 40px taskbar exists only once the desktop is published, as in the shell.
    document.body.innerHTML = '<header class="system-status-bar"></header><nav class="desktop-taskbar"></nav>';
    document.querySelector(".system-status-bar")!.getBoundingClientRect = () => box({ bottom: 36 });
    document.querySelector(".desktop-taskbar")!.getBoundingClientRect = () => box({
      top: document.documentElement.dataset.systemMode === "computer" ? window.innerHeight - 40 : 0,
    });
    Object.assign(window, { innerWidth: 1280, innerHeight: 800 });
    // The first-paint script sets the mode before the page hydrates; the provider waits for it.
    document.documentElement.dataset.systemMode = "computer";
  });
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
    delete document.documentElement.dataset.systemMode;
    Object.assign(window, { innerWidth: viewport.width, innerHeight: viewport.height });
    vi.useRealTimers();
  });

  it("keeps a resized size when the visitor pauses before letting go", () => {
    const { result } = openWork();
    const pointer = (clientX: number, clientY: number) => ({
      clientX,
      clientY,
      currentTarget: { hasPointerCapture: () => false, setPointerCapture: () => undefined },
      pointerId: 1,
      preventDefault: () => undefined,
      stopPropagation: () => undefined,
    }) as unknown as PointerEvent<HTMLElement>;
    const handle = () => result.current.resizeHandleProps("bottom-right");
    const before = frameOf(result.current);
    act(() => handle().onPointerDown(pointer(1200, 700)));
    act(() => handle().onPointerMove(pointer(1020, 680)));
    // The pause: the frame that applies the last move runs before the release.
    act(() => { vi.advanceTimersToNextFrame(); });
    act(() => handle().onPointerUp(pointer(1020, 680)));
    const sized = { ...before, width: before.width - 180, height: before.height - 20 };
    expect(frameOf(result.current)).toEqual(sized);

    resizeTo(900, 800);
    resizeTo(1280, 800);
    expect(frameOf(result.current)).toEqual(sized);
  });

  it("measures an untouched window against the desktop's own bars", () => {
    const { result } = openWork();
    const opened = frameOf(result.current);
    expect(opened).toMatchObject({ y: 50, height: 680 });
    resizeTo(900, 800);
    resizeTo(1280, 800);
    expect(frameOf(result.current)).toEqual(opened);

    resizeTo(900, 800);
    resizeTo(1440, 900);
    expect(frameOf(result.current)).toMatchObject({ y: 50, height: 780 });
  });

  it("fills the desktop between its own bars when the window was maximized", () => {
    const { result } = openWork();
    act(() => result.current.toggleMaximize());
    const filled = frameOf(result.current);
    resizeTo(900, 800);
    resizeTo(1280, 800);
    expect(frameOf(result.current)).toEqual(filled);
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
