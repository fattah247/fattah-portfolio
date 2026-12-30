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
 * The headings a screen reader can reach, with the level their tag gives. jsdom has no CSS, so the
 * surface the stylesheet hides in this mode (display: none) is left out here by hand.
 */
function exposedHeadings() {
  const offMode = document.documentElement.dataset.systemMode === "computer" ? ".system-home-screen" : ".desktop-surface";
  return Array.from(document.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6"))
    .filter((heading) => !heading.closest(`[aria-hidden="true"], [inert], ${offMode}`))
    .map((heading) => ({ level: Number(heading.tagName.slice(1)), text: heading.textContent?.trim() }));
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

    // Behind Contact the title is an h2: a new element, so it is looked up again.
    const caseLink = screen.getByRole("heading", { name: "Engineering cases", level: 2 }).closest("section")!.querySelector<HTMLElement>(".blue-key")!;
    caseLink.focus();
    act(() => vi.advanceTimersByTime(200));
    expect(document.activeElement).toBe(caseLink);
  });

  it("keeps the focus on a background window's title as the window comes forward and its title becomes the h1", () => {
    renderSite();
    const taskbar = within(screen.getByRole("navigation", { name: "System taskbar" }));
    fireEvent.click(taskbar.getByRole("button", { name: /Open Projects\. Not running/i }));
    fireEvent.click(taskbar.getByRole("button", { name: /Open Product Links\. Not running/i }));
    act(() => vi.advanceTimersByTime(200));

    act(() => screen.getByRole("heading", { name: "Engineering cases", level: 2 }).focus());
    act(() => vi.advanceTimersByTime(200));
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Engineering cases", level: 1 }));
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

  it.each([["computer", 1440, 900], ["tablet", 768, 1024], ["phone", 390, 844]])("levels headings by their tag alone, one h1 in each view (%s)", (mode, width, height) => {
    viewport(width, height, mode === "computer");
    render(<WorkspaceManagerProvider><PortfolioHeader /><CounterfactualHome githubProjects={[{ description: "Track item expiration dates.", displayName: "Xpire", homepageUrl: null, id: "Xpire", language: "JavaScript", previewImageUrl: "https://opengraph.githubassets.com/portfolio/fattah247/Xpire", readmeExcerpt: "A small inventory tool.", repositoryUrl: "https://github.com/fattah247/Xpire", topics: [], updatedAt: "2026-02-16T21:41:30Z", updatedLabel: "Feb 2026" }]} githubProjectsSource="github" /></WorkspaceManagerProvider>);
    const wait = () => act(() => vi.advanceTimersByTime(400));
    wait();
    const views: string[][] = [];
    const look = () => {
      expect(document.querySelectorAll("[aria-level]")).toHaveLength(0);
      views.push(topLevel() as string[]);
    };
    const home = () => {
      if (mode === "phone") fireEvent.click(within(screen.getByRole("navigation", { name: "Phone system navigation" })).getByRole("button", { name: "Home" }));
      wait();
    };
    const launch = (app: string) => {
      fireEvent.click(document.querySelector<HTMLButtonElement>(`.taskbar-app[data-app="${app}"], .tablet-shelf [data-app="${app}"], .system-launcher-app[data-app="${app}"]`)!);
      wait();
    };

    look();
    // On Home the page's own name is the first heading a screen reader meets.
    expect(exposedHeadings()[0]).toEqual({ level: 1, text: "Muhammad A. Fattah" });
    launch("work");
    look();
    fireEvent.click(within(screen.getByRole("region", { name: "Projects window" })).getByRole("link", { name: /Open Xpire/ }), { detail: 0 });
    wait();
    look();
    home();
    launch("experience");
    look();
    home();
    launch("contact");
    look();
    fireEvent.click(document.querySelector<HTMLButtonElement>('button[aria-label="Recents"]')!);
    wait();
    look();
    expect(views).toEqual([["Muhammad A. Fattah"], ["Engineering cases"], ["Xpire"], ["Muhammad A. Fattah"], ["Muhammad A. Fattah"], ["Recents"]]);
  });

  it.each(["/#contact", "/#selected-work"])("gives a direct load of %s the tab title that opening it from Home gives", (address) => {
    const app = address === "/#contact" ? "contact" : "work";
    document.title = "";
    renderSite();
    fireEvent.click(document.querySelector<HTMLButtonElement>(`.taskbar-app[data-app="${app}"]`)!);
    act(() => vi.advanceTimersByTime(400));
    const opened = document.title;
    cleanup();

    document.title = "";
    window.history.replaceState(null, "", address);
    renderSite();
    act(() => vi.advanceTimersByTime(400));
    expect(opened).toBe(app === "contact" ? "Contact · Muhammad A. Fattah" : "Projects · Muhammad A. Fattah");
    expect(document.title).toBe(opened);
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
