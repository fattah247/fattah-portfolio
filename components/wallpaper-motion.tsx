"use client";

import { setWallpaperMotion, useWallpaperDrawable, useWallpaperMotion } from "../lib/wallpaper/motion";
import { WallpaperMotionIcon } from "./icons";

/** The tray's pause button for the waves. It keeps its place but stays hidden until it works, and is gone where the waves can't be drawn. */
export function WallpaperMotionControl({ className = "" }: { className?: string }) {
  const motion = useWallpaperMotion();
  if (!useWallpaperDrawable()) return null;
  const playing = motion === "playing";
  return (
    <button
      aria-label={playing ? "Pause wallpaper" : "Play wallpaper"}
      className={`wallpaper-motion ${className}`.trim()}
      data-motion={motion ?? undefined}
      onClick={() => setWallpaperMotion(playing ? "still" : "playing")}
      style={motion ? undefined : { visibility: "hidden" }}
      type="button"
    >
      <WallpaperMotionIcon playing={playing} />
    </button>
  );
}
