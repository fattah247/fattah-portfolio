import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CounterfactualHome } from "./counterfactual-home";
import { PortfolioHeader } from "./portfolio-header";
import { WorkspaceManagerProvider } from "./workspace-manager";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn() }),
}));

function viewport(width: number, height: number, desktop: boolean) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn((query: string) => ({
      addEventListener: vi.fn(),
      matches: desktop ? query.includes("hover: hover") || query.includes("pointer: fine") : query.includes("pointer: coarse"),
      media: query,
      removeEventListener: vi.fn(),
    })),
  });
}

/**
 * The headings a screen reader can reach, with the level it announces. jsdom has no CSS, so the
 * surface the stylesheet hides in this mode (display: none) is left out here by hand.
 */
function exposedHeadings() {
  const offMode = document.documentElement.dataset.systemMode === "computer" ? ".system-home-screen" : ".desktop-surface";
  return Array.from(document.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6"))
    .filter((heading) => !heading.closest(`[aria-hidden="true"], [inert], ${offMode}`))
    .map((heading) => ({ level: Number(heading.getAttribute("aria-level") ?? heading.tagName.slice(1)), text: heading.textContent?.trim() }));
}

const topLevel = () => exposedHeadings().filter((heading) => heading.level === 1).map((heading) => heading.text);

function renderSite() {
  render(<WorkspaceManagerProvider><PortfolioHeader /><CounterfactualHome /></WorkspaceManagerProvider>);
  act(() => vi.advanceTimersByTime(20));
}

describe("window headings and focus", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    viewport(1440, 900, true);
    Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: vi.fn() });
    window.history.replaceState(null, "", "/");
  });

  afterEach(() => {
    cleanup();
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it("gives each desktop view one h1: the name on the desktop, then the front window's title", () => {
    renderSite();
    expect(topLevel()).toEqual(["Muhammad A. Fattah"]);
    const taskbar = within(screen.getByRole("navigation", { name: "System taskbar" }));

    fireEvent.click(taskbar.getByRole("button", { name: /Open Projects\. Not running/i }));
    act(() => vi.advanceTimersByTime(200));
    expect(topLevel()).toEqual(["Engineering cases"]);

    fireEvent.click(taskbar.getByRole("button", { name: /Open Contact\. Not running/i }));
    act(() => vi.advanceTimersByTime(200));
    expect(topLevel()).toEqual(["Muhammad A. Fattah"]);
    expect(document.activeElement?.closest(".contact-window")).toBeTruthy();
    expect(exposedHeadings()).toContainEqual({ level: 2, text: "Engineering cases" });
  });

  it.each([["computer", 1440, 900], ["tablet", 768, 1024], ["phone", 390, 844]])("names the Projects list \"Engineering cases\" for a screen reader (%s)", (mode, width, height) => {
    viewport(width, height, mode === "computer");
    window.history.replaceState(null, "", "/#selected-work");
    renderSite();
    act(() => vi.advanceTimersByTime(400));
    expect(document.documentElement.dataset.systemMode).toBe(mode);
    expect(topLevel()).toEqual(["Engineering cases"]);
  });

  it("puts focus on the title of a window that opens, and leaves it alone when a window only comes forward", () => {
    renderSite();
    const taskbar = within(screen.getByRole("navigation", { name: "System taskbar" }));

    fireEvent.click(taskbar.getByRole("button", { name: /Open Projects\. Not running/i }));
    act(() => vi.advanceTimersByTime(200));
    const projectsTitle = screen.getByRole("heading", { name: "Engineering cases" });
    expect(document.activeElement).toBe(projectsTitle);

    fireEvent.click(taskbar.getByRole("button", { name: /Open Contact\. Not running/i }));
    act(() => vi.advanceTimersByTime(200));
    expect(document.activeElement?.hasAttribute("data-window-title")).toBe(true);
    expect(document.activeElement?.closest(".contact-window")).toBeTruthy();

    const caseLink = projectsTitle.closest("section")!.querySelector<HTMLElement>(".blue-key")!;
    caseLink.focus();
    act(() => vi.advanceTimersByTime(200));
    expect(document.activeElement).toBe(caseLink);
  });

  it("gives Recents its own h1 on the desktop, with or without a window open", () => {
    renderSite();
    const taskbar = within(screen.getByRole("navigation", { name: "System taskbar" }));
    fireEvent.click(taskbar.getByRole("button", { name: "Recents" }));
    act(() => vi.advanceTimersByTime(200));
    expect(topLevel()).toEqual(["Recents"]);

    fireEvent.click(taskbar.getByRole("button", { name: "Recents" }));
    act(() => vi.advanceTimersByTime(200));
    fireEvent.click(taskbar.getByRole("button", { name: /Open Projects\. Not running/i }));
    act(() => vi.advanceTimersByTime(200));
    fireEvent.click(taskbar.getByRole("button", { name: "Recents" }));
    act(() => vi.advanceTimersByTime(200));
    expect(topLevel()).toEqual(["Recents"]);
  });

  it("gives Recents its own h1 on a phone", () => {
    viewport(390, 844, false);
    renderSite();
    const phone = within(screen.getByRole("navigation", { name: "Phone system navigation" }));
    fireEvent.click(phone.getByRole("button", { name: "Recents" }));
    act(() => vi.advanceTimersByTime(200));
    expect(topLevel()).toEqual(["Recents"]);
    fireEvent.click(phone.getByRole("button", { name: "Home" }));
    act(() => vi.advanceTimersByTime(200));
    expect(topLevel()).toEqual(["Muhammad A. Fattah"]);
  });
});
