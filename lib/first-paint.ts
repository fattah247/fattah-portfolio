/**
 * Sets the theme, device mode, surface and app on <html> before the first paint, by the same rules as
 * `capabilitiesForViewport` and `decodeWorkspaceRoute`. It ships as text, so it can use nothing outside itself.
 */
function setFirstPaint() {
  try {
    let choice: string | null = null;
    try { choice = window.localStorage.getItem("fattah.theme.v1"); } catch { /* Blocked storage: follow the device. */ }
    const dark = choice === "dark" || (choice !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (!width) return;
    const touchFirst = window.matchMedia("(pointer: coarse)").matches && !window.matchMedia("(hover: hover)").matches;
    const landscapePhone = touchFirst && width > height && width <= 960 && height <= 500;
    const path = window.location.pathname.split("/").filter(Boolean);
    // /#contact and /#selected-work stay on Home: the server's page has no window for them yet.
    let app = "none";
    if (path[0] === "brief") app = "experience";
    else if (path[0] === "products") app = "products";
    else if (path[0] === "evidence" || ((path[0] === "case" || path[0] === "projects") && path[1])) app = "work";
    const root = document.documentElement.dataset;
    root.systemMode = width <= 600 || landscapePhone ? "phone" : width <= 1100 || touchFirst ? "tablet" : "computer";
    root.systemSurface = app === "none" ? "home" : "application";
    root.systemApp = app;
  } catch {
    // The page still sets all three when it hydrates.
  }
}

export const firstPaintScript = `(${setFirstPaint.toString()})()`;
