"use client";

import { useEffect, useRef } from "react";
import { showWaves } from "../lib/wallpaper/tide";

/**
 * The desktop picture: a bright beach seen from above, with waves coming in. A still of the same
 * moment shows first, and stays where the waves can't be drawn; the moving canvas is added on top.
 * `showing` marks the one wallpaper on screen, because only one set of waves runs at a time.
 */
export function Wallpaper({ showing }: { showing: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (showing && ref.current) return showWaves(ref.current);
  }, [showing]);
  return (
    <div aria-hidden="true" className="environment-wallpaper" ref={ref}>
      <picture className="wallpaper-still">
        <source height="1600" media="(orientation: portrait)" srcSet="/wallpaper/waves-tall.webp" width="1600" />
        {/* A plain image: Next's image optimisation is metered. */}
        <img alt="" decoding="async" fetchPriority="high" height="1280" src="/wallpaper/waves-wide.webp" width="3072" />
      </picture>
    </div>
  );
}
