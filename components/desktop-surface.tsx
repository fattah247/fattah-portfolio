"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { AppIcon, OwnerMark } from "./app-icons";
import { CaseCover } from "./case-cover";
import { DownloadIcon } from "./icons";
import { useSound } from "./sound-provider";
import { Wallpaper } from "./wallpaper";
import { scenarios, type ScenarioSlug } from "../lib/scenarios";
import { portfolioIdentity } from "../lib/portfolio-identity";
import { useWorkspaceManager, type WorkspaceWindowId } from "./workspace-manager";

type WorkspaceWindow = Extract<WorkspaceWindowId, "work" | "experience" | "products">;

const desktopItems = [
  { className: "surface-work", href: "/#selected-work", label: "Projects", app: "work", type: "folder" },
  { className: "surface-experience", href: "/brief", label: "Experience", app: "experience", type: "folder" },
  { className: "surface-contact", href: "#contact", label: "Contact", app: "contact", type: "folder" },
  { className: "surface-products", href: "/products", label: "Product Links", app: "products", type: "folder" },
  ...scenarios.map((scenario) => ({
    className: `surface-shot-${scenario.slug}`,
    href: `/case/${scenario.slug}`,
    label: scenario.category,
    slug: scenario.slug,
    type: "image" as const,
  })),
] as const;

type DesktopOffset = { x: number; y: number; z: number };
type DesktopOffsets = Record<string, DesktopOffset>;

const desktopOffsetsSessionKey = "fattah.desktop.shortcuts.v1";
const desktopGrabHintDelay = 1_200;

function readDesktopOffsets(): DesktopOffsets {
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(desktopOffsetsSessionKey) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(Object.entries(parsed).flatMap(([key, value]) => {
      if (!value || typeof value !== "object") return [];
      const offset = value as Partial<DesktopOffset>;
      return Number.isFinite(offset.x) && Number.isFinite(offset.y)
        ? [[key, { x: Number(offset.x), y: Number(offset.y), z: Number.isFinite(offset.z) ? Number(offset.z) : 0 }]]
        : [];
    }));
  } catch {
    return {};
  }
}

function storeDesktopOffsets(offsets: DesktopOffsets) {
  try {
    window.sessionStorage.setItem(desktopOffsetsSessionKey, JSON.stringify(offsets));
  } catch {
    // Session storage is an enhancement; shortcut dragging still works without it.
  }
}

type DesktopRect = { bottom: number; left: number; right: number; top: number };

function rectsOverlap(a: DesktopRect, b: DesktopRect) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function resolveDesktopOffset(
  board: HTMLElement,
  key: string,
  baseLeft: number,
  baseTop: number,
  width: number,
  height: number,
  boardWidth: number,
  boardHeight: number,
  desired: DesktopOffset,
  placed: Record<string, DesktopRect> = {},
): DesktopOffset {
  if (width <= 0 || height <= 0 || boardWidth <= 0 || boardHeight <= 0) return desired;
  const boardRect = board.getBoundingClientRect();
  const clampLeft = (left: number) => Math.min(Math.max(0, left), Math.max(0, boardWidth - width));
  const clampTop = (top: number) => Math.min(Math.max(0, top), Math.max(0, boardHeight - height));
  const desiredLeft = clampLeft(baseLeft + desired.x);
  const desiredTop = clampTop(baseTop + desired.y);

  const obstacles: DesktopRect[] = [];
  const identity = board.parentElement?.querySelector<HTMLElement>(".desktop-identity");
  if (identity) {
    const r = identity.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      obstacles.push({
        bottom: r.bottom - boardRect.top + 8,
        left: r.left - boardRect.left - 8,
        right: r.right - boardRect.left + 8,
        top: r.top - boardRect.top - 8,
      });
    }
  }
  for (const item of Array.from(board.querySelectorAll<HTMLElement>(".desktop-object"))) {
    if (item.classList.contains(key)) continue;
    // A shortcut already moved in this pass has not re-rendered; its new place is the obstacle.
    const placedKey = Object.keys(placed).find((name) => item.classList.contains(name));
    if (placedKey) {
      const p = placed[placedKey];
      obstacles.push({ bottom: p.bottom + 6, left: p.left - 6, right: p.right + 6, top: p.top - 6 });
      continue;
    }
    const r = item.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      obstacles.push({
        bottom: r.bottom - boardRect.top + 6,
        left: r.left - boardRect.left - 6,
        right: r.right - boardRect.left + 6,
        top: r.top - boardRect.top - 6,
      });
    }
  }

  const clearAt = (left: number, top: number) => {
    const box: DesktopRect = { bottom: top + height, left, right: left + width, top };
    return obstacles.every((obs) => !rectsOverlap(box, obs));
  };

  if (clearAt(desiredLeft, desiredTop)) {
    return { x: Math.round(desiredLeft - baseLeft), y: Math.round(desiredTop - baseTop), z: desired.z };
  }

  const xs = [desiredLeft, ...obstacles.flatMap((obs) => [clampLeft(obs.left - width), clampLeft(obs.right)])];
  const ys = [desiredTop, ...obstacles.flatMap((obs) => [clampTop(obs.top - height), clampTop(obs.bottom)])];
  let bestLeft = desiredLeft;
  let bestTop = desiredTop;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const cx of xs) {
    for (const cy of ys) {
      if (!clearAt(cx, cy)) continue;
      const dist = Math.hypot(cx - desiredLeft, cy - desiredTop);
      if (dist < bestDistance) {
        bestDistance = dist;
        bestLeft = cx;
        bestTop = cy;
      }
    }
  }

  return {
    x: Math.round(bestLeft - baseLeft),
    y: Math.round(bestTop - baseTop),
    z: desired.z,
  };
}

export function DesktopSurface({
  onOpenCase,
  onOpenWindow,
}: {
  onOpenCase: (slug: ScenarioSlug) => void;
  onOpenWindow: (windowName: WorkspaceWindow, target?: "selected-work") => void;
}) {
  const workspace = useWorkspaceManager();
  const boardRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    baseLeft: number;
    baseTop: number;
    height: number;
    key: string;
    latest: DesktopOffset;
    moved: boolean;
    origin: DesktopOffset;
    pointerId: number;
    startX: number;
    startY: number;
    topZ: number;
    width: number;
    boardWidth: number;
    boardHeight: number;
  } | null>(null);
  const suppressClickRef = useRef<string | null>(null);
  const grabHintTimerRef = useRef<number | null>(null);
  const [desktopOffsets, setDesktopOffsets] = useState<DesktopOffsets>({});
  const [draggingDesktopItem, setDraggingDesktopItem] = useState<string | null>(null);
  // The last drop, with a count whose parity restarts the landing knock on every drop.
  const { play } = useSound();
  const [grabReadyDesktopItem, setGrabReadyDesktopItem] = useState<string | null>(null);
  // Desktop convention: one click selects a shortcut, a double click (or Enter, or a touch tap)
  // opens it. Selection is visual only; focus follows it for keyboard users.
  const [selectedDesktopItem, setSelectedDesktopItem] = useState<string | null>(null);
  const lastPointerTypeRef = useRef<string>("mouse");

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setDesktopOffsets(readDesktopOffsets()));
    return () => {
      window.cancelAnimationFrame(frame);
      if (grabHintTimerRef.current) window.clearTimeout(grabHintTimerRef.current);
    };
  }, []);

  useEffect(() => {
    function clampShortcutsToBoard() {
      const board = boardRef.current;
      if (!board) return;
      const boardRect = board.getBoundingClientRect();

      setDesktopOffsets((current) => {
        let changed = false;
        const next = { ...current };
        const placed: Record<string, DesktopRect> = {};
        for (const [key, offset] of Object.entries(current)) {
          const shortcut = board.querySelector<HTMLElement>(`.${key}`);
          if (!shortcut) continue;
          const rect = shortcut.getBoundingClientRect();
          const clamped: DesktopOffset = {
            ...offset,
            x: offset.x + Math.max(0, boardRect.left - rect.left) - Math.max(0, rect.right - boardRect.right),
            y: offset.y + Math.max(0, boardRect.top - rect.top) - Math.max(0, rect.bottom - boardRect.bottom),
          };
          const baseLeft = rect.left - boardRect.left - offset.x;
          const baseTop = rect.top - boardRect.top - offset.y;
          const resolved = rect.width > 0 && rect.height > 0
            ? resolveDesktopOffset(
                board,
                key,
                baseLeft,
                baseTop,
                rect.width,
                rect.height,
                boardRect.width,
                boardRect.height,
                clamped,
                placed,
              )
            : clamped;
          if (rect.width > 0 && rect.height > 0) {
            const left = baseLeft + resolved.x;
            const top = baseTop + resolved.y;
            placed[key] = { bottom: top + rect.height, left, right: left + rect.width, top };
          }
          if (resolved.x !== offset.x || resolved.y !== offset.y) {
            next[key] = resolved;
            changed = true;
          }
        }
        if (changed) storeDesktopOffsets(next);
        return changed ? next : current;
      });
    }

    window.addEventListener("resize", clampShortcutsToBoard);
    const frame = window.requestAnimationFrame(clampShortcutsToBoard);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", clampShortcutsToBoard);
    };
  }, []);

  function beginDesktopDrag(event: ReactPointerEvent<HTMLAnchorElement>, key: string) {
    if (event.button !== 0 || document.documentElement.dataset.systemMode !== "computer") return;
    const board = boardRef.current;
    if (!board) return;
    const boardRect = board.getBoundingClientRect();
    const shortcutRect = event.currentTarget.getBoundingClientRect();
    const origin = desktopOffsets[key] ?? { x: 0, y: 0, z: 0 };
    if (grabHintTimerRef.current) window.clearTimeout(grabHintTimerRef.current);
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      baseLeft: shortcutRect.left - boardRect.left - origin.x,
      baseTop: shortcutRect.top - boardRect.top - origin.y,
      height: shortcutRect.height,
      key,
      latest: origin,
      moved: false,
      origin,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      topZ: Math.max(0, ...Object.values(desktopOffsets).map((offset) => offset.z)) + 1,
      width: shortcutRect.width,
      boardWidth: boardRect.width,
      boardHeight: boardRect.height,
    };
  }

  function moveDesktopShortcut(event: ReactPointerEvent<HTMLAnchorElement>) {
    const drag = dragRef.current;
    const board = boardRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !board) return;
    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(deltaX, deltaY) < 5) return;
    event.preventDefault();
    if (!drag.moved) {
      drag.moved = true;
      drag.latest = { ...drag.latest, z: drag.topZ };
    }
    const next = {
      x: Math.min(drag.boardWidth - drag.baseLeft - drag.width, Math.max(-drag.baseLeft, drag.origin.x + deltaX)),
      y: Math.min(drag.boardHeight - drag.baseTop - drag.height, Math.max(-drag.baseTop, drag.origin.y + deltaY)),
      z: drag.latest.z,
    };
    drag.latest = next;
    setDraggingDesktopItem(drag.key);
    setDesktopOffsets((current) => {
      const updated = { ...current, [drag.key]: next };
      return updated;
    });
  }

  function clearDesktopGrabHint() {
    if (grabHintTimerRef.current) window.clearTimeout(grabHintTimerRef.current);
    grabHintTimerRef.current = null;
    setGrabReadyDesktopItem(null);
  }

  function scheduleDesktopGrabHint(key: string) {
    if (document.documentElement.dataset.systemMode !== "computer" || dragRef.current) return;
    if (grabHintTimerRef.current) window.clearTimeout(grabHintTimerRef.current);
    setGrabReadyDesktopItem(null);
    grabHintTimerRef.current = window.setTimeout(() => {
      grabHintTimerRef.current = null;
      if (!dragRef.current) setGrabReadyDesktopItem(key);
    }, desktopGrabHintDelay);
  }

  function moveOrPrimeDesktopShortcut(event: ReactPointerEvent<HTMLAnchorElement>, key: string) {
    if (dragRef.current) {
      moveDesktopShortcut(event);
      return;
    }
    if (event.pointerType !== "touch") scheduleDesktopGrabHint(key);
  }

  function endDesktopDrag(event: ReactPointerEvent<HTMLAnchorElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (drag.moved) {
      suppressClickRef.current = drag.key;
      play(drag.key.startsWith("surface-shot-") ? "sys.drop-file" : "sys.drop-icon");
      const board = boardRef.current;
      const settled = board
        ? resolveDesktopOffset(
            board,
            drag.key,
            drag.baseLeft,
            drag.baseTop,
            drag.width,
            drag.height,
            drag.boardWidth,
            drag.boardHeight,
            drag.latest,
          )
        : drag.latest;
      setDesktopOffsets((current) => {
        const next = { ...current, [drag.key]: settled };
        storeDesktopOffsets(next);
        return next;
      });
      window.setTimeout(() => {
        if (suppressClickRef.current === drag.key) suppressClickRef.current = null;
      }, 0);
    }
    setDraggingDesktopItem(null);
    clearDesktopGrabHint();
    dragRef.current = null;
  }

  function draggedClick(event: MouseEvent<HTMLAnchorElement>, key: string) {
    if (suppressClickRef.current !== key) return false;
    event.preventDefault();
    suppressClickRef.current = null;
    return true;
  }

  /** A mouse single click only selects; keyboard activation (detail 0), the second click of a
   * double click, and touch taps open. Returns true when the click should open the item. */
  function shouldOpenFromClick(event: MouseEvent<HTMLAnchorElement>, key: string) {
    if (draggedClick(event, key)) return false;
    setSelectedDesktopItem(key);
    if (event.detail === 0 || event.detail >= 2 || lastPointerTypeRef.current === "touch") return true;
    event.preventDefault();
    return false;
  }

  // Behind an open window the desktop stays clickable but leaves the Tab order, so Tab moves through the window and the taskbar.
  const behindWindows = workspace.surface !== "home";
  // The page's h1 while the desktop is in front; a window's or Recents' title takes over otherwise.
  const NameHeading = behindWindows ? "h2" : "h1";

  function moveSelection(event: KeyboardEvent<HTMLDivElement>) {
    const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"];
    if (!keys.includes(event.key)) return;
    const items = Array.from(boardRef.current?.querySelectorAll<HTMLAnchorElement>(".desktop-object") ?? []);
    const index = items.findIndex((item) => item === document.activeElement);
    if (index < 0) return;
    event.preventDefault();
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
    items[(index + step + items.length) % items.length]?.focus();
  }

  return (
    <section className="desktop-surface" aria-labelledby="desktop-surface-title">
      <Wallpaper showing={workspace.modeReady && workspace.mode === "computer" && workspace.surface !== "recents"} />
      {/* Names the region without a heading, so the page's first heading is its h1. */}
      <span className="sr-only" id="desktop-surface-title">Desktop</span>
      {/* A pinned desk accessory, in the chrome language of the windows: it names whose computer
          this is and carries the two things a visitor most often wants, the CV and an address. */}
      <div className="desktop-identity" role="group" aria-label={`${portfolioIdentity.name}, ${portfolioIdentity.role}`}>
        <p className="desktop-identity-title" aria-hidden="true">About this computer</p>
        <OwnerMark className="desktop-identity-mark" />
        <div className="desktop-identity-copy">
          <NameHeading>{portfolioIdentity.name}</NameHeading>
          <p>{portfolioIdentity.role}, {portfolioIdentity.location}</p>
          <p className="desktop-identity-focus">{portfolioIdentity.focus}</p>
        </div>
        <div className="desktop-identity-actions">
          <a className="desktop-identity-primary" href={portfolioIdentity.cv} download onClick={() => play("ui.download")} tabIndex={behindWindows ? -1 : undefined}>Download CV <DownloadIcon /></a>
          <a className="desktop-identity-email" href={`mailto:${portfolioIdentity.email}`} tabIndex={behindWindows ? -1 : undefined}>{portfolioIdentity.email}</a>
        </div>
      </div>
      <div
        className="desktop-board"
        onKeyDown={moveSelection}
        onPointerDown={(event) => { if (event.target === event.currentTarget) setSelectedDesktopItem(null); }}
        role="group"
        aria-label="Portfolio desktop shortcuts"
        ref={boardRef}
      >
        {desktopItems.map((item) => (
          <Link
            className={`desktop-object ${item.type === "folder" ? "desktop-folder" : "desktop-evidence desktop-case-file"} ${item.className}`}
            data-dragging={draggingDesktopItem === item.className ? "true" : undefined}
            data-selected={selectedDesktopItem === item.className ? "true" : undefined}
            onFocus={() => setSelectedDesktopItem(item.className)}
            data-grab-ready={grabReadyDesktopItem === item.className ? "true" : undefined}
            href={item.href}
            key={item.label}
            tabIndex={behindWindows ? -1 : undefined}
            onDragStart={(event) => event.preventDefault()}
            onClick={(event) => {
              if (!shouldOpenFromClick(event, item.className)) return;
              event.preventDefault();
              if (item.type === "image") onOpenCase(item.slug);
              else if (item.app === "contact") workspace.launchApp("contact");
              else onOpenWindow(item.app, item.app === "work" ? "selected-work" : undefined);
            }}
            onPointerCancel={(event) => {
              if (dragRef.current) {
                endDesktopDrag(event);
                return;
              }

              clearDesktopGrabHint();
            }}
            onPointerDown={(event) => {
              lastPointerTypeRef.current = event.pointerType || "mouse";
              setSelectedDesktopItem(item.className);
              beginDesktopDrag(event, item.className);
            }}
            onPointerEnter={(event) => {
              if (event.pointerType !== "touch") scheduleDesktopGrabHint(item.className);
            }}
            onPointerLeave={() => {
              if (!dragRef.current) clearDesktopGrabHint();
            }}
            onPointerMove={(event) => moveOrPrimeDesktopShortcut(event, item.className)}
            onPointerUp={endDesktopDrag}
            style={{
              "--desktop-offset-x": `${desktopOffsets[item.className]?.x ?? 0}px`,
              "--desktop-offset-y": `${desktopOffsets[item.className]?.y ?? 0}px`,
              zIndex: desktopOffsets[item.className]?.z || undefined,
            } as CSSProperties}
          >
            {item.type === "folder" ? (
              <span className="desktop-app-glyph" aria-hidden="true"><AppIcon app={item.app} /></span>
            ) : (
              <span className="case-file-sheet" aria-hidden="true">
                <CaseCover slug={item.slug} />
              </span>
            )}
            <span className="desktop-object-copy">
              <strong>{item.label}</strong>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
