/** `at` says how far along the way it is, from 0 to 1, after so many ms. */
export type Course = { duration: number; at: (ms: number) => number };

const interruptions = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * Scrolls a window's scroll owner to `to`, frame by frame, or at once without a course. The visitor's
 * touch, wheel or key stops it where it is. Returns the way to stop it from code. `onRest`: the page is
 * still again, there or stopped on the way.
 */
export function glideScroll(owner: HTMLElement, to: number, course: Course | null, onRest = () => {}) {
  if (!course) {
    owner.scrollTop = to;
    onRest();
    return () => {};
  }
  const from = owner.scrollTop;
  const began = performance.now();
  let frame = 0;
  let moving = true;
  const stop = () => {
    if (!moving) return;
    moving = false;
    cancelAnimationFrame(frame);
    for (const type of interruptions) window.removeEventListener(type, stop, true);
    onRest();
  };
  const step = (now: number) => {
    const ms = Math.max(0, now - began);
    const done = ms >= course.duration;
    owner.scrollTop = done ? to : from + (to - from) * course.at(ms);
    if (done) stop();
    else frame = requestAnimationFrame(step);
  };
  for (const type of interruptions) window.addEventListener(type, stop, { capture: true, passive: true });
  frame = requestAnimationFrame(step);
  return stop;
}

/** Reads the layout as it will be once the transitions running inside `root` have ended. */
export function atRest<T>(root: Element, read: () => T): T {
  const running = (root.getAnimations?.({ subtree: true }) ?? []).filter((animation) => "transitionProperty" in animation);
  const times = running.map(({ currentTime }) => currentTime);
  // A size change can cancel one on the way. A new time would bring it back, paused, over the CSS.
  const wind = (time: (animation: Animation, index: number) => CSSNumberish | null) => running.forEach((animation, index) => {
    if (animation.playState !== "idle") animation.currentTime = time(animation, index);
  });
  // Just short of the end: a transition that reaches it is over and can't be put back.
  wind((animation) => Number(animation.effect?.getComputedTiming().endTime ?? 0) - 0.01);
  try {
    return read();
  } finally {
    wind((_, index) => times[index]);
  }
}

/**
 * How far to bring the page up so the machine stands under the tabs and the comparison's captions show.
 * All in px on screen, at rest. Nothing if they show already or the page is that far up.
 */
export function liftFor({ bottom, captions, machine, tabs }: { bottom: number; captions: number; machine: number; tabs: number }) {
  if (captions <= bottom) return 0;
  const [usual, tight] = [8, 4].map((gap) => machine - tabs - gap);
  const shows = (lift: number) => captions - lift <= bottom;
  return Math.max(0, !shows(usual) && shows(tight) ? tight : usual);
}

/**
 * The same lift, or nothing unless it brings the captions into view and leaves the whole picture there.
 * `room`: how far the page can still go. `picture`: the bottom of the picture that starts at `machine`.
 */
export function liftIfItHelps({ picture, room, ...edges }: Parameters<typeof liftFor>[0] & { picture: number; room: number }) {
  const lift = Math.min(liftFor(edges), room);
  return Math.max(edges.captions, picture) - lift <= edges.bottom ? lift : 0;
}

type Edges = { bottom: number; top: number };
/** The strip that resizes a window lies over its last 12px. */
const GAP = 12;
/**
 * How far to move the page, down or up, so what just got the focus is in sight, and nothing if it is. The whole
 * `player` comes along where it fits, otherwise only the `part` with the focus and what fits beside it.
 */
export function liftToShow({ focused, part, player, view }: Record<"focused" | "part" | "player" | "view", Edges>) {
  if (focused.top >= view.top && focused.bottom <= view.bottom) return 0;
  const shown = player.bottom - player.top + 2 * GAP <= view.bottom - view.top ? player : part;
  return shown.top < view.top ? shown.top - view.top - GAP : shown.bottom - view.bottom + GAP;
}

/** The same, and then up to the top of the `player` too, as far as the focus stays in sight. */
export function liftToStart(edges: Parameters<typeof liftToShow>[0]) {
  const { focused, player, view } = edges;
  const lift = liftToShow(edges);
  if (player.top - lift >= view.top) return lift;
  return Math.min(lift, Math.max(player.top - view.top - GAP, focused.bottom - view.bottom + GAP));
}

/** How far to move the page up so the `player` starts in sight, and nothing if it does. */
export const liftToTop = ({ player, view }: Record<"player" | "view", Edges>) => (player.top < view.top ? player.top - view.top - GAP : 0);
