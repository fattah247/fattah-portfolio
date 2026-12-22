import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { along, bubblePlacement, cameraFor, createBeatClock, guessNote, holdFor, notQuite } from "./world-stage";

describe("world stage", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("moves along a polyline from its first point to its last, easing in and out", () => {
    const frames = along([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], 0, 1200);
    expect(frames[0]).toMatchObject({ x: 0, y: 0, at: 0 });
    expect(frames.at(-1)).toMatchObject({ x: 100, y: 100, at: 1200 });
    // Eased: the first step covers less ground than a step in the middle.
    const step = (index: number) => Math.hypot(frames[index + 1].x - frames[index].x, frames[index + 1].y - frames[index].y);
    expect(step(0)).toBeLessThan(step(Math.floor(frames.length / 2)));
  });

  it("centres a world that fits, and otherwise follows the focus without passing either edge", () => {
    expect(cameraFor(1200, 2, 560, 0)).toBe(Math.round((1200 - 1120) / 2));
    expect(cameraFor(400, 1.4, 560, 0)).toBe(0);
    expect(cameraFor(400, 1.4, 560, 560)).toBe(400 - 560 * 1.4);
    expect(cameraFor(400, 1.4, 560, 280)).toBe(400 / 2 - 280 * 1.4);
  });

  it("keeps a bubble inside the view while its tail still points at the speaker", () => {
    const style = bubblePlacement({ x: 10, y: 50 }, 2, 400, 0) as Record<string, unknown>;
    expect(style.left).toBe(158);
    expect(style["--tail"]).toBe(`${20 - 158}px`);
    expect(style.top).toBe(100);
  });

  it("holds a line about as long as it takes to read, within limits", () => {
    expect(holdFor("Hi")).toBe(1500);
    expect(holdFor("x".repeat(200))).toBe(3400);
  });

  it("holds every timer through a pause and gives each its time left on resume", () => {
    const clock = createBeatClock();
    const fired: string[] = [];
    clock.later(1000, () => fired.push("a"));
    vi.advanceTimersByTime(400);
    clock.pause();
    vi.advanceTimersByTime(5000);
    expect(fired).toEqual([]);
    clock.resume();
    vi.advanceTimersByTime(599);
    expect(fired).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(fired).toEqual(["a"]);
  });

  it("gives a timer set while paused its own time from the resume", () => {
    const clock = createBeatClock();
    const fired: string[] = [];
    clock.pause();
    vi.advanceTimersByTime(3000);
    clock.later(500, () => fired.push("b"));
    vi.advanceTimersByTime(3000);
    clock.resume();
    vi.advanceTimersByTime(499);
    expect(fired).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(fired).toEqual(["b"]);
  });
});
