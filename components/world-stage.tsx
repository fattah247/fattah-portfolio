"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { ArrowIcon } from "./icons";
import { useSound } from "./sound-provider";
import { type Proof } from "../lib/pay-rounds";
import { LANDING, type CueId } from "../lib/sound/engine";

/*
 * The stage every case world plays on; a world brings its map, sprites and beats.
 * Classes stay `pw-`, the payment world's, so one stylesheet serves every world.
 */

/** What every case world takes from its case: the conditions, how to change them, and the Technical details key. */
export type WorldProps = {
  conditions: Record<string, string>;
  isDefault: boolean;
  onChange: (key: string, value: string) => void;
  /** A round's conditions set together, so the change is announced once. */
  onChanges?: (changes: Record<string, string>) => void;
  onReset?: () => void;
  technical: boolean;
  /** The "Technical details" key, kept with the world's own actions. */
  technicalKey?: ReactNode;
};

export type Point = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number };
export const centre = (box: Box): Point => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });

/** A line holds for about as long as it takes to read (a tap on the world moves on sooner). */
export const holdFor = (text: string) => Math.min(3400, Math.max(1500, text.length * 52));
/** How long the view takes to turn (the camera's transition in the stylesheet). */
export const TURN = 420;

export const reducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export const conditionsKey = (conditions: Record<string, string>) => JSON.stringify(Object.entries(conditions).sort(([a], [b]) => a.localeCompare(b)));
export const fileName = (file: string) => file.split("/").at(-1) ?? file;

/* ----------------------------------------------------------------- Ground */

/** The checked ground every world stands on, light and dark squares, in the site's Sky-tint palette. */
export const groundTiles = {
  floor: ["#ffffff", "#eaf5fd"],
  grass: ["#9edc8c", "#86cf74"],
  tiles: ["#c9dcff", "#b3ceff"],
  stone: ["#f4f9fd", "#d9ecfa"],
} as const;
export type GroundTile = keyof typeof groundTiles;

/** The tiles as SVG patterns, `${prefix}-floor` and so on, for a world's `<defs>`. */
export function GroundTiles({ prefix }: { prefix: string }) {
  return (
    <>
      {(Object.entries(groundTiles) as Array<[GroundTile, readonly [string, string]]>).map(([name, [light, dark]]) => (
        <pattern height="32" id={`${prefix}-${name}`} key={name} patternUnits="userSpaceOnUse" width="32"><rect fill={light} height="32" width="32" /><rect fill={dark} height="16" width="16" /><rect fill={dark} height="16" width="16" x="16" y="16" /></pattern>
      ))}
    </>
  );
}

/* ----------------------------------------------------------------- Clock */

/** A beat's timer: when it's due and what it does, so it can be held and resumed. */
export type Timer = { due: number; effect: () => void; id: number };

/**
 * The round's clock: every beat waits on one of its timers, each remembering when it's due, so a
 * pause holds them all and a resume gives each the time it had left. One set while paused waits too.
 */
export function createBeatClock() {
  let timers: Timer[] = [];
  let pausedAt: number | null = null;
  const arm = (timer: Timer, ms: number) => {
    timer.id = window.setTimeout(() => {
      timers = timers.filter((other) => other !== timer);
      timer.effect();
    }, ms);
  };
  return {
    later(ms: number, effect: () => void) {
      // One set while paused counts from the pause, so on resume it gets exactly its own time.
      const timer: Timer = { due: (pausedAt ?? performance.now()) + ms, effect, id: 0 };
      timers.push(timer);
      if (pausedAt === null) arm(timer, ms);
      return timer;
    },
    cancel(timer: Timer) {
      window.clearTimeout(timer.id);
      timers = timers.filter((other) => other !== timer);
    },
    clear() {
      timers.forEach((timer) => window.clearTimeout(timer.id));
      timers = [];
      pausedAt = null;
    },
    pause() {
      if (pausedAt !== null) return;
      pausedAt = performance.now();
      timers.forEach((timer) => window.clearTimeout(timer.id));
    },
    resume() {
      if (pausedAt === null) return;
      const now = performance.now();
      for (const timer of timers) {
        timer.due += now - pausedAt;
        arm(timer, timer.due - now);
      }
      pausedAt = null;
    },
  };
}

/* ----------------------------------------------------------------- Movement */

export type Frame = Point & { at: number; scale?: number; opacity?: number };
/** Something crossing the world: what it is, an optional tag, and its path in world units at moments (ms). */
export type Move<Name extends string = string> = { key: string; object: Name; size: number; tag?: string; frames: Frame[] };

/** Cubic ease-in-out: something already on screen speeds away, travels, and settles where it lands. */
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Positions along a polyline from one moment to another, one per 60 ms, spaced by the ease and joined smoothly. */
export function along(points: Point[], from: number, to: number): Frame[] {
  const lengths = points.slice(1).map((spot, index) => Math.hypot(spot.x - points[index].x, spot.y - points[index].y));
  const total = lengths.reduce((sum, length) => sum + length, 0) || 1;
  const pointAt = (distance: number): Point => {
    let left = distance;
    for (const [index, length] of lengths.entries()) {
      if (left <= length || index === lengths.length - 1) {
        const share = length ? Math.min(1, left / length) : 0;
        return { x: points[index].x + (points[index + 1].x - points[index].x) * share, y: points[index].y + (points[index + 1].y - points[index].y) * share };
      }
      left -= length;
    }
    return points.at(-1)!;
  };
  const count = Math.max(2, Math.round((to - from) / 60));
  return Array.from({ length: count + 1 }, (_, index) => ({ ...pointAt(easeInOut(index / count) * total), at: from + ((to - from) * index) / count }));
}
/** Taken in where it arrives: it rests a moment, then shrinks away. */
export const into = (spot: Point, at: number): Frame[] => [{ ...spot, at: at + 200 }, { ...spot, at: at + 500, scale: 0.4, opacity: 0 }];
/** Turned away where it arrives: it rests, then hops back and fades. */
export const away = (spot: Point, at: number): Frame[] => [{ ...spot, at: at + 300 }, { x: spot.x, y: spot.y - 12, at: at + 700, opacity: 0 }];
/** Sets off later than the others: hidden where it starts until its moment. */
export const after = (path: Point[], offset: number, ms: number): Frame[] => [...(offset ? [{ ...path[0], at: 0, opacity: 0 }, { ...path[0], at: offset - 1, opacity: 0 }] : []), ...along(path, offset, offset + ms)];

/** Plays a move with the Web Animations API, scaled from world units to pixels. */
export function MoveSprite<Name extends string>({ move, scale, sprite, tag }: { move: Move<Name>; scale: number; sprite: (name: Name) => ReactNode; tag?: (tag: string) => ReactNode }) {
  const ref = useCallback((element: HTMLDivElement | null) => {
    if (!element || typeof element.animate !== "function") return;
    const end = move.frames.at(-1)!.at;
    const animation = element.animate(
      move.frames.map((frame, index) => {
        // Travel glides straight between frames (the ease is in how far apart they are); being taken
        // in or turned away eases out, as everything leaving does.
        const next = move.frames[index + 1];
        const shrinks = next && ((next.scale ?? 1) !== (frame.scale ?? 1) || (next.opacity ?? 1) !== (frame.opacity ?? 1));
        return {
          offset: end ? frame.at / end : 0,
          opacity: frame.opacity ?? 1,
          transform: `translate(${frame.x * scale}px, ${frame.y * scale}px) translate(-50%, -50%) scale(${frame.scale ?? 1})`,
          easing: shrinks ? "cubic-bezier(.32, .72, 0, 1)" : "linear",
        };
      }),
      { duration: end, fill: "forwards" },
    );
    // A move that starts while the round is paused (a step while paused) waits with everything else.
    if (element.closest("[data-paused]")) animation.pause();
  }, [move, scale]);
  const first = move.frames[0];
  return (
    <div aria-hidden="true" className="pw-move" ref={ref} style={{ inlineSize: move.size * scale, transform: `translate(${first.x * scale}px, ${first.y * scale}px) translate(-50%, -50%)`, opacity: first.opacity ?? 1 }}>
      {sprite(move.object)}
      {move.tag ? <span className="pw-move-tag">{tag ? tag(move.tag) : move.tag}</span> : null}
    </div>
  );
}

/* ----------------------------------------------------------------- Camera */

/**
 * The world fits its box when it can, up to 1.8 times its size (a wide box centres it, its ground
 * running on to the edges); a phone shows part of it, and the view follows the action.
 */
export function useWorldFrame(view: RefObject<HTMLElement | null>, worldWidth: number) {
  const [frame, setFrame] = useState({ width: 0, scale: 2 });
  useLayoutEffect(() => {
    const element = view.current;
    if (!element) return;
    const measure = () => {
      const width = element.clientWidth;
      if (width) setFrame({ width, scale: Math.min(Math.max(width / worldWidth, 1.4), 1.8) });
    };
    measure();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    return () => observer?.disconnect();
  }, [view, worldWidth]);
  return frame;
}

/** Where the world sits in its view: centred when it fits, otherwise following the focus without running off either edge. */
export const cameraFor = (width: number, scale: number, worldWidth: number, focusX: number, keepWhole: Array<[number, number]> = []) => {
  const drawn = worldWidth * scale;
  if (drawn <= width + 1) return Math.round((width - drawn) / 2);
  // A figure the view would cut in half is shown whole or left out, whichever is the smaller turn.
  const half = width / 2 / scale;
  // The view stops at the world's edges, so a figure is judged from where the view will really rest.
  const lowest = half;
  const highest = worldWidth - half;
  const resting = Math.min(Math.max(focusX, lowest), highest);
  let focus = resting;
  for (const [from, to] of keepWhole) {
    const left = focus - half;
    const right = focus + half;
    if (!((left > from && left < to) || (right > from && right < to))) continue;
    // Out to either side, or, when it fits, whole: the nearest of these the view can rest at.
    const options = [from - half, to + half];
    if (to - from <= 2 * half) options.push(Math.min(Math.max(focus, to - half), from + half));
    const reachable = options.filter((option) => option >= lowest - 0.01 && option <= highest + 0.01);
    if (reachable.length) focus = reachable.reduce((best, option) => (Math.abs(option - focus) < Math.abs(best - focus) ? option : best));
  }
  // Unmoved, the edges themselves stop the view exactly.
  if (focus === resting) focus = focusX;
  return Math.min(0, Math.max(width - drawn, width / 2 - focus * scale));
};

/**
 * A bubble stays inside the view: it centres over its speaker and slides in from the view's edges,
 * its tail still pointing at whoever speaks.
 */
export function bubblePlacement(spot: Point, scale: number, width: number, camera: number, clearOf?: number): CSSProperties {
  const anchor = spot.x * scale;
  if (!width) return { left: anchor, top: spot.y * scale };
  // `clearOf` is a world x the bubble keeps to the right of, so it doesn't cover what stands there.
  const half = Math.min(150, width / 2 - 8, clearOf === undefined ? Infinity : Math.max(64, anchor - clearOf * scale));
  const left = Math.min(Math.max(anchor, -camera + half + 8), -camera + width - half - 8);
  return { left, top: spot.y * scale, "--tail": `${anchor - left}px`, "--most": `${half * 2}px` } as CSSProperties;
}

/* ------------------------------------------------------------------- Beats */

/**
 * A round's beats, one line on screen at a time; the queue stops at the question and at the result.
 * A world's own beats (a walk, a pose, a door) come as `act`, which calls `next` when done.
 */
export type StageBeat<Speaker extends string, Entry, State, Name extends string> =
  | { kind: "say"; speaker: Speaker | "narrator"; text: string; entry?: Entry; hold: number; stay?: boolean }
  | { kind: "move"; moves: Move<Name>[]; focus: number; line?: string; lands?: Array<{ at: number; state: State; cue: CueId }> }
  | { kind: "show"; state: State; cue?: CueId }
  | { kind: "wait"; ms: number }
  /** A timed act may return what finishing it early looks like, so Skip ahead can end it. */
  | { kind: "act"; run: (still: boolean, next: () => void) => void | (() => void) }
  /** The question: the camera turns to what it asks about (`focus`), so the subject is on screen. */
  | { kind: "ask"; focus?: number }
  | { kind: "reveal" };

export type StageLine<Speaker extends string, Entry> = { speaker: Speaker | "narrator"; text: string; entry?: Entry; key: number; turn?: boolean };

/** Runs a world's beats and keeps time; the world draws its line, what's crossing and its readings. */
export function useStage<Speaker extends string, Entry, State, Name extends string>({ empty, keepWhole, onAsk, onReveal, speakerX, startX, view, worldWidth }: {
  empty: State;
  /** Spans (world x from, to) the camera never cuts in half, such as a figure at the view's edge. */
  keepWhole?: Array<[number, number]>;
  onAsk: () => void;
  onReveal: () => void;
  speakerX: (speaker: Speaker) => number;
  startX: number;
  view: RefObject<HTMLDivElement | null>;
  worldWidth: number;
}) {
  type Beat = StageBeat<Speaker, Entry, State, Name>;
  const [shown, setShown] = useState<State>(empty);
  const [moves, setMoves] = useState<Move<Name>[]>([]);
  const [line, setLine] = useState<StageLine<Speaker, Entry> | null>(null);
  const [focusX, setFocusX] = useState(startX);
  const [activeLine, setActiveLine] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [clock] = useState(createBeatClock);
  const queue = useRef<Beat[]>([]);
  const hold = useRef<Timer | null>(null);
  const finishMove = useRef<(() => void) | null>(null);
  const lines = useRef(0);
  const beats = useRef(0);
  const [beatIndex, setBeatIndex] = useState(0);
  const seen = useRef({ camera: 0, width: 0, scale: 2 });
  const { play } = useSound();
  const frame = useWorldFrame(view, worldWidth);
  const camera = cameraFor(frame.width, frame.scale, worldWidth, focusX, keepWhole);
  useLayoutEffect(() => { seen.current = { camera, width: frame.width, scale: frame.scale }; });
  useEffect(() => () => clock.clear(), [clock]);

  const inSight = (x: number) => {
    const { camera: offset, width: across, scale: size } = seen.current;
    const spot = x * size + offset;
    return across > 0 && spot > 48 && spot < across - 48;
  };
  const { later, cancel } = clock;

  /** Nothing of a round may still be playing. */
  const stop = () => {
    clock.clear();
    hold.current = null;
    finishMove.current = null;
    queue.current = [];
  };

  /** Holds the round where it is: its lines, its timed sounds and whatever is crossing the world. */
  const pause = () => {
    if (paused) return;
    clock.pause();
    view.current?.getAnimations?.({ subtree: true }).forEach((animation) => animation.pause());
    setPaused(true);
  };
  const resume = () => {
    if (!paused) return;
    clock.resume();
    view.current?.getAnimations?.({ subtree: true }).forEach((animation) => animation.play());
    setPaused(false);
  };

  /** Plays the next beat. The queue stops at the question, and at the result. */
  const advance = () => {
    const beat = queue.current.shift();
    if (!beat) return;
    // Readings that update in passing ("show") are part of the beat they follow, not a beat of their own.
    if (beat.kind !== "show") {
      beats.current += 1;
      setBeatIndex(beats.current);
    }
    const still = reducedMotion();
    if (beat.kind === "say") {
      lines.current += 1;
      // The view turns only to someone out of sight, and then the line waits for it, so it never slides in.
      const turn = beat.speaker !== "narrator" && !inSight(speakerX(beat.speaker));
      if (turn && beat.speaker !== "narrator") setFocusX(speakerX(beat.speaker));
      setLine({ speaker: beat.speaker, text: beat.text, entry: beat.entry, key: lines.current, turn: turn && !still });
      if (beat.stay) { advance(); return; }
      hold.current = later(beat.hold + (turn && !still ? TURN : 0), () => { hold.current = null; advance(); });
    } else if (beat.kind === "move") {
      setLine(null);
      setFocusX(beat.focus);
      const lands = beat.lands ?? [];
      if (still) {
        for (const land of lands) play(land.cue);
        const landed = lands.at(-1);
        if (landed) setShown(landed.state);
        advance();
        return;
      }
      setMoves(beat.moves);
      setActiveLine(beat.line ?? null);
      // Each landing is heard as it lands (the cue starts LANDING ahead of its knock) and shown then.
      const heard = new Set<number>();
      const own: Timer[] = lands.flatMap((land, index) => [
        later(Math.max(0, land.at - LANDING * 1000), () => { heard.add(index); play(land.cue); }),
        later(land.at, () => setShown(land.state)),
      ]);
      const done = () => { finishMove.current = null; setMoves([]); setActiveLine(null); advance(); };
      own.push(later(Math.max(...beat.moves.map((move) => move.frames.at(-1)!.at)), done));
      // A tap finishes it at once: everything lands, the last landing is heard if it wasn't yet.
      finishMove.current = () => {
        own.forEach(cancel);
        const landed = lands.at(-1);
        if (landed) {
          if (!heard.has(lands.length - 1)) play(landed.cue);
          setShown(landed.state);
        }
        done();
      };
    } else if (beat.kind === "show") {
      setShown(beat.state);
      if (beat.cue) play(beat.cue);
      advance();
    } else if (beat.kind === "act") {
      // Until it calls next, Skip ahead ends it: its own finish first, then the next beat, once.
      let done = false;
      const next = () => {
        if (done) return;
        done = true;
        if (finishMove.current === finish) finishMove.current = null;
        advance();
      };
      const finish = () => { ended?.(); next(); };
      const ended = beat.run(still, next);
      if (!done) finishMove.current = finish;
    } else if (beat.kind === "wait") {
      if (still) advance();
      else hold.current = later(beat.ms, () => { hold.current = null; advance(); });
    } else if (beat.kind === "ask") {
      setLine(null);
      if (beat.focus !== undefined) setFocusX(beat.focus);
      onAsk();
    } else {
      onReveal();
    }
  };

  /**
   * Skip ahead finishes the beat on screen and starts the next. While paused it steps exactly one
   * beat and stays paused, so the round can be read a beat at a time.
   */
  const skip = () => {
    if (!finishMove.current && hold.current === null) return;
    if (finishMove.current) { finishMove.current(); return; }
    if (hold.current === null) return;
    cancel(hold.current);
    hold.current = null;
    advance();
  };

  /** Starts a run of beats from a clean stage. */
  const run = (beats: Beat[]) => {
    stop();
    setPaused(false);
    queue.current = beats;
    advance();
  };
  /** Plays more beats after the question, from where the scene stopped. A guess made while paused plays on. */
  const proceed = (beats: Beat[]) => {
    resume();
    queue.current = beats;
    advance();
  };
  /** Clears what's on screen back to the empty world; the camera turns to `x` when one is given. */
  const reset = (x?: number) => {
    setShown(empty);
    setLine(null);
    setMoves([]);
    setActiveLine(null);
    if (x !== undefined) setFocusX(x);
  };

  /** Spread on the world's `.pw-view`: the beat it is on (for probes) and whether the round is held. */
  const viewProps = { "data-beat": beatIndex, "data-paused": paused || undefined };

  return { activeLine, camera, frame, later, line, moves, pause, paused, play, proceed, reset, resume, run, setFocusX, setLine, setShown, shown, skip, stop, viewProps };
}

/* ------------------------------------------------------------------- Bands */

export type TrickCard = { id: string; title: string; hint: string; icon: ReactNode };

/** The tricks a world offers: one is suggested, each tried one keeps its tick. */
export function TrickCards({ label, onPick, options, suggested, tick, hand, tried }: { label: string; onPick: (index: number) => void; options: TrickCard[]; suggested: number; tick: ReactNode; hand: ReactNode; tried: string[] }) {
  return (
    <div aria-label={label} className="pw-tricks" role="group">
      {options.map((option, index) => (
        <button className="pw-trick" data-primary={index === suggested || undefined} data-suggested={index === suggested || undefined} data-tried={tried.includes(option.id) || undefined} key={option.id} onClick={() => onPick(index)} type="button">
          {option.icon}
          <span><b>{option.title}</b><small>{option.hint}</small></span>
          {tried.includes(option.id) ? <>{tick}<span className="sr-only">, tried</span></> : null}
          {index === suggested ? <>{hand}<span className="sr-only">, suggested next</span></> : null}
        </button>
      ))}
    </div>
  );
}

/**
 * The one question of a round and its two or three choices. Once one is chosen it stays pressed in
 * place, so nothing moves under the finger, and `after` says what happens next.
 */
export function AskBand({ after, choices, chosen = null, onAnswer, question }: { after?: ReactNode; choices: Array<{ id: string; label: string }>; chosen?: string | null; onAnswer: (id: string) => void; question: string }) {
  return (
    <div className="pw-ask" data-answered={chosen !== null || undefined}>
      <p className="pw-question">{question}</p>
      <div aria-label={question} className="pw-choices" role="group">
        {choices.map((choice, index) => (
          <button
            aria-pressed={chosen === null ? undefined : chosen === choice.id}
            className="pw-choice"
            data-chosen={chosen === choice.id || undefined}
            data-primary={(chosen === null && index === 0) || undefined}
            disabled={chosen !== null && chosen !== choice.id}
            key={choice.id}
            onClick={() => { if (chosen === null) onAnswer(choice.id); }}
            type="button"
          >
            {choice.label}
          </button>
        ))}
      </div>
      {after}
    </div>
  );
}

/** A sentence closes on a choice's own stop when it has one ("Hold on…"), never on two. */
const closes = (label: string) => (/[.…?!]$/.test(label) ? "" : ".");

/** "Your guess: “X”. Watch.", said the moment a choice is made; the verdict waits for the play. */
export const guessNote = (label: string) => `Your guess: “${label}”${closes(label)} Watch.`;

/** The verdict on a wrong guess, naming the right choice. */
export const notQuite = (label: string) => `Not quite: it's “${label}”${closes(label)}`;

/**
 * When a wrong guess is what the comparison would have done, the result says so, naming the
 * comparison by its one name.
 */
export const echoNote = (comparison: string) => `That's what the comparison, ${comparison.charAt(0).toLowerCase()}${comparison.slice(1)}, would do.`;

const BAND_SETTLE_MS = 500;

/** While a round plays: what's on, a pause, and a skip that says when there's nothing to skip. */
export function PlayingBand({ idle, note, onPause, onResume, onSkip, paused }: { idle: boolean; note: string; onPause: () => void; onResume: () => void; onSkip: () => void; paused: boolean }) {
  // The band appears where a choice was just tapped; a pointer tap in its first moments was meant
  // for the choice, so it is ignored. Keyboard presses (detail 0) always count.
  const settled = useRef(false);
  useEffect(() => {
    const timer = window.setTimeout(() => { settled.current = true; }, BAND_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, []);
  const tap = (run: () => void) => (event: { detail: number }) => {
    if (event.detail > 0 && !settled.current) return;
    run();
  };
  return (
    <div className="pw-playing">
      <p className="pw-band-note">{note}</p>
      {/* Between beats Skip has nothing to skip, so it says so without losing the keyboard's place. */}
      <button className="sim-secondary" onClick={tap(paused ? onResume : onPause)} type="button">{paused ? "Resume" : "Pause"}</button>
      <button aria-disabled={idle || undefined} className="sim-secondary" onClick={tap(onSkip)} type="button">Skip ahead</button>
    </div>
  );
}

/** A bubble stands this far above its spot (its CSS lift) and keeps this far from the view's top. */
const BUBBLE_GAP = 10;
const BUBBLE_EDGE = 4;

/** The one line on screen when it's said by someone in the world, pinned over them. */
export function Bubble({ hit, name, speaker, stamp, style, text, turn }: { hit?: boolean; name: string; speaker: string; stamp?: { tone: string; text: string } | null; style?: CSSProperties; text: string; turn?: boolean }) {
  // A bubble sits over its speaker's head. For someone high in a short scene a long line would
  // cross the top of the view, so it comes down just enough to be read whole, its tail still on them.
  const own = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const bubble = own.current;
    if (!bubble) return;
    bubble.style.marginTop = "";
    const top = bubble.offsetTop - bubble.offsetHeight - BUBBLE_GAP;
    if (top < BUBBLE_EDGE) bubble.style.marginTop = `${BUBBLE_EDGE - top}px`;
  });
  return (
    <p className="pw-bubble" data-hit={hit ? "bad" : undefined} data-speaker={speaker} data-turn={turn || undefined} ref={own} style={style}>
      <span className="pw-bubble-head">
        <b>{name}</b>
        {stamp ? <span className="pw-bubble-stamp" data-tone={stamp.tone}>{stamp.text}</span> : null}
      </span>
      <span className="pw-bubble-text">{text}</span>
    </p>
  );
}

/* ------------------------------------------------------------------- Proof */

const shortFile = (file: string) => file.split("/").at(-1) ?? file;

/**
 * The engineer proof panel shared across simulators: what arrived, the exact repository lines that
 * decided it, architectural notes, the system's answer, and the tests that hold it.
 */
export function RepoProof({
  answerLabel,
  codeUrl,
  compareNote,
  inputLabel,
  lead,
  proof,
  title,
}: {
  answerLabel: string;
  codeUrl: (file: string, from: number, to?: number) => string;
  compareNote: string;
  inputLabel: string;
  lead: string;
  proof: Proof;
  title: string;
}) {
  return (
    <section aria-label={title} className="pw-proof">
      <p className="pw-proof-lead">{lead}</p>
      <p className="pw-proof-label">{inputLabel}</p>
      <pre className="pw-proof-request">{proof.request.join("\n")}</pre>
      <p className="pw-proof-label">The code that decided it</p>
      {proof.code.map((excerpt) => (
        <figure className="pw-code" key={`${excerpt.file}:${excerpt.from}`}>
          <figcaption>
            <a href={codeUrl(excerpt.file, excerpt.from, excerpt.from + excerpt.lines.length - 1)} rel="noreferrer" target="_blank">
              {shortFile(excerpt.file)}:{excerpt.from}{excerpt.lines.length > 1 ? <>&ndash;{excerpt.from + excerpt.lines.length - 1}</> : null}
              <span className="sr-only">, opens in a new tab</span>
              <ArrowIcon />
            </a>
          </figcaption>
          <pre>
            <code>
              {excerpt.lines.map((text, index) => (
                <span className="pw-code-line" data-n={excerpt.from + index} key={index}>{text || " "}</span>
              ))}
            </code>
          </pre>
        </figure>
      ))}
      {proof.notes.map((note) => <p className="pw-proof-note" key={note}>{note}</p>)}
      <p className="pw-proof-label">{answerLabel}</p>
      <p className="pw-proof-result">{proof.result}</p>
      <p className="pw-proof-label">The tests that hold it</p>
      <ul className="pw-proof-tests">
        {proof.tests.map((test) => (
          <li key={test.name}>
            <a href={codeUrl(test.file, test.line)} rel="noreferrer" target="_blank">
              {shortFile(test.file)}:{test.line}<ArrowIcon />
            </a>{" "}
            <code>{test.name}</code>
          </li>
        ))}
      </ul>
      <p className="pw-proof-compare">{compareNote}</p>
    </section>
  );
}
