"use client";

import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { CasePicture } from "./case-pictures";
import { DebuggerWorkspace } from "./debugger-workspace";
import { ExperienceBriefContent } from "./experience-brief-content";
import { GithubProjectPreview, GithubProjectsIndex } from "./github-projects";
import { ProductLinksAppContent } from "./product-links-app";
import { DesktopSurface } from "./desktop-surface";
import { WindowChrome } from "./window-chrome";
import { ApplicationFrame, WindowTitle, findScrollOwner } from "./application-frame";
import { arrivalAddress, decodeWorkspaceRoute, documentKey, encodeWorkspaceRoute, fromListEntry, isFromList, isWorkspaceTraversal, keepTitle, openingEntry, overlayNode, syncWorkspaceStack, workspaceHistory, type StackNode } from "../lib/workspace-navigation";
import { portfolioApp } from "./app-registry";
import { loadGithubProjects } from "../lib/github-project-loader";
import { portfolioTitle } from "../lib/portfolio-identity";
import { useWorkspaceManager, type PortfolioAppId, type WorkspaceWindowId } from "./workspace-manager";
import { getScenario, scenarios, type ScenarioSlug } from "../lib/scenarios";
import type { GithubProject, GithubProjectsPayload } from "../lib/github-projects";
import { useWindowFrame, type SnapEdge } from "./use-window-frame";
import { fadeOutCopy } from "../lib/motion";
import { focusClicked } from "./focus-clicked";
import { SplitDivider } from "./split-divider";

type WorkspaceWindow = Extract<WorkspaceWindowId, "work" | "experience" | "products">;
type WorkView = "index" | "full-case" | "github-project";
const mainWindowIds: WorkspaceWindow[] = ["work", "experience", "products"];

function WindowSnapPreview({ edge }: { edge: SnapEdge }) {
  if (!edge) return null;
  return <div className="window-snap-preview" data-edge={edge} aria-hidden="true" />;
}

/** Longer than any window takes to shrink out of sight. */
const hiddenForMs = 1_000;
/** Projects names its tab, so the history list never shows the site's title twice. */
const projectsTitle = portfolioTitle.for(portfolioApp("work").label);

const caseDetails = Object.fromEntries(scenarios.map((scenario) => [scenario.slug, {
  area: scenario.category,
}])) as Record<ScenarioSlug, { area: string }>;

/** One case: its picture, its question, its key. All three are equal, and the case opens from its top. */
function CaseRow({ onOpenCase, scenario }: { onOpenCase: (slug: ScenarioSlug) => void; scenario: (typeof scenarios)[number] }) {
  const open = (event: MouseEvent<HTMLAnchorElement>) => { event.preventDefault(); onOpenCase(scenario.slug); };
  return (
    <article className="case-row" data-case={scenario.slug}>
      <a aria-hidden="true" className="picture" href={`/case/${scenario.slug}`} onClick={open} tabIndex={-1}><CasePicture slug={scenario.slug} /></a>
      <div>
        <p className="t-note">{scenario.category}</p>
        <h2 className="t-title">{scenario.question}</h2>
      </div>
      <a className="blue-key" href={`/case/${scenario.slug}`} onClick={open}>{scenario.play}</a>
    </article>
  );
}

/** What Projects shows at an address, or null when the address isn't in Projects. */
function workAt(address: string, projects: GithubProject[]): { view: WorkView; slug?: ScenarioSlug; repository?: string } | null {
  const { app, documentId } = decodeWorkspaceRoute(new URL(address, window.location.href));
  if (app !== "work") return null;
  const name = documentId.slice(documentId.indexOf(":") + 1);
  const slug = documentId.startsWith("case:") ? getScenario(name)?.slug : undefined;
  if (slug) return { view: "full-case", slug };
  const project = documentId.startsWith("project:") ? projects.find((item) => item.id.toLocaleLowerCase() === name.toLocaleLowerCase()) : undefined;
  return project ? { view: "github-project", repository: project.id } : { view: "index" };
}

export function CounterfactualHome({
  githubProjects: initialGithubProjects = [],
  githubProjectsSource: initialGithubProjectsSource = "fallback",
  initialCaseSlug,
  initialCaseTechnical,
  initialExperienceOpen,
  initialProductsOpen,
  initialGithubProjectId,
}: {
  githubProjects?: GithubProject[];
  githubProjectsSource?: GithubProjectsPayload["source"];
  initialCaseSlug?: ScenarioSlug;
  initialCaseTechnical?: boolean;
  initialExperienceOpen?: boolean;
  initialProductsOpen?: boolean;
  initialGithubProjectId?: string;
} = {}) {
  const workspace = useWorkspaceManager();
  const homeRef = useRef<HTMLElement>(null);
  const [githubProjects, setGithubProjects] = useState(initialGithubProjects);
  const [githubProjectsSource, setGithubProjectsSource] = useState(initialGithubProjectsSource);
  const [githubLoading, setGithubLoading] = useState(false);
  const [liveGithub, setLiveGithub] = useState<GithubProjectsPayload | null>(null);
  const savedListShown = useRef(initialGithubProjects.length > 0);
  const githubRequested = useRef(initialGithubProjects.length > 0 && initialGithubProjectsSource !== "fallback");
  // Back or Forward can make this page appear at an address other than its own. Then the address decides what it shows.
  const [arrivedAt] = useState(() => workspace.modeReady ? arrivalAddress() : null);
  const [awaited, setAwaited] = useState(arrivedAt);
  const arriving = awaited !== null;
  const waitsForList = useRef(false);
  const listFailed = useRef(false);
  const [arrivedWork] = useState(() => arrivedAt === null ? null : workAt(arrivedAt, initialGithubProjects));
  const [selectedCaseSlug, setSelectedCaseSlug] = useState<ScenarioSlug>(() => arrivedWork?.slug ?? initialCaseSlug ?? (workspace.readDocumentState("work", "session")?.data?.slug as ScenarioSlug) ?? "payflow");
  const [selectedGithubProjectId, setSelectedGithubProjectId] = useState(() => arrivedWork?.repository ?? initialGithubProjectId ?? (workspace.readDocumentState("work", "session")?.data?.repository as string) ?? githubProjects[0]?.id ?? "");
  const [workView, setWorkView] = useState<WorkView>(() => {
    if (arrivedWork) return arrivedWork.view;
    if (arrivedAt === null && initialGithubProjectId) return "github-project";
    if (arrivedAt === null && initialCaseSlug) return "full-case";
    return (workspace.readDocumentState("work", "session")?.data?.view as WorkView) ?? "index";
  });
  const workDocument = workView === "full-case" ? `case:${selectedCaseSlug}` : workView === "github-project" ? `project:${selectedGithubProjectId}` : workView;
  const shownDocument = useRef(workDocument);
  const experienceCloseRef = useRef<HTMLButtonElement>(null);
  const workContentRef = useRef<HTMLDivElement>(null);
  const initialTechnicalConsumed = useRef(false);
  const shownApps = useRef(new Set<PortfolioAppId>());
  const workWasOpen = useRef(false);
  const workCloseRef = useRef<HTMLButtonElement>(null);
  const productsCloseRef = useRef<HTMLButtonElement>(null);
  const pendingWorkScroll = useRef<"selected-work" | null>(null);
  const {
    dragging: workDragging,
    frameRef: workFrameRef,
    maximized: workMaximized,
    resetFrame: resetWorkFrame,
    resizeHandleProps: workResizeHandleProps,
    resizing: workResizing,
    snap: workSnap,
    snapCandidate: workSnapCandidate,
    snapTo: snapWorkFrame,
    style: workWindowStyle,
    titlebarProps: workTitlebarProps,
    toggleMaximize: toggleWorkMaximize,
  } = useWindowFrame({ appId: "work", enabled: workspace.isAppOpen("work"), defaultHeight: 780, defaultWidth: 1180, minHeight: 420, minWidth: 420 });
  const {
    dragging: productsDragging,
    frameRef: productsFrameRef,
    maximized: productsMaximized,
    resetFrame: resetProductsFrame,
    resizeHandleProps: productsResizeHandleProps,
    resizing: productsResizing,
    snap: productsSnap,
    snapCandidate: productsSnapCandidate,
    snapTo: snapProductsFrame,
    style: productsWindowStyle,
    titlebarProps: productsTitlebarProps,
    toggleMaximize: toggleProductsMaximize,
  } = useWindowFrame({ appId: "products", enabled: workspace.isAppOpen("products"), defaultHeight: 660, defaultWidth: 820, minHeight: 420, minWidth: 420 });
  const {
    dragging: experienceDragging,
    frameRef: experienceFrameRef,
    maximized: experienceMaximized,
    resetFrame: resetExperienceFrame,
    resizeHandleProps: experienceResizeHandleProps,
    resizing: experienceResizing,
    snap: experienceSnap,
    snapCandidate: experienceSnapCandidate,
    snapTo: snapExperienceFrame,
    style: experienceWindowStyle,
    titlebarProps: experienceTitlebarProps,
    toggleMaximize: toggleExperienceMaximize,
  } = useWindowFrame({ appId: "experience", enabled: workspace.isAppOpen("experience"), defaultHeight: 760, defaultWidth: 980, minHeight: 420, minWidth: 460 });
  const openWindows = workspace.openWindows.filter((item): item is WorkspaceWindow => mainWindowIds.includes(item as WorkspaceWindow));
  const isWorkOpen = workspace.isOpen("work") || (!workspace.modeReady && Boolean(initialCaseSlug || initialGithubProjectId));
  const isExperienceOpen = workspace.isOpen("experience") || (!workspace.modeReady && Boolean(initialExperienceOpen));
  const isProductsOpen = workspace.isOpen("products") || (!workspace.modeReady && Boolean(initialProductsOpen));
  useEffect(() => {
    if (!isWorkOpen || githubRequested.current) return;
    githubRequested.current = true;
    if (!savedListShown.current) setGithubLoading(true);
    void loadGithubProjects().then((payload) => {
      if (savedListShown.current) {
        if (payload.source === "github") setLiveGithub(payload);
        return;
      }
      setGithubProjects(payload.projects);
      setGithubProjectsSource(payload.source);
    }).catch(() => {
      // The compact empty state retains the public GitHub link.
      listFailed.current = true;
      setAwaited(null);
    })
      .finally(() => setGithubLoading(false));
  }, [isWorkOpen]);
  const sideProjectsShown = isWorkOpen && workView !== "full-case";
  const projectsHidden = ["background", "minimized"].includes(windowState("work"));
  // GitHub's list can differ in order and length, so it goes in only while no side project is on screen.
  useEffect(() => {
    if (!liveGithub || !liveGithub.projects.some((project) => project.id === selectedGithubProjectId)) return;
    const putIn = () => {
      setGithubProjects(liveGithub.projects);
      setGithubProjectsSource(liveGithub.source);
      setLiveGithub(null);
    };
    if (!sideProjectsShown) { putIn(); return; }
    if (!projectsHidden) return;
    const timer = window.setTimeout(putIn, hiddenForMs);
    return () => window.clearTimeout(timer);
  }, [liveGithub, projectsHidden, selectedGithubProjectId, sideProjectsShown]);
  const hasOpenWindows = openWindows.length > 0 || isWorkOpen || isExperienceOpen || isProductsOpen;
  const activeWindow = workspace.activeWindow;
  const latestActiveWindow = useRef(activeWindow);
  useEffect(() => { latestActiveWindow.current = activeWindow; }, [activeWindow]);
  useEffect(() => {
    if (workspace.isAppOpen("work")) workspace.writeDocumentState("work", "session", { data: { view: workView, slug: selectedCaseSlug, repository: selectedGithubProjectId } });
  }, [selectedCaseSlug, selectedGithubProjectId, workView, workspace]);
  const activeSnapCandidate = activeWindow === "work"
    ? workSnapCandidate
    : activeWindow === "experience"
      ? experienceSnapCandidate
      : activeWindow === "products"
        ? productsSnapCandidate
        : null;

  useEffect(() => {
    if (initialCaseSlug && arrivedAt === null) {
      setSelectedCaseSlug(initialCaseSlug);
      setWorkView("full-case");
      workspace.openWindow("work");
      workspace.focusWindow("work");
    }
  // This restores the Work document once for the route that mounted it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCaseSlug]);

  useEffect(() => {
    if (arrivedAt !== null || !initialGithubProjectId || !githubProjects.some((project) => project.id === initialGithubProjectId)) return;
    setSelectedGithubProjectId(initialGithubProjectId);
    setWorkView("github-project");
    workspace.openWindow("work");
    workspace.focusWindow("work");
    window.requestAnimationFrame(() => workScrollFrame()?.scrollTo({ behavior: "auto", top: 0 }));
  // This restores the GitHub project document once for its direct route.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialGithubProjectId]);

  useEffect(() => {
    if (!initialExperienceOpen || arrivedAt !== null) return;
    workspace.openWindow("experience");
    workspace.focusWindow("experience");
    window.requestAnimationFrame(() => experienceFrameRef.current?.scrollTo({ behavior: "auto", top: 0 }));
  // This opens the one Experience document for a direct /brief load.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialExperienceOpen]);

  useEffect(() => {
    if (!initialProductsOpen || arrivedAt !== null) return;
    workspace.openWindow("products");
    workspace.focusWindow("products");
  // Restore the addressed app once; subsequent navigation belongs to the workspace.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProductsOpen]);

  useEffect(() => {
    if (arrivedAt !== null || initialCaseSlug || initialGithubProjectId || window.location.pathname !== "/") return;
    if (window.location.hash === "#selected-work") {
      keepTitle(projectsTitle);
      // The browser's Back can mount this page again: the address decides the view, not the one shown last.
      setWorkView("index");
      workspace.openWindow("work");
      workspace.focusWindow("work");
    }
    if (window.location.hash === "#contact") {
      // Here, not in Contact's own header, so the phone gets it too.
      keepTitle(portfolioTitle.for(portfolioApp("contact").documentTitle));
      workspace.openWindow("contact");
    }
  // Restore only an explicit legacy deep link, never open an app on plain /.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCaseSlug, initialGithubProjectId]);

  // The phone's history mirrors what is visible: Home, the foreground app's root, its document,
  // and attached evidence. Recents sits over the foreground app without becoming a level.
  // Declared after the route-restoring effects above so they read the address before the stack
  // rewrites it (a client-side navigation can mount this host with the device mode known).
  useEffect(() => {
    if (workspace.mode !== "phone" || !workspace.modeReady || arriving) return;
    syncWorkspaceStack(phoneStack());
  // phoneStack reads the visible Work document and what its address keeps.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWindow, arriving, githubProjects, selectedCaseSlug, selectedGithubProjectId, workView, workspace.mode, workspace.modeReady, workspace.surface]);

  useEffect(() => {
    if (!isWorkOpen || pendingWorkScroll.current !== "selected-work") return;
    pendingWorkScroll.current = null;
    window.requestAnimationFrame(() => scrollWorkToSelected(preferredScrollBehavior()));
  // Reads the current frame refs and pending scroll flag; rerunning for every render is unnecessary.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWorkOpen, openWindows]);

  function focusWindow(windowName: WorkspaceWindow) {
    workspace.focusWindow(windowName);
    // An address that already names this window's document stays: right after the browser's Back the view still lags it.
    if (decodeWorkspaceRoute(window.location.href).app === windowName) return;
    syncRouteToWindow(windowName);
  }

  /** Focus brings its window forward, except on arrival: the windows are still the last page's, and the address decides. */
  function followFocus(windowName: WorkspaceWindow) {
    if (!arriving) focusWindow(windowName);
  }

  /** The visible Work document's own address, with Technical details when the case has it on. */
  function workDocumentRoute() {
    if (workView === "full-case") {
      const savedData = workspace.readDocumentState("work", `case:${selectedCaseSlug}`)?.data;
      return { pathname: `/case/${selectedCaseSlug}`, search: savedData?.technical === true ? "technical=1" : "", title: portfolioTitle.for(caseDetails[selectedCaseSlug].area) };
    }
    if (workView === "github-project" && selectedGithubProjectId) {
      return { pathname: `/projects/${encodeURIComponent(selectedGithubProjectId)}`, title: portfolioTitle.for(githubProjects.find((project) => project.id === selectedGithubProjectId)?.displayName) };
    }
    return { pathname: "/", hash: "#selected-work", title: projectsTitle };
  }

  function stackNode(href: string, title: string): StackNode {
    return { key: documentKey(href), href, title };
  }

  /** The visible phone hierarchy, from the foreground app's root down to its child surface. */
  function phoneStack(): StackNode[] {
    if (workspace.surface === "home" || !activeWindow) return [];
    const app = workspace.activeApp;
    if (app === "contact") return [stackNode("/#contact", portfolioTitle.for(portfolioApp("contact").label))];
    if (app !== "work") return app ? [stackNode(portfolioApp(app).href, portfolioTitle.for(portfolioApp(app).documentTitle))] : [];
    const nodes = [stackNode("/#selected-work", projectsTitle)];
    if (workView === "index") return nodes;
    const route = workDocumentRoute();
    const documentNode = stackNode(encodeWorkspaceRoute(route), route.title);
    if (documentNode.key === nodes[0].key) return nodes;
    nodes.push(documentNode);
    if (workView === "full-case" && activeWindow.startsWith(`evidence-${selectedCaseSlug}-`)) nodes.push(overlayNode(documentNode, activeWindow));
    return nodes;
  }

  /**
   * Focus and switching never add history entries, but the address must name the
   * visible application document, so the current entry is rewritten in place.
   * Opening an app is the exception: it adds one entry, so the browser's Back undoes it.
   */
  function syncRouteToWindow(windowName: WorkspaceWindow, opening = false) {
    const route = windowName === "work"
      ? workDocumentRoute()
      : { pathname: portfolioApp(windowName).href, title: portfolioTitle.for(portfolioApp(windowName).documentTitle) };
    const href = encodeWorkspaceRoute(route);
    // The document's own chapter (a hash the route does not name) survives focus.
    const current = `${window.location.pathname}${window.location.search}${"hash" in route && route.hash ? window.location.hash : ""}`;
    if (href !== current) workspaceHistory[opening ? "pushState" : "replaceState"](opening ? openingEntry(windowName) : null, route.title, href);
  }

  function frameFor(windowName: WorkspaceWindow) {
    if (windowName === "work") return workFrameRef.current;
    if (windowName === "experience") return experienceFrameRef.current;
    if (windowName === "products") return productsFrameRef.current;
    return null;
  }

  function workScrollFrame() {
    return findScrollOwner(workFrameRef.current);
  }

  /** Hand the index position to the frame record before another document replaces it. */
  function rememberIndexScroll() {
    if (workView === "index") workspace.writeDocumentState("work", "index", { scroll: workScrollFrame()?.scrollTop ?? 0 });
  }

  /** A freshly opened document starts at the top; the frame restores this record on mount. */
  function openDocumentAtTop(documentId: string) {
    workspace.writeDocumentState("work", documentId, { scroll: 0 });
  }

  function focusWindowControl(windowName: WorkspaceWindow) {
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      // Another app brought forward in the meantime (Contact lives outside this host) keeps the focus.
      if (latestActiveWindow.current !== windowName) return;
      frameFor(windowName)?.focus({ preventScroll: true });
    }));
  }

  function preferredScrollBehavior(): ScrollBehavior {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  }

  function resetFrameFor(windowName: WorkspaceWindow) {
    if (windowName === "work") resetWorkFrame();
    if (windowName === "experience") resetExperienceFrame();
    if (windowName === "products") resetProductsFrame();
  }

  function snapFrameFor(windowName: WorkspaceWindow, edge: "left" | "right" | "top" | "bottom") {
    if (windowName === "work") snapWorkFrame(edge);
    if (windowName === "experience") snapExperienceFrame(edge);
    if (windowName === "products") snapProductsFrame(edge);
  }

  function scrollWorkToSelected(behavior: ScrollBehavior = "smooth") {
    const container = workScrollFrame();
    const target = workContentRef.current?.querySelector<HTMLElement>(".projects-index");
    if (!container || !target) return;

    const containerRect = container.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const chromeHeight = container.querySelector<HTMLElement>(".portfolio-window-chrome")?.getBoundingClientRect().height ?? 0;
    const top = container.scrollTop + targetRect.top - containerRect.top - chromeHeight - 20;
    container.scrollTo({ behavior, top: Math.max(0, top) });
  }

  function openWindow(windowName: WorkspaceWindow, target?: "selected-work") {
    const alreadyOpen = openWindows.includes(windowName);
    // On the phone the history stack writes this entry itself and ignores the push.
    const opening = !alreadyOpen;

    if (windowName === "work" && target) {
      setWorkView("index");
      pendingWorkScroll.current = target;
      if (window.location.pathname !== "/" || window.location.hash !== "#selected-work") {
        workspaceHistory[opening ? "pushState" : "replaceState"](opening ? openingEntry("work") : null, projectsTitle, "/#selected-work");
      }
    }

    if (workspace.mode !== "computer") {
      if (alreadyOpen && !(windowName === "work" && target)) workspace.focusApp(windowName);
      else workspace.openWindow(windowName);
      if (windowName === "work" && target && openWindows.includes("work")) {
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => scrollWorkToSelected(preferredScrollBehavior())));
      }
      if (!opening && window.location.pathname === "/" && window.location.search) {
        workspaceHistory.pushState(null, "", "/");
      }
      // The index target already wrote the address above; other windows name their own document.
      if (!(windowName === "work" && target)) syncRouteToWindow(windowName, opening);
      focusWindowControl(windowName);
      return;
    }

    if (windowName === "work" && target) {
      if (openWindows.includes("work")) {
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => scrollWorkToSelected(preferredScrollBehavior())));
      } else {
        pendingWorkScroll.current = target;
      }
    }
    if (alreadyOpen) {
      // Re-launching a running app restores its most recent window (an evidence child included).
      if (windowName === "work" && target) workspace.focusWindow("work");
      else { workspace.focusApp(windowName); syncRouteToWindow(windowName); }
      if (window.location.pathname === "/" && window.location.search) {
        workspaceHistory.pushState(null, "", "/");
      }
      focusWindowControl(windowName);
      return;
    }

    if (!alreadyOpen) {
      if (windowName === "work") resetWorkFrame();
      if (windowName === "experience") resetExperienceFrame();
      if (windowName === "products") resetProductsFrame();
    }
    const partner = mainWindowIds.includes(activeWindow as WorkspaceWindow)
      ? activeWindow as WorkspaceWindow
      : openWindows.at(-1);
    if (partner && partner !== windowName) {
      const portrait = window.innerWidth <= 1100 && window.innerHeight > window.innerWidth;
      snapFrameFor(partner, portrait ? "top" : "left");
      snapFrameFor(windowName, portrait ? "bottom" : "right");
    }
    workspace.openWindow(windowName);
    if (!(windowName === "work" && target)) syncRouteToWindow(windowName, true);
    focusWindowControl(windowName);
  }

  /** A closed desktop window leaves a copy that fades out where it stood (150 ms, never in the way). */
  function fadeOutWindow(windowName: WorkspaceWindow) {
    if (workspace.mode !== "computer") return;
    const selector = { work: ".workspace-work-window", experience: ".workspace-experience-window", products: ".product-links-window" }[windowName as "work" | "experience" | "products"];
    if (selector) fadeOutCopy(document.querySelector<HTMLElement>(selector));
  }

  // Closing is immediate: the window is gone the moment it's asked, with nothing to wait for.
  function closeWindow(windowName: WorkspaceWindow) {
    fadeOutWindow(windowName);
    const remainingWindows = openWindows.filter((item) => item !== windowName);
    workspace.closeWindow(windowName);
    if (workspace.mode === "computer" && remainingWindows.length === 1) {
      const remaining = remainingWindows[0];
      window.requestAnimationFrame(() => {
        resetFrameFor(remaining);
        focusWindow(remaining);
        focusWindowControl(remaining);
      });
    } else if (workspace.mode === "computer" && remainingWindows.length > 1) {
      const promoted = activeWindow !== windowName && remainingWindows.includes(activeWindow as WorkspaceWindow)
        ? activeWindow as WorkspaceWindow
        : remainingWindows.find((item) => windowState(item) === "clear") ?? remainingWindows.at(-1)!;
      const companion = remainingWindows.find((item) => item !== promoted)!;
      const portrait = window.innerWidth <= 1100 && window.innerHeight > window.innerWidth;
      snapFrameFor(companion, portrait ? "top" : "left");
      snapFrameFor(promoted, portrait ? "bottom" : "right");
      window.requestAnimationFrame(() => {
        focusWindow(promoted);
        focusWindowControl(promoted);
      });
    }
  }

  function closeApplication(app: "work" | "experience" | "products") {
    fadeOutWindow(app);
    const removedWindows: WorkspaceWindow[] = openWindows.filter((item) => item === app);
    const remainingWindows = openWindows.filter((item) => !removedWindows.includes(item));
    workspace.closeApp(app);
    if (workspace.mode === "computer" && remainingWindows.length === 1) {
      const remaining = remainingWindows[0];
      window.requestAnimationFrame(() => {
        resetFrameFor(remaining);
        focusWindow(remaining);
        focusWindowControl(remaining);
      });
    }
  }

  /** A document opened while the list is the current entry, so leaving it can step back to that entry. */
  function listEntry() {
    return documentKey(window.location.href) === documentKey("/#selected-work") ? fromListEntry : null;
  }

  function openCaseWindow(slug: ScenarioSlug) {
    const from = listEntry();
    rememberIndexScroll();
    openDocumentAtTop(`case:${slug}`);
    setSelectedCaseSlug(slug);
    setWorkView("full-case");
    workspace.openWindow("work");
    workspace.focusWindow("work");
    workspaceHistory.pushState(from, portfolioTitle.for(caseDetails[slug].area), `/case/${slug}`);
  }

  function closeDetailedCaseWindow(slug: ScenarioSlug) {
    setSelectedCaseSlug(slug);
    returnToProjectIndex();
  }

  /** Back on the list, the keyboard picks up at the case or project it left. */
  function focusRowOf(left: string) {
    const row = left.startsWith("project:") ? `.github-project-row[href="/projects/${encodeURIComponent(left.slice(8))}"]` : `.case-row[data-case="${left.slice(5)}"] .blue-key`;
    (workFrameRef.current?.querySelector<HTMLElement>(row) ?? workFrameRef.current)?.focus({ preventScroll: true });
  }

  /** Index → case → index: the frame restores the recorded index position. */
  function returnToProjectIndex() {
    // Opened from the list: the browser's Back returns to the list's own entry, and Forward reopens it.
    if (workspace.mode !== "phone" && isFromList()) { window.history.back(); return; }
    setWorkView("index");
    workspaceHistory.replaceState(null, projectsTitle, "/#selected-work");
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => focusRowOf(workDocument)));
  }

  function openGithubProject(projectId: string) {
    if (!githubProjects.some((project) => project.id === projectId)) return;
    const from = listEntry();
    rememberIndexScroll();
    openDocumentAtTop(`project:${projectId}`);
    setSelectedGithubProjectId(projectId);
    setWorkView("github-project");
    workspace.openWindow("work");
    workspace.focusWindow("work");
    workspaceHistory.pushState(from, portfolioTitle.for(githubProjects.find((project) => project.id === projectId)?.displayName), `/projects/${encodeURIComponent(projectId)}`);
  }

  function selectGithubProject(projectId: string) {
    if (!githubProjects.some((project) => project.id === projectId)) return;
    openDocumentAtTop(`project:${projectId}`);
    setSelectedGithubProjectId(projectId);
    setWorkView("github-project");
    workspace.focusWindow("work");
    workspaceHistory.replaceState(null, portfolioTitle.for(githubProjects.find((project) => project.id === projectId)?.displayName), `/projects/${encodeURIComponent(projectId)}`);
  }

  function switchDetailedCase(slug: ScenarioSlug) {
    openDocumentAtTop(`case:${slug}`);
    setSelectedCaseSlug(slug);
    setWorkView("full-case");
    workspace.focusWindow("work");
    workspaceHistory.pushState(null, portfolioTitle.for(caseDetails[slug].area), `/case/${slug}`);
  }

  // On a tablet Home always has Home's address: the shelf's Home adds its entry first, and any
  // other way there (Back, closing the last app) rewrites the current one.
  const surfaceWas = useRef(workspace.surface);
  useEffect(() => {
    const was = surfaceWas.current;
    surfaceWas.current = workspace.surface;
    if (workspace.mode !== "tablet" || workspace.surface !== "home" || was === "home") return;
    if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== "/") workspaceHistory.replaceState(null, portfolioTitle.default, "/");
  }, [workspace.mode, workspace.surface]);

  /** Brings forward what an address names. False while a side project's list hasn't loaded. */
  function showAddress(address: string, setTitle: (title: string) => void) {
    const route = decodeWorkspaceRoute(new URL(address, window.location.href));
    // Traversal restores the entry's document; the tab title follows the same route ownership.
    if (route.app === "experience" || route.app === "products" || route.app === "contact") {
      setTitle(portfolioTitle.for(portfolioApp(route.app).documentTitle));
      workspace.openWindow(route.app);
      workspace.focusWindow(route.app);
      return true;
    }
    const work = workAt(address, githubProjects);
    if (work?.slug) {
      setTitle(portfolioTitle.for(caseDetails[work.slug].area));
      setSelectedCaseSlug(work.slug);
      setWorkView("full-case");
      workspace.openWindow("work");
      workspace.focusWindow("work");
      return true;
    }
    if (route.documentId.startsWith("project:")) {
      const project = githubProjects.find((item) => item.id === work?.repository);
      if (!project) { setTitle(projectsTitle); return false; }
      setTitle(portfolioTitle.for(project.displayName));
      setSelectedGithubProjectId(project.id);
      setWorkView("github-project");
      workspace.openWindow("work");
      workspace.focusWindow("work");
      return true;
    }
    if (route.pathname !== "/") return true;
    setTitle(route.hash ? projectsTitle : portfolioTitle.default);
    if (!route.hash) { workspace.goHome(); return true; }
    const wasOpen = workspace.isAppOpen("work");
    setWorkView("index");
    workspace.openWindow("work");
    workspace.focusWindow("work");
    // Traversal back to a running index keeps its recorded position; a fresh open reveals the list.
    if (route.hash === "#selected-work" && !wasOpen) {
      pendingWorkScroll.current = "selected-work";
      window.requestAnimationFrame(() => scrollWorkToSelected("auto"));
    }
    return true;
  }

  useEffect(() => {
    const syncWorkHistory = (event: PopStateEvent) => {
      // The phone stack walking back to a parent it already shows needs no restoration.
      if (isWorkspaceTraversal(event)) return;
      const shown = showAddress(window.location.href, (title) => { document.title = title; });
      // A side project whose list this page doesn't have yet.
      setAwaited(shown ? null : window.location.href);
    };
    window.addEventListener("popstate", syncWorkHistory);
    return () => window.removeEventListener("popstate", syncWorkHistory);
  // The history handler reads the current Work frame when the browser dispatches popstate.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [githubProjects, workspace]);

  // The press that made this page appear reached no popstate handler of its own, and a side project may need its list first.
  useEffect(() => {
    if (awaited === null) return;
    const waited = waitsForList.current && githubProjects.length > 0;
    if (waited && (workspace.surface !== "application" || workspace.activeWindow !== "work" || workView !== "index")) {
      // The visitor opened something else while the list loaded.
      waitsForList.current = false;
      setAwaited(null);
      return;
    }
    const ownTitle = initialCaseSlug ? portfolioTitle.for(caseDetails[initialCaseSlug].area)
      : initialGithubProjectId ? portfolioTitle.for(githubProjects.find((project) => project.id === initialGithubProjectId)?.displayName)
        : initialExperienceOpen ? portfolioTitle.for(portfolioApp("experience").documentTitle)
          : initialProductsOpen ? portfolioTitle.for(portfolioApp("products").documentTitle) : portfolioTitle.default;
    const shown = showAddress(awaited, (title) => keepTitle(title, ownTitle));
    if (!shown) {
      // Projects opens first, which loads the list.
      setWorkView("index");
      workspace.openWindow("work");
      workspace.focusWindow("work");
      if (!githubProjects.length && !listFailed.current) {
        waitsForList.current = true;
        return;
      }
    }
    waitsForList.current = false;
    setAwaited(null);
  // Runs once, and again when a missing list of side projects has loaded.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [awaited, githubProjects]);

  // Opening a side project, and the browser's own back, take away the control that had the focus.
  // A case takes the focus itself.
  useEffect(() => {
    const left = shownDocument.current;
    shownDocument.current = workDocument;
    if (left === workDocument || activeWindow !== "work" || workView === "full-case") return;
    // The browser drops the focus once more after moving to an address with a hash.
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      if (workView === "index") focusRowOf(left);
      else workFrameRef.current?.querySelector<HTMLElement>("[data-window-title]")?.focus({ preventScroll: true });
    }));
  // The row is looked up in the frame as it stands after this change.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWindow, workDocument, workView]);

  useEffect(() => {
    if (workspace.activeApp !== "work") return;
    return workspace.registerBackHandler("work-navigation", () => {
      if (workspace.activeWindow !== "work") return false;
      if (workView === "full-case") return false;
      if (workView === "github-project") {
        returnToProjectIndex();
        return true;
      }
      if (workspace.mode !== "computer" && isWorkOpen) {
        workspace.goHome();
        return true;
      }
      return false;
    });
  // The handler deliberately follows the currently visible Work depth.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWorkOpen, workView, workspace.activeApp, workspace.activeWindow, workspace.mode]);

  useEffect(() => {
    for (const app of [...mainWindowIds, "contact"] as const) {
      const open = workspace.isAppOpen(app);
      if (app === "work") {
        if (workWasOpen.current && !open) setWorkView("index");
        workWasOpen.current = open;
      }
      if (open && !workspace.isMinimized(app)) { shownApps.current.add(app); continue; }
      if (!shownApps.current.delete(app)) continue;
      // A closed or minimized application must not keep addressing its document, or a refresh would reopen it.
      if (decodeWorkspaceRoute(window.location.href).app !== app) continue;
      // The application it uncovers takes the address over. Contact names itself.
      const uncovered = workspace.surface === "home" ? null : mainWindowIds.find((id) => id === workspace.activeApp);
      if (uncovered) syncRouteToWindow(uncovered);
      else workspaceHistory.replaceState(null, portfolioTitle.default, "/");
    }
  // Runs when a window closes or is minimized, and reads the uncovered document's own address then.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace]);

  useEffect(() => {
    // The address's Technical details is for the first case only; later opens start without it.
    if (workView === "full-case" && workspace.isAppOpen("work")) initialTechnicalConsumed.current = true;
  }, [workView, workspace]);

  useEffect(() => {
    if (!activeWindow || !mainWindowIds.includes(activeWindow as WorkspaceWindow) || (activeWindow === "work" && workView === "full-case")) return;
    const closeActiveWithEscape = (event: KeyboardEvent) => {
      // A child (search field, evidence, repository preview) answers Escape before its application.
      if (event.key !== "Escape" || event.defaultPrevented || workspace.surface !== "application") return;
      if (activeWindow === "work" && workView === "github-project") { returnToProjectIndex(); return; }
      closeWindow(activeWindow as WorkspaceWindow);
    };
    window.addEventListener("keydown", closeActiveWithEscape);
    return () => window.removeEventListener("keydown", closeActiveWithEscape);
  // Close behavior intentionally follows the currently focused OS window.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWindow, workView]);

  useEffect(() => {
    const unregister = [
      workspace.registerAppLauncher("work", (documentId) => {
        const slug = documentId?.startsWith("case:") ? documentId.slice(5) : null;
        if (slug && scenarios.some((scenario) => scenario.slug === slug)) { openCaseWindow(slug as ScenarioSlug); return; }
        const repository = documentId?.startsWith("project:") ? documentId.slice(8) : null;
        if (repository) { openGithubProject(repository); return; }
        openWindow("work", workspace.isAppOpen("work") ? undefined : "selected-work");
      }),
      workspace.registerAppLauncher("experience", () => openWindow("experience")),
      workspace.registerAppLauncher("products", () => openWindow("products")),
    ];
    return () => unregister.forEach((remove) => remove());
  // The handlers should read the latest open/focus state without forcing stable callbacks through the window model.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openWindows, workspace]);

  function openContactWindow() {
    workspace.launchApp("contact");
  }

  function windowState(windowName: WorkspaceWindow) {
    if (!workspace.modeReady && ((windowName === "work" && (initialCaseSlug || initialGithubProjectId)) || (windowName === "experience" && initialExperienceOpen) || (windowName === "products" && initialProductsOpen))) return "active";
    return workspace.stateFor(windowName);
  }

  function frameStyle(frameStyle: CSSProperties, windowName: WorkspaceWindow) {
    return {
      ...frameStyle,
      "--window-z": String(workspace.zIndexFor(windowName)),
    } as CSSProperties;
  }

  function selectedScenarioFor(slug: ScenarioSlug) {
    return scenarios.find((scenario) => scenario.slug === slug)!;
  }

  const selectedScenario = selectedScenarioFor(selectedCaseSlug);
  const selectedGithubProject = githubProjects.find((project) => project.id === selectedGithubProjectId) ?? githubProjects[0];

  const paired = workspace.paired && (workspace.activeApp === "work" || workspace.activeApp === "experience") && isWorkOpen && isExperienceOpen && workspace.surface === "application";

  return (
    <>
      <main
        className={`home-page editorial-home ${hasOpenWindows ? "has-work-window" : "is-desktop"}`}
        data-system-mode={workspace.mode}
        data-workspace-paired={paired}
        id="main-content"
        ref={homeRef}
        tabIndex={-1}
      >
        {paired && workspace.mode === "tablet" ? <SplitDivider host={() => homeRef.current} keep={(app) => { workspace.setPaired(false); workspace.focusApp(app); syncRouteToWindow(app); }} /> : null}
        <DesktopSurface onOpenCase={openCaseWindow} onOpenWindow={openWindow} />
        <WindowSnapPreview edge={activeSnapCandidate} key={activeSnapCandidate ?? "none"} />
        {hasOpenWindows ? (
          <>
          {isWorkOpen ? <ApplicationFrame windowId="work" documentId={workDocument} resizeHandleProps={workResizeHandleProps}
            className={`portfolio-window home-window workspace-work-window ${workView === "full-case" ? "workspace-case-window" : ""} ${workView === "github-project" ? "workspace-github-project-window" : ""}`.trim()}
            aria-label="Projects window"
            data-active-window={activeWindow === "work"}
            data-app-id="work"
            data-dragging={workDragging}
            data-resizing={workResizing}
            data-snap={workSnap ?? undefined}
            data-snap-candidate={workSnapCandidate ?? undefined}
            data-view={workView}
            data-window-state={windowState("work")}
            onFocusCapture={(event) => {
              if ((event.target as Element).closest(".evidence-dialog")) return;
              followFocus("work");
            }}
            onPointerDown={(event) => {
              if ((event.target as Element).closest(".evidence-dialog")) return;
              focusWindow("work");
            }}
            frameRef={workFrameRef}
            style={frameStyle(workWindowStyle, "work")}
            suppressHydrationWarning
            tabIndex={-1}
          >
            <WindowChrome
              app="work"
              className="portfolio-window-chrome"
              closeLabel="Close Projects window"
              closeRef={workCloseRef}
              compactBackLabel="Back to Projects"
              compactBackText="Projects"
              label="Projects"
              maximized={workMaximized}
              onClose={() => closeApplication("work")}
              onCompactBack={workView === "index" ? undefined : workspace.mode === "computer" ? returnToProjectIndex : workspace.requestBack}
              onMinimize={() => workspace.minimizeApp("work")}
              onToggleMaximize={toggleWorkMaximize}
              title={workView === "index" ? undefined : workView === "github-project" ? selectedGithubProject?.displayName : caseDetails[selectedCaseSlug].area}
              {...workTitlebarProps}
            />
            {workView === "index" ? <div className="portfolio-window-content" onClickCapture={focusClicked} ref={workContentRef}>
              {/* No id "selected-work": the browser would jump to it on Back, over the place the frame restores. */}
              <section className="editorial-work projects-index program" aria-labelledby="work-title">
                <WindowTitle className="sr-only" id="work-title">Engineering cases</WindowTitle>
                {scenarios.map((scenario) => <CaseRow key={scenario.slug} onOpenCase={openCaseWindow} scenario={scenario} />)}
                {githubLoading ? <section className="github-project-index" aria-label="Side projects" aria-busy="true"><p>Loading side projects…</p></section> : <GithubProjectsIndex onOpenProject={openGithubProject} projects={githubProjects} source={githubProjectsSource} />}
              </section>
            </div> : workView === "github-project" && selectedGithubProject ? (
              <GithubProjectPreview key={selectedGithubProject.id} onSelectProject={selectGithubProject} project={selectedGithubProject} projects={githubProjects} />
            ) : (
              <DebuggerWorkspace
                embedded
                initialTechnical={!initialTechnicalConsumed.current && initialCaseSlug === selectedCaseSlug && initialCaseTechnical === true}
                onClose={() => closeDetailedCaseWindow(selectedCaseSlug)}
                onSelectScenario={switchDetailedCase}
                scenario={selectedScenario}
                scrollContainerRef={workFrameRef}
                workspaceWindowId="work"
              />
            )}
          </ApplicationFrame> : null}
          {isExperienceOpen ? <ApplicationFrame windowId="experience" resizeHandleProps={experienceResizeHandleProps}
            className="portfolio-window home-window workspace-experience-window"
            aria-label="Experience window"
            data-active-window={activeWindow === "experience"}
            data-app-id="experience"
            data-dragging={experienceDragging}
            data-resizing={experienceResizing}
            data-snap={experienceSnap ?? undefined}
            data-snap-candidate={experienceSnapCandidate ?? undefined}
            data-view="brief"
            data-window-state={windowState("experience")}
            onFocusCapture={() => followFocus("experience")}
            onPointerDown={() => focusWindow("experience")}
            frameRef={experienceFrameRef}
            style={frameStyle(experienceWindowStyle, "experience")}
            suppressHydrationWarning
            tabIndex={-1}
          >
            <WindowChrome
              app="experience"
              className="portfolio-window-chrome"
              closeLabel="Close Experience window"
              closeRef={experienceCloseRef}
              label="Experience"
              maximized={experienceMaximized}
              onClose={() => closeApplication("experience")}
              onMinimize={() => workspace.minimizeWindow("experience")}
              onToggleMaximize={toggleExperienceMaximize}
              {...experienceTitlebarProps}
            />
            <ExperienceBriefContent onOpenContact={openContactWindow} />
          </ApplicationFrame> : null}
          {isProductsOpen ? <ApplicationFrame windowId="products" resizeHandleProps={productsResizeHandleProps}
            className="portfolio-window home-window product-links-window"
            aria-label="Product Links window"
            data-active-window={activeWindow === "products"}
            data-app-id="products"
            data-dragging={productsDragging}
            data-resizing={productsResizing}
            data-snap={productsSnap ?? undefined}
            data-snap-candidate={productsSnapCandidate ?? undefined}
            data-window-state={windowState("products")}
            onFocusCapture={() => followFocus("products")}
            onPointerDown={() => focusWindow("products")}
            frameRef={productsFrameRef}
            style={frameStyle(productsWindowStyle, "products")}
            suppressHydrationWarning
            tabIndex={-1}
          >
            <WindowChrome
              app="products"
              className="portfolio-window-chrome product-links-window-chrome"
              closeLabel="Close Product Links window"
              closeRef={productsCloseRef}
              label="Product Links"
              maximized={productsMaximized}
              onClose={() => closeApplication("products")}
              onMinimize={() => workspace.minimizeWindow("products")}
              onToggleMaximize={toggleProductsMaximize}
              {...productsTitlebarProps}
            />
            <ProductLinksAppContent />
          </ApplicationFrame> : null}
          </>
        ) : null}
      </main>
    </>
  );
}
