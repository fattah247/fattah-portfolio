import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const draw = vi.fn<(time: number) => void>();
const resize = vi.fn<(size: { detail: number }) => void>();
const createWaves = vi.fn();
vi.mock("./waves", () => ({ createWaves, waveStart: 26.2 }));

let frames = new Map<number, FrameRequestCallback>();
let now = 0;
let hidden = false;
let reduced = false;
let stops: (() => void)[] = [];
let fades: { onfinish?: () => void }[] = [];
const drawImage = vi.fn();

/** Plays the screen forward, one refresh every `gap` milliseconds. */
function play(ms: number, gap = 1000 / 60) {
  for (let end = now + ms; now < end;) {
    now += gap;
    const due = [...frames.values()];
    frames.clear();
    due.forEach((callback) => callback(now));
  }
}

function wallpaper() {
  const element = document.createElement("div");
  Object.defineProperties(element, { clientHeight: { value: 900 }, clientWidth: { configurable: true, value: 1440 } });
  element.getBoundingClientRect = () => new DOMRect(0, 0, 1440, 900);
  document.body.append(element);
  return element;
}

function desktopWindow(rect: DOMRect, state = "active") {
  const element = document.createElement("section");
  element.className = "portfolio-window";
  element.dataset.windowState = state;
  element.getBoundingClientRect = () => rect;
  document.body.append(element);
  return element;
}

/** Each test gets its own page: the runner keeps one canvas and one clock per page. */
async function page() {
  vi.resetModules();
  const [tide, motion] = await Promise.all([import("./tide"), import("./motion")]);
  const show = async (element: HTMLElement) => {
    const stop = tide.showWaves(element);
    stops.push(stop);
    await vi.advanceTimersByTimeAsync(250);
    return stop;
  };
  return { ...tide, ...motion, show };
}

beforeEach(() => {
  frames = new Map();
  now = 0;
  hidden = false;
  reduced = false;
  fades = [];
  let id = 0;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.set(++id, callback); return id; });
  vi.stubGlobal("cancelAnimationFrame", (request: number) => { frames.delete(request); });
  vi.stubGlobal("matchMedia", (query: string) => ({ addEventListener() {}, matches: query.includes("reduced-motion") && reduced, removeEventListener() {} }));
  vi.stubGlobal("DOMRect", class { left: number; top: number; right: number; bottom: number; constructor(x: number, y: number, public width: number, public height: number) { this.left = x; this.top = y; this.right = x + width; this.bottom = y + height; } });
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as unknown as RenderingContext);
  Element.prototype.animate = vi.fn(() => { const fade = {}; fades.push(fade); return fade as Animation; });
  createWaves.mockImplementation(async () => ({ dispose() {}, draw, resize }));
  document.documentElement.dataset.systemMode = "computer";
});

afterEach(() => {
  stops.forEach((stop) => stop());
  stops = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  draw.mockReset();
  resize.mockReset();
  drawImage.mockReset();
  createWaves.mockReset();
  localStorage.clear();
  document.body.replaceChildren();
  delete document.documentElement.dataset.systemMode;
});

const canvases = () => [...document.querySelectorAll<HTMLCanvasElement>("canvas.wallpaper-waves")];

describe("when the waves run", () => {
  it("draws about 60 frames a second, from the still's moment, in the wave's own time", async () => {
    const { show } = await page();
    await show(wallpaper());
    expect(draw).toHaveBeenCalledTimes(1);
    expect(draw).toHaveBeenLastCalledWith(26.2, false);
    expect(canvases()[0].dataset.ready).toBe("true");
    play(2000);
    expect(draw.mock.calls.length).toBeGreaterThan(105);
    expect(draw.mock.calls.length).toBeLessThan(125);
    expect(draw.mock.lastCall![0]).toBeCloseTo(28.2, 0);
  });

  it("is laid out see-through before it shows, or its fade over the still would be skipped", async () => {
    const { show } = await page();
    const element = wallpaper();
    const measured: (string | undefined)[] = [];
    Object.defineProperty(element, "clientWidth", { get: () => { const canvas = element.querySelector("canvas"); if (canvas) measured.push(canvas.dataset.ready); return 1440; } });
    await show(element);
    expect(measured[0]).toBeUndefined();
    expect(measured.length).toBeGreaterThan(0);
    expect(canvases()[0].dataset.ready).toBe("true");
  });

  it("moves its one canvas to the wallpaper on show and carries on from the same moment", async () => {
    const { show } = await page();
    const [desktop, recents] = [wallpaper(), wallpaper()];
    const leave = await show(desktop);
    play(1000);
    const moment = draw.mock.lastCall![0];
    leave();
    const seen = draw.mock.calls.length;
    play(5000);
    expect(draw).toHaveBeenCalledTimes(seen);
    await show(recents);
    expect(draw.mock.calls[seen][0]).toBe(moment);
    expect(createWaves).toHaveBeenCalledTimes(1);
    expect(canvases()).toHaveLength(1);
    expect(canvases()[0].parentElement).toBe(recents);
  });

  it("stops while the tab is hidden, and doesn't jump when it returns", async () => {
    const { show } = await page();
    await show(wallpaper());
    play(1000);
    const moment = draw.mock.lastCall![0];
    const seen = draw.mock.calls.length;
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    play(60_000);
    expect(frames.size).toBe(0);
    expect(draw).toHaveBeenCalledTimes(seen);
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(draw.mock.calls[seen][0]).toBe(moment);
    play(200);
    expect(draw.mock.lastCall![0] - moment).toBeLessThan(0.25);
  });

  it("stops behind a maximized desktop window, and starts again when it's moved away", async () => {
    const { show } = await page();
    await show(wallpaper());
    const window = desktopWindow(new DOMRect(12, 46, 1416, 804));
    play(1000);
    expect(frames.size).toBe(0);
    const seen = draw.mock.calls.length;
    await vi.advanceTimersByTimeAsync(3000);
    expect(draw).toHaveBeenCalledTimes(seen);
    window.dataset.windowState = "minimized";
    await vi.advanceTimersByTimeAsync(600);
    play(200);
    expect(draw.mock.calls.length).toBeGreaterThan(seen + 3);
  });

  it("shows one frame under reduced motion, and moves when the visitor asks for it", async () => {
    reduced = true;
    const { setWallpaperMotion, show } = await page();
    await show(wallpaper());
    play(1000);
    expect(draw).toHaveBeenCalledTimes(1);
    setWallpaperMotion("playing");
    play(1000);
    expect(draw.mock.calls.length).toBeGreaterThan(25);
    setWallpaperMotion("still");
    expect(frames.size).toBe(0);
  });

  it("lowers the detail, not the frame rate, when frames are being missed", async () => {
    const { show } = await page();
    await show(wallpaper());
    play(4000);
    expect(resize).toHaveBeenCalledTimes(1);
    play(12_000, 50);
    expect(resize.mock.calls.map(([size]) => size.detail)).toEqual([1, 0.6, 0.35]);
  });

  it("fades the last picture out over the thinner one, which is drawn before it can be seen", async () => {
    const { show } = await page();
    await show(wallpaper());
    play(4000);
    const done: string[] = [];
    drawImage.mockImplementation(() => done.push("copy"));
    resize.mockImplementation(() => done.push("resize"));
    draw.mockImplementation(() => done.push("draw"));
    for (let i = 0; i < 400 && !fades.length; i += 1) play(30, 50);
    const step = done.indexOf("copy");
    expect(done.slice(step - 1, step + 3)).toEqual(["draw", "copy", "resize", "draw"]);
    expect(canvases()).toHaveLength(2);
    fades[0].onfinish?.();
    expect(canvases()).toHaveLength(1);
  });

  it("keeps the still and takes the control away where the waves can't be drawn", async () => {
    createWaves.mockResolvedValue(null);
    const { show } = await page();
    const element = wallpaper();
    await show(element);
    play(1000);
    expect(draw).not.toHaveBeenCalled();
    expect(element.childElementCount).toBe(0);
  });

  it("falls back to the still when the graphics context is lost, and recovers with it", async () => {
    const { show } = await page();
    await show(wallpaper());
    const lost = new Event("webglcontextlost", { cancelable: true });
    canvases()[0].dispatchEvent(lost);
    expect(lost.defaultPrevented).toBe(true);
    expect(canvases()[0].dataset.ready).toBeUndefined();
    expect(frames.size).toBe(0);
    canvases()[0].dispatchEvent(new Event("webglcontextrestored"));
    await vi.advanceTimersByTimeAsync(250);
    expect(createWaves).toHaveBeenCalledTimes(2);
    expect(canvases()[0].dataset.ready).toBe("true");
  });
});

describe("the runner's two judgements", () => {
  it("counts a wallpaper as covered only when no part of it is left in sight", async () => {
    const { isCovered } = await page();
    const screen = new DOMRect(0, 0, 1440, 900);
    const left = new DOMRect(12, 46, 702, 804);
    const right = new DOMRect(726, 46, 702, 804);
    expect(isCovered(screen, [])).toBe(false);
    expect(isCovered(screen, [left])).toBe(false);
    expect(isCovered(screen, [left, right])).toBe(true);
    expect(isCovered(screen, [new DOMRect(12, 46, 1416, 804)])).toBe(true);
    expect(isCovered(screen, [new DOMRect(48, 58, 1344, 780)])).toBe(false);
  });

  it("reads the screen's own refresh rate before calling a device slow", async () => {
    const { isStruggling } = await page();
    expect(isStruggling(Array(90).fill(33.3), 33.3)).toBe(false);
    expect(isStruggling(Array(90).fill(8.3), 8.3)).toBe(false);
    expect(isStruggling([...Array(88).fill(16.7), 100, 100], 16.7)).toBe(false);
    expect(isStruggling(Array(90).fill(50), 16.7)).toBe(true);
    expect(isStruggling(Array.from({ length: 90 }, (_, i) => (i % 2 ? 16.7 : 33.3)), 16.7)).toBe(true);
  });

  it("takes a steady 30 a second for a browser saving power, which fewer dots wouldn't help", async () => {
    const { isStruggling } = await page();
    expect(isStruggling(Array(90).fill(33.3), 16.7)).toBe(false);
    expect(isStruggling([...Array(85).fill(33.3), 16.7, 50, 16.7, 50, 33.3], 16.7)).toBe(false);
  });
});
