/** `at` says how far along the way it is, from 0 to 1, after so many ms. */
export type Course = { duration: number; at: (ms: number) => number };

const interruptions = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * Scrolls a window's scroll owner to `to`, frame by frame, or at once without a course. The visitor's
 * touch, wheel or key stops it where it is. Returns the way to stop it from code.
 */
export function glideScroll(owner: HTMLElement, to: number, course: Course | null) {
  if (!course) {
    owner.scrollTop = to;
    return () => {};
  }
  const from = owner.scrollTop;
  const began = performance.now();
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    for (const type of interruptions) window.removeEventListener(type, stop, true);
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
  // Just short of the end: a transition that reaches it is over and can't be put back.
  for (const animation of running) animation.currentTime = Number(animation.effect?.getComputedTiming().endTime ?? 0) - 0.01;
  try {
    return read();
  } finally {
    running.forEach((animation, index) => { animation.currentTime = times[index]; });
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
