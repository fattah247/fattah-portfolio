import { useEffect, type ComponentProps, type ReactElement } from "react";
import { flushSync } from "react-dom";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CounterfactualHome } from "./counterfactual-home";
import { PortfolioHeader } from "./portfolio-header";
import { SystemShell } from "./system-shell";
import { useWorkspaceManager, WorkspaceManagerProvider } from "./workspace-manager";
import { scenarios } from "../lib/scenarios";
import { loadGithubProjects } from "../lib/github-project-loader";
import type { GithubProject } from "../lib/github-projects";

const push = vi.fn();

const githubProjects: GithubProject[] = [
  {
    description: "Android security lab for device-risk checks and request signing.",
    displayName: "TrustGate Android",
    homepageUrl: null,
    id: "trustgate-android",
    language: "Kotlin",
    previewImageUrl: "https://opengraph.githubassets.com/portfolio/fattah247/trustgate-android",
    readmeExcerpt: "Device-risk checks, request signing, and audit-style events stay inspectable in one Android lab.",
    repositoryUrl: "https://github.com/fattah247/trustgate-android",
    topics: ["android"],
    updatedAt: "2026-05-31T01:06:25Z",
    updatedLabel: "May 2026",
  },
  {
    description: "Track item expiration dates.",
    displayName: "Xpire",
    homepageUrl: "https://xpire.example.com/",
    id: "Xpire",
    language: "JavaScript",
    previewImageUrl: "https://opengraph.githubassets.com/portfolio/fattah247/Xpire",
    readmeExcerpt: "A small inventory tool for items that expire.",
    repositoryUrl: "https://github.com/fattah247/Xpire",
    topics: ["reminders"],
    updatedAt: "2026-02-16T21:41:30Z",
    updatedLabel: "Feb 2026",
  },
];

const rollingGithubProjects: GithubProject[] = [
  ...githubProjects,
  {
    description: "IDX filing analysis automation system.",
    displayName: "Stock Triage",
    homepageUrl: null,
    id: "Stock-Triage",
    language: "Python",
    previewImageUrl: "https://opengraph.githubassets.com/portfolio/fattah247/Stock-Triage",
    readmeExcerpt: "A local workflow for collecting and reviewing public IDX filings.",
    repositoryUrl: "https://github.com/fattah247/Stock-Triage",
    topics: ["finance"],
    updatedAt: "2026-04-20T07:12:21Z",
    updatedLabel: "Apr 2026",
  },
];

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useRouter: () => ({ push }),
}));

vi.mock("../lib/github-project-loader", () => ({
  loadGithubProjects: vi.fn(async () => ({ projects: [], source: "fallback" })),
}));

function installBrowserStubs(reducedMotion = false) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 960 });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn((query: string) => ({
      addEventListener: vi.fn(),
      matches: query.includes("prefers-reduced-motion") ? reducedMotion : false,
      media: query,
      removeEventListener: vi.fn(),
    })),
  });
  Object.defineProperty(HTMLElement.prototype, "hasPointerCapture", { configurable: true, value: vi.fn(() => false) });
  Object.defineProperty(HTMLElement.prototype, "releasePointerCapture", { configurable: true, value: vi.fn() });
  Object.defineProperty(HTMLElement.prototype, "setPointerCapture", { configurable: true, value: vi.fn() });
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: vi.fn() });
  Object.defineProperty(window, "scrollTo", { configurable: true, value: vi.fn() });
}

function activeSelectedWindow() {
  return document.querySelector<HTMLElement>('.workspace-work-window[data-active-window="true"]')!;
}

function openWorkFromDesktop() {
  fireEvent.click(screen.getByRole("link", { name: "Projects" }));
}

function ContactLauncherHarness() {
  const workspace = useWorkspaceManager();
  useEffect(() => workspace.registerAppLauncher("contact", () => workspace.openWindow("contact")), [workspace]);
  if (!workspace.isOpen("contact")) return null;
  return (
    <section aria-label="Contact" data-active-window={workspace.activeWindow === "contact"} role="dialog">
      Contact application
    </section>
  );
}

describe("CounterfactualHome", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installBrowserStubs();
    push.mockReset();
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  afterEach(() => {
    cleanup();
    delete document.documentElement.dataset.systemMode;
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it("renders a usable workspace immediately without a blocking intro", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);

    expect(screen.queryByRole("region", { name: "Opening portfolio workspace" })).toBeNull();
    expect(screen.getByRole("region", { name: "Desktop" })).toBeTruthy();
    expect(document.querySelector(".environment-wallpaper")?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.queryByText("Second Attempt")).toBeNull();
    expect(screen.queryByRole("link", { name: "Selected work" })).toBeNull();
    expect(document.querySelector(".desktop-object-copy small")).toBeNull();
    expect(screen.queryByRole("region", { name: "Projects window" })).toBeNull();
    openWorkFromDesktop();
    expect(screen.getByRole("region", { name: "Projects window" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Engineering cases" })).toBeTruthy();
  });

  it("restores desktop shortcut positions for the current browser session", () => {
    window.sessionStorage.setItem("fattah.desktop.shortcuts.v1", JSON.stringify({
      "surface-work": { x: 36, y: 20 },
    }));

    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);
    act(() => vi.runOnlyPendingTimers());

    const workShortcut = screen.getByRole("link", { name: "Projects" });
    expect(workShortcut.style.getPropertyValue("--desktop-offset-x")).toBe("36px");
    expect(workShortcut.style.getPropertyValue("--desktop-offset-y")).toBe("20px");
  });

  it("reveals the native grab affordance only after a desktop shortcut stays hovered and still", () => {
    document.documentElement.dataset.systemMode = "computer";
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);

    const workShortcut = screen.getByRole("link", { name: "Projects" });
    expect(workShortcut.getAttribute("data-grab-ready")).toBeNull();

    fireEvent.pointerEnter(workShortcut, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(1_199));
    expect(workShortcut.getAttribute("data-grab-ready")).toBeNull();

    act(() => vi.advanceTimersByTime(1));
    expect(workShortcut.getAttribute("data-grab-ready")).toBe("true");

    fireEvent.pointerMove(workShortcut, { clientX: 80, clientY: 80, pointerType: "mouse" });
    expect(workShortcut.getAttribute("data-grab-ready")).toBeNull();
    act(() => vi.advanceTimersByTime(1_200));
    expect(workShortcut.getAttribute("data-grab-ready")).toBe("true");

    fireEvent.pointerLeave(workShortcut, { pointerType: "mouse" });
    expect(workShortcut.getAttribute("data-grab-ready")).toBeNull();
  });

  it("moves a desktop shortcut without opening it and persists its position and stack order", () => {
    document.documentElement.dataset.systemMode = "computer";
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);

    const board = screen.getByLabelText("Portfolio desktop shortcuts");
    const workShortcut = screen.getByRole("link", { name: "Projects" });
    vi.spyOn(board, "getBoundingClientRect").mockReturnValue({
      bottom: 700, height: 700, left: 0, right: 1000, top: 0, width: 1000, x: 0, y: 0, toJSON: () => ({}),
    });
    vi.spyOn(workShortcut, "getBoundingClientRect").mockReturnValue({
      bottom: 168, height: 136, left: 32, right: 180, top: 32, width: 148, x: 32, y: 32, toJSON: () => ({}),
    });

    fireEvent.pointerDown(workShortcut, { button: 0, clientX: 100, clientY: 100, pointerId: 7 });
    fireEvent.pointerMove(workShortcut, { clientX: 180, clientY: 160, pointerId: 7 });
    fireEvent.pointerUp(workShortcut, { clientX: 180, clientY: 160, pointerId: 7 });
    fireEvent.click(workShortcut);

    expect(screen.queryByRole("region", { name: "Projects window" })).toBeNull();
    const savedOffsets = JSON.parse(window.sessionStorage.getItem("fattah.desktop.shortcuts.v1") ?? "{}");
    expect(savedOffsets["surface-work"]).toEqual({ x: 80, y: 60, z: 1 });
    expect(workShortcut.style.zIndex).toBe("1");
  });

  it("nudges a dropped desktop shortcut clear of the identity accessory or another shortcut", () => {
    document.documentElement.dataset.systemMode = "computer";
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);

    const board = screen.getByLabelText("Portfolio desktop shortcuts");
    const identity = document.querySelector<HTMLElement>(".desktop-identity")!;
    const workShortcut = screen.getByRole("link", { name: "Projects" });
    vi.spyOn(board, "getBoundingClientRect").mockReturnValue({
      bottom: 700, height: 700, left: 0, right: 1000, top: 0, width: 1000, x: 0, y: 0, toJSON: () => ({}),
    });
    vi.spyOn(identity, "getBoundingClientRect").mockReturnValue({
      bottom: 240, height: 200, left: 680, right: 960, top: 40, width: 280, x: 680, y: 40, toJSON: () => ({}),
    });
    vi.spyOn(workShortcut, "getBoundingClientRect").mockReturnValue({
      bottom: 168, height: 136, left: 32, right: 180, top: 32, width: 148, x: 32, y: 32, toJSON: () => ({}),
    });

    // Drag the shortcut (width 148, baseLeft 32) so its right edge (32 + 620 + 148 = 800) overlaps identity (left 680, margin 8 -> 672).
    fireEvent.pointerDown(workShortcut, { button: 0, clientX: 100, clientY: 100, pointerId: 9 });
    fireEvent.pointerMove(workShortcut, { clientX: 720, clientY: 120, pointerId: 9 });
    fireEvent.pointerUp(workShortcut, { clientX: 720, clientY: 120, pointerId: 9 });

    const savedOffsets = JSON.parse(window.sessionStorage.getItem("fattah.desktop.shortcuts.v1") ?? "{}");
    // Nudged to the left of identity: left = 672 - 148 = 524 -> offset.x = 524 - 32 = 492.
    expect(savedOffsets["surface-work"]).toEqual({ x: 492, y: 20, z: 1 });
  });

  it("keeps two shortcuts pushed back onto a shrinking desktop from landing on each other", () => {
    document.documentElement.dataset.systemMode = "computer";
    window.sessionStorage.setItem("fattah.desktop.shortcuts.v1", JSON.stringify({
      "surface-work": { x: 500, y: 400, z: 1 },
      "surface-experience": { x: 500, y: 400, z: 2 },
    }));
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);

    const board = screen.getByLabelText("Portfolio desktop shortcuts");
    vi.spyOn(board, "getBoundingClientRect").mockReturnValue({
      bottom: 300, height: 300, left: 0, right: 400, top: 0, width: 400, x: 0, y: 0, toJSON: () => ({}),
    });
    // Both rest at (32, 32) and are drawn at their offset, which starts past the board's bottom-right corner.
    for (const name of ["Projects", "Experience"]) {
      const shortcut = screen.getByRole("link", { name });
      vi.spyOn(shortcut, "getBoundingClientRect").mockImplementation(() => {
        const left = 32 + parseFloat(shortcut.style.getPropertyValue("--desktop-offset-x") || "0");
        const top = 32 + parseFloat(shortcut.style.getPropertyValue("--desktop-offset-y") || "0");
        return { bottom: top + 136, height: 136, left, right: left + 148, top, width: 148, x: left, y: top, toJSON: () => ({}) };
      });
    }

    act(() => vi.advanceTimersByTime(50));
    act(() => { window.dispatchEvent(new Event("resize")); });

    const saved = JSON.parse(window.sessionStorage.getItem("fattah.desktop.shortcuts.v1") ?? "{}");
    const box = (offset: { x: number; y: number }) => ({ left: 32 + offset.x, top: 32 + offset.y, right: 32 + offset.x + 148, bottom: 32 + offset.y + 136 });
    const work = box(saved["surface-work"]);
    const experience = box(saved["surface-experience"]);
    for (const placed of [work, experience]) {
      expect(placed.left).toBeGreaterThanOrEqual(0);
      expect(placed.right).toBeLessThanOrEqual(400);
      expect(placed.top).toBeGreaterThanOrEqual(0);
      expect(placed.bottom).toBeLessThanOrEqual(300);
    }
    const overlap = work.left < experience.right && work.right > experience.left && work.top < experience.bottom && work.bottom > experience.top;
    expect(overlap).toBe(false);
  });

  it("names the app that remains when the tablet divider closes the other side", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1100 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
    const clientWidth = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1100);
    function PairHarness() {
      const workspace = useWorkspaceManager();
      return <button onClick={() => { workspace.openWindow("work"); workspace.openWindow("experience"); workspace.setPaired(true); }} type="button">Pair</button>;
    }
    render(
      <WorkspaceManagerProvider>
        <SystemShell />
        <CounterfactualHome />
        <PairHarness />
      </WorkspaceManagerProvider>,
    );
    act(() => vi.advanceTimersByTime(20));
    fireEvent.click(screen.getByRole("button", { name: "Pair" }));
    act(() => vi.advanceTimersByTime(20));
    window.history.replaceState(null, "", "/#selected-work");

    // Pushed to the left edge: Projects closes and Experience has the screen.
    const divider = screen.getByRole("separator", { name: "Divider between Projects and Experience" });
    fireEvent.pointerDown(divider, { button: 0, clientX: 550, isPrimary: true, pointerId: 5, timeStamp: 0 });
    fireEvent.pointerMove(divider, { clientX: 40, pointerId: 5, timeStamp: 50 });
    fireEvent.pointerUp(divider, { clientX: 20, pointerId: 5, timeStamp: 60 });
    act(() => vi.advanceTimersByTime(20));

    expect(window.location.pathname).toBe("/brief");
    expect(document.title).toContain("Experience and CV");
    clientWidth.mockRestore();
  });

  it("takes the desktop shortcuts and card links out of the Tab order while a window is in front, and returns them with the desktop", () => {
    document.documentElement.dataset.systemMode = "computer";
    render(<WorkspaceManagerProvider><SystemShell /><CounterfactualHome /></WorkspaceManagerProvider>);
    act(() => vi.advanceTimersByTime(20));
    const shortcuts = () => Array.from(document.querySelectorAll<HTMLElement>(".desktop-object, .desktop-identity a"));
    expect(shortcuts().length).toBeGreaterThan(0);
    expect(shortcuts().every((item) => item.getAttribute("tabindex") === null)).toBe(true);

    const taskbar = within(screen.getByRole("navigation", { name: "System taskbar" }));
    fireEvent.click(taskbar.getByRole("button", { name: /Open Projects\. Not running/i }));
    expect(shortcuts().every((item) => item.getAttribute("tabindex") === "-1" && !item.closest("[inert]"))).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Show desktop" }));
    expect(shortcuts().every((item) => item.getAttribute("tabindex") === null)).toBe(true);

    // Arrow keys still move between shortcuts once one has focus.
    const icons = Array.from(document.querySelectorAll<HTMLElement>(".desktop-object"));
    icons[0].focus();
    fireEvent.keyDown(screen.getByLabelText("Portfolio desktop shortcuts"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(icons[1]);
  });

  it("brings a blurred desktop window forward with one click, or when Tab lands in it", () => {
    document.documentElement.dataset.systemMode = "computer";
    render(<WorkspaceManagerProvider><SystemShell /><CounterfactualHome /></WorkspaceManagerProvider>);
    act(() => vi.advanceTimersByTime(20));
    const taskbar = within(screen.getByRole("navigation", { name: "System taskbar" }));
    const openAll = () => {
      for (const name of ["Projects", "Experience", "Product Links"]) fireEvent.click(taskbar.getByRole("button", { name: new RegExp(`^Open ${name}`, "i") }));
      act(() => vi.advanceTimersByTime(50));
    };
    const projects = () => document.querySelector<HTMLElement>(".workspace-work-window")!;

    openAll();
    expect(projects().getAttribute("data-window-state")).toBe("blurred");
    expect(projects().hasAttribute("inert")).toBe(false);
    fireEvent.pointerDown(projects(), { button: 0 });
    expect(projects().getAttribute("data-window-state")).toBe("active");

    // Experience and Product Links come in front again; Projects falls behind both.
    fireEvent.click(taskbar.getByRole("button", { name: /^Switch to Experience/i }));
    fireEvent.click(taskbar.getByRole("button", { name: /^Switch to Product Links/i }));
    act(() => vi.advanceTimersByTime(50));
    expect(projects().getAttribute("data-window-state")).toBe("blurred");
    act(() => projects().focus());
    expect(projects().getAttribute("data-window-state")).toBe("active");
  });

  it("keeps the immediate workspace contract when reduced motion is requested", () => {
    installBrowserStubs(true);
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);

    expect(screen.queryByRole("region", { name: "Opening portfolio workspace" })).toBeNull();
    openWorkFromDesktop();
    expect(screen.getByRole("region", { name: "Projects window" })).toBeTruthy();
  });

  it("keeps the full Work journey discoverable from the identity to a selected entry", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);
    openWorkFromDesktop();

    expect(screen.getByRole("heading", { name: "Engineering cases" })).toBeTruthy();

    fireEvent.click(screen.getByRole("link", { name: "Break the payment" }));
    expect(document.querySelector('.workspace-work-window[data-view="full-case"]')).toBeTruthy();
    expect(screen.getByRole("heading", { name: scenarios[0].title })).toBeTruthy();
  });

  it("keeps the Projects narrative ordered and exposes stable section and container hooks", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome githubProjects={rollingGithubProjects} /></WorkspaceManagerProvider>);
    openWorkFromDesktop();

    const projectsWindow = screen.getByRole("region", { name: "Projects window" });
    const workIndex = projectsWindow.querySelector<HTMLElement>(".projects-index")!;
    const sideProjects = projectsWindow.querySelector<HTMLElement>(".github-projects-index")!;
    const projectRail = sideProjects.querySelector<HTMLOListElement>(".github-project-ledger")!;

    expect(workIndex).toBeTruthy();
    expect(within(workIndex).getByRole("heading", { name: "Engineering cases" })).toBeTruthy();
    const rows = Array.from(workIndex.querySelectorAll<HTMLElement>(".case-row"));
    expect(rows.map((row) => row.dataset.case)).toEqual(scenarios.map((scenario) => scenario.slug));
    for (const [index, row] of rows.entries()) {
      const { category, play, question, slug } = scenarios[index];
      expect(within(row).getByRole("heading", { level: 2 }).textContent).toBe(question);
      expect(within(row).getByText(category)).toBeTruthy();
      // The picture opens the case too, but only the key is a stop for the keyboard and a screen reader.
      const links = within(row).getAllByRole("link");
      expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([[play, `/case/${slug}`]]);
      const picture = row.querySelector<HTMLAnchorElement>("a.picture")!;
      expect([picture.tabIndex, picture.getAttribute("aria-hidden"), picture.getAttribute("href")]).toEqual([-1, "true", `/case/${slug}`]);
    }
    expect(projectsWindow.textContent).not.toMatch(/Three small public cases|Role history, scope|Case \d of|Spring Boot|Open case/);

    expect(sideProjects).toBeTruthy();
    expect(sideProjects.classList.contains("github-projects-index")).toBe(true);
    expect(projectRail).toBeTruthy();
    expect(projectRail.getAttribute("aria-label")).toMatch(/project/i);
    expect(projectRail.classList.contains("github-project-ledger")).toBe(true);
  });

  it("labels Side projects with its live count and renders each repository item once", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome githubProjects={rollingGithubProjects} /></WorkspaceManagerProvider>);
    openWorkFromDesktop();

    const projectsWindow = screen.getByRole("region", { name: "Projects window" });
    const sideProjects = projectsWindow.querySelector<HTMLElement>(".github-projects-index")!;
    expect(within(sideProjects).getByRole("heading", { name: /Side projects/i })).toBeTruthy();
    expect(within(sideProjects).getByText(new RegExp(`\\b${rollingGithubProjects.length}\\s+(?:public\\s+)?(?:projects|repos)\\b`, "i"))).toBeTruthy();

    const projectLinks = within(sideProjects).getAllByRole("link").filter((link) => link.getAttribute("href")?.startsWith("/projects/"));
    expect(projectLinks).toHaveLength(rollingGithubProjects.length);
    expect(new Set(projectLinks.map((link) => link.getAttribute("href"))).size).toBe(rollingGithubProjects.length);
    for (const project of rollingGithubProjects) {
      expect(projectLinks.filter((link) => link.getAttribute("href") === `/projects/${encodeURIComponent(project.id)}`)).toHaveLength(1);
    }
    expect(sideProjects.textContent).toContain(rollingGithubProjects[0].description);
    expect(sideProjects.textContent).toContain(`Updated ${rollingGithubProjects[0].updatedLabel}`);
    expect(sideProjects.querySelector(".github-project-image")).toBeNull();
  });

  it("opens live GitHub repositories as previews inside the existing Projects app", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome githubProjects={githubProjects} githubProjectsSource="github" /></WorkspaceManagerProvider>);
    openWorkFromDesktop();

    const projectsWindow = screen.getByRole("region", { name: "Projects window" });
    expect(within(projectsWindow).getByRole("heading", { name: "Side projects" })).toBeTruthy();
    expect(within(projectsWindow).getByRole("link", { name: /public repos? on GitHub/ })).toBeTruthy();

    fireEvent.click(within(projectsWindow).getByRole("link", { name: /TrustGate Android/i }));

    expect(projectsWindow.getAttribute("data-view")).toBe("github-project");
    expect(within(projectsWindow).getByRole("heading", { name: "TrustGate Android" })).toBeTruthy();
    expect(within(projectsWindow).getByRole("link", { name: /View source/i }).getAttribute("href")).toBe("https://github.com/fattah247/trustgate-android");
    expect(document.querySelectorAll('[data-app-id="work"]')).toHaveLength(1);

    fireEvent.click(within(projectsWindow).getByRole("button", { name: "Next" }));
    expect(within(projectsWindow).getByRole("heading", { name: "Xpire" })).toBeTruthy();
    expect(window.location.pathname).toBe("/projects/Xpire");
    expect(document.querySelectorAll('[data-app-id="work"]')).toHaveLength(1);

    // The list opened it, so this is the browser's own Back, which arrives a moment later.
    fireEvent.click(within(projectsWindow).getByRole("button", { name: "Back to Projects" }));
    act(() => vi.advanceTimersByTime(400));
    act(() => vi.advanceTimersByTime(400));
    expect(projectsWindow.getAttribute("data-view")).toBe("index");
    expect(within(projectsWindow).getByRole("heading", { name: "Side projects" })).toBeTruthy();
  });

  it("returns from a repository preview to the Projects index and restores document scroll", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome githubProjects={githubProjects} githubProjectsSource="github" /></WorkspaceManagerProvider>);
    openWorkFromDesktop();

    const projectsWindow = screen.getByRole("region", { name: "Projects window" });
    const scrollTo = vi.mocked(HTMLElement.prototype.scrollTo);
    projectsWindow.scrollTop = 512;
    scrollTo.mockClear();

    fireEvent.click(within(projectsWindow).getByRole("link", { name: /TrustGate Android/i }));
    expect(projectsWindow.getAttribute("data-view")).toBe("github-project");
    expect(window.location.pathname).toBe("/projects/trustgate-android");
    act(() => vi.advanceTimersByTime(20));
    expect(scrollTo).toHaveBeenCalledWith({ behavior: "auto", top: 0 });

    scrollTo.mockClear();
    fireEvent.click(within(projectsWindow).getByRole("button", { name: "Back to Projects" }));
    act(() => vi.advanceTimersByTime(400));
    act(() => vi.advanceTimersByTime(40));

    expect(screen.getByRole("region", { name: "Projects window" })).toBe(projectsWindow);
    expect(projectsWindow.getAttribute("data-view")).toBe("index");
    expect(window.location.pathname).toBe("/");
    expect(window.location.hash).toBe("#selected-work");
    expect(scrollTo).toHaveBeenCalledWith({ behavior: "auto", top: 512 });
    expect(document.querySelectorAll('[data-app-id="work"]')).toHaveLength(1);
  });

  it.each([["computer", 1440, 900], ["tablet", 768, 1024]])("goes back to the list with one key at the left of the title bar, and the focus goes to what was open (%s)", (_mode, width, height) => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
    render(<WorkspaceManagerProvider><CounterfactualHome githubProjects={githubProjects} githubProjectsSource="github" /></WorkspaceManagerProvider>);
    openWorkFromDesktop();
    act(() => vi.advanceTimersByTime(400));
    const projectsWindow = screen.getByRole("region", { name: "Projects window" });
    const at = projectsWindow.getAttribute("style");
    expect(within(projectsWindow).queryByRole("button", { name: "Back to Projects" })).toBeNull();

    for (const [name, title] of [["Fool the server", scenarios[2].title], ["Break the payment", scenarios[0].title], [/Open Xpire/, "Xpire"]] as const) {
      const key = within(projectsWindow).getByRole("link", { name });
      key.focus();
      fireEvent.click(key, { detail: 0 });
      act(() => vi.advanceTimersByTime(400));
      expect(document.activeElement).toBe(within(projectsWindow).getByRole("heading", { name: title }));
      const back = within(projectsWindow).getByRole("button", { name: "Back to Projects" });
      expect(back.textContent).toBe("Projects");
      expect(back.compareDocumentPosition(projectsWindow.querySelector(".window-location")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(within(projectsWindow).queryByText("All projects")).toBeNull();

      back.focus();
      fireEvent.click(back, { detail: 0 });
      act(() => vi.advanceTimersByTime(400));
      act(() => vi.advanceTimersByTime(400));
      expect(projectsWindow.getAttribute("data-view")).toBe("index");
      expect(document.activeElement).toBe(within(projectsWindow).getByRole("link", { name }));
      // The window stays where it is and as large as it was.
      expect(projectsWindow.getAttribute("style")).toBe(at);
    }
  });

  it.each([["Fool the server", scenarios[2].title], [/Open Xpire/, "Xpire"]] as const)("moves the focus into %s and back to it after mouse clicks that left the focus on the window, as in Safari", (name, title) => {
    render(<WorkspaceManagerProvider><CounterfactualHome githubProjects={githubProjects} githubProjectsSource="github" /></WorkspaceManagerProvider>);
    openWorkFromDesktop();
    act(() => vi.advanceTimersByTime(400));
    const projectsWindow = screen.getByRole("region", { name: "Projects window" });
    const click = (control: HTMLElement) => {
      projectsWindow.focus();
      fireEvent.click(control, { detail: 1 });
      for (let step = 0; step < 2; step += 1) act(() => vi.advanceTimersByTime(400));
    };

    click(within(projectsWindow).getByRole("link", { name }));
    expect(document.activeElement).toBe(within(projectsWindow).getByRole("heading", { name: title }));
    click(within(projectsWindow).getByRole("button", { name: "Back to Projects" }));
    expect(document.activeElement).toBe(within(projectsWindow).getByRole("link", { name }));
  });

  it("selects a desktop shortcut on one click and opens it on a double click, Enter, or a touch tap", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);
    const projects = screen.getByRole("link", { name: "Projects" });
    const experience = screen.getByRole("link", { name: "Experience" });

    fireEvent.pointerDown(projects, { button: 0, pointerType: "mouse" });
    fireEvent.click(projects, { detail: 1 });
    expect(projects.getAttribute("data-selected")).toBe("true");
    expect(screen.queryByRole("region", { name: "Projects window" })).toBeNull();

    fireEvent.click(projects, { detail: 2 });
    expect(screen.getByRole("region", { name: "Projects window" })).toBeTruthy();

    // Keyboard and assistive-technology activation dispatch a click with detail 0.
    fireEvent.click(experience, { detail: 0 });
    expect(screen.getByRole("region", { name: "Experience window" })).toBeTruthy();
    expect(experience.getAttribute("data-selected")).toBe("true");
    expect(projects.getAttribute("data-selected")).toBeNull();

    fireEvent.pointerDown(screen.getByRole("group", { name: "Portfolio desktop shortcuts" }));
    expect(experience.getAttribute("data-selected")).toBeNull();
  });

  it("opens a desktop shortcut on a single touch tap", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);
    const projects = screen.getByRole("link", { name: "Projects" });
    fireEvent.pointerDown(projects, { button: 0, pointerType: "touch" });
    fireEvent.click(projects, { detail: 1 });
    expect(screen.getByRole("region", { name: "Projects window" })).toBeTruthy();
  });

  it("lists side projects as one quiet column with no paging or autoplay controls", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome githubProjects={rollingGithubProjects} githubProjectsSource="github" /></WorkspaceManagerProvider>);
    openWorkFromDesktop();

    const sideProjects = screen.getByRole("heading", { name: /Side projects/i }).closest("section")!;
    const list = within(sideProjects).getByRole("list", { name: "Side projects" });
    expect(list.children).toHaveLength(rollingGithubProjects.length);
    expect(within(sideProjects).queryAllByRole("button")).toHaveLength(0);
    expect(within(sideProjects).getByRole("link", { name: `${rollingGithubProjects.length} public repos on GitHub, opens in a new tab` }).getAttribute("target")).toBe("_blank");

    act(() => vi.advanceTimersByTime(12_000));
    expect(Array.from(list.querySelectorAll("a")).map((link) => link.getAttribute("href"))).toEqual(
      rollingGithubProjects.map((project) => `/projects/${encodeURIComponent(project.id)}`),
    );
  });

  describe("a saved list and GitHub's later answer", () => {
    const note = () => screen.queryByText(/this is a saved copy of the list/);
    const ids = () => Array.from(screen.getByRole("list", { name: "Side projects" }).querySelectorAll("a")).map((link) => link.getAttribute("href"));
    const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    const saved = githubProjects.map((project) => `/projects/${project.id}`);
    const live = rollingGithubProjects.map((project) => `/projects/${project.id}`);
    const answer = (projects: GithubProject[], source: "github" | "fallback" = "github") => {
      vi.mocked(loadGithubProjects).mockClear();
      vi.mocked(loadGithubProjects).mockResolvedValueOnce({ projects, source });
    };
    const renderSaved = (props = {}) => render(<WorkspaceManagerProvider><CounterfactualHome githubProjects={githubProjects} githubProjectsSource="fallback" {...props} /></WorkspaceManagerProvider>);

    it("holds the answer while the list is on screen and puts it in after leaving it", async () => {
      answer(rollingGithubProjects);
      renderSaved();
      openWorkFromDesktop();
      expect(screen.queryByText("Loading side projects…")).toBeNull();
      await settle();
      expect(ids()).toEqual(saved);
      expect(note()).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "Close Projects window" }));
      await settle();
      openWorkFromDesktop();
      expect(ids()).toEqual(live);
      expect(note()).toBeNull();
      expect(loadGithubProjects).toHaveBeenCalledTimes(1);
    });

    it("puts it in once Projects has been out of sight for a second", async () => {
      answer(rollingGithubProjects);
      renderSaved();
      openWorkFromDesktop();
      await settle(5_000);
      const minimize = () => fireEvent.click(screen.getByRole("button", { name: "Minimize Projects" }));
      minimize();
      await settle(900);
      openWorkFromDesktop();
      await settle(5_000);
      expect(ids()).toEqual(saved);

      minimize();
      await settle(1_100);
      openWorkFromDesktop();
      expect(ids()).toEqual(live);
      expect(note()).toBeNull();
      expect(loadGithubProjects).toHaveBeenCalledTimes(1);
    });

    it("puts it in at once while a case is open", async () => {
      answer(rollingGithubProjects);
      window.history.replaceState(null, "", "/case/payflow");
      renderSaved({ initialCaseSlug: "payflow" });
      await settle();
      fireEvent.click(screen.getAllByRole("button", { name: "Back to Projects" })[0]);
      expect(ids()).toEqual(live);
      expect(note()).toBeNull();
    });

    it("keeps the project being read, and changes nothing when the ask fails", async () => {
      answer(rollingGithubProjects);
      window.history.replaceState(null, "", "/projects/trustgate-android");
      const reading = renderSaved({ initialGithubProjectId: "trustgate-android" });
      await settle();
      expect(screen.getByRole("heading", { name: "TrustGate Android" })).toBeTruthy();
      fireEvent.click(screen.getAllByRole("button", { name: "Back to Projects" })[0]);
      expect(ids()).toEqual(saved);
      reading.unmount();

      answer(rollingGithubProjects, "fallback");
      window.history.replaceState(null, "", "/case/payflow");
      renderSaved({ initialCaseSlug: "payflow" });
      await settle();
      fireEvent.click(screen.getAllByRole("button", { name: "Back to Projects" })[0]);
      expect(ids()).toEqual(saved);
      expect(note()).toBeTruthy();
    });
  });

  it("restores a directly loaded GitHub project in the Projects-owned route host", () => {
    window.history.replaceState(null, "", "/projects/trustgate-android");
    render(
      <WorkspaceManagerProvider>
        <CounterfactualHome githubProjects={githubProjects} initialGithubProjectId="trustgate-android" />
      </WorkspaceManagerProvider>,
    );

    const projectsWindow = screen.getByRole("region", { name: "Projects window" });
    expect(projectsWindow.getAttribute("data-view")).toBe("github-project");
    expect(within(projectsWindow).getByRole("heading", { name: "TrustGate Android" })).toBeTruthy();
  });

  it("opens and refocuses internal application links without navigating or duplicating UI", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);
    const experienceLink = screen.getByRole("link", { name: "Experience" });
    openWorkFromDesktop();

    fireEvent.click(experienceLink);
    fireEvent.click(experienceLink);

    expect(screen.getAllByRole("region", { name: "Experience window" })).toHaveLength(1);
    expect(screen.getByRole("region", { name: "Experience window" }).getAttribute("data-active-window")).toBe("true");
    // Focus rewrites the address in place to the owning document without router navigation.
    expect(window.location.pathname).toBe("/brief");
    expect(push).not.toHaveBeenCalled();
  });

  it("gives tablet apps one up control: a labelled title-bar Back below the root, the shelf Back above it", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 768 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 1024 });
    render(
      <WorkspaceManagerProvider>
        <SystemShell />
        <CounterfactualHome />
      </WorkspaceManagerProvider>,
    );
    act(() => vi.advanceTimersByTime(20));

    const shelf = within(screen.getByRole("navigation", { name: "Tablet application shelf" }));
    fireEvent.click(shelf.getByRole("button", { name: "Open Projects. Not running" }));
    const workWindow = screen.getByRole("region", { name: "Projects window" });
    expect(within(workWindow).queryByRole("button", { name: "Back to Projects" })).toBeNull();

    fireEvent.click(screen.getByRole("link", { name: "Break the payment" }));
    expect(workWindow.getAttribute("data-view")).toBe("full-case");
    const back = within(workWindow).getByRole("button", { name: "Back to Projects" });
    expect(back.textContent).toBe("Projects");
    fireEvent.click(back);
    act(() => vi.advanceTimersByTime(400));
    expect(workWindow.getAttribute("data-view")).toBe("index");

    fireEvent.click(shelf.getByRole("button", { name: "Open Experience. Not running" }));
    const experienceWindow = screen.getByRole("region", { name: "Experience window" });
    expect(within(experienceWindow).queryByRole("button", { name: "Return from Experience" })).toBeNull();
    expect(shelf.getByRole("button", { name: "Back" }).hasAttribute("disabled")).toBe(false);
  });

  it("opens Experience directly as the complete engineering brief", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);
    fireEvent.click(screen.getByRole("link", { name: "Experience" }));

    const experienceWindow = screen.getByRole("region", { name: "Experience window" });
    expect(experienceWindow.getAttribute("data-view")).toBe("brief");
    expect(experienceWindow.getAttribute("data-active-window")).toBe("true");
    expect(within(experienceWindow).getByRole("heading", { level: 1, name: "Muhammad A. Fattah" })).toBeTruthy();
    expect(within(experienceWindow).queryByText("Roles, scope, and responsibility.")).toBeNull();
    expect(within(experienceWindow).getByRole("link", { name: /Download CV/i })).toBeTruthy();
    expect(within(experienceWindow).getByRole("link", { name: /GitHub/i })).toBeTruthy();
    expect(within(experienceWindow).getByRole("button", { name: "Contact" })).toBeTruthy();
    expect(within(experienceWindow).queryByRole("heading", { name: "Engineering cases" })).toBeNull();
    expect(within(experienceWindow).queryByText("fattahmuhammad17@gmail.com")).toBeNull();
    expect(within(experienceWindow).queryByRole("link", { name: /Open full brief/i })).toBeNull();
    expect(document.querySelectorAll('[data-app-id="experience"]')).toHaveLength(1);
    expect(window.location.pathname).toBe("/brief");
    expect(document.title).toBe("Experience and CV · Muhammad A. Fattah");
  });

  it("routes every internal contact prompt to the shared Contact application", () => {
    render(<WorkspaceManagerProvider><ContactLauncherHarness /><CounterfactualHome /></WorkspaceManagerProvider>);
    fireEvent.click(screen.getByRole("link", { name: "Experience" }));

    const experienceWindow = screen.getByRole("region", { name: "Experience window" });
    fireEvent.click(within(experienceWindow).getByRole("button", { name: "Contact" }));

    const contactWindow = screen.getByRole("dialog", { name: "Contact" });
    expect(contactWindow.getAttribute("data-active-window")).toBe("true");
    expect(within(experienceWindow).queryByText("fattahmuhammad17@gmail.com")).toBeNull();
  });

  it("loads /brief as the focused view of the one Experience application", () => {
    window.history.replaceState(null, "", "/brief");
    render(<WorkspaceManagerProvider><CounterfactualHome initialExperienceOpen /></WorkspaceManagerProvider>);

    const experienceWindow = screen.getByRole("region", { name: "Experience window" });
    expect(experienceWindow.getAttribute("data-view")).toBe("brief");
    expect(experienceWindow.getAttribute("data-active-window")).toBe("true");
    expect(within(experienceWindow).getByRole("heading", { level: 1, name: "Muhammad A. Fattah" })).toBeTruthy();
    expect(document.querySelectorAll('[data-app-id="experience"]')).toHaveLength(1);
    expect(screen.queryByRole("region", { name: "Projects window" })).toBeNull();
  });

  it("opens every selected-work entry as a complete case and keeps it inside Projects", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);
    openWorkFromDesktop();
    fireEvent.click(screen.getByRole("link", { name: "Break the payment" }));
    const workWindow = screen.getByRole("region", { name: "Projects window" });
    const scrollTo = vi.mocked(HTMLElement.prototype.scrollTo);

    expect(activeSelectedWindow().getAttribute("data-view")).toBe("full-case");
    expect(screen.getByRole("heading", { name: scenarios[0].title })).toBeTruthy();
    scrollTo.mockClear();
    workWindow.scrollTop = 640;
    fireEvent.click(within(activeSelectedWindow()).getByRole("button", { name: "Next: Service observability" }));
    expect(screen.getByRole("region", { name: "Projects window" })).toBe(workWindow);
    expect(screen.getByRole("heading", { name: scenarios[1].title })).toBeTruthy();
    act(() => vi.advanceTimersByTime(20));
    expect(scrollTo).toHaveBeenCalledWith({ behavior: "auto", top: 0 });
    expect(document.activeElement?.textContent).not.toBe("Next: Service observability");
    scrollTo.mockClear();
    workWindow.scrollTop = 640;
    fireEvent.click(within(activeSelectedWindow()).getByRole("button", { name: "Next: Android device trust" }));
    expect(screen.getByRole("region", { name: "Projects window" })).toBe(workWindow);
    expect(screen.getByRole("heading", { name: scenarios[2].title })).toBeTruthy();
    act(() => vi.advanceTimersByTime(20));
    expect(scrollTo).toHaveBeenCalledWith({ behavior: "auto", top: 0 });
    expect(document.activeElement?.textContent).not.toBe("Next: Android device trust");
    expect(document.querySelectorAll('.portfolio-window[data-app-id="work"]')).toHaveLength(1);
    expect(activeSelectedWindow().getAttribute("data-view")).toBe("full-case");
  });

  it("hosts a directly loaded case inside the one Work application window", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome initialCaseSlug="trustgate" /></WorkspaceManagerProvider>);

    const workWindow = screen.getByRole("region", { name: "Projects window" });
    expect(workWindow.getAttribute("data-view")).toBe("full-case");
    expect(within(workWindow).getByRole("heading", { name: scenarios[2].title })).toBeTruthy();
    expect(workWindow.querySelector(".portfolio-window-chrome")?.textContent).not.toContain(scenarios[2].shortTitle);
    expect(document.querySelectorAll('.portfolio-window[data-app-id="work"]')).toHaveLength(1);
  });

  it.each(scenarios)("maps the $slug index entry to its complete case document", (scenario) => {
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);
    openWorkFromDesktop();
    fireEvent.click(screen.getByRole("link", { name: scenario.play }));

    const selectedWindow = screen.getByRole("region", { name: "Projects window" });
    expect(selectedWindow.getAttribute("data-view")).toBe("full-case");
    expect(document.querySelectorAll('.portfolio-window[data-app-id="work"]')).toHaveLength(1);
    expect(selectedWindow.querySelector(`.case-page.case-${scenario.slug}`)).toBeTruthy();
    expect(within(selectedWindow).getByRole("heading", { name: scenario.title })).toBeTruthy();
    expect(within(selectedWindow).getByText(scenario.lead)).toBeTruthy();
    expect(within(selectedWindow).getByText(scenario.rules)).toBeTruthy();
    expect(within(selectedWindow).getByRole("link", { name: /Open repository/i }).getAttribute("href")).toBe(scenario.repo);
  });

  it("returns from a complete case to the Projects index and restores index scroll", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);
    openWorkFromDesktop();
    const workWindow = screen.getByRole("region", { name: "Projects window" });
    const scrollTo = vi.mocked(HTMLElement.prototype.scrollTo);
    workWindow.scrollTop = 384;
    scrollTo.mockClear();
    fireEvent.click(screen.getByRole("link", { name: "Break the payment" }));

    expect(document.querySelector('.workspace-work-window[data-view="full-case"]')).toBeTruthy();
    expect(document.querySelector(".embedded-case-workspace")).toBeTruthy();
    expect(document.querySelector(".workspace-detail-layer")).toBeNull();
    expect(document.querySelectorAll('.portfolio-window[data-app-id="work"]')).toHaveLength(1);

    scrollTo.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Back to Projects" }));
    act(() => vi.advanceTimersByTime(340));
    expect(document.querySelector('.workspace-work-window[data-view="index"]')).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Engineering cases" })).toBeTruthy();
    expect(scrollTo).toHaveBeenCalledWith({ behavior: "auto", top: 384 });
  });

  describe("goes back to the place in the list that was left", () => {
    const devices = [["phone", 390, 844], ["tablet", 744, 1133], ["computer", 1440, 960]] as const;
    const ways = {
      "the title bar's key": () => { fireEvent.click(screen.getByRole("button", { name: "Back to Projects" })); },
      "the system's Back": () => { fireEvent.click(within(document.querySelector<HTMLElement>(".phone-system-navigation, .tablet-shelf")!).getByRole("button", { name: "Back" })); },
      "the browser's Back": () => { window.history.back(); },
    };
    const cases = devices.flatMap(([mode, width, height]) => Object.keys(ways)
      .filter((way) => mode !== "computer" || way !== "the system's Back")
      .flatMap((way) => (["Fool the server", /Open Xpire/] as const).map((left) => [mode, way as keyof typeof ways, left, width, height] as const)));

    it.each(cases)("on a %s, with %s, from %s", (mode, way, left, width, height) => {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
      Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
      Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: vi.fn(function (this: HTMLElement, options: ScrollToOptions) { this.scrollTop = options.top ?? 0; }) });
      // One act per step: history.back() lands, the list renders, and the focus follows two frames later.
      const settle = () => { for (let step = 0; step < 3; step += 1) act(() => vi.advanceTimersByTime(400)); };
      render(<WorkspaceManagerProvider><SystemShell /><CounterfactualHome githubProjects={githubProjects} githubProjectsSource="github" /></WorkspaceManagerProvider>);
      act(() => vi.advanceTimersByTime(20));
      if (mode === "computer") openWorkFromDesktop();
      else fireEvent.click(document.querySelector<HTMLButtonElement>('.system-launcher-app[data-app="work"], .tablet-shelf [data-app="work"]')!);
      settle();
      const list = screen.getByRole("region", { name: "Projects window" });
      expect(list.scrollTop).toBe(0);

      list.scrollTop = 384;
      fireEvent.scroll(list);
      fireEvent.click(within(list).getByRole("link", { name: left }), { detail: 0 });
      settle();
      expect(list.getAttribute("data-view")).not.toBe("index");
      expect(list.scrollTop).toBe(0);

      ways[way]();
      settle();
      expect(list.getAttribute("data-view")).toBe("index");
      expect(list.scrollTop).toBe(384);
      expect(document.activeElement).toBe(within(list).getByRole("link", { name: left }));
      // The browser would jump to an element that the address names.
      expect(document.getElementById(window.location.hash.slice(1))).toBeNull();
    });
  });

  describe("the browser's Back undoes opening an app, and Forward opens it again", () => {
    const devices = [["computer", 1440, 960], ["tablet", 744, 1133]] as const;
    const settle = () => { for (let step = 0; step < 3; step += 1) act(() => vi.advanceTimersByTime(400)); };
    const shown = () => {
      const html = document.documentElement.dataset;
      return html.systemSurface === "application" ? `${html.systemApp} ${window.location.pathname}${window.location.hash}` : `home ${window.location.pathname}${window.location.hash}`;
    };
    const launch = (app: string) => {
      fireEvent.click(document.querySelector<HTMLButtonElement>(`.taskbar-app[data-app="${app}"], .tablet-shelf [data-app="${app}"]`)!);
      settle();
    };
    const go = (step: "back" | "forward") => { window.history[step](); settle(); };
    const shelf = (key: "Back" | "Home") => { fireEvent.click(document.querySelector<HTMLButtonElement>(`.tablet-shelf button[aria-label="${key}"]`)!); settle(); };
    const start = (width: number, height: number) => {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
      Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
      // Earlier tests leave Forward entries; a fresh entry drops them so the count starts clean.
      window.history.pushState(null, "", window.location.href);
      render(<WorkspaceManagerProvider><PortfolioHeader /><CounterfactualHome githubProjects={githubProjects} githubProjectsSource="github" /></WorkspaceManagerProvider>);
      settle();
      return window.history.length;
    };

    it.each(devices)("on a %s: Home, Projects, Back, Forward", (_, width, height) => {
      const entries = start(width, height);
      launch("work");
      expect(shown()).toBe("work /#selected-work");
      expect(window.history.length).toBe(entries + 1);
      go("back");
      expect(shown()).toBe("home /");
      go("forward");
      expect(shown()).toBe("work /#selected-work");
    });

    it.each(devices)("on a %s: Home, Projects, a case, Back, Back, Forward, Forward", (_, width, height) => {
      const entries = start(width, height);
      launch("work");
      fireEvent.click(within(screen.getByRole("region", { name: "Projects window" })).getByRole("link", { name: "Fool the server" }), { detail: 0 });
      settle();
      expect(shown()).toBe("work /case/trustgate");
      expect(window.history.length).toBe(entries + 2);
      go("back");
      expect(shown()).toBe("work /#selected-work");
      expect(screen.getByRole("region", { name: "Projects window" }).getAttribute("data-view")).toBe("index");
      go("back");
      expect(shown()).toBe("home /");
      go("forward");
      expect(shown()).toBe("work /#selected-work");
      go("forward");
      expect(shown()).toBe("work /case/trustgate");
    });

    it.each(devices)("on a %s: Projects, Contact, Back, Forward", (_, width, height) => {
      const entries = start(width, height);
      launch("work");
      launch("contact");
      expect(shown()).toBe("contact /#contact");
      expect(window.history.length).toBe(entries + 2);
      go("back");
      expect(shown()).toBe("work /#selected-work");
      go("forward");
      expect(shown()).toBe("contact /#contact");
    });

    it.each(devices)("on a %s: bringing an open window forward adds nothing", (_, width, height) => {
      const entries = start(width, height);
      launch("work");
      launch("experience");
      expect(window.history.length).toBe(entries + 2);
      launch("work");
      expect(shown()).toBe("work /#selected-work");
      launch("experience");
      expect(shown()).toBe("experience /brief");
      expect(window.history.length).toBe(entries + 2);
    });

    /**
     * After a reload, Back and Forward can swap the page before its popstate handlers run. The listener added first
     * stands in for Next: it puts the other page in place during the same event.
     */
    describe("after a reload, when the press swaps the page", () => {
      type Page = ComponentProps<typeof CounterfactualHome>;
      const page = (props: Page) => <WorkspaceManagerProvider><PortfolioHeader key={`header ${JSON.stringify(props)}`} /><CounterfactualHome key={JSON.stringify(props)} githubProjects={githubProjects} githubProjectsSource="github" {...props} /></WorkspaceManagerProvider>;
      const reached = (width: number, height: number, loaded: Page, swapsTo: Page | Page[], entries: string[]) => {
        Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
        Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
        for (const entry of entries) window.history.pushState(null, "", entry);
        let rerender: (ui: ReactElement) => void = () => {};
        const pages = [swapsTo].flat();
        const swap = () => {
          flushSync(() => rerender(page(pages.shift()!)));
          if (!pages.length) window.removeEventListener("popstate", swap);
        };
        window.addEventListener("popstate", swap);
        ({ rerender } = render(page(loaded)));
        settle();
      };

      // Small steps, so the swapped page is drawn before the window's delayed focus, as in a browser.
      const press = (step: "back" | "forward") => { window.history[step](); for (let tick = 0; tick < 10; tick += 1) act(() => vi.advanceTimersByTime(10)); settle(); };

      it.each([
        ["Experience", { initialProductsOpen: true }, {}, ["/", "/brief", "/products"], "experience /brief", "Experience and CV"],
        ["Home", { initialProductsOpen: true }, {}, ["/", "/products"], "home /", "Muhammad A. Fattah, Software Engineer"],
        ["Home, on the page of a case", { initialExperienceOpen: true }, { initialCaseSlug: "payflow" }, ["/", "/brief"], "home /", "Muhammad A. Fattah, Software Engineer"],
        ["Contact", { initialProductsOpen: true }, {}, ["/#contact", "/products"], "contact /#contact", "Contact"],
        ["a side project", { initialProductsOpen: true }, {}, ["/projects/Xpire", "/products"], "work /projects/Xpire", "Xpire"],
      ] as [string, Page, Page, string[], string, string][])("on a computer, Back shows %s", (_, loaded, swapsTo, entries, place, title) => {
        reached(1440, 960, loaded, swapsTo, entries);
        const length = window.history.length;
        press("back");
        expect(shown()).toBe(place);
        expect(document.title).toContain(title);
        expect(window.history.length).toBe(length);
      });

      it("on a computer, Contact in front doesn't write its address over the one Back reached", () => {
        reached(1440, 960, {}, { initialExperienceOpen: true }, ["/brief", "/#contact"]);
        expect(shown()).toBe("contact /#contact");
        press("back");
        expect(shown()).toBe("experience /brief");
      });

      it.each([
        ["a case", "/case/trustgate", { initialCaseSlug: "trustgate" }],
        ["the case standing in for a side project that is loading", "/projects/Xpire", { initialGithubProjectId: "Xpire" }],
      ] as [string, string, Page][])("on a computer, Back to %s and Forward keeps Product Links in front", (_, address, opened) => {
        const products: Page = { initialProductsOpen: true, githubProjects: [] };
        reached(1440, 960, products, [opened, products], [address, "/products"]);
        press("back");
        expect(shown()).toBe(`work ${address}`);
        press("forward");
        expect(shown()).toBe("products /products");
        expect(document.title).toContain("Product Links");
      });

      it("on a computer, a window left behind that takes the focus doesn't write its address while a side project loads", () => {
        vi.mocked(loadGithubProjects).mockReturnValueOnce(new Promise(() => {}));
        reached(1440, 960, { initialProductsOpen: true }, { githubProjects: [] }, ["/projects/Xpire", "/products"]);
        press("back");
        const products = screen.getByRole("region", { name: "Product Links window" });
        act(() => products.querySelector<HTMLElement>("[data-window-title]")!.focus());
        settle();
        expect(window.location.pathname).toBe("/projects/Xpire");
        fireEvent.pointerDown(products);
        settle();
        expect(shown()).toBe("products /products");
      });

      const experience: Page = { initialExperienceOpen: true, githubProjects: [] };

      it.each([["computer", 1440, 960], ["tablet", 744, 1133]] as const)("on a %s, Back on the same page shows a side project once its list has loaded", async (_, width, height) => {
        let loaded = (payload: Awaited<ReturnType<typeof loadGithubProjects>>) => { void payload; };
        vi.mocked(loadGithubProjects).mockReturnValueOnce(new Promise((resolve) => { loaded = resolve; }));
        reached(width, height, experience, experience, ["/projects/Xpire", "/brief"]);
        press("back");
        expect(shown()).toBe("work /projects/Xpire");
        expect(screen.getByRole("region", { name: "Projects window" }).getAttribute("data-view")).toBe("index");
        expect(document.title).toBe("Projects · Muhammad A. Fattah");
        await act(async () => loaded({ projects: githubProjects, source: "github" }));
        settle();
        expect(shown()).toBe("work /projects/Xpire");
        expect(screen.getByRole("region", { name: "Projects window" }).getAttribute("data-view")).toBe("github-project");
        expect(document.title).toContain("Xpire");
      });

      it("on a computer, a list that can't load leaves Projects in front, and windows still answer to the focus", async () => {
        vi.mocked(loadGithubProjects).mockRejectedValueOnce(new Error("offline"));
        reached(1440, 960, experience, experience, ["/projects/Xpire", "/brief"]);
        press("back");
        await act(async () => {});
        settle();
        expect(shown()).toBe("work /projects/Xpire");
        expect(document.title).toBe("Projects · Muhammad A. Fattah");
        act(() => screen.getByRole("region", { name: "Experience window" }).querySelector<HTMLElement>("[data-window-title]")!.focus());
        settle();
        expect(shown()).toBe("experience /brief");
      });

      it("on a computer, a case opened from the list while a side project loads stays in front", async () => {
        let loaded = (payload: Awaited<ReturnType<typeof loadGithubProjects>>) => { void payload; };
        vi.mocked(loadGithubProjects).mockReturnValueOnce(new Promise((resolve) => { loaded = resolve; }));
        reached(1440, 960, experience, experience, ["/projects/Xpire", "/brief"]);
        press("back");
        fireEvent.click(within(screen.getByRole("region", { name: "Projects window" })).getByRole("link", { name: "Fool the server" }), { detail: 0 });
        settle();
        await act(async () => loaded({ projects: githubProjects, source: "github" }));
        settle();
        expect(shown()).toBe("work /case/trustgate");
        expect(screen.getByRole("region", { name: "Projects window" }).getAttribute("data-view")).toBe("full-case");
      });

      it("on a computer, what the visitor opens while a side project loads stays in front", async () => {
        let loaded = (payload: Awaited<ReturnType<typeof loadGithubProjects>>) => { void payload; };
        vi.mocked(loadGithubProjects).mockReturnValueOnce(new Promise((resolve) => { loaded = resolve; }));
        reached(1440, 960, experience, experience, ["/projects/Xpire", "/brief"]);
        press("back");
        fireEvent.pointerDown(screen.getByRole("region", { name: "Experience window" }));
        settle();
        expect(shown()).toBe("experience /brief");
        await act(async () => loaded({ projects: githubProjects, source: "github" }));
        settle();
        expect(shown()).toBe("experience /brief");
      });

      it("on a phone, Back from Projects reaches Home and not the case that was opened by its link", () => {
        reached(390, 844, {}, { initialCaseSlug: "payflow" }, ["/", "/#selected-work"]);
        const length = window.history.length;
        press("back");
        expect(shown()).toBe("home /");
        expect(window.history.length).toBe(length);
      });
    });

    it("on a tablet, the shelf's Back undoes an opening as the browser's Back does, so Forward opens it again", () => {
      start(744, 1133);
      launch("work");
      launch("contact");
      shelf("Back");
      expect(shown()).toBe("work /#selected-work");
      shelf("Back");
      expect(shown()).toBe("home /");
      go("forward");
      expect(shown()).toBe("work /#selected-work");
      go("forward");
      expect(shown()).toBe("contact /#contact");
    });

    it("on a tablet, the shelf's Back from a direct link goes Home and stays on the site, with Home's address", () => {
      window.history.replaceState(null, "", "/#contact");
      const entries = start(744, 1133);
      shelf("Back");
      expect(shown()).toBe("home /");
      expect(document.title).toBe("Muhammad A. Fattah, Software Engineer");
      expect(window.history.length).toBe(entries);
    });

    it("on a tablet, the shelf's Back leaves a case for the list it came from without a second list entry", () => {
      const entries = start(744, 1133);
      launch("work");
      fireEvent.click(within(screen.getByRole("region", { name: "Projects window" })).getByRole("link", { name: "Fool the server" }), { detail: 0 });
      settle();
      shelf("Back");
      expect(shown()).toBe("work /#selected-work");
      expect(screen.getByRole("region", { name: "Projects window" }).getAttribute("data-view")).toBe("index");
      shelf("Back");
      expect(shown()).toBe("home /");
      expect(window.history.length).toBe(entries + 2);
      go("forward");
      go("forward");
      expect(shown()).toBe("work /case/trustgate");
    });

    it("on a tablet, the shelf's Home adds one entry for Home, and the browser's Back returns to the app", () => {
      const entries = start(744, 1133);
      launch("work");
      shelf("Home");
      expect(shown()).toBe("home /");
      expect(document.title).toBe("Muhammad A. Fattah, Software Engineer");
      expect(window.history.length).toBe(entries + 2);
      shelf("Home");
      expect(window.history.length).toBe(entries + 2);
      go("back");
      expect(shown()).toBe("work /#selected-work");
      expect(document.title).toBe("Projects · Muhammad A. Fattah");
      go("back");
      expect(shown()).toBe("home /");
      go("forward");
      go("forward");
      expect(shown()).toBe("home /");
      expect(window.history.length).toBe(entries + 2);
    });

    describe.each(devices)("on a %s, Escape closes the app in front", (_, width, height) => {
      const addresses = { work: "/#selected-work", experience: "/brief", products: "/products", contact: "/#contact" };
      const titles = { work: "Projects", experience: "Experience and CV", products: "Product Links", contact: "Contact" };
      const apps = Object.keys(addresses) as Array<keyof typeof addresses>;
      const escape = () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" }); settle(); };

      it.each(apps.flatMap((under) => apps.filter((over) => over !== under).map((over) => [over, under] as const)))("%s over %s: the address and the title follow, without a new entry", (over, under) => {
        start(width, height);
        launch(under);
        launch(over);
        expect(shown()).toBe(`${over} ${addresses[over]}`);
        const entries = window.history.length;
        escape();
        expect(shown()).toBe(`${under} ${addresses[under]}`);
        expect(document.title).toBe(`${titles[under]} · Muhammad A. Fattah`);
        expect(window.history.length).toBe(entries);
        escape();
        expect(shown()).toBe("home /");
        expect(document.title).toBe("Muhammad A. Fattah, Software Engineer");
        expect(window.history.length).toBe(entries);
      });

      it("Contact over a case: the case gets its address back", () => {
        start(width, height);
        launch("work");
        fireEvent.click(within(screen.getByRole("region", { name: "Projects window" })).getByRole("link", { name: "Fool the server" }), { detail: 0 });
        settle();
        launch("contact");
        escape();
        expect(shown()).toBe("work /case/trustgate");
        expect(document.title).toBe("Android device trust · Muhammad A. Fattah");
      });
    });

    it("on a tablet, the browser's Back after Escape still goes to the entry before", () => {
      start(744, 1133);
      launch("experience");
      shelf("Home");
      launch("products");
      fireEvent.keyDown(document.body, { key: "Escape" });
      settle();
      expect(shown()).toBe("experience /brief");
      go("back");
      expect(shown()).toBe("home /");
      go("back");
      expect(shown()).toBe("experience /brief");
      go("back");
      expect(shown()).toBe("home /");
    });

    describe("on a computer, minimizing the app in front", () => {
      const addresses = { work: "/#selected-work", experience: "/brief", products: "/products", contact: "/#contact" };
      const titles = { work: "Projects", experience: "Experience and CV", products: "Product Links", contact: "Contact" };
      const apps = Object.keys(addresses) as Array<keyof typeof addresses>;
      const ways = {
        "its taskbar button": launch,
        "its title bar": (app: string) => {
          fireEvent.click(document.querySelector<HTMLButtonElement>(`:is(.portfolio-window, .contact-window)[data-app-id="${app}"] .window-system-control.minimize`)!);
          settle();
        },
      };

      describe.each(Object.keys(ways) as Array<keyof typeof ways>)("with %s", (way) => {
        it.each(apps.flatMap((under) => apps.filter((over) => over !== under).map((over) => [over, under] as const)))("%s over %s: the address and the title follow, and come back with it", (over, under) => {
          start(1440, 960);
          launch(under);
          launch(over);
          const entries = window.history.length;
          ways[way](over);
          expect(shown()).toBe(`${under} ${addresses[under]}`);
          expect(document.title).toBe(`${titles[under]} · Muhammad A. Fattah`);
          launch(over);
          expect(shown()).toBe(`${over} ${addresses[over]}`);
          expect(document.title).toBe(`${titles[over]} · Muhammad A. Fattah`);
          ways[way](over);
          ways[way](under);
          expect(shown()).toBe("home /");
          expect(document.title).toBe("Muhammad A. Fattah, Software Engineer");
          expect(window.history.length).toBe(entries);
        });
      });

      it("a case gets its own address back", () => {
        start(1440, 960);
        launch("work");
        fireEvent.click(within(screen.getByRole("region", { name: "Projects window" })).getByRole("link", { name: "Fool the server" }), { detail: 0 });
        settle();
        launch("work");
        expect(shown()).toBe("home /");
        launch("work");
        expect(shown()).toBe("work /case/trustgate");
        expect(document.title).toBe("Android device trust · Muhammad A. Fattah");
      });
    });

    describe("on a computer, opening an app for the first time", () => {
      const windowOf = (app: string) => document.querySelector<HTMLElement>(`:is(.portfolio-window, .contact-window)[data-app-id="${app}"]`)!;
      const place = (app: string) => [windowOf(app).getAttribute("data-snap"), ...["--window-x", "--window-y", "--window-width", "--window-height"].map((name) => windowOf(app).style.getPropertyValue(name))];

      it.each(["alone", "with Contact in front"])("beside a minimized window %s, both keep their own size", (how) => {
        start(1440, 960);
        launch("experience");
        const usual = place("experience");
        fireEvent.click(screen.getByRole("button", { name: "Close Experience window" }));
        settle();
        launch("products");
        const before = place("products");
        launch("products");
        expect(windowOf("products").getAttribute("data-window-state")).toBe("minimized");
        if (how !== "alone") launch("contact");
        launch("experience");
        expect(place("experience")).toEqual(usual);
        launch("products");
        expect(place("products")).toEqual(before);
      });

      it("beside a window on screen, they stand side by side", () => {
        start(1440, 960);
        launch("work");
        launch("work");
        launch("products");
        launch("contact");
        launch("experience");
        expect([place("products")[0], place("experience")[0], place("work")[0]]).toEqual(["left", "right", null]);
      });
    });

    describe("on a computer, closing the app in front", () => {
      const selector = (app: string) => `:is(.portfolio-window, .contact-window)[data-app-id="${app}"]`;
      const state = (app: string) => document.querySelector(selector(app))?.getAttribute("data-window-state");
      const minimize = (app: string) => { fireEvent.click(document.querySelector(`${selector(app)} .window-system-control.minimize`)!); settle(); };
      const close = {
        Escape: () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" }); settle(); },
        "its key": (app: string) => { fireEvent.click(document.querySelector(`${selector(app)} [aria-label^="Close "]`)!); settle(); },
      };

      describe.each(Object.keys(close) as Array<keyof typeof close>)("with %s", (way) => {
        it("goes to the topmost window still shown, and a minimized one stays away", () => {
          start(1440, 960);
          launch("contact");
          launch("products");
          minimize("products");
          launch("experience");
          close[way]("experience");
          expect(shown()).toBe("contact /#contact");
          expect(document.title).toBe("Contact · Muhammad A. Fattah");
          expect(state("products")).toBe("minimized");
        });

        it("goes to the desktop when every other window is minimized", () => {
          start(1440, 960);
          for (const app of ["products", "work"]) { launch(app); minimize(app); }
          launch("experience");
          close[way]("experience");
          expect(shown()).toBe("home /");
          expect(document.title).toBe("Muhammad A. Fattah, Software Engineer");
          expect([state("products"), state("work")]).toEqual(["minimized", "minimized"]);
        });

        it("leaves Contact in front of a window behind it", () => {
          start(1440, 960);
          for (const app of ["products", "contact", "experience"]) launch(app);
          close[way]("experience");
          expect(shown()).toBe("contact /#contact");
        });

        it("doesn't go back to the window Contact was opened from when another came in between", () => {
          start(1440, 960);
          launch("experience");
          const from = document.querySelector<HTMLElement>(`${selector("experience")} button.quiet-link`)!;
          act(() => from.focus());
          fireEvent.click(from);
          settle();
          launch("products");
          launch("contact");
          close[way]("contact");
          expect(shown()).toBe("products /products");
        });

        it("gives the keyboard to the window it uncovers", () => {
          start(1440, 960);
          for (const app of ["products", "experience"]) launch(app);
          close[way]("experience");
          expect(shown()).toBe("products /products");
          expect(document.activeElement?.closest("[data-app-id]")?.getAttribute("data-app-id")).toBe("products");
        });
      });
    });

    describe("on a computer, an app chosen while an evidence sheet is open", () => {
      const openSheet = () => {
        start(1440, 960);
        launch("work");
        fireEvent.click(within(screen.getByRole("region", { name: "Projects window" })).getByRole("link", { name: "Fool the server" }), { detail: 0 });
        settle();
        const button = screen.getAllByText("Open evidence")[0].closest("button")!;
        act(() => button.focus());
        fireEvent.click(button);
        settle();
        expect(document.activeElement?.classList.contains("evidence-sheet")).toBe(true);
        return button;
      };

      it.each([["experience", "/brief"], ["products", "/products"], ["contact", "/#contact"]])("%s comes to the front and stays there", (app, address) => {
        // In a browser the sheet's button took the focus last, and its case came with it.
        const pulledBack = vi.spyOn(openSheet(), "focus");
        launch(app);
        expect(pulledBack).not.toHaveBeenCalled();
        expect(shown()).toBe(`${app} ${address}`);
      });

      it.each(["its taskbar button", "its title bar"])("minimizing the case with %s takes the sheet along, and both come back", (way) => {
        const windows = () => [".portfolio-window[data-app-id=work]", ".evidence-sheet"].map((selector) => document.querySelector(selector)!.getAttribute("data-window-state"));
        openSheet();
        launch("experience");
        launch("work");
        expect(windows()).toEqual(["clear", "active"]);
        if (way === "its title bar") { fireEvent.click(document.querySelector(".portfolio-window[data-app-id=work] .window-system-control.minimize")!); settle(); } else launch("work");
        expect(windows()).toEqual(["minimized", "minimized"]);
        expect(shown()).toBe("experience /brief");
        launch("work");
        expect(windows()).toEqual(["clear", "active"]);
        expect(shown()).toBe("work /case/trustgate");
      });

      it.each(["minimized", "behind its case"])("its evidence button brings back a sheet that is %s", (where) => {
        const button = openSheet();
        const entries = window.history.length;
        const caseWindow = document.querySelector<HTMLElement>(".portfolio-window[data-app-id=work]")!;
        if (where === "minimized") fireEvent.click(document.querySelector(".evidence-sheet .window-system-control.minimize")!);
        else { launch("experience"); fireEvent.pointerDown(caseWindow); }
        settle();
        expect(document.querySelector(".evidence-sheet")!.getAttribute("data-window-state")).not.toBe("active");
        act(() => button.focus());
        fireEvent.click(button);
        settle();
        expect(Array.from(document.querySelectorAll(".evidence-sheet"), (sheet) => sheet.getAttribute("data-window-state"))).toEqual(["active"]);
        expect(caseWindow.getAttribute("data-window-state")).toBe("clear");
        expect(shown()).toBe("work /case/trustgate");
        expect(window.history.length).toBe(entries + (where === "minimized" ? 0 : 1));
        fireEvent.keyDown(document.activeElement!, { key: "Escape" });
        settle();
        expect(document.querySelector(".evidence-sheet")).toBeNull();
        expect(document.activeElement).toBe(button);
      });

      it.each(["Escape", "its key"])("closing the sheet with %s gives the focus back to its button", (way) => {
        const button = openSheet();
        if (way === "Escape") fireEvent.keyDown(document.activeElement!, { key: "Escape" });
        else fireEvent.click(screen.getByRole("button", { name: "Close attached evidence" }));
        settle();
        expect(document.querySelector(".evidence-sheet")).toBeNull();
        expect(document.activeElement).toBe(button);
        expect(shown()).toBe("work /case/trustgate");
      });
    });

    it("on a computer, Show desktop still leaves the address alone", () => {
      const entries = start(1440, 960);
      launch("work");
      fireEvent.click(document.querySelector<HTMLButtonElement>(".taskbar-home")!);
      settle();
      expect(document.documentElement.dataset.systemSurface).toBe("home");
      expect(window.location.hash).toBe("#selected-work");
      expect(window.history.length).toBe(entries + 1);
    });

    const projectsWindow = () => screen.getByRole("region", { name: "Projects window" });
    const openFromList = (kind: "case" | "side project") => {
      if (kind === "case") fireEvent.click(within(projectsWindow()).getByRole("link", { name: "Fool the server" }), { detail: 0 });
      else fireEvent.click(document.querySelector<HTMLAnchorElement>('.github-project-row[href="/projects/Xpire"]')!, { detail: 0 });
      settle();
    };
    const leaveBy = {
      "‹ Projects": () => fireEvent.click(within(projectsWindow()).getByRole("button", { name: "Back to Projects" })),
      Escape: () => fireEvent.keyDown(window, { key: "Escape" }),
    } as const;

    describe.each(devices)("on a %s, leaving what the list opened goes back to the list's own entry", (_, width, height) => {
      it.each([["case", "‹ Projects"], ["case", "Escape"], ["side project", "‹ Projects"], ["side project", "Escape"]] as const)("a %s, by %s, and Forward reopens it", (kind, key) => {
        const entries = start(width, height);
        launch("work");
        openFromList(kind);
        const opened = shown();
        leaveBy[key]();
        settle();
        expect(shown()).toBe("work /#selected-work");
        expect(projectsWindow().getAttribute("data-view")).toBe("index");
        expect(document.title).toBe("Projects · Muhammad A. Fattah");
        expect(window.history.length).toBe(entries + 2);
        go("back");
        expect(shown()).toBe("home /");
        go("forward");
        expect(shown()).toBe("work /#selected-work");
        go("forward");
        expect(shown()).toBe(opened);
      });

      it("a case opened from Home has Home behind it, so ‹ Projects rewrites it to the list in place", () => {
        const entries = start(width, height);
        const cover = document.querySelector<HTMLElement>('.home-case[data-case="trustgate"]')
          ?? [...document.querySelectorAll<HTMLElement>('a[href="/case/trustgate"]')].find((link) => !link.closest('[aria-label="Projects window"]'))!;
        fireEvent.click(cover, { detail: 0 });
        settle();
        expect(shown()).toBe("work /case/trustgate");
        leaveBy["‹ Projects"]();
        settle();
        expect(shown()).toBe("work /#selected-work");
        expect(window.history.length).toBe(entries + 1);
        go("back");
        expect(shown()).toBe("home /");
      });
    });

    // A reload forgets the open windows but keeps the entries. The browser's Back then crosses to
    // the "/" page, which Next mounts afresh before the page that was there hears about it.
    const reloadThenBack = (open: () => void, opened: string, width: number, height: number) => {
      start(width, height);
      launch("work");
      open();
      settle();
      expect(shown()).toBe(opened);
      cleanup();
      const page = (key: string, props: Partial<Parameters<typeof CounterfactualHome>[0]>) => (
        <WorkspaceManagerProvider><PortfolioHeader /><CounterfactualHome key={key} githubProjects={githubProjects} githubProjectsSource="github" {...props} /></WorkspaceManagerProvider>
      );
      const reloaded = opened.startsWith("work /case/") ? { initialCaseSlug: "trustgate" as const } : { initialGithubProjectId: "Xpire" };
      const { rerender } = render(page("document", reloaded));
      settle();
      expect(shown()).toBe(opened);
      act(() => {
        window.history.back();
        vi.advanceTimersByTime(1);
        rerender(page("root", {}));
      });
      settle();
      expect(shown()).toBe("work /#selected-work");
      expect(screen.getByRole("region", { name: "Projects window" }).getAttribute("data-view")).toBe("index");
      expect(document.title).toBe("Projects · Muhammad A. Fattah");
      go("back");
      expect(shown()).toBe("home /");
    };

    it.each(devices)("on a %s: Home, Projects, a case, reload, Back shows Projects and Back again Home", (_, width, height) => {
      reloadThenBack(() => fireEvent.click(within(screen.getByRole("region", { name: "Projects window" })).getByRole("link", { name: "Fool the server" }), { detail: 0 }), "work /case/trustgate", width, height);
    });

    it.each(devices)("on a %s: Home, Projects, a side project, reload, Back shows Projects and Back again Home", (_, width, height) => {
      reloadThenBack(() => fireEvent.click(document.querySelector<HTMLAnchorElement>('.github-project-row[href="/projects/Xpire"]')!, { detail: 0 }), "work /projects/Xpire", width, height);
    });

    // Each step names the page Next mounts for its address, as a reload then Back would.
    type PageProps = Partial<Parameters<typeof CounterfactualHome>[0]>;
    const pageFor = (address: string): PageProps => address === "/brief" ? { initialExperienceOpen: true } : address === "/products" ? { initialProductsOpen: true } : {};
    const remountedBack = (rerender: (ui: React.ReactElement) => void, page: (key: string, props: PageProps) => React.ReactElement, key: string, step: "back" | "forward") => {
      act(() => {
        window.history[step]();
        vi.advanceTimersByTime(1);
        rerender(page(key, pageFor(window.location.pathname)));
      });
      settle();
    };

    it.each(devices)("on a %s: Contact, Experience, Product Links, reload, then Back and Forward across pages: the address decides", (_, width, height) => {
      start(width, height);
      launch("contact");
      launch("experience");
      launch("products");
      expect(shown()).toBe("products /products");
      cleanup();
      const page = (key: string, props: PageProps) => (
        <WorkspaceManagerProvider><PortfolioHeader /><CounterfactualHome key={key} githubProjects={githubProjects} githubProjectsSource="github" {...props} /></WorkspaceManagerProvider>
      );
      const { rerender } = render(page("products", { initialProductsOpen: true }));
      settle();
      remountedBack(rerender, page, "brief", "back");
      expect(shown()).toBe("experience /brief");
      remountedBack(rerender, page, "contact", "back");
      expect(shown()).toBe("contact /#contact");
      expect(document.title).toBe("Contact · Muhammad A. Fattah");
      go("back");
      expect(shown()).toBe("home /");
      go("forward");
      expect(shown()).toBe("contact /#contact");
      remountedBack(rerender, page, "brief-again", "forward");
      expect(shown()).toBe("experience /brief");
    });

    it.each(devices)("on a %s: Experience, reload, Back to Home's address shows Home, and Forward Experience", (_, width, height) => {
      start(width, height);
      launch("experience");
      cleanup();
      const page = (key: string, props: PageProps) => (
        <WorkspaceManagerProvider><PortfolioHeader /><CounterfactualHome key={key} githubProjects={githubProjects} githubProjectsSource="github" {...props} /></WorkspaceManagerProvider>
      );
      const { rerender } = render(page("brief", { initialExperienceOpen: true }));
      settle();
      act(() => {
        window.history.back();
        vi.advanceTimersByTime(1);
        rerender(page("home", {}));
      });
      settle();
      expect(shown()).toBe("home /");
      remountedBack(rerender, page, "brief-again", "forward");
      expect(shown()).toBe("experience /brief");
    });

    it.each([["computer", 1440, 960], ["phone", 390, 844]] as const)("on a %s, keeps the Contact title of a direct /#contact when Next then writes the Home page's own", async (_, width, height) => {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
      Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
      window.history.replaceState(null, "", "/#contact");
      render(<WorkspaceManagerProvider><PortfolioHeader /><CounterfactualHome githubProjects={githubProjects} githubProjectsSource="github" /></WorkspaceManagerProvider>);
      settle();
      expect(document.title).toBe("Contact · Muhammad A. Fattah");
      document.title = "Muhammad A. Fattah, Software Engineer";
      await act(async () => { await Promise.resolve(); });
      expect(document.title).toBe("Contact · Muhammad A. Fattah");
    });

    it("keeps the Projects title when Next then writes the Home page's own", async () => {
      window.history.replaceState(null, "", "/#selected-work");
      render(<WorkspaceManagerProvider><CounterfactualHome githubProjects={githubProjects} githubProjectsSource="github" /></WorkspaceManagerProvider>);
      settle();
      expect(document.title).toBe("Projects · Muhammad A. Fattah");
      document.title = "Muhammad A. Fattah, Software Engineer";
      await act(async () => { await Promise.resolve(); });
      expect(document.title).toBe("Projects · Muhammad A. Fattah");
    });

    it("leaves the site from a direct link, as before: loading one adds nothing", () => {
      window.history.replaceState(null, "", "/#contact");
      const entries = start(1440, 960);
      expect(shown()).toBe("contact /#contact");
      expect(window.history.length).toBe(entries);
    });
  });

  it("keeps the merged Projects frame resizable while a full case owns the inner scroll", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);
    openWorkFromDesktop();
    fireEvent.click(screen.getByRole("link", { name: "Break the payment" }));

    const workWindow = screen.getByRole("region", { name: "Projects window" });
    const caseDocument = workWindow.querySelector<HTMLElement>(":scope > .embedded-case-workspace")!;
    const resizeHandle = workWindow.querySelector<HTMLElement>(":scope > .resize-bottom-right")!;
    Object.defineProperty(workWindow, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ bottom: 822, height: 756, left: 48, right: 1392, top: 66, width: 1344, x: 48, y: 66, toJSON: () => ({}) }),
    });

    expect(caseDocument).toBeTruthy();
    expect(resizeHandle).toBeTruthy();
    fireEvent.pointerDown(resizeHandle, { clientX: 1390, clientY: 820, pointerId: 19 });
    expect(workWindow.getAttribute("data-resizing")).toBe("true");
    fireEvent.pointerMove(resizeHandle, { clientX: 1290, clientY: 760, pointerId: 19 });
    act(() => vi.advanceTimersByTime(20));
    fireEvent.pointerUp(resizeHandle, { clientX: 1290, clientY: 760, pointerId: 19 });

    expect(workWindow.style.getPropertyValue("--window-width")).toBe("1244px");
    expect(workWindow.style.getPropertyValue("--window-height")).toBe("696px");
    expect(workWindow.getAttribute("data-resizing")).toBe("false");
  });

  it("maps selected-work browser history entries back to the Projects index", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);
    openWorkFromDesktop();
    fireEvent.click(screen.getByRole("link", { name: "Break the payment" }));

    expect(document.querySelector('.workspace-work-window[data-view="full-case"]')).toBeTruthy();
    const state = { portfolioView: "selected-work" };
    window.history.replaceState(state, "", "/#selected-work");
    fireEvent(window, new PopStateEvent("popstate", { state }));

    expect(document.querySelector('.workspace-work-window[data-view="index"]')).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Engineering cases" })).toBeTruthy();
  });

  it.each([
    ["/brief", "region", "Experience window", "experience"],
    ["/products", "region", "Product Links window", "products"],
    ["/#contact", "dialog", "Contact", "contact"],
  ] as const)("focuses the %s route owner during browser popstate", (href, role, name, app) => {
    render(
      <WorkspaceManagerProvider>
        <ContactLauncherHarness />
        <SystemShell />
        <CounterfactualHome />
      </WorkspaceManagerProvider>,
    );
    openWorkFromDesktop();

    window.history.replaceState(null, "", href);
    fireEvent(window, new PopStateEvent("popstate", { state: null }));

    const surface = role === "dialog"
      ? screen.getByRole("dialog", { name })
      : screen.getByRole("region", { name });
    expect(surface.getAttribute("data-active-window")).toBe("true");
    expect(document.documentElement.dataset.systemApp).toBe(app);
  });

  it.each([
    ["computer", 1440, 960],
    ["tablet", 768, 1024],
    ["phone", 390, 844],
  ] as const)("loads an explicit selected-work hash as the Projects index on %s", (mode, width, height) => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
    window.history.replaceState(null, "", "/#selected-work");
    render(
      <WorkspaceManagerProvider>
        <SystemShell />
        <CounterfactualHome />
      </WorkspaceManagerProvider>,
    );
    act(() => vi.advanceTimersByTime(20));

    expect(document.querySelector(".system-home-screen")?.getAttribute("data-mode")).toBe(mode);
    const projectsWindow = screen.getByRole("region", { name: "Projects window" });
    expect(projectsWindow.getAttribute("data-view")).toBe("index");
    expect(projectsWindow.getAttribute("data-active-window")).toBe("true");
    expect(document.querySelector(".system-home-screen")?.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelectorAll('.taskbar-app[data-running="true"]')).toHaveLength(mode === "computer" ? 1 : 0);
    expect(window.location.pathname).toBe("/");
    expect(window.location.hash).toBe("#selected-work");
  });

  it("returns from a complete case to the Projects index without closing or duplicating Work", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 812 });
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);
    openWorkFromDesktop();
    fireEvent.click(screen.getByRole("link", { name: "Break the payment" }));

    const workWindow = screen.getByRole("region", { name: "Projects window" });
    expect(workWindow.getAttribute("data-view")).toBe("full-case");
    fireEvent.click(within(workWindow).getByRole("button", { name: "Back to Projects" }));

    expect(screen.getByRole("region", { name: "Projects window" })).toBeTruthy();
    expect(workWindow.getAttribute("data-view")).toBe("index");
    expect(document.querySelectorAll('.portfolio-window[data-app-id="work"]')).toHaveLength(1);
  });

  it("normalizes route and detail state when the desktop titlebar closes a full case", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);
    openWorkFromDesktop();
    fireEvent.click(screen.getByRole("link", { name: "Break the payment" }));
    expect(window.location.pathname).toBe("/case/payflow");

    fireEvent.click(screen.getByRole("button", { name: "Close Projects window" }));
    act(() => vi.advanceTimersByTime(340));

    expect(window.location.pathname).toBe("/");
    expect(window.location.hash).toBe("");
    expect(screen.queryByRole("region", { name: "Projects window" })).toBeNull();
  });

  it("returns keyboard focus to the app's taskbar button when its window closes", () => {
    render(
      <WorkspaceManagerProvider>
        <SystemShell />
        <CounterfactualHome />
      </WorkspaceManagerProvider>,
    );
    act(() => vi.advanceTimersByTime(20));
    const taskbar = within(screen.getByRole("navigation", { name: "System taskbar" }));
    fireEvent.click(taskbar.getByRole("button", { name: /Open Projects\. Not running/i }));
    const close = screen.getByRole("button", { name: "Close Projects window" });
    close.focus();
    fireEvent.click(close);
    act(() => vi.advanceTimersByTime(400));
    // Focus moves on the frame after the window has gone.
    act(() => vi.advanceTimersByTime(50));

    expect(screen.queryByRole("region", { name: "Projects window" })).toBeNull();
    expect(document.activeElement).toBe(taskbar.getByRole("button", { name: /Open Projects\. Not running/i }));
  });

  it("preserves the compact Home, full-case, evidence, and Back chain", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    render(
      <WorkspaceManagerProvider>
        <SystemShell />
        <CounterfactualHome />
      </WorkspaceManagerProvider>,
    );

    const phoneNavigation = within(screen.getByRole("navigation", { name: "Phone system navigation" }));
    const home = document.querySelector<HTMLElement>(".system-home-screen")!;
    fireEvent.click(phoneNavigation.getByRole("button", { name: "Home" }));
    expect(home.getAttribute("aria-hidden")).toBe("false");
    fireEvent.click(home.querySelector<HTMLButtonElement>('.system-launcher-app[data-app="work"]')!);
    fireEvent.click(screen.getByRole("link", { name: "Break the payment" }));
    expect(document.querySelector('.workspace-work-window[data-view="full-case"]')).toBeTruthy();

    fireEvent.click(screen.getAllByText("Open evidence")[0].closest("button")!);
    const evidenceDialog = screen.getByRole("dialog", { name: /Exhibit 01\.1/i });
    expect(evidenceDialog.getAttribute("data-window-state")).toBe("active");

    // Closing is immediate: Back takes the evidence away at once.
    fireEvent.click(phoneNavigation.getByRole("button", { name: "Back" }));
    expect(screen.queryByRole("dialog", { name: /Exhibit 01\.1/i })).toBeNull();
    expect(document.querySelector('.workspace-work-window[data-view="full-case"]')).toBeTruthy();

    fireEvent.click(phoneNavigation.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("region", { name: "Projects window" }).getAttribute("data-view")).toBe("index");
    fireEvent.click(phoneNavigation.getByRole("button", { name: "Back" }));
    expect(home.getAttribute("aria-hidden")).toBe("false");
  });

  it("keeps Home and Recents interactive when evidence is open on phone", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    render(
      <WorkspaceManagerProvider>
        <SystemShell />
        <CounterfactualHome />
      </WorkspaceManagerProvider>,
    );

    const phoneNavigation = within(screen.getByRole("navigation", { name: "Phone system navigation" }));
    const home = document.querySelector<HTMLElement>(".system-home-screen")!;
    const recents = document.querySelector<HTMLElement>(".system-recents")!;
    fireEvent.click(home.querySelector<HTMLButtonElement>('.system-launcher-app[data-app="work"]')!);
    fireEvent.click(screen.getByRole("link", { name: "Break the payment" }));
    fireEvent.click(screen.getAllByText("Open evidence")[0].closest("button")!);
    const evidenceDialog = screen.getByRole("dialog", { name: /Exhibit 01\.1/i });
    expect(evidenceDialog.getAttribute("data-window-state")).toBe("active");

    fireEvent.click(phoneNavigation.getByRole("button", { name: "Home" }));
    expect(home.getAttribute("aria-hidden")).toBe("false");
    expect(home.hasAttribute("inert")).toBe(false);

    fireEvent.click(phoneNavigation.getByRole("button", { name: "Recents" }));
    expect(recents.getAttribute("aria-hidden")).toBe("false");
    expect(recents.hasAttribute("inert")).toBe(false);
    expect(evidenceDialog.getAttribute("data-window-state")).toBe("background");
  });

  it.each([["phone", 390, 844], ["tablet", 768, 1024]] as const)("keeps the keys at the top in use over an open picture on a %s", (_, width, height) => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
    // In the body itself, as on the site: the sheet switches off what stands beside it there.
    render(<WorkspaceManagerProvider><SystemShell /><CounterfactualHome /></WorkspaceManagerProvider>, { container: document.body });
    act(() => vi.advanceTimersByTime(20));
    fireEvent.click(document.querySelector<HTMLButtonElement>('.system-launcher-app[data-app="work"], .tablet-shelf [data-app="work"]')!);
    fireEvent.click(screen.getByRole("link", { name: "Break the payment" }));
    act(() => vi.advanceTimersByTime(400));
    const opener = screen.getAllByText("Open evidence")[0].closest("button")!;
    fireEvent.click(opener);
    act(() => vi.advanceTimersByTime(400));
    const sheet = document.querySelector<HTMLElement>(".evidence-sheet")!;
    const bar = document.querySelector<HTMLElement>(".system-status-bar")!;
    const sound = within(bar).getByRole("button", { name: /^Sound/ });
    const picture = () => screen.queryByRole("dialog", { name: /Exhibit 01\.1/i });

    expect(bar.inert).toBeFalsy();
    expect(document.querySelector<HTMLElement>("main")!.inert).toBe(true);
    expect(picture()!.hasAttribute("aria-modal")).toBe(false);
    for (const beside of [bar, document.querySelector<HTMLElement>(".phone-system-navigation, .tablet-shelf")!]) {
      expect(beside.closest("[inert], [aria-hidden='true']")).toBeNull();
      expect(within(beside).getAllByRole("button").length).toBeGreaterThan(1);
    }
    act(() => sound.focus());
    expect(document.activeElement).toBe(sound);
    fireEvent.keyDown(sound, { key: "Tab" });
    expect(sheet.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(sheet);
    fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(sound);

    const page = document.querySelector<HTMLElement>('.portfolio-window[data-app-id="work"]')!;
    page.scrollTop = 200;
    vi.mocked(HTMLElement.prototype.scrollTo).mockClear();
    fireEvent.click(bar);
    expect(HTMLElement.prototype.scrollTo).not.toHaveBeenCalled();

    fireEvent.click(sound);
    expect(within(bar).getByRole("group", { name: "Sound" })).toBeTruthy();
    expect(picture()?.getAttribute("data-window-state")).toBe("active");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(within(bar).queryByRole("group", { name: "Sound" })).toBeNull();
    expect(picture()).toBeTruthy();
    expect(document.activeElement).toBe(sound);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(picture()).toBeNull();
    act(() => vi.advanceTimersByTime(20));
    expect(document.activeElement).toBe(opener);
  });

  it("keeps the recorded index position when browser Back returns from a case", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);
    openWorkFromDesktop();
    const workWindow = screen.getByRole("region", { name: "Projects window" });
    const scrollTo = vi.mocked(HTMLElement.prototype.scrollTo);
    workWindow.scrollTop = 384;
    fireEvent.scroll(workWindow);
    fireEvent.click(screen.getByRole("link", { name: "Break the payment" }));
    expect(window.location.pathname).toBe("/case/payflow");

    scrollTo.mockClear();
    window.history.replaceState(null, "", "/#selected-work");
    fireEvent(window, new PopStateEvent("popstate", { state: null }));
    act(() => vi.advanceTimersByTime(40));

    expect(workWindow.getAttribute("data-view")).toBe("index");
    expect(scrollTo).toHaveBeenCalledWith({ behavior: "auto", top: 384 });
    expect(scrollTo).not.toHaveBeenCalledWith({ behavior: "auto", top: 0 });
  });

  it("gives the focus back to the row it left when the browser goes back", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome githubProjects={githubProjects} githubProjectsSource="github" /></WorkspaceManagerProvider>);
    openWorkFromDesktop();
    act(() => vi.advanceTimersByTime(400));
    for (const name of ["Break the payment", /Open Xpire/]) {
      fireEvent.click(screen.getByRole("link", { name }));
      act(() => vi.advanceTimersByTime(400));
      window.history.replaceState(null, "", "/#selected-work");
      fireEvent(window, new PopStateEvent("popstate", { state: null }));
      act(() => vi.advanceTimersByTime(400));
      expect(document.activeElement).toBe(screen.getByRole("link", { name }));
    }
  });

  it("rewrites a direct case address when Projects is closed from the application overview", () => {
    window.history.replaceState(null, "", "/case/payflow");
    render(
      <WorkspaceManagerProvider>
        <SystemShell />
        <CounterfactualHome initialCaseSlug="payflow" />
      </WorkspaceManagerProvider>,
    );
    expect(screen.getByRole("region", { name: "Projects window" }).getAttribute("data-view")).toBe("full-case");

    fireEvent.click(screen.getByRole("button", { name: "Recents" }));
    fireEvent.click(screen.getByRole("button", { name: "Close Projects" }));

    expect(screen.queryByRole("region", { name: "Projects window" })).toBeNull();
    expect(window.location.pathname).toBe("/");
    expect(push).not.toHaveBeenCalled();
  });

  it("opens Contact for a direct legacy #contact load", () => {
    window.history.replaceState(null, "", "/#contact");
    render(<WorkspaceManagerProvider><ContactLauncherHarness /><CounterfactualHome /></WorkspaceManagerProvider>);

    expect(screen.getByRole("dialog", { name: "Contact" }).getAttribute("data-active-window")).toBe("true");
    expect(screen.queryByRole("region", { name: "Projects window" })).toBeNull();
  });

  it("returns from a repository preview to the Projects index on phone Back while Contact runs in the background", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    render(
      <WorkspaceManagerProvider>
        <PortfolioHeader />
        <CounterfactualHome githubProjects={githubProjects} githubProjectsSource="github" />
      </WorkspaceManagerProvider>,
    );
    const home = document.querySelector<HTMLElement>(".system-home-screen")!;
    const phoneNavigation = within(screen.getByRole("navigation", { name: "Phone system navigation" }));
    const launcher = (label: string) => Array.from(home.querySelectorAll<HTMLButtonElement>(".system-launcher-app")).find((button) => new RegExp(label).test(button.getAttribute("aria-label") ?? ""))!;

    fireEvent.click(launcher("Contact"));
    expect(document.querySelector(".contact-window")).toBeTruthy();
    fireEvent.click(phoneNavigation.getByRole("button", { name: "Home" }));

    fireEvent.click(launcher("Projects"));
    fireEvent.click(screen.getByRole("link", { name: /Open TrustGate Android project preview/i }));
    const workWindow = screen.getByRole("region", { name: "Projects window" });
    expect(workWindow.getAttribute("data-view")).toBe("github-project");
    // The preview's title is the front window's, so it reads as the view's h1.
    fireEvent.pointerDown(within(workWindow).getByRole("heading", { level: 1, name: "TrustGate Android" }));

    fireEvent.click(phoneNavigation.getByRole("button", { name: "Back" }));
    act(() => vi.advanceTimersByTime(340));

    expect(workWindow.getAttribute("data-view")).toBe("index");
    expect(home.getAttribute("aria-hidden")).toBe("true");
  });

  it("clears the product search on Escape without closing Product Links", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);
    fireEvent.click(screen.getByRole("link", { name: "Product Links" }));
    const search = screen.getByRole("searchbox", { name: "Find a product" });
    fireEvent.change(search, { target: { value: "charger" } });

    fireEvent.keyDown(search, { key: "Escape" });
    act(() => vi.advanceTimersByTime(400));

    expect((search as HTMLInputElement).value).toBe("");
    expect(screen.getByRole("region", { name: "Product Links window" })).toBeTruthy();
  });

  it.each(["Sound", "Appearance"])("closes an open %s panel on Escape before anything else, wherever the focus is", (panel) => {
    render(<WorkspaceManagerProvider><SystemShell /><CounterfactualHome /></WorkspaceManagerProvider>);
    fireEvent.click(screen.getByRole("link", { name: "Product Links" }));
    act(() => vi.advanceTimersByTime(400));
    const search = screen.getByRole("searchbox", { name: "Find a product" });
    fireEvent.change(search, { target: { value: "charger" } });
    const key = screen.getByRole("button", { name: new RegExp(`^${panel}`) });
    const press = (target: Element) => { fireEvent.keyDown(target, { key: "Escape" }); act(() => vi.advanceTimersByTime(400)); };

    // Safari leaves the focus where it was when a button is clicked: on the page, or in the search field.
    for (const focused of [document.body, search]) {
      fireEvent.click(key);
      expect(screen.getByRole("group", { name: panel })).toBeTruthy();
      press(focused);
      expect(screen.queryByRole("group", { name: panel })).toBeNull();
      expect(document.activeElement).toBe(key);
      expect((search as HTMLInputElement).value).toBe("charger");
      expect(screen.getByRole("region", { name: "Product Links window" })).toBeTruthy();
    }

    press(key);
    expect(screen.queryByRole("region", { name: "Product Links window" })).toBeNull();
  });

  it.each(["Move", "Resize"])("puts the window back on Escape after %s with arrow keys was clicked, and keeps it open", (what) => {
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);
    fireEvent.click(screen.getByRole("link", { name: "Product Links" }));
    act(() => vi.advanceTimersByTime(400));
    const products = screen.getByRole("region", { name: "Product Links window" });
    const place = products.getAttribute("style");
    const press = (key: string) => { fireEvent.keyDown(document.activeElement ?? document.body, { key }); act(() => vi.advanceTimersByTime(400)); };

    products.querySelector<HTMLDetailsElement>(".window-management-menu")!.open = true;
    fireEvent.click(within(products).getByRole("button", { name: `${what} with arrow keys` }));
    press("ArrowLeft");
    expect(products.getAttribute("style")).not.toBe(place);
    press("Escape");
    expect(screen.getByRole("region", { name: "Product Links window" })).toBe(products);
    expect(products.getAttribute("style")).toBe(place);
  });

  it("returns a repository preview to the Projects index on Escape instead of closing Projects", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome githubProjects={githubProjects} githubProjectsSource="github" /></WorkspaceManagerProvider>);
    openWorkFromDesktop();
    const projectsWindow = screen.getByRole("region", { name: "Projects window" });
    fireEvent.click(within(projectsWindow).getByRole("link", { name: /TrustGate Android/i }));
    expect(projectsWindow.getAttribute("data-view")).toBe("github-project");

    fireEvent.keyDown(window, { key: "Escape" });
    act(() => vi.advanceTimersByTime(400));
    act(() => vi.advanceTimersByTime(400));

    expect(screen.getByRole("region", { name: "Projects window" }).getAttribute("data-view")).toBe("index");
    expect(window.location.hash).toBe("#selected-work");
  });

  it("leaves an open case alone when Escape belongs to the foreground Experience window", () => {
    render(<WorkspaceManagerProvider><CounterfactualHome /></WorkspaceManagerProvider>);
    openWorkFromDesktop();
    fireEvent.click(screen.getByRole("link", { name: "Break the payment" }));
    fireEvent.click(screen.getByRole("link", { name: "Experience" }));
    expect(screen.getByRole("region", { name: "Experience window" }).getAttribute("data-active-window")).toBe("true");

    fireEvent.keyDown(window, { key: "Escape" });
    act(() => vi.advanceTimersByTime(400));

    expect(screen.queryByRole("region", { name: "Experience window" })).toBeNull();
    expect(screen.getByRole("region", { name: "Projects window" }).getAttribute("data-view")).toBe("full-case");
    expect(document.documentElement.dataset.systemSurface).toBe("application");
  });

  it("uses the SVG icon language and public-lab framing in the rendered workspace", () => {
    render(
      <WorkspaceManagerProvider>
        <SystemShell />
        <CounterfactualHome githubProjects={rollingGithubProjects} githubProjectsSource="github" />
      </WorkspaceManagerProvider>,
    );
    openWorkFromDesktop();
    const controls = Array.from(document.querySelectorAll("button, a, summary")).map((node) => node.textContent ?? "").join(" ");

    expect(controls).not.toMatch(/[▶Ⅱ⇆×↗⋯←→]/);
    expect(document.body.textContent).not.toMatch(/production problems/i);
    expect(screen.queryByText("Android POS · payments · reliability")).toBeNull();
  });

  it("returns from the direct Experience brief to mobile Home in one Back action", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    render(
      <WorkspaceManagerProvider>
        <SystemShell />
        <CounterfactualHome />
      </WorkspaceManagerProvider>,
    );

    const home = screen.getByRole("region", { name: "Portfolio home screen" });
    fireEvent.click(within(home).getByRole("button", { name: "Open Experience" }));
    const experienceWindow = screen.getByRole("region", { name: "Experience window" });
    expect(experienceWindow.getAttribute("data-view")).toBe("brief");
    expect(within(experienceWindow).getByRole("link", { name: /Download CV/i })).toBeTruthy();

    const phoneNavigation = within(screen.getByRole("navigation", { name: "Phone system navigation" }));
    fireEvent.click(phoneNavigation.getByRole("button", { name: "Back" }));
    expect(home.getAttribute("aria-hidden")).toBe("false");
    expect(document.querySelectorAll('[data-app-id="experience"]')).toHaveLength(1);
  });
});
