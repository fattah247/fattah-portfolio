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

  it("never cuts a kept figure in half: it is shown whole or left out", () => {
    const bouncer: [number, number] = [256, 288];
    const seen = (focus: number) => {
      const camera = cameraFor(358, 1.4, 560, focus, [bouncer]);
      return [-camera / 1.4, (-camera + 358) / 1.4];
    };
    for (const focus of [120, 140, 160, 200, 272, 320, 360, 400]) {
      const [left, right] = seen(focus);
      const whole = left <= bouncer[0] + 0.01 && right >= bouncer[1] - 0.01;
      const out = right <= bouncer[0] + 0.01 || left >= bouncer[1] - 0.01;
      expect(whole || out).toBe(true);
    }
    // Looking at the pager at the world's right edge, a narrow view keeps the board whole beside it,
    // rather than pushing it out past the edge only to have the edge cut it again.
    for (const width of [258, 294]) {
      const camera = cameraFor(width, 1.4, 520, 456, [[300, 364]]);
      expect(-camera / 1.4).toBeLessThanOrEqual(300 + 0.01);
      expect((-camera + width) / 1.4).toBeGreaterThanOrEqual(472 - 0.01);
    }
    // Every phone width and focus: a kept figure is whole or out.
    for (const [world, span] of [[520, [300, 364]], [560, [256, 288]]] as Array<[number, [number, number]]>) {
      for (let width = 240; width <= 420; width += 6) {
        for (let focus = 0; focus <= world; focus += 8) {
          const camera = cameraFor(width, 1.4, world, focus, [span]);
          const left = -camera / 1.4;
          const right = (-camera + width) / 1.4;
          const whole = left <= span[0] + 0.01 && right >= span[1] - 0.01;
          const out = right <= span[0] + 0.01 || left >= span[1] - 0.01;
          expect(whole || out, `${world} at ${width} px, focus ${focus}`).toBe(true);
        }
      }
    }
  });

  it("keeps a bubble inside the view while its tail still points at the speaker", () => {
    const style = bubblePlacement({ x: 10, y: 50 }, 2, 400, 0) as Record<string, unknown>;
    expect(style.left).toBe(158);
    expect(style["--tail"]).toBe(`${20 - 158}px`);
    expect(style.top).toBe(100);
  });

  it("keeps a bubble clear of what stands to its speaker's left when asked to", () => {
    // The pager at x 456 speaks; the board ends at 368. At scale 1.4 there are 123 px of room.
    const style = bubblePlacement({ x: 456, y: 100 }, 1.4, 900, 0, 368) as Record<string, unknown>;
    const half = Number.parseFloat(String(style["--most"])) / 2;
    expect(Number(style.left) - half).toBeGreaterThanOrEqual(368 * 1.4 - 0.01);
  });

  it("closes a guess or a verdict on one stop, the choice's own when it has one", () => {
    expect(guessNote("750,000")).toBe("Your guess: “750,000”. Watch.");
    expect(guessNote("Hold on…")).toBe("Your guess: “Hold on…” Watch.");
    expect(notQuite("Turn it away")).toBe("Not quite: it's “Turn it away”.");
    expect(notQuite("Yup.")).toBe("Not quite: it's “Yup.”");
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
