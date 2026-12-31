import { onWallpaperMotion, setWallpaperDrawable, wallpaperMotion } from "./motion";
import { onTheme, shownTheme } from "../theme";
import { createWaves, waveStart, type Waves } from "./waves";

/*
 * Runs the waves. The page can hold several wallpapers (desktop, Home, Recents, the evidence page),
 * but only one is ever on show, so there is one canvas and one clock: the canvas moves to the
 * wallpaper being shown and carries on from the same moment. Nothing is drawn while the tab is
 * hidden, while an app fills the screen, or while desktop windows cover the whole wallpaper.
 */

/** About 60 pictures a second: every frame of a usual screen, every other one of a 120 Hz screen. */
const frameGap = 12;
const coverCheck = 500;
const settleDelay = 150;
const stepFade = 800;
/** Shares of the full detail. A device that can't keep up steps down, and stays there. */
const details = [1, 0.6, 0.35];

let host: HTMLElement | null = null;
let canvas: HTMLCanvasElement | null = null;
let waves: Waves | null = null;
let preparing = false;
let listening = false;
let time = waveStart;
let last = 0;
let request = 0;
let timer = 0;
let checked = 0;
let level = 0;
let fitted = "";
let tick = 0;
let gaps: number[] = [];
/** The screen's own gap between frames (30, 60 or 120 a second), read once before the waves move. */
let refresh = 0;

const night = () => shownTheme() === "dark";

/**
 * Whether desktop windows leave nothing of the wallpaper in sight, judged at a grid of points. The
 * grid starts inside the thin gap a maximized window keeps and inside the bars at top and bottom, and
 * has no point in the middle, where two windows side by side leave a gap.
 */
export function isCovered(wallpaper: DOMRect, windows: DOMRect[]) {
  if (!windows.length) return false;
  for (let column = 0; column <= 11; column += 1) {
    for (let row = 0; row <= 8; row += 1) {
      const x = wallpaper.left + 24 + ((wallpaper.width - 48) * column) / 11;
      const y = wallpaper.top + 60 + ((wallpaper.height - 120) * row) / 8;
      if (!windows.some((rect) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom)) return false;
    }
  }
  return true;
}

/** Whether the device is missing frames, against the gap its screen keeps when nothing is drawn. */
export function isStruggling(frames: number[], refresh: number) {
  const middle = [...frames].sort((a, b) => a - b)[frames.length >> 1];
  // A steady 30 a second is the browser saving power, not a slow device: fewer dots would not help.
  const steady = middle < 36 && frames.filter((gap) => Math.abs(gap - middle) < 5).length > frames.length * 0.9;
  return !steady && frames.reduce((sum, gap) => sum + gap, 0) / frames.length > Math.max(refresh * 1.35, 21);
}

const onScreen = ':is(.portfolio-window, .contact-window, .evidence-sheet):is([data-window-state="active"], [data-window-state="clear"], [data-window-state="blurred"])';

function covered() {
  if (!host || document.documentElement.dataset.systemMode !== "computer") return false;
  return isCovered(host.getBoundingClientRect(), [...document.querySelectorAll(onScreen)].map((element) => element.getBoundingClientRect()));
}

function fit() {
  if (!host || !waves) return false;
  const { clientHeight: height, clientWidth: width } = host;
  if (!width || !height) return false;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  // The same question the still picture's source asks, so the two always show the same scene.
  const tall = window.matchMedia("(orientation: portrait)").matches;
  const next = [width, height, pixelRatio, tall, level].join();
  if (next !== fitted) waves.resize({ detail: details[level], height, pixelRatio, tall, width });
  fitted = next;
  return true;
}

/** Fewer dots stand in other places, so the last picture fades out over the new one instead of switching. */
function stepDown() {
  if (!canvas || !waves) return;
  waves.draw(time, night());
  const last = document.createElement("canvas");
  last.className = canvas.className;
  last.dataset.ready = "true";
  last.width = canvas.width;
  last.height = canvas.height;
  last.getContext("2d")?.drawImage(canvas, 0, 0);
  canvas.after(last);
  level += 1;
  fit();
  waves.draw(time, night());
  last.animate({ opacity: [1, 0] }, { duration: stepFade, easing: "ease-out" }).onfinish = () => last.remove();
}

function watchPace(now: number) {
  if (tick) gaps.push(Math.min(now - tick, 100));
  tick = now;
  if (!refresh && gaps.length === 12) {
    refresh = [...gaps].sort((a, b) => a - b)[3];
    gaps = [];
  }
  if (gaps.length < 90) return;
  if (level < details.length - 1 && isStruggling(gaps, refresh)) stepDown();
  gaps = [];
}

function frame(now: number) {
  request = window.requestAnimationFrame(frame);
  watchPace(now);
  if (!refresh) return;
  if (last && now - last < frameGap) return;
  if (last) time += Math.min(now - last, 100) / 1000;
  last = now;
  if (now - checked > coverCheck) {
    checked = now;
    if (covered()) { sync(); return; }
  }
  waves?.draw(time, night());
}

function sync() {
  window.cancelAnimationFrame(request);
  window.clearTimeout(timer);
  request = 0;
  last = 0;
  tick = 0;
  gaps = [];
  if (!host || document.hidden) return;
  if (!waves || !canvas) { prepare(); return; }
  if (covered()) { timer = window.setTimeout(sync, coverCheck); return; }
  if (canvas.parentElement !== host) host.append(canvas);
  // fit() measures the page while a new canvas is still see-through; without that it wouldn't fade in.
  if (!fit()) return;
  waves.draw(time, night());
  canvas.dataset.ready = "true";
  if (wallpaperMotion() === "playing") request = window.requestAnimationFrame(frame);
}

function prepare() {
  if (preparing) return;
  preparing = true;
  canvas ??= makeCanvas();
  const target = canvas;
  const begin = () => createWaves(target).catch(() => null).then((made) => {
    preparing = false;
    waves = made;
    fitted = "";
    setWallpaperDrawable(made !== null);
    if (made) sync();
  });
  // The page comes first: the waves are prepared once it has settled.
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(begin, { timeout: 1500 });
  else window.setTimeout(begin, 200);
}

function makeCanvas() {
  const made = document.createElement("canvas");
  made.className = "wallpaper-waves";
  made.setAttribute("aria-hidden", "true");
  made.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    delete made.dataset.ready;
    waves = null;
    window.cancelAnimationFrame(request);
    window.clearTimeout(timer);
  });
  made.addEventListener("webglcontextrestored", sync);
  return made;
}

/** Day and night swap at once, even while nothing moves or windows cover all but the edges. */
function nightfall() {
  if (waves && fitted) waves.draw(time, night());
  sync();
}

let settling = 0;
/** A resize redraws once it settles; until then the last frame is cropped to the new size. */
function settle() {
  window.clearTimeout(settling);
  settling = window.setTimeout(sync, settleDelay);
}

function listen() {
  if (listening) return;
  listening = true;
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("resize", settle);
  onWallpaperMotion(sync);
  onTheme(nightfall);
}

/** Puts the waves on this wallpaper until the returned function is called. */
export function showWaves(wallpaper: HTMLElement) {
  listen();
  host = wallpaper;
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(settle);
  observer?.observe(wallpaper);
  sync();
  return () => {
    observer?.disconnect();
    if (host !== wallpaper) return;
    host = null;
    sync();
  };
}
