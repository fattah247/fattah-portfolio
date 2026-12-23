import { useSyncExternalStore } from "react";

/** Whether the visitor's wallpaper moves. Their own choice wins; without one, reduced motion means still. */
export type WallpaperMotion = "playing" | "still";

const storageKey = "fattah.wallpaper.motion.v1";
const reducedMotion = () => (typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null);
const listeners = new Set<() => void>();
let chosen: WallpaperMotion | null = null;
let drawable = true;

function saved(): WallpaperMotion | null {
  try {
    const value = window.localStorage.getItem(storageKey);
    return value === "playing" || value === "still" ? value : null;
  } catch {
    return null;
  }
}

function changed() {
  listeners.forEach((listener) => listener());
}

export function onWallpaperMotion(listener: () => void) {
  listeners.add(listener);
  const fromOtherTab = (event: StorageEvent) => {
    if (event.key !== storageKey) return;
    chosen = null;
    listener();
  };
  const reduced = reducedMotion();
  window.addEventListener("storage", fromOtherTab);
  reduced?.addEventListener?.("change", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", fromOtherTab);
    reduced?.removeEventListener?.("change", listener);
  };
}

export function wallpaperMotion(): WallpaperMotion {
  return chosen ?? saved() ?? (reducedMotion()?.matches ? "still" : "playing");
}

export function setWallpaperMotion(motion: WallpaperMotion) {
  chosen = motion;
  try {
    window.localStorage.setItem(storageKey, motion);
  } catch {
    // Storage can be blocked; the choice still holds for this visit.
  }
  changed();
}

/** Where the waves can't be drawn there is nothing to pause, so the control goes away. */
export function setWallpaperDrawable(next: boolean) {
  if (drawable === next) return;
  drawable = next;
  changed();
}

/** Null until the page hydrates: the server can't know the visitor's choice, and nothing moves yet. */
export function useWallpaperMotion() {
  return useSyncExternalStore<WallpaperMotion | null>(onWallpaperMotion, wallpaperMotion, () => null);
}

export function useWallpaperDrawable() {
  return useSyncExternalStore(onWallpaperMotion, () => drawable, () => true);
}
