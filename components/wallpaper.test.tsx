import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const key = "fattah.wallpaper.motion.v1";
let reduced = false;

async function load() {
  vi.resetModules();
  const [{ WallpaperMotionControl }, { Wallpaper }, motion] = await Promise.all([import("./wallpaper-motion"), import("./wallpaper"), import("../lib/wallpaper/motion")]);
  return { ...motion, Wallpaper, WallpaperMotionControl };
}

beforeEach(() => {
  reduced = false;
  vi.stubGlobal("matchMedia", (query: string) => ({ addEventListener() {}, matches: query.includes("reduced-motion") && reduced, removeEventListener() {} }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("wallpaper", () => {
  it("sends the still with the page, hidden from assistive technology and with its size", async () => {
    const { Wallpaper } = await load();
    const html = renderToString(<Wallpaper showing />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('src="/wallpaper/waves-wide.webp"');
    expect(html).toContain('srcSet="/wallpaper/waves-tall.webp"');
    expect(html).toMatch(/<img alt=""[^>]*height="1280"[^>]*width="3072"/);
    expect(html).not.toContain("<canvas");
  });

  it("keeps the still, and offers no pause, in a browser without WebGL", async () => {
    const { Wallpaper, WallpaperMotionControl } = await load();
    render(<><WallpaperMotionControl /><Wallpaper showing /></>);
    expect(screen.getByRole("button", { name: "Pause wallpaper" })).toBeTruthy();
    await vi.waitFor(() => expect(screen.queryByRole("button")).toBeNull());
    expect(document.querySelector("canvas")).toBeNull();
    expect(document.querySelector(".wallpaper-still img")).toBeTruthy();
  });
});

describe("wallpaper pause button", () => {
  it("is not offered before the page runs, when nothing moves and a press does nothing", async () => {
    const { WallpaperMotionControl } = await load();
    const html = renderToString(<WallpaperMotionControl />);
    expect(html).toContain('style="visibility:hidden"');
    expect(html).not.toContain("title=");
    render(<WallpaperMotionControl />);
    expect(screen.getByRole("button", { name: "Pause wallpaper" }).getAttribute("style")).toBeNull();
  });

  it("says what a press does, and remembers the choice", async () => {
    const { WallpaperMotionControl } = await load();
    render(<WallpaperMotionControl />);
    fireEvent.click(screen.getByRole("button", { name: "Pause wallpaper" }));
    expect(screen.getByRole("button", { name: "Play wallpaper" })).toBeTruthy();
    expect(localStorage.getItem(key)).toBe("still");
    cleanup();
    const again = await load();
    render(<again.WallpaperMotionControl />);
    fireEvent.click(screen.getByRole("button", { name: "Play wallpaper" }));
    expect(localStorage.getItem(key)).toBe("playing");
  });

  it("starts still under reduced motion, unless the visitor chose otherwise", async () => {
    reduced = true;
    const { wallpaperMotion } = await load();
    expect(wallpaperMotion()).toBe("still");
    localStorage.setItem(key, "playing");
    expect(wallpaperMotion()).toBe("playing");
  });

  it("still works when storage is blocked", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    const { WallpaperMotionControl } = await load();
    render(<WallpaperMotionControl />);
    fireEvent.click(screen.getByRole("button", { name: "Pause wallpaper" }));
    expect(screen.getByRole("button", { name: "Play wallpaper" })).toBeTruthy();
  });
});
