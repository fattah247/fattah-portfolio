import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { atRest, glideScroll, liftFor, liftIfItHelps, liftToShow, liftToStart, liftToTop } from "./scroll-glide";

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

describe("the end of a scroll", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] }); });
  afterEach(() => { vi.useRealTimers(); });

  it("is told once: on arrival, at the visitor's touch, or at once when nothing travels", () => {
    const page = document.createElement("div");
    const onRest = vi.fn();
    const stop = glideScroll(page, 110, steady, onRest);
    vi.advanceTimersByTime(48);
    expect(onRest).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    stop();
    window.dispatchEvent(new Event("wheel"));
    expect(onRest).toHaveBeenCalledTimes(1);
    glideScroll(page, 0, steady, onRest);
    window.dispatchEvent(new Event("wheel"));
    expect(onRest).toHaveBeenCalledTimes(2);
    glideScroll(page, 0, null, onRest);
    expect(onRest).toHaveBeenCalledTimes(3);
  });
});

describe("how far to a control that got the focus", () => {
  // Like TrustGate at 1280x800: the tabs end at 129, the window at 729.
  const view = { top: 129, bottom: 729 };
  const below = { focused: { top: 827, bottom: 874 }, part: { top: 826, bottom: 875 }, player: { top: 420, bottom: 875 }, view };
  it("stays while it is in sight, also where the picture is not", () => {
    expect(liftToShow({ ...below, focused: { top: 682, bottom: 729 } })).toBe(0);
  });
  it("brings the whole player in, from below or from above", () => {
    expect(liftToShow(below)).toBe(158);
    expect(liftToShow({ ...below, focused: { top: 50, bottom: 97 }, part: { top: 49, bottom: 98 }, player: { top: -357, bottom: 98 } })).toBe(-498);
  });
  it("shows the controls, and what fits beside them, where the player is too high", () => {
    expect(liftToShow({ ...below, part: { top: 826, bottom: 865 }, player: { top: 290, bottom: 875 } })).toBe(148);
    expect(liftToShow({ ...below, focused: { top: 50, bottom: 97 }, part: { top: 49, bottom: 98 }, player: { top: -600, bottom: 98 } })).toBe(-92);
  });
});

describe("after a key starts a scenario", () => {
  const view = { top: 127, bottom: 794 };
  const at = (top: number, height: number, key: number) => ({ view, player: { top, bottom: top + height }, part: { top: top + key, bottom: top + key + 48 }, focused: { top: top + key, bottom: top + key + 48 } });
  it("stays where the game's top and the focus are in sight", () => {
    expect(liftToStart(at(127, 372, 324))).toBe(0);
  });
  it("goes up to the game's top, 12px under the tabs", () => {
    expect(liftToStart(at(-100, 372, 324))).toBe(-239);
  });
  it("goes only as far as the focused key stays in sight, where both don't fit", () => {
    // The key ends 700px below the top, and the view is 667 high.
    const small = at(-100, 760, 652);
    const lift = liftToStart(small);
    expect(small.focused.bottom - lift).toBe(view.bottom - 12);
    expect(lift).toBe(-182);
    expect(small.player.top - lift).toBeLessThan(view.top);
  });
  it("never pushes a focused key out that is in the last 12px already", () => {
    expect(liftToStart(at(94, 760, 652))).toBe(0);
  });
  it("brings the focus in first, from below", () => {
    expect(liftToStart(at(500, 372, 324))).toBe(liftToShow(at(500, 372, 324)));
  });
});

describe("bringing the game's top into sight", () => {
  const view = { top: 127, bottom: 614 };
  it("goes up to it, 12px under the tabs, however high the game is", () => {
    expect(liftToTop({ player: { top: -200, bottom: 300 }, view })).toBe(-339);
    expect(liftToTop({ player: { top: -200, bottom: 900 }, view })).toBe(-339);
  });
  it("stays where the game starts in sight", () => {
    expect(liftToTop({ player: { top: 127, bottom: 900 }, view })).toBe(0);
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

describe("how far it comes up on a tablet and a computer", () => {
  // Payflow at 1024x768: the tabs end at 129, the picture goes from 269 to 658.
  const tablet = { bottom: 700, captions: 824, machine: 269, picture: 658, room: 1749, tabs: 129 };
  it("goes as far as on a phone where that shows the captions", () => {
    expect(liftIfItHelps(tablet)).toBe(132);
    expect(liftIfItHelps({ ...tablet, captions: 835 })).toBe(136);
  });
  it("stays where the captions show already", () => {
    expect(liftIfItHelps({ ...tablet, captions: 700 })).toBe(0);
  });
  it("stays where it can't show them, or not together with the whole picture", () => {
    expect(liftIfItHelps({ ...tablet, captions: 837 })).toBe(0);
    expect(liftIfItHelps({ ...tablet, picture: 837 })).toBe(0);
    expect(liftIfItHelps({ ...tablet, room: 123 })).toBe(0);
    expect(liftIfItHelps({ ...tablet, room: 124 })).toBe(124);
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

  it("leaves a transition alone that was cancelled on the way", () => {
    const transition = (playState: string) => ({ currentTime: 40 as number | null, effect: { getComputedTiming: () => ({ endTime: 530 }) }, playState, transitionProperty: "transform" });
    const [before, during] = [transition("idle"), transition("running")];
    const root = Object.assign(document.createElement("div"), { getAnimations: () => [before, during] });
    atRest(root, () => { Object.assign(during, { currentTime: null, playState: "idle" }); });
    expect([before.currentTime, during.currentTime]).toEqual([40, null]);
  });
});
