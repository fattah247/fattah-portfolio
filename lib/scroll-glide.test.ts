import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { atRest, glideScroll, liftFor } from "./scroll-glide";

const steady = { duration: 100, at: (ms: number) => ms / 100 };

describe("a scroll the visitor asked for", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] }); });
  afterEach(() => { vi.useRealTimers(); });
  const owner = () => Object.assign(document.createElement("div"), { scrollTop: 10 });

  it("goes there frame by frame and ends exactly there", () => {
    const page = owner();
    glideScroll(page, 110, steady);
    expect(page.scrollTop).toBe(10);
    vi.advanceTimersByTime(48);
    expect(page.scrollTop).toBeGreaterThan(10);
    expect(page.scrollTop).toBeLessThan(110);
    vi.advanceTimersByTime(100);
    expect(page.scrollTop).toBe(110);
  });

  it("is there at once without a course", () => {
    const page = owner();
    glideScroll(page, 110, null);
    expect(page.scrollTop).toBe(110);
  });

  it.each(["wheel", "touchstart", "pointerdown", "keydown"])("stops where it is at the visitor's %s", (type) => {
    const page = owner();
    glideScroll(page, 110, steady);
    vi.advanceTimersByTime(48);
    const reached = page.scrollTop;
    window.dispatchEvent(new Event(type));
    vi.advanceTimersByTime(200);
    expect(page.scrollTop).toBe(reached);
  });

  it("stops from code, so the next one can take over", () => {
    const page = owner();
    const stop = glideScroll(page, 110, steady);
    vi.advanceTimersByTime(48);
    stop();
    glideScroll(page, 0, steady);
    vi.advanceTimersByTime(200);
    expect(page.scrollTop).toBe(0);
  });
});

describe("how far the page comes up", () => {
  // Measured in the browser: tabs end at 127, the machine starts at 210.
  const phone = { captions: 672, machine: 210, tabs: 127 };
  it("leaves 8px under the tabs, or 4px where only that shows the captions", () => {
    expect(liftFor({ ...phone, bottom: 614 })).toBe(75);
    expect(liftFor({ ...phone, captions: 669, bottom: 590 })).toBe(79);
    // Too short either way: the six keys still come into view.
    expect(liftFor({ ...phone, captions: 664, bottom: 518 })).toBe(75);
  });
  it("stays where the captions show, or where the page is further up already", () => {
    expect(liftFor({ ...phone, captions: 727, bottom: 794 })).toBe(0);
    expect(liftFor({ ...phone, machine: 100, bottom: 614 })).toBe(0);
  });
});

describe("the layout at rest", () => {
  it("reads it near the end of every transition and puts each back where it was", () => {
    const transition = { currentTime: 40, effect: { getComputedTiming: () => ({ endTime: 530 }) }, transitionProperty: "gap" };
    const other = { currentTime: 7 };
    const root = Object.assign(document.createElement("div"), { getAnimations: () => [transition, other] });
    expect(atRest(root, () => [transition.currentTime, other.currentTime])).toEqual([529.99, 7]);
    expect([transition.currentTime, other.currentTime]).toEqual([40, 7]);
  });
});
