"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { capabilitiesForWindow } from "../lib/device-capabilities";
import { springEasing, windowSpring } from "../lib/motion";
import { useSound } from "./sound-provider";
import { useOptionalWorkspaceManager, type PortfolioAppId } from "./workspace-manager";

type WindowFrameOptions = {
  defaultHeight: number;
  defaultWidth: number;
  minHeight?: number;
  minWidth?: number;
  appId?: PortfolioAppId;
  enabled?: boolean;
};

export type ResizeEdge = "top" | "right" | "bottom" | "left" | "top-left" | "top-right" | "bottom-left" | "bottom-right";
export type SnapEdge = "left" | "right" | "top" | "bottom" | null;
export type FrameRect = { height: number; width: number; x: number; y: number };

/** Opening positions relative to the centre of the workspace, in pixels. */
const cascadeOffsets: Record<PortfolioAppId, [number, number]> = {
  work: [-40, -8],
  experience: [32, 16],
  products: [88, 36],
  contact: [150, 48],
};

const edgeGap = 12;
type Opening = Pick<WindowFrameOptions, "appId" | "defaultHeight" | "defaultWidth">;

/** Where a window opens: centred between the bars, moved by its app's step in a light cascade, so two windows never land exactly on top of each other. */
export function openingRect({ appId, defaultHeight, defaultWidth }: Opening, viewportWidth: number, bounds: { bottom: number; top: number }): FrameRect {
  const [offsetX, offsetY] = appId ? cascadeOffsets[appId] : [0, 0];
  const width = Math.min(defaultWidth, viewportWidth - (viewportWidth > 760 ? 96 : 24));
  const height = Math.min(defaultHeight, bounds.bottom - bounds.top - 24);
  const centredX = Math.round((viewportWidth - width) / 2) + offsetX;
  const centredY = Math.round(bounds.top + (bounds.bottom - bounds.top - height) / 2) + offsetY;
  return {
    height,
    width,
    x: Math.min(Math.max(edgeGap, centredX), Math.max(edgeGap, viewportWidth - width - edgeGap)),
    y: Math.min(Math.max(bounds.top, centredY), Math.max(bounds.top, bounds.bottom - height - edgeGap)),
  };
}

/** `openingRect` on a desktop, as CSS: the server can't measure the screen, so the browser works it out for the first paint. */
export function openingStyle({ appId, defaultHeight, defaultWidth }: Opening) {
  const [offsetX, offsetY] = appId ? cascadeOffsets[appId] : [0, 0];
  const top = "max(46px, var(--os-topbar) + 10px)";
  const bottom = "(100vh - var(--os-taskbar) - 10px)";
  return {
    "--window-height": `min(${defaultHeight}px, ${bottom} - ${top} - 24px)`,
    "--window-width": `min(${defaultWidth}px, 100vw - 96px)`,
    "--window-x": `clamp(${edgeGap}px, (100vw - var(--window-width)) / 2 + ${offsetX}px, 100vw - var(--window-width) - ${edgeGap}px)`,
    "--window-y": `clamp(${top}, (${top} + ${bottom} - var(--window-height)) / 2 + ${offsetY}px, ${bottom} - var(--window-height) - ${edgeGap}px)`,
  };
}

export const windowResizeEdges: ResizeEdge[] = ["top", "right", "bottom", "left", "top-left", "top-right", "bottom-left", "bottom-right"];

function usesCompactWindowModel() {
  if (typeof window === "undefined") return false;
  const declaredMode = document.documentElement.dataset.systemMode;
  if (declaredMode) return declaredMode !== "computer";
  return capabilitiesForWindow().compactWindows;
}

export function resizeFrame(rect: FrameRect, edge: ResizeEdge, dx: number, dy: number): FrameRect {
  const next = { ...rect };
  if (edge.includes("right")) next.width = rect.width + dx;
  if (edge.includes("bottom")) next.height = rect.height + dy;
  if (edge.includes("left")) {
    next.width = rect.width - dx;
    next.x = rect.x + dx;
  }
  if (edge.includes("top")) {
    next.height = rect.height - dy;
    next.y = rect.y + dy;
  }
  return next;
}

/** What the visitor has done to a window by hand: moved it, resized it. */
export type Placement = { moved: boolean; sized: boolean };

/**
 * A window back on the desktop keeps a size the visitor chose; otherwise it takes the default size,
 * at the place they moved it to if they did.
 */
export function desktopReturnRect(kept: FrameRect | null, fresh: FrameRect, placed: Placement): FrameRect {
  if (!kept || (!placed.moved && !placed.sized)) return fresh;
  if (!placed.sized) return { ...kept, height: fresh.height, width: fresh.width };
  return kept;
}

export function useWindowFrame({
  defaultHeight,
  defaultWidth,
  minHeight = 520,
  minWidth = 720,
  appId,
  enabled = true,
}: WindowFrameOptions) {
  const workspace = useOptionalWorkspaceManager();
  const writeDocumentState = workspace?.writeDocumentState;
  const serverSafeRect = { height: defaultHeight, width: defaultWidth, x: 32, y: 86 };

  function defaultRect(): FrameRect {
    if (typeof window === "undefined") {
      return serverSafeRect;
    }

    return openingRect({ appId, defaultHeight, defaultWidth }, window.innerWidth, workspaceBounds());
  }

  const initialRect = serverSafeRect;
  const frameRef = useRef<HTMLElement>(null);
  const restoreRectRef = useRef<FrameRect | null>(null);
  const restoreSnapRef = useRef<SnapEdge>(null);
  const committedSnapRef = useRef<SnapEdge>(null);
  const desktopRectRef = useRef<FrameRect | null>(null);
  const placedRef = useRef<Placement>({ moved: false, sized: false });
  const keyboardPlaced = useRef<Placement | null>(null);
  const notePlaced = (change: Partial<Placement>) => {
    const next = { ...placedRef.current, ...change };
    if (next.moved === placedRef.current.moved && next.sized === placedRef.current.sized) return;
    placedRef.current = next;
    if (appId) writeDocumentState?.(appId, "frame", { data: next });
  };
  const compactModeRef = useRef(usesCompactWindowModel());
  const modeRef = useRef(workspace?.mode);
  const manipulationFrameRef = useRef<number | null>(null);
  const pendingManipulationRef = useRef<{ rect: FrameRect; snapCandidate: SnapEdge } | null>(null);
  const sessionRef = useRef<{
    edge?: ResizeEdge;
    kind: "idle" | "drag" | "resize";
    minimumHeight?: number;
    minimumWidth?: number;
    moved?: boolean;
    pointerId: number;
    rect: FrameRect;
    startX: number;
    startY: number;
  }>({ kind: "idle", pointerId: -1, rect: initialRect, startX: 0, startY: 0 });
  const [rect, setRect] = useState<FrameRect>(initialRect);
  const [placed, setPlaced] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [snap, setSnap] = useState<SnapEdge>(null);
  const [snapCandidate, setSnapCandidate] = useState<SnapEdge>(null);
  const { play } = useSound();
  const seated = useRef({ maximized: false, snap: null as SnapEdge });

  // A window seating into an edge, maximizing, or restoring makes the firmer plastic sound. Pulling
  // a snapped window loose with a drag is silent; the drop that snaps it again is not.
  useEffect(() => {
    const before = seated.current;
    seated.current = { maximized, snap };
    if ((snap !== null && snap !== before.snap) || (maximized !== before.maximized && !dragging)) play("sys.snap");
  // `dragging` is read, not watched: only a change of seat makes a sound.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maximized, play, snap]);
  const snapRef = useRef<SnapEdge>(null);
  const keyboardRect = useRef<FrameRect | null>(null);

  // A seat change (snap, maximize, restore, Reset position) springs the window from where it was to
  // where it goes, like a physical thing settling into place. Dragging and resizing stay 1:1.
  const seatFrom = useRef<FrameRect | null>(null);
  const noteSeat = () => {
    const node = frameRef.current?.getBoundingClientRect();
    if (node?.width) seatFrom.current = { x: node.left, y: node.top, width: node.width, height: node.height };
  };
  useLayoutEffect(() => {
    const from = seatFrom.current;
    seatFrom.current = null;
    const element = frameRef.current;
    if (!from || !element || typeof element.animate !== "function") return;
    if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { duration, easing } = springEasing(windowSpring);
    const frame = (box: FrameRect) => ({ "--window-x": `${box.x}px`, "--window-y": `${box.y}px`, "--window-width": `${box.width}px`, "--window-height": `${box.height}px` });
    element.animate([frame(from), frame(rect)], { duration, easing });
  }, [rect]);

  useEffect(() => {
    compactModeRef.current = usesCompactWindowModel();
    const record = appId ? workspace?.readDocumentState(appId, "frame") : undefined;
    const saved = record?.geometry;
    if (record?.data) placedRef.current = { moved: record.data.moved === true, sized: record.data.sized === true };
    // Hydration restores the client-only session geometry after the deterministic server frame.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved) setRect(clamp(saved));
    else resetFrame();
    setPlaced(true);
  // The first client pass must match the server. The viewport-aware rect is applied only after hydration.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The mode is published by the time this runs, so the desktop's own bars are the ones measured.
  // It stays above the effect that records the desktop rect, which would replace the one kept here.
  useEffect(() => {
    const before = modeRef.current;
    modeRef.current = workspace?.mode;
    if (workspace?.mode !== "computer" || before === "computer") return;
    setRect(returnToDesktop());
  // Only a change of mode brings a window back; its seat is read as it is then.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace?.mode]);

  useEffect(() => {
    if (usesCompactWindowModel() || maximized || snap) return;
    desktopRectRef.current = rect;
    if (appId && enabled) writeDocumentState?.(appId, "frame", { geometry: rect });
  }, [appId, enabled, maximized, rect, snap, writeDocumentState]);

  useEffect(() => () => {
    if (manipulationFrameRef.current) window.cancelAnimationFrame(manipulationFrameRef.current);
  }, []);

  useEffect(() => {
    const keepInWorkspace = () => {
      // Read capabilities directly: this listener may run before the provider publishes the new mode.
      const compact = capabilitiesForWindow().compactWindows;
      const returningToDesktop = compactModeRef.current && !compact;
      compactModeRef.current = compact;
      if (returningToDesktop) {
        // The bars on screen are still the tablet's or phone's; the mode effect places the window.
        if (!workspace) setRect(returnToDesktop());
        return;
      }
      setRect((current) => {
        if (maximized) return clamp(maximizedRect(), { respectMinimums: false });
        if (snap) return clamp(snapRect(snap), { respectMinimums: false });
        return clamp(current);
      });
    };
    window.addEventListener("resize", keepInWorkspace);
    return () => window.removeEventListener("resize", keepInWorkspace);
  // Recalculate committed snaps and clamp floating windows when the viewport changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maximized, snap]);

  useEffect(() => {
    if (!enabled || workspace?.mode && workspace.mode !== "computer" || (!dragging && !resizing)) return;
    const finishOutsideHandle = (event: globalThis.PointerEvent) => finish(event.pointerId);
    const moveOutsideHandle = (event: globalThis.PointerEvent) => move(event as unknown as PointerEvent<HTMLElement>);
    window.addEventListener("pointermove", moveOutsideHandle, true);
    window.addEventListener("pointerup", finishOutsideHandle, true);
    window.addEventListener("pointercancel", finishOutsideHandle, true);
    return () => {
      window.removeEventListener("pointermove", moveOutsideHandle, true);
      window.removeEventListener("pointerup", finishOutsideHandle, true);
      window.removeEventListener("pointercancel", finishOutsideHandle, true);
    };
  // Pointer capture should finish on the handle; this global guard prevents a lost release from leaving the frame locked.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging, enabled, resizing, workspace?.mode]);

  function workspaceBounds() {
    const headerBottom = document.querySelector<HTMLElement>(".system-status-bar")?.getBoundingClientRect().bottom ?? 38;
    const taskbarTop = document.querySelector<HTMLElement>(".desktop-taskbar")?.getBoundingClientRect().top;
    return {
      top: Math.max(46, Math.round(headerBottom + 10)),
      bottom: taskbarTop && taskbarTop > headerBottom ? Math.round(taskbarTop - 10) : window.innerHeight - 12,
    };
  }

  function returnToDesktop() {
    if (maximized) return clamp(maximizedRect(), { respectMinimums: false });
    if (snap) return clamp(snapRect(snap), { respectMinimums: false });
    return clamp(desktopReturnRect(desktopRectRef.current, defaultRect(), placedRef.current));
  }

  function resetFrame() {
    const nextRect = defaultRect();
    if (manipulationFrameRef.current) window.cancelAnimationFrame(manipulationFrameRef.current);
    manipulationFrameRef.current = null;
    pendingManipulationRef.current = null;
    setRect(nextRect);
    setDragging(false);
    setMaximized(false);
    setResizing(false);
    setSnap(null);
    setSnapCandidate(null);
    snapRef.current = null;
    restoreRectRef.current = null;
    restoreSnapRef.current = null;
    committedSnapRef.current = null;
    sessionRef.current = { kind: "idle", pointerId: -1, rect: nextRect, startX: 0, startY: 0 };
  }

  function snapTo(edge: Exclude<SnapEdge, null>) {
    noteSeat();
    if (!snap) {
      const nodeRect = frameRef.current?.getBoundingClientRect();
      restoreRectRef.current = clamp({
        height: nodeRect?.height ?? rect.height,
        width: nodeRect?.width ?? rect.width,
        x: nodeRect?.left ?? rect.x,
        y: nodeRect?.top ?? rect.y,
      });
    }
    setRect(clamp(snapRect(edge), { respectMinimums: false }));
    setDragging(false);
    setMaximized(false);
    setResizing(false);
    setSnap(edge);
    setSnapCandidate(null);
    snapRef.current = edge;
    committedSnapRef.current = edge;
    restoreSnapRef.current = null;
  }

  function maximizedRect(): FrameRect {
    const gap = 12;
    const bounds = workspaceBounds();
    return {
      height: bounds.bottom - bounds.top,
      width: window.innerWidth - gap * 2,
      x: gap,
      y: bounds.top,
    };
  }

  function toggleMaximizeFromTitlebar(event: MouseEvent<HTMLElement>) {
    if ((event.target as HTMLElement).closest("button, a")) return;
    toggleMaximize();
  }

  function toggleMaximize() {
    if (usesCompactWindowModel()) return;
    noteSeat();
    if (maximized) {
      const restoredSnap = restoreSnapRef.current;
      setRect(restoredSnap
        ? clamp(snapRect(restoredSnap), { respectMinimums: false })
        : clamp(restoreRectRef.current ?? defaultRect()));
      setMaximized(false);
      setSnap(restoredSnap);
      snapRef.current = restoredSnap;
      committedSnapRef.current = restoredSnap;
      restoreRectRef.current = null;
      restoreSnapRef.current = null;
      return;
    }
    const nodeRect = frameRef.current?.getBoundingClientRect();
    const snapToRestore = snap ?? committedSnapRef.current;
    restoreRectRef.current = clamp({
      height: nodeRect?.height ?? rect.height,
      width: nodeRect?.width ?? rect.width,
      x: nodeRect?.left ?? rect.x,
      y: nodeRect?.top ?? rect.y,
    }, { respectMinimums: !snapToRestore });
    restoreSnapRef.current = snapToRestore;
    setRect(clamp(maximizedRect(), { respectMinimums: false }));
    setMaximized(true);
    setSnap(null);
    setSnapCandidate(null);
    snapRef.current = null;
  }

  function clamp(next: FrameRect, options: { minimumHeight?: number; minimumWidth?: number; respectMinimums?: boolean } = {}): FrameRect {
    if (typeof window === "undefined") return next;
    const respectMinimums = options.respectMinimums ?? true;
    const bounds = workspaceBounds();
    const maxWidth = Math.max(280, window.innerWidth - 24);
    const maxHeight = Math.max(260, bounds.bottom - bounds.top);
    const compactMinWidth = Math.min(minWidth, Math.max(280, Math.floor((window.innerWidth - 36) / 2)));
    const compactMinHeight = Math.min(minHeight, Math.max(260, Math.floor((window.innerHeight - 90) / 2)));
    const requestedMinWidth = options.minimumWidth ?? (respectMinimums ? minWidth : compactMinWidth);
    const requestedMinHeight = options.minimumHeight ?? (respectMinimums ? minHeight : compactMinHeight);
    const effectiveMinWidth = Math.min(requestedMinWidth, maxWidth);
    const effectiveMinHeight = Math.min(requestedMinHeight, maxHeight);
    const width = Math.min(Math.max(effectiveMinWidth, next.width), maxWidth);
    const height = Math.min(Math.max(effectiveMinHeight, next.height), maxHeight);
    return {
      height,
      width,
      x: Math.min(Math.max(12, next.x), Math.max(12, window.innerWidth - width - 12)),
      y: Math.min(Math.max(bounds.top, next.y), Math.max(bounds.top, bounds.bottom - height)),
    };
  }

  function snapFor(event: PointerEvent<HTMLElement>): SnapEdge {
    const threshold = 34;
    const portraitTablet = usesCompactWindowModel() && window.innerHeight > window.innerWidth;
    if (portraitTablet) {
      if (event.clientY <= 72 + threshold) return "top";
      if (event.clientY >= window.innerHeight - threshold) return "bottom";
      return null;
    }
    // Desktop convention: the pointer reaches a screen edge. Left and right tile halves; the
    // top bar fills the workspace. There is no bottom target; the dock lives there.
    const edgeThreshold = 16;
    if (event.clientX <= edgeThreshold) return "left";
    if (event.clientX >= window.innerWidth - edgeThreshold) return "right";
    if (event.clientY <= workspaceBounds().top + 2) return "top";
    return null;
  }

  function snapRect(edge: Exclude<SnapEdge, null>): FrameRect {
    const gap = 12;
    const bounds = workspaceBounds();
    const top = bounds.top;
    const availableWidth = window.innerWidth - gap * 3;
    const availableHeight = bounds.bottom - top;
    if (edge === "left") return { x: gap, y: top, width: Math.round(availableWidth / 2), height: availableHeight };
    if (edge === "right") return { x: gap * 2 + Math.round(availableWidth / 2), y: top, width: Math.floor(availableWidth / 2), height: availableHeight };
    if (edge === "top") return { x: gap, y: top, width: window.innerWidth - gap * 2, height: availableHeight };
    return { x: gap, y: top + gap + Math.round(availableHeight / 2), width: window.innerWidth - gap * 2, height: Math.floor(availableHeight / 2) };
  }

  function startDrag(event: PointerEvent<HTMLElement>) {
    const target = event.target as HTMLElement;
    if (target.closest("button, a, summary, input, select, textarea")) return;
    if (usesCompactWindowModel()) return;
    const nodeRect = frameRef.current?.getBoundingClientRect();
    const currentFrame = clamp({
      height: nodeRect?.height ?? rect.height,
      width: nodeRect?.width ?? rect.width,
      x: nodeRect?.left ?? rect.x,
      y: nodeRect?.top ?? rect.y,
    }, { respectMinimums: !snap });
    const wasRestorable = maximized || Boolean(snap);
    const floatingFrame = wasRestorable ? clamp(restoreRectRef.current ?? desktopRectRef.current ?? defaultRect()) : currentFrame;
    const pointerRatio = nodeRect?.width ? (event.clientX - nodeRect.left) / nodeRect.width : .5;
    const base = wasRestorable
      ? clamp({
          ...floatingFrame,
          x: event.clientX - floatingFrame.width * Math.min(.86, Math.max(.14, pointerRatio)),
          y: event.clientY - Math.min(30, event.clientY - workspaceBounds().top),
        })
      : currentFrame;
    if (wasRestorable) restoreRectRef.current = null;
    sessionRef.current = {
      kind: "drag",
      minimumHeight: Math.min(minHeight, base.height),
      minimumWidth: Math.min(minWidth, base.width),
      moved: false,
      pointerId: event.pointerId,
      rect: base,
      startX: event.clientX,
      startY: event.clientY,
    };
    setRect(base);
    setDragging(true);
    setMaximized(false);
    setSnap(null);
    setSnapCandidate(null);
    snapRef.current = null;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function startResize(edge: ResizeEdge) {
    return (event: PointerEvent<HTMLElement>) => {
      if (usesCompactWindowModel()) return;
      event.preventDefault();
      event.stopPropagation();
      const nodeRect = frameRef.current?.getBoundingClientRect();
      const wasSnapped = Boolean(snap);
      const base = clamp({
        height: nodeRect?.height ?? rect.height,
        width: nodeRect?.width ?? rect.width,
        x: nodeRect?.left ?? rect.x,
        y: nodeRect?.top ?? rect.y,
      }, { respectMinimums: !wasSnapped });
      sessionRef.current = {
        edge,
        kind: "resize",
        minimumHeight: Math.min(minHeight, base.height),
        minimumWidth: Math.min(minWidth, base.width),
        pointerId: event.pointerId,
        rect: base,
        startX: event.clientX,
        startY: event.clientY,
      };
      setRect(base);
      setMaximized(false);
      setResizing(true);
      setSnap(null);
      setSnapCandidate(null);
      snapRef.current = null;
      committedSnapRef.current = null;
      restoreRectRef.current = null;
      event.currentTarget.setPointerCapture(event.pointerId);
    };
  }

  function scheduleManipulation(nextRect: FrameRect, nextSnapCandidate: SnapEdge = null) {
    pendingManipulationRef.current = { rect: nextRect, snapCandidate: nextSnapCandidate };
    if (manipulationFrameRef.current) return;
    manipulationFrameRef.current = window.requestAnimationFrame(() => {
      const pending = pendingManipulationRef.current;
      manipulationFrameRef.current = null;
      pendingManipulationRef.current = null;
      if (!pending) return;
      setRect(pending.rect);
      setSnapCandidate(pending.snapCandidate);
    });
  }

  function move(event: PointerEvent<HTMLElement>) {
    const session = sessionRef.current;
    if (event.pointerId !== session.pointerId || session.kind === "idle") return;
    const dx = event.clientX - session.startX;
    const dy = event.clientY - session.startY;

    if (session.kind === "drag") {
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
        sessionRef.current.moved = true;
        committedSnapRef.current = null;
      }
      const nextRect = clamp(
        { ...session.rect, x: session.rect.x + dx, y: session.rect.y + dy },
        { minimumHeight: session.minimumHeight, minimumWidth: session.minimumWidth },
      );
      const nextSnap = snapFor(event);
      snapRef.current = nextSnap;
      scheduleManipulation(nextRect, nextSnap);
      return;
    }

    const edge = session.edge ?? "bottom-right";
    const next = resizeFrame(session.rect, edge, dx, dy);
    const resizeOptions = {
      minimumHeight: session.minimumHeight,
      minimumWidth: session.minimumWidth,
    };
    let bounded = clamp(next, resizeOptions);
    if (edge.includes("left")) {
      bounded = clamp({ ...bounded, x: session.rect.x + session.rect.width - bounded.width }, resizeOptions);
    }
    if (edge.includes("top")) {
      bounded = clamp({ ...bounded, y: session.rect.y + session.rect.height - bounded.height }, resizeOptions);
    }
    sessionRef.current.moved = bounded.width !== session.rect.width || bounded.height !== session.rect.height;
    scheduleManipulation(bounded);
  }

  function finish(pointerId: number, captureTarget?: HTMLElement) {
    if (pointerId !== sessionRef.current.pointerId) return;
    const completedKind = sessionRef.current.kind;
    const completedSnap = snapRef.current;
    const completedMove = sessionRef.current.moved;
    const pendingRect = pendingManipulationRef.current?.rect;
    if (manipulationFrameRef.current) window.cancelAnimationFrame(manipulationFrameRef.current);
    manipulationFrameRef.current = null;
    pendingManipulationRef.current = null;
    if (completedKind === "resize" && completedMove) notePlaced({ sized: true });
    if (completedKind === "drag" && completedMove && !completedSnap) notePlaced({ moved: true });
    if (completedKind === "drag" && completedSnap) {
      restoreRectRef.current = sessionRef.current.rect;
      // Dropped on an edge, it springs from where it was let go into the zone, as on a Mac.
      noteSeat();
      setRect(clamp(snapRect(completedSnap), { respectMinimums: false }));
    } else if (pendingRect) {
      setRect(pendingRect);
    }
    sessionRef.current = { kind: "idle", pointerId: -1, rect, startX: 0, startY: 0 };
    setDragging(false);
    setResizing(false);
    setSnap(completedKind === "drag" ? completedSnap : null);
    if (completedKind === "drag") {
      committedSnapRef.current = completedSnap ?? (completedMove ? null : committedSnapRef.current);
    }
    setSnapCandidate(null);
    snapRef.current = null;
    if (captureTarget?.hasPointerCapture(pointerId)) {
      captureTarget.releasePointerCapture(pointerId);
    }
  }

  function end(event: PointerEvent<HTMLElement>) {
    finish(event.pointerId, event.currentTarget);
  }

  const windowManagement = {
    begin: () => { keyboardRect.current = rect; keyboardPlaced.current = placedRef.current; },
    cancel: () => {
      if (keyboardRect.current) setRect(keyboardRect.current);
      if (keyboardPlaced.current) notePlaced(keyboardPlaced.current);
      keyboardRect.current = null;
      keyboardPlaced.current = null;
    },
    commit: () => { keyboardRect.current = null; keyboardPlaced.current = null; },
    move: (dx: number, dy: number) => { notePlaced({ moved: true }); setMaximized(false); setSnap(null); setRect((current) => clamp({ ...current, x: current.x + dx, y: current.y + dy })); },
    resize: (dx: number, dy: number) => { notePlaced({ sized: true }); setMaximized(false); setSnap(null); setRect((current) => clamp({ ...current, width: current.width + dx, height: current.height + dy })); },
    reset: () => { noteSeat(); notePlaced({ moved: false, sized: false }); resetFrame(); },
    snap: snapTo,
  };

  return {
    frameRef,
    dragging,
    maximized,
    resetFrame,
    resizing,
    resizeHandleProps: (edge: ResizeEdge) => ({
      "aria-hidden": true,
      className: `window-resize-handle resize-${edge}`,
      onPointerCancel: end,
      onPointerDown: startResize(edge),
      onLostPointerCapture: end,
      onPointerMove: move,
      onPointerUp: end,
    }),
    snap,
    snapCandidate,
    snapTo,
    style: {
      "--window-min-height": `${minHeight}px`,
      "--window-min-width": `${minWidth}px`,
      ...(placed ? {
        "--window-height": `${rect.height}px`,
        "--window-width": `${rect.width}px`,
        "--window-x": `${rect.x}px`,
        "--window-y": `${rect.y}px`,
      } : openingStyle({ appId, defaultHeight, defaultWidth })),
    } as CSSProperties,
    titlebarProps: {
      windowManagement,
      onDoubleClick: toggleMaximizeFromTitlebar,
      onLostPointerCapture: end,
      onPointerCancel: end,
      onPointerDown: startDrag,
      onPointerMove: move,
      onPointerUp: end,
    },
    toggleMaximize,
  };
}
