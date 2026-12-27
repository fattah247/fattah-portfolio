"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronIcon, ResetIcon, StartOverIcon } from "./icons";
import { GateObject, GateSprite } from "./gate-sprites";
import { PixelObject, PixelSprite } from "./pixel-objects";
import {
  along,
  AskBand,
  away,
  Bubble,
  bubblePlacement,
  conditionsKey,
  echoNote,
  GroundTiles,
  guessNote,
  notQuite,
  holdFor,
  into,
  MoveSprite,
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
import { deviceProofFor, trustgateCodeLink } from "../lib/device-proof";
import { deviceChecks, type DeviceAssessment, type GateDecision, type Signing } from "../lib/device-risk";
import { doorWord, gateRoundFor, gateRounds, logEntry, openingPhone, questionFor, type GateRoundId } from "../lib/gate-rounds";
import { comparisonName, scenarios } from "../lib/scenarios";

/* ------------------------------------------------------------------ The map */

/**
 * The club door, left to right as the repo runs a payment: phone, scanner (its checks), bouncer
 * (the server) with the house rules, the door's screen-lock pad, inside. The logbook is in the top band.
 */
const W = 560;
// The scene starts where the walls do: no empty sky above them, so the band and its choices sit higher.
const H = 168;

const place = {
  customerStart: { x: 8, y: 100, w: 32, h: 48 },
  customer: { x: 128, y: 100, w: 32, h: 48 },
  scanner: { x: 124, y: 80, w: 40, h: 72 },
  bouncer: { x: 256, y: 96, w: 32, h: 48 },
  sign: { x: 296, y: 84, w: 32, h: 32 },
  pad: { x: 352, y: 108, w: 16, h: 16 },
  door: { x: 380, y: 80, w: 32, h: 64 },
} satisfies Record<string, Box>;

/** The phone's report of its checks, through the scanner to the bouncer. */
const scanLine: Point[] = [{ x: 152, y: 118 }, { x: 196, y: 118 }, { x: 196, y: 106 }, { x: 258, y: 106 }];
/** The payment's envelope: from the bouncer past the screen-lock pad, through the door, inside. */
const envelopeLine: Point[] = [{ x: 288, y: 136 }, { x: 360, y: 136 }, { x: 396, y: 136 }, { x: 480, y: 136 }];

type Person = "customer" | "bouncer" | "phone";
const speakerAt: Record<Person, Point> = {
  // Above the scanner's reading, which sits left of the arch, so a bubble here never covers it.
  customer: { x: 144, y: 62 },
  bouncer: { x: 272, y: 94 },
  phone: { x: 144, y: 62 },
};
const speakerName: Record<Person, string> = { customer: "Customer", bouncer: "Bouncer (the server)", phone: "The phone" };
const trickIcon: Record<GateRoundId, ReactNode> = {
  weak: <GateObject name="phone" size={32} />,
  serious: <PixelObject name="cross" size={32} />,
  pile: <PixelObject name="coin" size={32} />,
  wait: <GateObject name="id-pad" size={32} />,
};

/** The pace, in ms: a report and an envelope crossing slowly enough to follow. */
export const gatePace = { walk: 1200, scan: 1800, envelope: 2000, pad: 500 } as const;

const decisionCue = { ALLOW: "pol.let-through", "REQUIRE CONFIRMATION": "pol.ask-to-confirm", BLOCK: "pol.block" } as const satisfies Record<GateDecision, CueId>;

/** What the readings show: the checks the scanner lit, the server's answer, the pad, how it was signed, and the logbook. */
type Gate = { lit: string[]; decision: GateDecision | null; pad: boolean; signed: Signing | null; log: Array<GateDecision | "SENT" | "STOPPED"> };
const emptyGate: Gate = { lit: [], decision: null, pad: false, signed: null, log: [] };

type Beat = StageBeat<Person, GateDecision, Gate, string>;
type Acts = { walk: Beat; leave: Beat; padOn: Beat };

const points = (score: number) => `${score} ${score === 1 ? "point" : "points"}`;
const scoreOf = (lit: string[]) => deviceChecks.filter((check) => lit.includes(check.id)).reduce((total, check) => total + (check.severity === "HIGH" ? 3 : check.severity === "MEDIUM" ? 2 : 1), 0);

/** The bouncer's word on a phone, from the server's decision and its reason. */
function bouncerSays(run: DeviceAssessment) {
  if (run.decision === "ALLOW") return `${points(run.score)}. Come in.`;
  if (run.decision === "REQUIRE CONFIRMATION") return `${points(run.score)}. Show me your screen lock.`;
  return run.reason.kind === "severe" ? "A serious check. You're not coming in." : `${points(run.score)}. You're not coming in.`;
}

/** The phone comes to the door: it walks to the scanner, says it wants to pay, and its report crosses to the bouncer, lighting its checks. */
function arrival(run: DeviceAssessment, from: Gate, acts: Acts): { beats: Beat[]; state: Gate } {
  const step = gatePace.scan / (run.found.length + 1);
  let state = from;
  const lands = run.found.map((check, index) => {
    state = { ...state, lit: [...state.lit, check.id] };
    return { at: Math.round(step * (index + 1)), state, cue: `pol.rule-${Math.min(4, index + 1)}` as CueId };
  });
  const report: Move = { key: `scan-${run.found.map((check) => check.id).join("-") || "clean"}`, object: "report", size: 22, frames: [...along(scanLine, 0, gatePace.scan), ...into(scanLine.at(-1)!, gatePace.scan)] };
  return {
    beats: [acts.walk, { kind: "say", speaker: "customer", text: "I'd like to pay.", hold: holdFor("I'd like to pay.") }, { kind: "move", focus: 200, line: "scan", moves: [report], lands }],
    state,
  };
}

/** The server's answer at the door, and what follows it: the envelope goes in, waits on the pad, or is turned away. */
function answerBeats(run: DeviceAssessment, from: Gate, acts: Acts): { beats: Beat[]; state: Gate } {
  let state: Gate = { ...from, decision: run.decision, log: [...from.log, run.decision] };
  const said = bouncerSays(run);
  const beats: Beat[] = [
    { kind: "say", speaker: "bouncer", text: said, entry: run.decision, hold: holdFor(said) },
    { kind: "show", state, cue: decisionCue[run.decision] },
  ];
  if (run.decision === "BLOCK") {
    state = { ...state, signed: "NOTHING SIGNED" };
    beats.push({ kind: "move", focus: 280, line: "envelope", moves: [{ key: "envelope-away", object: "envelope", size: 20, frames: [{ ...envelopeLine[0], at: 0 }, ...away(envelopeLine[0], 0)] }], lands: [{ at: 300, state, cue: "ui.key-off" }] });
    return { beats, state };
  }
  if (run.decision === "REQUIRE CONFIRMATION") {
    beats.push({ kind: "say", speaker: "customer", text: "Here's my screen lock.", hold: holdFor("Here's my screen lock.") }, acts.padOn);
    state = { ...state, pad: true };
  }
  const signed: Gate = { ...state, signed: run.signing, log: run.decision === "REQUIRE CONFIRMATION" ? [...state.log, "SENT"] : state.log };
  beats.push({ kind: "move", focus: 400, line: "envelope", moves: [{ key: "envelope-in", object: "envelope", size: 20, frames: [...along(envelopeLine, 0, gatePace.envelope), ...into(envelopeLine.at(-1)!, gatePace.envelope)] }], lands: [{ at: gatePace.envelope, state: signed, cue: "pol.let-through" }] });
  return { beats, state: signed };
}

/** The waiting phone changes, then the person confirms: the phone checks itself again before signing. */
function waitBeats(round: (typeof gateRounds)[number], from: Gate, acts: Acts): { before: Beat[]; after: Beat[]; state: Gate } {
  const meanwhile = round.meanwhile!;
  const asked = answerBeats({ ...round.run, decision: "REQUIRE CONFIRMATION" }, from, acts);
  // Only the bouncer's ask and the logbook line play before the question; the screen lock comes after.
  const before = asked.beats.slice(0, 2);
  let state: Gate = { ...from, decision: "REQUIRE CONFIRMATION", log: [...from.log, "REQUIRE CONFIRMATION"] };
  const change = "While it waits, a debugger attaches to the phone.";
  state = { ...state, lit: [...state.lit, ...meanwhile.found] };
  before.push({ kind: "say", speaker: "narrator", text: change, hold: holdFor(change) }, { kind: "show", state, cue: "pol.rule-4" });
  const stopped = meanwhile.confirmation.outcome === "BLOCKED";
  const recheck = stopped ? "I checked myself again: a debugger is attached. I won't sign this." : "I checked myself again: nothing new. Signing.";
  const end: Gate = { ...state, pad: true, signed: meanwhile.confirmation.signing, log: [...state.log, stopped ? "STOPPED" : "SENT"] };
  const after: Beat[] = [
    { kind: "say", speaker: "customer", text: "Here's my screen lock.", hold: holdFor("Here's my screen lock.") },
    acts.padOn,
    stopped
      ? { kind: "move", focus: 360, line: "envelope", moves: [{ key: "envelope-stopped", object: "envelope", size: 20, frames: [...along(envelopeLine.slice(0, 2), 0, gatePace.envelope / 2), ...away(envelopeLine[1], gatePace.envelope / 2)] }], lands: [{ at: gatePace.envelope / 2, state: end, cue: "pol.block" }] }
      : { kind: "move", focus: 400, line: "envelope", moves: [{ key: "envelope-in", object: "envelope", size: 20, frames: [...along(envelopeLine, 0, gatePace.envelope), ...into(envelopeLine.at(-1)!, gatePace.envelope)] }], lands: [{ at: gatePace.envelope, state: end, cue: "pol.let-through" }] },
    { kind: "say", speaker: "phone", text: recheck, hold: holdFor(recheck), stay: true },
  ];
  return { before, after, state };
}

/* -------------------------------------------------------------------- World */

type Phase = "pick" | "play" | "ask" | "result";
const comparison = comparisonName(scenarios.find((scenario) => scenario.slug === "trustgate")!);
/** The outcome at the door, in either voice, for the result's two sides. */
const outcomeWord = (round: (typeof gateRounds)[number], technical: boolean) => {
  if (round.meanwhile) return technical ? `${round.meanwhile.confirmation.event}` : round.meanwhile.confirmation.outcome === "BLOCKED" ? "Stopped before signing" : "Confirmed and sent";
  if (round.run.decision === "REQUIRE CONFIRMATION") return technical ? "REQUIRE_CONFIRMATION → STEP-UP KEY" : "Screen lock, then sent";
  return technical ? doorWord[round.run.decision].technical : doorWord[round.run.decision].plain;
};
const logWord = (entry: Gate["log"][number], technical: boolean) => {
  if (entry === "SENT") return technical ? "SENSITIVE_ACTION_ALLOWED_AFTER_CONFIRMATION" : "Confirmed and sent";
  if (entry === "STOPPED") return technical ? "SENSITIVE_ACTION_BLOCKED" : "Stopped before signing";
  return logEntry(entry, technical);
};

/**
 * Case 03's world, "try to get a risky payment past the door": each round asks what the bouncer
 * (the server) will do, plays it through TrustGate's rules, and sets it beside the comparison.
 */
export function GateWorld({ conditions, isDefault, onChange, onChanges, onReset, technical, technicalKey }: WorldProps) {
  const [phase, setPhase] = useState<Phase>("pick");
  const [current, setCurrent] = useState(() => Math.max(0, gateRoundFor(conditions)));
  const [guess, setGuess] = useState<string | null>(null);
  const [tried, setTried] = useState<string[]>([]);
  const [heldLog, setHeldLog] = useState<Gate["log"] | null>(null);
  const [proofOpen, setProofOpen] = useState<boolean | null>(null);
  const [walking, setWalking] = useState(false);
  const [atScanner, setAtScanner] = useState(false);
  const [padLit, setPadLit] = useState(false);
  const frameBox = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  const reveal = useRef(false);
  const openingSeen = useRef(false);
  const middle = useRef<Gate>(emptyGate);
  const pending = useRef<Beat[]>([]);
  const verdict = useRef(false);
  const engaged = useRef(false);
  const stage = useStage<Person, GateDecision, Gate, string>({
    empty: emptyGate,
    onAsk: () => { openingSeen.current = true; setPhase("ask"); },
    onReveal: () => { setPhase("result"); stage.play(verdict.current ? "ui.key-on" : "ui.key-off"); },
    speakerX: (speaker) => speakerAt[speaker].x,
    startX: 140,
    keepWhole: [[place.bouncer.x, place.bouncer.x + place.bouncer.w]],
    view,
    worldWidth: W,
  });
  const { activeLine, camera, frame, later, line, moves, pause, paused, play, proceed, resume, run, setFocusX, shown, skip } = stage;
  const acts: Acts = {
    walk: { kind: "act", run: (still, next) => {
      stage.setLine(null);
      setFocusX(120);
      setAtScanner(true);
      if (still) { next(); return; }
      setWalking(true);
      later(gatePace.walk, () => { setWalking(false); next(); });
      return () => setWalking(false);
    } },
    leave: { kind: "act", run: (_still, next) => { setAtScanner(false); setPadLit(false); stage.setShown(emptyGate); setFocusX(140); next(); } },
    padOn: { kind: "act", run: (still, next) => { setPadLit(true); setFocusX(360); if (still) next(); else later(gatePace.pad, next); } },
  };

  const round = gateRounds[current];
  const right = guess === round.answer;
  const question = questionFor(round, tried);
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
      setCurrent(Math.max(0, gateRoundFor(conditions)));
      stage.reset();
      setAtScanner(false);
      setPadLit(false);
    }
  }

  /** A trick: its phone becomes the case's, the door starts fresh, and the scene plays to the question. */
  const begin = (index: number) => {
    engaged.current = true;
    reveal.current = true;
    const next = gateRounds[index];
    setOwnSignature(conditionsKey({ ...conditions, ...next.conditions }));
    const changed = Object.fromEntries(Object.entries(next.conditions).filter(([key, value]) => conditions[key] !== value));
    if (Object.keys(changed).length) {
      if (onChanges) onChanges(changed);
      else for (const [key, value] of Object.entries(changed)) onChange(key, value);
    }
    const beats: Beat[] = [];
    // The first visit opens on a clean phone walking in, so normal is seen before the trick.
    if (!openingSeen.current) {
      const first = "First, a clean phone, so you see a normal visit.";
      beats.push({ kind: "say", speaker: "narrator", text: first, hold: holdFor(first) });
      const came = arrival(openingPhone, emptyGate, acts);
      const went = answerBeats(openingPhone, came.state, acts);
      const now = "Now try to get a risky payment past the door.";
      beats.push(...came.beats, ...went.beats, { kind: "say", speaker: "narrator", text: now, hold: holdFor(now) }, acts.leave);
    }
    const came = arrival(next.run, emptyGate, acts);
    beats.push(...came.beats);
    if (next.meanwhile) {
      const waiting = waitBeats(next, came.state, acts);
      beats.push(...waiting.before);
      pending.current = waiting.after;
    } else {
      pending.current = answerBeats(next.run, came.state, acts).beats;
    }
    middle.current = came.state;
    setCurrent(index);
    setGuess(null);
    setHeldLog(null);
    setProofOpen(null);
    stage.reset(140);
    setWalking(false);
    setAtScanner(false);
    setPadLit(false);
    setPhase("play");
    play("ui.key-on");
    // The question is the bouncer's call, or for the waiting phone the screen lock, so the camera shows it.
    run([...beats, { kind: "ask", focus: next.meanwhile ? place.pad.x : speakerAt.bouncer.x }]);
  };

  /** The visitor's answer: the scene plays on through TrustGate's rules to the result. */
  const answer = (choice: string) => {
    if (phase !== "ask") return;
    engaged.current = true;
    verdict.current = choice === round.answer;
    setGuess(choice);
    setHeldLog(shown.log);
    setTried((list) => (list.includes(round.id) ? list : [...list, round.id]));
    setPhase("play");
    proceed([...pending.current, { kind: "reveal" }]);
  };

  const toTricks = () => { engaged.current = true; reveal.current = true; setPhase("pick"); stage.reset(140); setAtScanner(false); setPadLit(false); };

  /* What the world shows. */
  const { width, scale } = frame;
  const worldWidth = W * scale;
  const at = (box: Box): CSSProperties => ({ left: box.x * scale, top: box.y * scale, width: box.w * scale, height: box.h * scale });
  const score = scoreOf(shown.lit);
  const level = score === 0 && !shown.lit.length ? null : shown.lit.some((id) => deviceChecks.find((check) => check.id === id)?.severity === "HIGH") || score >= 5 ? "HIGH" : score >= 2 ? "MEDIUM" : "LOW";
  // What the logbook said when the guess was made, until the play reaches the result.
  const lastLog = (phase === "play" && heldLog ? heldLog : shown.log).at(-1);
  const stamp = line?.entry ? { tone: doorWord[line.entry].tone, text: technical ? doorWord[line.entry].technical : doorWord[line.entry].plain } : null;
  const suggested = (() => {
    const from = Math.max(0, gateRoundFor(conditions));
    for (let offset = 0; offset < gateRounds.length; offset += 1) {
      const index = (from + offset) % gateRounds.length;
      if (!tried.includes(gateRounds[index].id)) return index;
    }
    return from;
  })();
  const nextIndex = (() => {
    for (let offset = 1; offset <= gateRounds.length; offset += 1) {
      const index = (current + offset) % gateRounds.length;
      if (!tried.includes(gateRounds[index].id)) return index;
    }
    return (current + 1) % gateRounds.length;
  })();
  const rightLabel = round.choices.find((choice) => choice.id === round.answer)?.label ?? "";
  const guessLabel = round.choices.find((choice) => choice.id === guess)?.label ?? "";
  const echoed = !right && round.basicAnswer !== undefined && guess === round.basicAnswer;
  const proof = deviceProofFor(round.run, round.meanwhile?.confirmation ?? null);
  const bubbleStyle = !line || line.speaker === "narrator"
    ? undefined
    : bubblePlacement(line.speaker === "customer" && !atScanner ? { x: 24, y: 62 } : speakerAt[line.speaker], scale, width, camera);
  // The reading sits left of the arch and is held inside the view, so the camera never clips it.
  const readingWidth = 160;
  const actor = (who: string, box: Box, sprite: ReactNode, extra?: ReactNode) => (
    <span aria-hidden="true" className="pw-actor" data-actor={who} key={who} style={at(box)}>{sprite}{extra}</span>
  );

  return (
    <div className="pay-world gate-world" data-phase={phase} data-technical={technical || undefined} data-world="gate">
      <div className="pw-frame" ref={frameBox}>
        <div className="pw-hud">
          {phase === "pick" ? (
            <p className="pw-goal"><b>Try to get a risky payment past the door.</b> The bouncer is TrustGate&rsquo;s server; the house rules are its own.</p>
          ) : (
            <>
              <span className="pw-chip" data-chip="trick">{trickIcon[round.id]}<span><small>Trick</small><b>{round.trick}</b></span></span>
              <span className="pw-chip" data-chip="points"><GateObject name="phone" size={32} /><span><small>{technical ? "Score" : "The phone's checks"}</small><b key={`${score}-${level}-${phase}`}>{level ? (technical ? `${score} · ${phase === "ask" ? "?" : level}` : `${points(score)}, ${phase === "ask" ? "?" : `${level.toLowerCase()} risk`}`) : "not read yet"}</b></span></span>
              <span className="pw-chip" data-chip="log"><GateObject name="envelope" size={32} /><span><small>{technical ? "Activity log" : "The phone's logbook"}</small><b key={lastLog ?? "none"}>{lastLog ? logWord(lastLog, technical) : "nothing yet"}</b></span></span>
            </>
          )}
        </div>

        <div className="pw-view" ref={view} style={{ height: H * scale }} {...stage.viewProps}>
          <div className="pw-world" style={{ width: worldWidth, height: H * scale, transform: `translateX(${camera}px)` }}>
            <svg aria-hidden="true" className="pw-ground" overflow="visible" preserveAspectRatio="none" shapeRendering="crispEdges" viewBox={`0 0 ${W} ${H}`}>
              <defs>
                <GroundTiles prefix="gw" />
              </defs>
              <rect fill="#ffffff" height="8" width={W + 800} x="-400" />
              {/* The street, the door's mat, the club's wall and its floor inside. */}
              <rect fill="#d9ecfa" height="56" width="636" x="-400" y="8" />
              <rect fill="#b9d6ec" height="4" width="636" x="-400" y="60" />
              <rect fill="url(#gw-floor)" height="104" width="636" x="-400" y="64" />
              <rect fill="url(#gw-tiles)" height="104" width="176" x="236" y="64" />
              <rect fill="#d9ecfa" height="56" width="176" x="236" y="8" />
              <rect fill="#b9d6ec" height="4" width="176" x="236" y="60" />
              <rect fill="#c9dcff" height="56" width="548" x="412" y="8" />
              <rect fill="#8fb0f5" height="4" width="548" x="412" y="60" />
              <rect fill="url(#gw-grass)" height="104" width="548" x="412" y="64" />
              {([["scan", scanLine], ["envelope", envelopeLine]] as const).map(([name, path]) => (
                <polyline className="pw-line" data-active={activeLine === name || undefined} data-line={name} fill="none" key={name} points={path.map((spot) => `${spot.x},${spot.y}`).join(" ")} />
              ))}
            </svg>

            {actor("customer", atScanner ? place.customer : place.customerStart, <PixelSprite key={walking ? "walking" : "still"} name={walking ? "customer-walk-b" : "customer-walk-a"} />, walking ? <WalkFrom from={place.customerStart} scale={scale} to={place.customer} /> : null)}
            {actor("scanner", place.scanner, <GateSprite name="scanner" />)}
            {actor("bouncer", place.bouncer, <GateSprite name="bouncer" />)}
            {actor("sign", place.sign, <GateSprite name="sign" />)}
            <span aria-hidden="true" className="pw-prop" data-lit={padLit || undefined} data-prop="pad" style={at(place.pad)}><GateSprite name="id-pad" /></span>
            {actor("door", place.door, <GateSprite name="door" />)}

            {/* The scanner's reading: each of the phone's checks it found, with the points it adds. */}
            <div aria-label={technical ? "signals" : "What the scanner found"} className="pw-notebook" role="list" style={{ left: Math.max((place.scanner.x - 4) * scale - readingWidth, -camera + 8), maxWidth: readingWidth, right: "auto", top: 64 * scale }}>
              <span aria-hidden="true" className="pw-notebook-title">{technical ? "signals" : "Scanner"}</span>
              {shown.lit.length ? shown.lit.map((id) => {
                const check = deviceChecks.find((item) => item.id === id)!;
                const add = check.severity === "HIGH" ? 3 : check.severity === "MEDIUM" ? 2 : 1;
                return <span className="pw-note" key={id} role="listitem">{technical ? `${id} ${check.severity}(+${add})` : <><b>+{add}</b> {check.name}</>}</span>;
              }) : <span className="pw-note" data-empty role="listitem">{technical ? "none" : "nothing found"}</span>}
            </div>

            {moves.map((move) => <MoveSprite key={move.key} move={move} scale={scale} sprite={(name) => (name === "envelope" ? <GateSprite name="envelope" /> : <PixelSprite name="report" />)} />)}

            {line && line.speaker !== "narrator" ? (
              <Bubble hit={stamp?.tone === "adverse"} key={`line-${line.key}`} name={speakerName[line.speaker]} speaker={line.speaker} stamp={stamp} style={bubbleStyle} text={line.text} turn={line.turn} />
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
              options={gateRounds.map((option) => ({ id: option.id, title: option.trick, hint: option.hint, icon: trickIcon[option.id] }))}
              suggested={suggested}
              tick={<PixelObject className="pw-trick-tick" name="tick" size={32} />}
              tried={tried}
            />
          ) : phase === "ask" ? (
            <AskBand choices={round.choices} onAnswer={answer} question={question} />
          ) : phase === "result" ? (
            <div className="pw-result" data-right={right || undefined}>
              <p className="pw-verdict">{right ? "Right." : notQuite(rightLabel)}</p>
              <p className="pw-why">{round.why}</p>
              {echoed ? <p className="pw-echo">{echoNote(comparison)}</p> : null}
              <div className="pw-compare">
                <span className="pw-compare-measure">At the door</span>
                <span className="pw-compare-side" data-side="basic"><small>{comparison} (comparison)</small><b>{technical ? "BLOCK" : "Turned away"}</b></span>
                <span className="pw-compare-side" data-side="system"><small>TrustGate</small><b>{outcomeWord(round, technical)}</b></span>
              </div>
              <div className="pw-result-actions">
                <button aria-expanded={showProof} className="sim-secondary" onClick={() => setProofOpen(!showProof)} type="button">How TrustGate decided</button>
                <button className="sim-primary" data-primary onClick={() => begin(nextIndex)} type="button">{tried.length >= gateRounds.length ? "Play again" : "Next trick"}: {gateRounds[nextIndex].trick.toLowerCase()}<ChevronIcon direction="right" /></button>
              </div>
            </div>
          ) : guess !== null ? (
            <AskBand
              after={<PlayingBand idle={!line && !moves.length} note={guessNote(guessLabel)} onPause={pause} onResume={resume} onSkip={skip} paused={paused} />}
              choices={round.choices}
              chosen={guess}
              onAnswer={answer}
              question={question}
            />
          ) : (
            <PlayingBand idle={!line && !moves.length} note={round.trick} onPause={pause} onResume={resume} onSkip={skip} paused={paused} />
          )}
        </div>

        {showProof ? (
          <RepoProof
            answerLabel="What TrustGate answered"
            codeUrl={trustgateCodeLink}
            compareNote={`“${comparison}” is the site’s comparison, not code from the repo: it treats a single weak signal the same as a rooted phone.`}
            inputLabel="What the phone collected"
            lead="How TrustGate decided, from the TrustGate Android repo:"
            proof={proof}
            title="How TrustGate decided"
          />
        ) : null}
      </div>

      <div className="pw-actions">
        {phase !== "pick" ? <button className="sim-secondary" onClick={toTricks} type="button"><StartOverIcon />All tricks</button> : null}
        {phase === "pick" ? <button aria-expanded={showProof} className="sim-secondary" onClick={() => setProofOpen(!showProof)} type="button">How TrustGate decided</button> : null}
        {!isDefault && onReset ? <button className="sim-secondary" onClick={onReset} type="button"><ResetIcon />Reset</button> : null}
        {technicalKey}
      </div>

      <p aria-live="polite" className="sr-only">
        {phase === "ask" ? question : phase === "result" ? `${right ? "Right." : notQuite(rightLabel)} ${round.why}${echoed ? ` ${echoNote(comparison)}` : ""} ${comparison}: ${round.comparison}` : guess !== null && !line ? guessNote(guessLabel) : line ? `${line.speaker === "narrator" ? "" : `${speakerName[line.speaker]}: `}${line.text}` : ""}
      </p>
    </div>
  );
}

/** The customer's walk to the scanner, played on the sprite already standing there. */
function WalkFrom({ from, scale, to }: { from: Box; scale: number; to: Box }) {
  const ref = (element: HTMLSpanElement | null) => {
    const sprite = element?.parentElement;
    if (!sprite || typeof sprite.animate !== "function") return;
    const walk = sprite.animate([{ transform: `translate(${(from.x - to.x) * scale}px, ${(from.y - to.y) * scale}px)` }, { transform: "none" }], { duration: gatePace.walk, easing: "cubic-bezier(.65, 0, .35, 1)" });
    if (sprite.closest("[data-paused]")) walk.pause();
  };
  return <span aria-hidden="true" hidden ref={ref} />;
}
