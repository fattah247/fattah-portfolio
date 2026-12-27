"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronIcon, ResetIcon, StartOverIcon } from "./icons";
import { MonitorObject, MonitorSprite, type MonitorObjectName } from "./monitor-sprites";
import { PixelObject, pixelPalette } from "./pixel-objects";
import {
  after,
  along,
  AskBand,
  Bubble,
  bubblePlacement,
  conditionsKey,
  echoNote,
  GroundTiles,
  guessNote,
  holdFor,
  into,
  MoveSprite,
  notQuite,
  PlayingBand,
  reducedMotion,
  RepoProof,
  TrickCards,
  useStage,
  type Box,
  type Move,
  type Point,
  type StageBeat,
  type WorldProps,
} from "./world-stage";
import { type CueId } from "../lib/sound/engine";
import { boardSays, checkBeats, OPENING_CHECKS, openingFor, roundEnd, roundFor, rounds, step, type Beat as CheckBeat, type Moment, type Reading, type RoundId, type World } from "../lib/monitor-rounds";
import { comparisonName, scenarios } from "../lib/scenarios";
import { CHECK_RETRIES, clockOf, DEGRADED_AFTER_MS, RETRY_BACKOFF_MS, type Region } from "../lib/uptime";
import { iyupCodeLink } from "../lib/uptime-proof";

/* ------------------------------------------------------------------ The map */

/**
 * The shop and its monitor, left to right as iYup runs a check: the shop (the page) with a hatch for
 * each lane, the two inspectors (lab-a's lane on top, lab-b's below) who knock and time the answer,
 * the dotted radio lines to iYup's board (the status page's verdict), and the pager (the alerts).
 * The lanes never cross. A sprite pixel is two world units.
 */
const W = 520;
const H = 168;

const place = {
  shop: { x: 8, y: 68, w: 64, h: 96 },
  "lab-a": { x: 150, y: 64, w: 32, h: 48 },
  "lab-b": { x: 150, y: 116, w: 32, h: 48 },
  board: { x: 300, y: 60, w: 64, h: 96 },
  pager: { x: 440, y: 104, w: 32, h: 32 },
} satisfies Record<string, Box>;

/** A knock goes from the inspector to its lane's hatch, and the shop's answer comes back along it. */
const knockLine: Record<Region, Point[]> = { "lab-a": [{ x: 150, y: 94 }, { x: 74, y: 94 }], "lab-b": [{ x: 150, y: 144 }, { x: 74, y: 144 }] };
/** Each inspector radios the board along its own line: lab-a's straight in, lab-b's up under it. */
const radioLine: Record<Region, Point[]> = {
  "lab-a": [{ x: 184, y: 84 }, { x: 304, y: 84 }],
  "lab-b": [{ x: 184, y: 140 }, { x: 280, y: 140 }, { x: 280, y: 116 }, { x: 304, y: 116 }],
};
/** The board tells the pager. */
const pagerLine: Point[] = [{ x: 362, y: 120 }, { x: 442, y: 120 }];

type Person = Region | "board" | "pager";
const speakerAt: Record<Person, Point> = {
  "lab-a": { x: 166, y: 62 },
  "lab-b": { x: 166, y: 114 },
  board: { x: 332, y: 58 },
  pager: { x: 456, y: 100 },
};
const speakerName: Record<Person, string> = { "lab-a": "lab-a's inspector", "lab-b": "lab-b's inspector", board: "iYup's board", pager: "The pager" };
const readingX: Record<Reading, number> = { board: 332, pager: 456 };

const trickIcon: Record<RoundId, ReactNode> = {
  slow: <MonitorObject name="icon-watch" size={32} />,
  region: <MonitorObject name="icon-sign" size={32} />,
  silent: <MonitorObject name="icon-radio" size={32} />,
  outage: <MonitorObject name="icon-shop" size={32} />,
};

/** The pace, in ms: a repeated check plays at half speed, and an answer's trip back follows its stopwatch. */
export const monitorPace = { knock: 320, backoff: RETRY_BACKOFF_MS.map((ms) => ms / 2), radio: 900, ring: 600 } as const;
const answerMs = (ms: number) => Math.round(Math.min(1800, 300 + ms * 0.6));

type BoardBeat = Extract<CheckBeat, { kind: "board" }>;
type PagerBeat = Extract<CheckBeat, { kind: "pager" }>;
type Answer = Extract<CheckBeat, { kind: "answer" }>;
type Watch = Answer & { knocks: number };

/** What the readings show: the clock, each stopwatch, who is asleep, the board, the pager, and what's hidden while the question is open. */
type Shown = { n: number | null; watch: Partial<Record<Region, Watch>>; asleep: Region[]; board: BoardBeat | null; pager: PagerBeat | null; hidden: Reading[] };
const emptyShown: Shown = { n: null, watch: {}, asleep: [], board: null, pager: null, hidden: [] };

/** A line's stamp and, for the pager, the line the repo's names give it. */
type Entry = { tone: string; word: string | null; technical: string; technicalText?: string };
type Beat = StageBeat<Person, Entry, Shown, MonitorObjectName>;

const answerObject = { quick: "parcel", slow: "parcel", closed: "sign", "wrong-parcel": "wrong-parcel" } as const satisfies Record<Answer["answer"], MonitorObjectName>;
const verdictTone = { up: "confirmed", slow: "uncertain", down: "adverse", unknown: "uncertain" } as const;

/** A stopwatch landing: a block pitched to its time and sour past the limit; a refusal buzzes. */
function watchCue(answer: Answer): CueId {
  if (answer.answer === "closed" || answer.answer === "wrong-parcel") return "svc.down";
  if (answer.ms <= 300) return "svc.minute-quick";
  if (answer.ms <= 600) return "svc.minute-slower";
  if (answer.ms <= DEGRADED_AFTER_MS) return "svc.minute-slow";
  return "svc.minute-too-slow";
}

/** The pager that matters most: one ringing or firing first, then the fullest. */
const leadPager = (beats: CheckBeat[]) => (beats.filter((beat): beat is PagerBeat => beat.kind === "pager").sort((a, b) => Number(b.firing && !b.muted) - Number(a.firing && !a.muted) || b.filled / b.of - a.filled / a.of)[0] ?? null);

/** The script so far: the checks made, what's on show, and the board's last line said aloud. */
type Script = { world: World; shown: Shown; said: string; beats: Beat[] };
/** A long run of checks can be skipped to its last check, which always plays in full (it's where the pager rings). */
type RunSkip = { start: Beat; marker: Beat; state: Shown; rest: Beat[] };

/**
 * A round's moments as the stage's beats: per check the knocks, the answers, the radios, the board and the pager.
 * `hide` keeps the question's readings hidden from the trick's first check; `reveal` shows them on the next board.
 */
function scriptOf(moments: Moment[], from: Script, options: { hide: Reading[]; reveal: boolean; runs: RunSkip[] }): Script {
  let { world, shown, said } = from;
  const beats: Beat[] = [];
  let toReveal = options.reveal;
  const says = (speaker: Person | "narrator", text: string, entry?: Entry): Beat => ({ kind: "say", speaker, text, entry, hold: holdFor(text) });

  const check = (conditions: Parameters<typeof step>[1], quick: boolean) => {
    if (world.length === OPENING_CHECKS && options.hide.length) {
      shown = { ...shown, hidden: options.hide };
      beats.push({ kind: "show", state: shown });
    }
    world = step(world, conditions);
    const tick = world.at(-1)!;
    const all = checkBeats(world);
    const speed = quick ? 0.5 : 1;
    const knocks = all.filter((beat): beat is Extract<CheckBeat, { kind: "knock" }> => beat.kind === "knock");
    const answers = all.filter((beat): beat is Answer => beat.kind === "answer");
    const radios = all.filter((beat): beat is Extract<CheckBeat, { kind: "radio" }> => beat.kind === "radio" && beat.heard);
    const asleep = all.flatMap((beat) => (beat.kind === "radio" && !beat.heard ? [beat.region] : []));
    shown = { ...shown, n: tick.n, asleep, watch: Object.fromEntries(Object.entries(shown.watch).filter(([region]) => !asleep.includes(region as Region))) };
    beats.push({ kind: "show", state: shown });

    // The agent retries a closed page or a wrong parcel, so those get a knock after each backoff.
    const knockMoves: Move<MonitorObjectName>[] = knocks.flatMap((knock) => {
      let offset = 0;
      return Array.from({ length: knock.knocks }, (_, index) => {
        const start = offset;
        offset += (monitorPace.knock + (monitorPace.backoff[index] ?? 0)) * speed;
        return { key: `knock-${tick.n}-${knock.region}-${index}`, object: "knock" as const, size: 10, frames: after(knockLine[knock.region], start, monitorPace.knock * speed) };
      });
    });
    if (knockMoves.length) beats.push({ kind: "move", focus: 120, line: "knock", moves: knockMoves });

    const timed = answers.map((answer) => ({ answer, ms: Math.round(answerMs(answer.ms) * speed), knock: knocks.find((knock) => knock.region === answer.region)! }));
    const lands = [...timed].sort((a, b) => a.ms - b.ms).map(({ answer, ms, knock }) => {
      shown = { ...shown, watch: { ...shown.watch, [answer.region]: { ...answer, knocks: knock.knocks } } };
      return { at: ms, state: shown, cue: watchCue(answer) };
    });
    if (timed.length) {
      beats.push({
        kind: "move",
        focus: 120,
        line: "knock",
        moves: timed.map(({ answer, ms }) => ({ key: `answer-${tick.n}-${answer.region}`, object: answerObject[answer.answer], size: answer.answer === "closed" ? 22 : 18, frames: [...along([...knockLine[answer.region]].reverse(), 0, ms), ...into(knockLine[answer.region][0], ms)] })),
        lands,
      });
    }

    if (radios.length) {
      beats.push({ kind: "move", focus: 250, line: "radio", moves: radios.map((radio) => ({ key: `radio-${tick.n}-${radio.region}`, object: "wave" as const, size: 18, frames: [...along(radioLine[radio.region], 0, monitorPace.radio * speed), ...into(radioLine[radio.region].at(-1)!, monitorPace.radio * speed)] })) });
    }

    const board = all.find((beat): beat is BoardBeat => beat.kind === "board")!;
    const pager = leadPager(all);
    if (toReveal) {
      toReveal = false;
      shown = { ...shown, hidden: [] };
    }
    const blind = board.regions.some((region) => region.heard === "no-word" && shown.board?.regions.find((before) => before.region === region.region)?.heard !== "no-word");
    shown = { ...shown, board };
    beats.push({ kind: "show", state: shown, cue: blind ? "svc.blind" : undefined });
    if (board.line !== said && !shown.hidden.includes("board")) {
      said = board.line;
      beats.push(says("board", board.line, { tone: verdictTone[board.verdict], word: null, technical: board.technical }));
    }
    const rings = pager?.rings ?? false;
    if (pager || shown.pager) {
      if (rings && pager) beats.push({ kind: "move", focus: 400, line: "pager", moves: [{ key: `ring-${tick.n}`, object: "wave", size: 14, frames: [...along(pagerLine, 0, monitorPace.ring), ...into(pagerLine[1], monitorPace.ring)] }] });
      shown = { ...shown, pager };
      beats.push({ kind: "show", state: shown, cue: rings ? (pager?.severity === "critical" ? "svc.alarm" : "svc.blind") : undefined });
    }
    if (rings && pager?.line && !shown.hidden.includes("pager")) {
      beats.push(says("pager", pager.line, { tone: pager.severity === "critical" ? "adverse" : "uncertain", word: pager.severity === "critical" ? "Paging someone" : "Warning", technical: pager.alert, technicalText: pager.technicalLine ?? undefined }));
    }
  };

  for (const moment of moments) {
    if (moment.kind === "say") beats.push(says(moment.who, moment.text));
    else if (moment.kind === "recap") {
      beats.push(says("narrator", moment.text));
      world = step(world, moment.conditions);
      for (let index = 1; index < moment.count; index += 1) world = step(world, moment.conditions);
      const last = checkBeats(world);
      const board = last.find((beat): beat is BoardBeat => beat.kind === "board")!;
      said = boardSays(world.at(-1)!);
      shown = {
        ...shown,
        n: world.at(-1)!.n,
        board,
        pager: leadPager(last),
        watch: Object.fromEntries(last.filter((beat): beat is Answer => beat.kind === "answer").map((answer) => [answer.region, { ...answer, knocks: 1 }])),
      };
      beats.push({ kind: "show", state: shown });
    } else {
      const long = moment.count >= 3;
      const start: Beat = { kind: "wait", ms: 0 };
      if (long) beats.push(start);
      for (let index = 0; index < moment.count; index += 1) {
        if (long && index === moment.count - 1) {
          const marker: Beat = { kind: "wait", ms: 0 };
          options.runs.push({ start, marker, state: shown, rest: [] });
          beats.push(marker);
        }
        check(moment.conditions, long && index > 0);
      }
    }
  }
  return { world, shown, said, beats };
}

/* -------------------------------------------------------------------- World */

type Phase = "pick" | "play" | "ask" | "result";
const scenario = scenarios.find((item) => item.slug === "iyup")!;
const comparison = comparisonName(scenario);
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
const heardWord = { quick: "quick", slow: "slow", closed: "closed", "wrong-parcel": "wrong parcel", "no-word": "no word" } as const;

/**
 * Case 02's world, "try to fool the monitor": four tricks played at one shop. Each round sets the
 * page's conditions, plays the checks to a question, plays on through iYup's rules, and sets the
 * answer beside a health-only monitor in one region.
 */
export function MonitorWorld({ conditions, isDefault, onChange, onChanges, onReset, technical, technicalKey }: WorldProps) {
  const [phase, setPhase] = useState<Phase>("pick");
  const [current, setCurrent] = useState(() => Math.max(0, roundFor(conditions)));
  const [guess, setGuess] = useState<string | null>(null);
  const [tried, setTried] = useState<string[]>([]);
  const [proofOpen, setProofOpen] = useState<boolean | null>(null);
  const [skippable, setSkippable] = useState(false);
  const frameBox = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  const reveal = useRef(false);
  const openingSeen = useRef(false);
  const pending = useRef<Beat[]>([]);
  const runs = useRef<RunSkip[]>([]);
  const verdict = useRef(false);
  const engaged = useRef(false);
  const currentRef = useRef(current);
  const stage = useStage<Person, Entry, Shown, MonitorObjectName>({
    empty: emptyShown,
    onAsk: () => {
      openingSeen.current = true;
      setPhase("ask");
      // The question's subject comes into view.
      stage.setFocusX(readingX[rounds[currentRef.current].asks[0]]);
    },
    onReveal: () => { setPhase("result"); setSkippable(false); stage.play(verdict.current ? "ui.key-on" : "ui.key-off"); },
    // The board is read whole or not at all; half a board shows half its rows.
    keepWhole: [[place.board.x, place.board.x + place.board.w]],
    speakerX: (speaker) => speakerAt[speaker].x,
    startX: 200,
    view,
    worldWidth: W,
  });
  const { activeLine, camera, frame, line, moves, pause, paused, play, proceed, resume, run, shown, skip } = stage;
  useEffect(() => { currentRef.current = current; });

  const round = rounds[current];
  const end = roundEnd(round);
  const rightAnswer = round.answer(end);
  const right = guess === rightAnswer;
  const showProof = (phase === "result" || phase === "pick") && (proofOpen ?? technical);

  useEffect(() => {
    if (phase === "pick") stage.stop();
  // stop only clears the stage's own clock and queue.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // The question's choices, the result's next trick, and the tricks take the keyboard's place when the button that had it goes.
  useEffect(() => {
    if (!engaged.current) return;
    const active = document.activeElement;
    if (active && active !== document.body && !band.current?.contains(active)) return;
    band.current?.querySelector<HTMLButtonElement>("[data-primary]")?.focus({ preventScroll: true });
  }, [phase]);

  // A trick starts where it can be seen; the question and the result are read where they land, the
  // band scrolling just into view above a phone's bottom bar, and only if part of it is hidden.
  useEffect(() => {
    const behavior = reducedMotion() ? "auto" : "smooth";
    if (reveal.current) {
      reveal.current = false;
      const box = frameBox.current;
      if (box && typeof box.scrollIntoView === "function") box.scrollIntoView({ block: "nearest", behavior });
    } else if ((phase === "ask" || phase === "result") && engaged.current && band.current && typeof band.current.scrollIntoView === "function") {
      band.current.scrollIntoView({ block: "nearest", behavior });
    }
  }, [phase, current]);

  // When the case's conditions change from outside (Reset, a link), the tricks are offered again from the one they name.
  const signature = conditionsKey(conditions);
  const [seenSignature, setSeenSignature] = useState(signature);
  const [ownSignature, setOwnSignature] = useState<string | null>(null);
  if (signature !== seenSignature) {
    setSeenSignature(signature);
    if (signature !== ownSignature) {
      setPhase("pick");
      setCurrent(Math.max(0, roundFor(conditions)));
      stage.reset();
    }
  }

  /** Marks the long runs in a list of beats: Skip ahead is offered from a run's start until its last check, and jumps there. */
  const withRuns = (beats: Beat[], found: RunSkip[]): Beat[] => beats.map((beat, index) => {
    const opens = found.find((item) => item.start === beat);
    if (opens) return { kind: "act", run: (_still, next) => { runs.current = [opens]; setSkippable(true); next(); } };
    const closes = found.find((item) => item.marker === beat);
    if (!closes) return beat;
    const rest = beats.slice(index + 1);
    closes.rest = rest;
    return { kind: "act", run: (_still, next) => { runs.current = []; setSkippable(false); next(); } };
  });
  /** Skip ahead: in a long run of checks, to its last check; otherwise past the line or the move that's playing. */
  const skipAhead = () => {
    const target = runs.current[0];
    if (!target) { skip(); return; }
    runs.current = [];
    setSkippable(false);
    resume();
    stage.setShown(target.state);
    stage.setLine(null);
    run(target.rest);
  };
  /** A trick: its conditions become the case's, the shop starts fresh, and the scene plays to the question. */
  const begin = (index: number) => {
    engaged.current = true;
    reveal.current = true;
    const next = rounds[index];
    setOwnSignature(conditionsKey({ ...conditions, ...next.conditions }));
    const changed = Object.fromEntries(Object.entries(next.conditions).filter(([key, value]) => conditions[key] !== value));
    if (Object.keys(changed).length) {
      if (onChanges) onChanges(changed);
      else for (const [key, value] of Object.entries(changed)) onChange(key, value);
    }
    const found: RunSkip[] = [];
    const before = scriptOf(openingFor(next, !openingSeen.current), { world: [], shown: emptyShown, said: "", beats: [] }, { hide: next.asks, reveal: false, runs: found });
    const later = scriptOf(next.after, before, { hide: next.asks, reveal: true, runs: found });
    pending.current = withRuns([...later.beats, { kind: "reveal" }], found);
    runs.current = [];
    setCurrent(index);
    currentRef.current = index;
    setGuess(null);
    setProofOpen(null);
    setSkippable(false);
    stage.reset(200);
    setPhase("play");
    play("ui.key-on");
    run(withRuns([...before.beats, { kind: "ask" }], found));
  };

  /** The visitor's answer: the scene plays on through iYup's rules to the result. */
  const answer = (choice: string) => {
    if (phase !== "ask") return;
    engaged.current = true;
    verdict.current = choice === rightAnswer;
    setGuess(choice);
    setTried((list) => (list.includes(round.id) ? list : [...list, round.id]));
    setPhase("play");
    proceed(pending.current);
  };

  const toTricks = () => { engaged.current = true; reveal.current = true; runs.current = []; setSkippable(false); setPhase("pick"); stage.reset(200); };

  /* What the world shows. */
  const { width, scale } = frame;
  const worldWidth = W * scale;
  const at = (box: Box): CSSProperties => ({ left: box.x * scale, top: box.y * scale, width: box.w * scale, height: box.h * scale });
  const rightLabel = round.choices.find((choice) => choice.id === rightAnswer)?.label ?? "";
  const guessLabel = round.choices.find((choice) => choice.id === guess)?.label ?? "";
  const echo = guess !== null && !right && guess === round.basicAnswer(end);
  const compare = round.compare(end);
  const stamp = line?.entry ? { tone: line.entry.tone, text: technical ? line.entry.technical : line.entry.word } : null;
  const lineText = line ? (technical && line.entry?.technicalText ? line.entry.technicalText : line.text) : "";
  const suggested = (() => {
    const from = Math.max(0, roundFor(conditions));
    for (let offset = 0; offset < rounds.length; offset += 1) {
      const index = (from + offset) % rounds.length;
      if (!tried.includes(rounds[index].id)) return index;
    }
    return from;
  })();
  const nextIndex = (() => {
    for (let offset = 1; offset <= rounds.length; offset += 1) {
      const index = (current + offset) % rounds.length;
      if (!tried.includes(rounds[index].id)) return index;
    }
    return (current + 1) % rounds.length;
  })();
  const hidden = (reading: Reading) => shown.hidden.includes(reading);
  const pagerSprite: MonitorObjectName = shown.pager?.firing && !shown.pager.muted && !hidden("pager") ? (shown.pager.severity === "critical" ? "pager-page" : "pager-warn") : "pager";
  const actor = (who: string, box: Box, sprite: ReactNode) => <span aria-hidden="true" className="pw-actor" data-actor={who} key={who} style={at(box)}>{sprite}</span>;
  const watchText = (region: Region) => {
    if (shown.asleep.includes(region)) return technical ? "unreachable" : "quiet";
    const watch = shown.watch[region];
    if (!watch) return technical ? "no sample" : "not timed yet";
    if (technical) return `${watch.answer === "quick" || watch.answer === "slow" ? "ok" : watch.answer === "closed" ? "http_5xx" : "body_mismatch"} ${watch.ms}ms${watch.knocks > 1 ? ` attempts=${watch.knocks}` : ""}${watch.slow ? " slow" : ""}`;
    const knocked = watch.knocks > 1 ? `, after ${watch.knocks} knocks` : "";
    return watch.answer === "quick" || watch.answer === "slow" ? `${seconds(watch.ms)}${watch.slow ? ", slow" : ""}` : `${heardWord[watch.answer]}${knocked}`;
  };

  return (
    <div className="pay-world monitor-world" data-phase={phase} data-technical={technical || undefined} data-world="monitor">
      <div className="pw-frame" ref={frameBox}>
        <div className="pw-hud">
          {phase === "pick" ? (
            <p className="pw-goal"><b>Try to fool the monitor.</b></p>
          ) : (
            <>
              <span className="pw-chip" data-chip="clock"><MonitorObject name="icon-watch" size={32} /><span><small>{technical ? "Check time" : "Clock"}</small><b>{shown.n === null ? (technical ? "no checks" : "not started") : clockOf(shown.n)}</b></span></span>
              {(["lab-a", "lab-b"] as const).map((region) => (
                <span className="pw-chip" data-chip={region} data-slow={shown.watch[region]?.slow || undefined} key={region}>
                  <MonitorObject name={region === "lab-a" ? "inspector-a" : shown.asleep.includes(region) ? "inspector-b-off" : "inspector-b"} size={16} />
                  <span><small>{technical ? `${region} probe, retries: ${CHECK_RETRIES}` : `${region}'s stopwatch`}</small><b key={`${shown.n}-${region}`}>{watchText(region)}</b></span>
                </span>
              ))}
            </>
          )}
        </div>

        <div className="pw-view" ref={view} style={{ height: H * scale }} {...stage.viewProps}>
          <div className="pw-world" style={{ width: worldWidth, height: H * scale, transform: `translateX(${camera}px)` }}>
            <svg aria-hidden="true" className="pw-ground" overflow="visible" preserveAspectRatio="none" shapeRendering="crispEdges" viewBox={`0 0 ${W} ${H}`}>
              <defs>
                <GroundTiles prefix="mw" />
              </defs>
              {/* The sky, the street the shop and the inspectors stand on, and iYup's room with the board and the pager. */}
              <rect fill={pixelPalette.w} height="64" width={W + 800} x="-400" />
              <rect fill={pixelPalette.g} height="4" width="676" x="-400" y="60" />
              <rect fill="url(#mw-stone)" height="104" width="676" x="-400" y="64" />
              <rect fill={pixelPalette.b} fillOpacity="0.35" height="56" width="644" x="276" y="8" />
              <rect fill={pixelPalette.B} height="4" width="644" x="276" y="60" />
              <rect fill="url(#mw-tiles)" height="104" width="644" x="276" y="64" />
              {(["lab-a", "lab-b"] as const).flatMap((region) => [
                <polyline className="pw-line" data-active={activeLine === "knock" || undefined} data-line="knock" data-lane={region} fill="none" key={`knock-${region}`} points={knockLine[region].map((spot) => `${spot.x},${spot.y}`).join(" ")} />,
                <polyline className="pw-line" data-active={(activeLine === "radio" && !shown.asleep.includes(region)) || undefined} data-line="radio" data-lane={region} data-silent={shown.asleep.includes(region) || undefined} fill="none" key={`radio-${region}`} points={radioLine[region].map((spot) => `${spot.x},${spot.y}`).join(" ")} />,
              ])}
              <polyline className="pw-line" data-active={activeLine === "pager" || undefined} data-line="pager" fill="none" points={pagerLine.map((spot) => `${spot.x},${spot.y}`).join(" ")} />
            </svg>

            {actor("shop", place.shop, <MonitorSprite name="shop" />)}
            {actor("lab-a", place["lab-a"], <MonitorSprite name="inspector-a" />)}
            {actor("lab-b", place["lab-b"], <MonitorSprite name={shown.asleep.includes("lab-b") ? "inspector-b-off" : "inspector-b"} />)}
            {actor("board", place.board, <MonitorSprite name="board" />)}
            <span aria-hidden="true" className="pw-actor" data-actor="pager" data-ringing={pagerSprite !== "pager" || undefined} style={at(place.pager)}><MonitorSprite name={pagerSprite} /></span>

            {/* The board's screen: its headline and what it holds for each region. */}
            <div aria-label={technical ? "target_status" : "iYup's board"} className="mw-board" role="group" style={{ left: (place.board.x + 6) * scale, top: (place.board.y + 6) * scale, width: (place.board.w - 12) * scale }}>
              {hidden("board") ? <b className="mw-headline" data-hidden>?</b> : shown.board ? (
                <>
                  <b className="mw-headline" data-tone={verdictTone[shown.board.verdict]} key={shown.board.headline}>{technical ? shown.board.technical : shown.board.headline}</b>
                  <ul className="mw-regions">
                    {shown.board.regions.map((region) => <li data-heard={region.heard} key={region.region}><b>{region.region}</b> {technical ? region.technical : heardWord[region.heard]}</li>)}
                  </ul>
                </>
              ) : <b className="mw-headline" data-empty>{technical ? "no data" : "waiting"}</b>}
            </div>

            {/* The pager: a step for each check the alert's condition has held, toward the rule's time. */}
            <div aria-label={technical ? "alerts" : "The pager"} className="mw-pager" role="group" style={{ left: (place.pager.x - 22) * scale, top: (place.pager.y + place.pager.h + 2) * scale, width: (place.pager.w + 44) * scale }}>
              {hidden("pager") ? <b data-hidden>?</b> : shown.pager ? (
                <>
                  <span aria-hidden="true" className="mw-steps">
                    {Array.from({ length: shown.pager.of }, (_, index) => <span data-filled={index < shown.pager!.filled || undefined} key={index} />)}
                  </span>
                  <b data-tone={shown.pager.firing ? (shown.pager.severity === "critical" ? "adverse" : "uncertain") : undefined}>{technical ? shown.pager.technical : `${shown.pager.word}: ${shown.pager.firing ? "ringing" : `${shown.pager.filled} of ${shown.pager.of}`}`}</b>
                </>
              ) : <b data-empty>{technical ? "no alerts pending" : "No alerts"}</b>}
            </div>

            {moves.map((move) => <MoveSprite key={move.key} move={move} scale={scale} sprite={(name) => <MonitorSprite name={name} />} />)}

            {line && line.speaker !== "narrator" ? (
              <Bubble hit={line.entry?.tone === "adverse"} key={`line-${line.key}`} name={speakerName[line.speaker]} speaker={line.speaker} stamp={stamp?.text ? { tone: stamp.tone, text: stamp.text } : null} style={bubblePlacement(speakerAt[line.speaker], scale, width, camera, line.speaker === "pager" ? place.board.x + place.board.w + 4 : undefined)} text={lineText} turn={line.turn} />
            ) : null}
          </div>
          {line?.speaker === "narrator" ? <p className="pw-narration" key={`line-${line.key}`}>{line.text}</p> : null}
        </div>

        <div className="pw-band" ref={band}>
          {phase === "pick" ? (
            <TrickCards
              hand={<PixelObject className="pw-option-hand" name="hand-left" size={32} />}
              label="Pick a trick"
              onPick={begin}
              options={rounds.map((option) => ({ id: option.id, title: option.trick, hint: option.hint, icon: trickIcon[option.id] }))}
              suggested={suggested}
              tick={<PixelObject className="pw-trick-tick" name="tick" size={32} />}
              tried={tried}
            />
          ) : phase === "ask" ? (
            <AskBand choices={round.choices} onAnswer={answer} question={round.question} />
          ) : phase === "result" ? (
            <div className="pw-result" data-right={right || undefined}>
              <p className="pw-verdict">{right ? "Right." : notQuite(rightLabel)}</p>
              <p className="pw-why">{round.why}</p>
              {echo ? <p className="pw-echo">{echoNote(comparison)}</p> : null}
              <div className="pw-compare">
                <span className="pw-compare-measure">{compare.measure}</span>
                <span className="pw-compare-side" data-side="basic"><small>{comparison} (comparison)</small><b>{compare.basic}</b></span>
                <span className="pw-compare-side" data-side="system"><small>iYup</small><b>{compare.iyup}</b></span>
              </div>
              <div className="pw-result-actions">
                <button aria-expanded={showProof} className="sim-secondary" onClick={() => setProofOpen(!showProof)} type="button">How iYup decided</button>
                <button className="sim-primary" data-primary onClick={() => begin(nextIndex)} type="button">{tried.length >= rounds.length ? "Play again" : "Next trick"}: {rounds[nextIndex].trick.toLowerCase()}<ChevronIcon direction="right" /></button>
              </div>
            </div>
          ) : guess !== null ? (
            // The guess stays pressed where it was tapped, and the playing band comes in under it.
            <AskBand
              after={<PlayingBand idle={!skippable && !line && !moves.length} note={guessNote(guessLabel)} onPause={pause} onResume={resume} onSkip={skipAhead} paused={paused} />}
              choices={round.choices}
              chosen={guess}
              onAnswer={answer}
              question={round.question}
            />
          ) : (
            <PlayingBand idle={!skippable && !line && !moves.length} note={round.trick} onPause={pause} onResume={resume} onSkip={skipAhead} paused={paused} />
          )}
        </div>

        {showProof ? (
          <RepoProof
            answerLabel="What iYup answered"
            codeUrl={iyupCodeLink}
            compareNote={`“${comparison}” is the site’s comparison, not code from the repo: it checks only whether lab-b answered and pages on the first failure.`}
            inputLabel="What each region saw"
            lead="How iYup decided, from the iYup repo:"
            proof={round.proof}
            title="How iYup decided"
          />
        ) : null}
      </div>

      <div className="pw-actions">
        {phase !== "pick" ? <button className="sim-secondary" onClick={toTricks} type="button"><StartOverIcon />All tricks</button> : null}
        {phase === "pick" ? <button aria-expanded={showProof} className="sim-secondary" onClick={() => setProofOpen(!showProof)} type="button">How iYup decided</button> : null}
        {!isDefault && onReset ? <button className="sim-secondary" onClick={onReset} type="button"><ResetIcon />Reset</button> : null}
        {technicalKey}
      </div>

      <p aria-live="polite" className="sr-only">
        {phase === "ask"
          ? round.question
          : phase === "result"
            ? `${right ? "Right." : notQuite(rightLabel)} ${round.why}${echo ? ` ${echoNote(comparison)}` : ""} ${compare.measure}: ${lowerFirst(comparison)}, ${lowerFirst(compare.basic)}; iYup, ${lowerFirst(compare.iyup)}.`
            : guess !== null && !line ? guessNote(guessLabel)
            : line ? `${line.speaker === "narrator" ? "" : `${speakerName[line.speaker]}: `}${lineText}` : ""}
      </p>
    </div>
  );
}
