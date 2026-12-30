"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentPropsWithRef, type HTMLAttributes, type ReactNode, type RefObject } from "react";
import { appForWindow, useOptionalWorkspaceManager, type WorkspaceWindowId, type WorkspaceWindowState } from "./workspace-manager";
import { windowResizeEdges, type useWindowFrame } from "./use-window-frame";

type ApplicationFrameProps = HTMLAttributes<HTMLElement> & {
  as?: "section" | "main";
  windowId: WorkspaceWindowId;
  frameRef?: RefObject<HTMLElement | null>;
  initialVisible?: boolean;
  documentId?: string;
  chrome?: ReactNode;
  resizeHandleProps?: ReturnType<typeof useWindowFrame>["resizeHandleProps"];
  "data-window-state"?: WorkspaceWindowState;
};

const FrontWindowContext = createContext<boolean | null>(null);

/** Shares whether a window is the one in front with the headings inside it. */
export const FrontWindowProvider = FrontWindowContext.Provider;

/**
 * A window's main heading. A view has one h1: the front window's title, or the page's own when
 * no window holds it, so a window behind another one names itself with an h2.
 */
export function WindowTitle({ ref, tabIndex = -1, ...props }: ComponentPropsWithRef<"h1">) {
  const Tag = useContext(FrontWindowContext) === false ? "h2" : "h1";
  // A new tag is a new element. A title that takes the focus as its window comes forward keeps it;
  // one going behind lets it go to the window in front.
  const hadFocus = useRef(false);
  const attach = useCallback((node: HTMLHeadingElement | null) => {
    if (node?.tagName === "H1" && hadFocus.current) node.focus({ preventScroll: true });
    hadFocus.current = false;
    const cleanup = typeof ref === "function" ? ref(node) : undefined;
    if (ref && typeof ref !== "function") ref.current = node;
    return () => {
      hadFocus.current = node !== null && document.activeElement === node;
      if (typeof cleanup === "function") cleanup();
      else if (typeof ref === "function") ref(null);
      else if (ref) ref.current = null;
    };
  }, [ref]);
  return <Tag {...props} data-window-title="" ref={attach} tabIndex={tabIndex} />;
}

const scrollOwnerSelector = ".portfolio-window-content, .embedded-case-workspace, .github-project-preview, .experience-brief-content, .product-links-app-content, .evidence-route-content";

/**
 * The element that actually scrolls a document. Desktop frames scroll an inner surface
 * beneath the chrome; compact modes scroll the frame itself. Hosts and documents share
 * this lookup so chapter offsets, restoration, and recording all target one scroller.
 */
export function findScrollOwner(frame: HTMLElement | null) {
  if (!frame) return null;
  const candidates = Array.from(frame.querySelectorAll<HTMLElement>(scrollOwnerSelector));
  return candidates.find((node) => /auto|scroll|overlay/.test(window.getComputedStyle(node).overflowY)) ?? frame;
}

const anchorSelector = "h1, h2, h3, h4, p, li, figure, pre, blockquote, dt, dd";

function pinned(node: HTMLElement, owner: HTMLElement) {
  for (let at: HTMLElement | null = node; at && at !== owner; at = at.parentElement) {
    if (/sticky|fixed/.test(window.getComputedStyle(at).position)) return true;
  }
  return false;
}

/** The first block of text crossing the owner's top edge, and how far from that edge its top sits. */
function readingAnchor(owner: HTMLElement) {
  const edge = owner.getBoundingClientRect().top;
  const nodes = owner.querySelectorAll<HTMLElement>(anchorSelector);
  let low = 0;
  let high = nodes.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (nodes[middle].getBoundingClientRect().bottom <= edge) low = middle + 1;
    else high = middle;
  }
  for (let index = low; index < nodes.length; index += 1) {
    const rect = nodes[index].getBoundingClientRect();
    if (rect.height === 0 || pinned(nodes[index], owner)) continue;
    return { node: nodes[index], offset: rect.top - edge };
  }
  return null;
}

/**
 * One lifecycle/accessibility boundary; documents never choose their device shell.
 *
 * Scroll policy: the frame is the only scroll owner. It records the owner's position
 * into the provider's document record and restores `saved ?? 0` whenever the document,
 * the device mode, or the frame itself changes. Hosts express intent by writing the
 * record (0 for a fresh open, the current position when leaving) instead of scrolling
 * the surface imperatively, and in-document alignment (chapter hashes) runs afterwards.
 */
export function ApplicationFrame({ as: Element = "section", children, chrome, documentId = "root", frameRef, initialVisible = false, resizeHandleProps, windowId, ...props }: ApplicationFrameProps) {
  const workspace = useOptionalWorkspaceManager();
  const nodeRef = useRef<HTMLElement | null>(null);
  const ownedRef = frameRef ?? nodeRef;
  const readDocumentState = workspace?.readDocumentState;
  const writeDocumentState = workspace?.writeDocumentState;
  const mode = workspace?.mode;
  const modeReady = workspace?.modeReady;
  useEffect(() => {
    const frame = ownedRef.current;
    if (!frame || !readDocumentState || !writeDocumentState) return;
    const app = appForWindow(windowId);
    const owner = findScrollOwner(frame) ?? frame;
    const saved = readDocumentState(app, documentId)?.scroll;
    // Restore synchronously so later in-document alignment (chapter hashes, pending
    // section scrolls) scheduled by children on the next frame still wins.
    owner.scrollTo({ top: saved ?? 0, behavior: "auto" });

    // Resizing a window reflows the text above the reading position; like a Mac window, keep
    // what was at the top edge there. Browser scroll anchoring does not fire for an ancestor's resize.
    let anchor: ReturnType<typeof readingAnchor> = null;
    let width = owner.clientWidth;
    let measureFrame = 0;
    const measure = () => {
      measureFrame = 0;
      // A width the observer hasn't seen yet means the text already reflowed; measuring now would lose the place.
      if (owner.clientWidth !== width) return;
      anchor = owner.scrollTop > 0 ? readingAnchor(owner) : null;
    };
    const remeasure = () => { if (!measureFrame) measureFrame = window.requestAnimationFrame(measure); };
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => {
      if (owner.clientWidth === width) return;
      width = owner.clientWidth;
      if (anchor?.node.isConnected) {
        const drift = anchor.node.getBoundingClientRect().top - owner.getBoundingClientRect().top - anchor.offset;
        if (Math.abs(drift) >= 1) owner.scrollTop += drift;
      }
      remeasure();
    }) : null;
    observer?.observe(owner);
    remeasure();

    const remember = () => {
      writeDocumentState(app, documentId, { scroll: owner.scrollTop });
      remeasure();
    };
    owner.addEventListener("scroll", remember, { passive: true });
    return () => {
      owner.removeEventListener("scroll", remember);
      observer?.disconnect();
      if (measureFrame) window.cancelAnimationFrame(measureFrame);
    };
  // modeReady re-runs the lookup once the provider has published the device mode to the document.
  }, [documentId, mode, modeReady, ownedRef, readDocumentState, windowId, writeDocumentState]);
  const state = props["data-window-state"] ?? (initialVisible && !workspace?.modeReady ? "active" : workspace?.stateFor(windowId) ?? "active");
  // A blurred desktop window is still on screen, like a Mac window behind the front one: it takes the click that brings it forward.
  const hidden = state === "background" || state === "minimized" || state === "closed";
  // Opening a window puts keyboard focus on its document's title, as a case does, so Tab goes on
  // into the content rather than back through the taskbar. Bringing a window forward moves nothing.
  const [seenState, setSeenState] = useState(state);
  const [focusPending, setFocusPending] = useState(state === "active");
  if (state !== seenState) {
    setSeenState(state);
    setFocusPending(state === "active" && seenState === "closed");
  }
  useEffect(() => {
    if (!focusPending) return;
    const timer = window.setTimeout(() => {
      setFocusPending(false);
      const frame = ownedRef.current;
      const title = frame?.querySelector<HTMLElement>("[data-window-title]");
      if (!frame || !title || frame.dataset.windowState !== "active") return;
      const current = document.activeElement;
      if (current && current !== frame && frame.contains(current)) return;
      title.focus({ preventScroll: true });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [focusPending, ownedRef]);
  // A desktop window minimizes into its own dock icon and restores out of it. The vector is
  // measured from the untransformed layout box, so a transition already in flight is irrelevant.
  useLayoutEffect(() => {
    const frame = ownedRef.current;
    if (!frame || mode !== "computer" || state !== "minimized") return;
    const icon = document.querySelector<HTMLElement>(`.desktop-taskbar .taskbar-app[data-app="${appForWindow(windowId)}"]`);
    if (!icon) return;
    const target = icon.getBoundingClientRect();
    const dx = target.left + target.width / 2 - (frame.offsetLeft + frame.offsetWidth / 2);
    const dy = target.top + target.height / 2 - (frame.offsetTop + frame.offsetHeight / 2);
    frame.style.setProperty("--minimize-dx", `${Math.round(dx)}px`);
    frame.style.setProperty("--minimize-dy", `${Math.round(dy)}px`);
  }, [mode, ownedRef, state, windowId]);
  return <Element {...props} ref={ownedRef} data-window-state={state} aria-hidden={hidden || undefined} inert={hidden} tabIndex={props.tabIndex ?? -1}>
    {chrome}
    {resizeHandleProps && (!workspace || workspace.mode === "computer") ? windowResizeEdges.map((edge) => <span key={edge} {...resizeHandleProps(edge)} />) : null}
    <FrontWindowProvider value={state === "active"}>{children}</FrontWindowProvider>
  </Element>;
}
