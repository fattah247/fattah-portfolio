"use client";

import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { RAPID_PAYMENT_TRIES } from "../lib/lab";
import { answerDetail, LATE_MINUTES, lineBehind, minutes, openingDetail, sentenceOf, type Detail, type DetailSentence } from "../lib/lab-detail";
import { printed, TOTAL, type PaperRun } from "../lib/lab-run";
import { leaveSpring, pointerTrail, rubberband, springAt, springDuration, type Spring } from "../lib/motion";

/**
 * Where a paper is, as shares of the places break-it.css sets for each screen: 1 is all the way there.
 * `x` and `y` are the hand's pull in px.
 */
type Place = "in" | "below" | "aside" | "beside" | "pile" | "late";
type Pose = Record<Place | "x" | "y", number>;
const rest: Pose = { in: 0, below: 0, aside: 0, beside: 0, pile: 0, late: 0, x: 0, y: 0 };
const at = (part: Partial<Pose>): Pose => ({ ...rest, ...part });
const parts = Object.keys(rest) as Array<keyof Pose>;
const mix = (from: Pose, to: Pose, share: number) => Object.fromEntries(parts.map((part) => [part, from[part] + (to[part] - from[part]) * share])) as Pose;

type Stamp = "accepted" | "refused";
export type Sheet = {
  key: string;
  fan: number;
  hacked: boolean;
  old: boolean;
  /** The stuck-on total, and how far it has landed. */
  patch: { landed: number; total: number } | null;
  pose: Pose;
  stamp: Stamp | null;
  /** The "safe" sticker: how far it has landed, then how far it has fallen off. */
  sticker: { fallen: number; landed: number } | null;
  total: number;
  z: number;
};

type Step<T> = { t: number; value: T };
type Leg = { spring: Spring; t: number; to: Pose; velocity?: number };
type SheetPlan = {
  fan: number;
  from: Pose;
  hackedAt?: number;
  legs: Leg[];
  oldAt?: number;
  patch?: { t: number; total: number };
  shownAt: number;
  stamp: Array<Step<Stamp>>;
  sticker?: { falls: number; t: number };
  total: number;
  z: Array<Step<number>>;
};
export type ScenePlan = { asks: Array<Step<string | null>>; details: Array<Step<Detail>>; end: number; leaving: Sheet[]; reads: Array<Step<number>>; sayings: Array<Step<string>>; sheets: SheetPlan[]; stamps: Array<Step<boolean>> };

const never = Infinity;
const slide: Spring = { response: 0.5, damping: 1 };
const quick: Spring = { response: 0.3, damping: 1 };
const drift: Spring = { response: 1.4, damping: 1 };
const lay: Spring = { response: 0.5, damping: 0.95 };
const settle: Spring = { response: 0.45, damping: 0.78 };
const FRONT = 10;
/** The paper moves first; Technical details follow this much later. */
const DETAIL_LAG = 110;

/**
 * The whole scene from the run, in ms. `carry` is the paper already lying there, if it is the one
 * that goes in; without it a fresh one comes up while the old ones, `leaving`, go.
 */
export function planScene({ carry = null, leaving = [], run, throwSpeed = 0, total }: {
  carry?: Sheet | null;
  leaving?: Sheet[];
  run: PaperRun | null;
  /** How fast the paper was already going in when it was let go, in slot lengths per second. */
  throwSpeed?: number;
  total: number | null;
}): ScenePlan {
  const plan: ScenePlan = { asks: [], details: [], end: 0, leaving, reads: [], sayings: [], sheets: [], stamps: [] };
  const paper = (shownAt: number, amount: number, z: number, from: Pose): SheetPlan => {
    const sheet: SheetPlan = { fan: 0, from, legs: [], shownAt, stamp: [], total: amount, z: [{ t: 0, value: z }] };
    plan.sheets.push(sheet);
    return sheet;
  };
  const amount = run?.trips[0].signed ?? total;
  if (amount === null) return plan;

  let t = 0;
  const first = paper(0, amount, FRONT, carry ? carry.pose : at({ below: 1 }));
  if (carry?.stamp) first.stamp.push({ t: 0, value: carry.stamp });
  if (!carry) {
    first.legs.push({ spring: settle, t: leaving.length ? 160 : 0, to: rest });
    t = leaving.length ? 640 : 480;
  } else if (parts.some((part) => carry.pose[part] !== 0) && (run === null || run.move !== "own")) {
    first.legs.push({ spring: settle, t: 0, to: rest });
  }
  if (!run) {
    plan.end = first.legs.length ? (leaving.length ? 160 : 0) + springDuration(settle) : 0;
    return plan;
  }

  let detail = openingDetail(run);
  /** A step of Technical details. What it doesn't name stays as it was. */
  const tell = (when: number, { sentence, ...change }: Partial<Omit<Detail, "sentence">> & { sentence?: DetailSentence }) => {
    detail = { ...detail, ...change, ...(sentence && { sentence: sentenceOf(run, sentence) }) };
    plan.details.push({ t: when + DETAIL_LAG, value: detail });
  };
  tell(0, {});
  const say = (when: number, value: string) => { plan.sayings.push({ t: when, value }); plan.asks.push({ t: when, value: null }); };
  const [opening, second] = run.opening;
  if (opening) say(t, opening);
  const pile = [first];
  if (run.move === "changed") {
    first.patch = { t: t + 700, total: run.trips[0].arrived };
    // Once the new total lies on the paper.
    tell(t + 700 + 260 - DETAIL_LAG, { sign: "?", right: printed(run.trips[0].arrived), sentence: "changedTotal" });
    t += 2400;
  } else if (run.move === "late") {
    first.oldAt = t;
    first.legs.push({ spring: drift, t, to: at({ late: 1 }) });
    for (let minute = 1; minute <= LATE_MINUTES; minute += 1) tell(t + (2500 * minute) / LATE_MINUTES, { right: minutes(minute) });
    t += 2500;
  } else if (run.move === "lie") {
    first.hackedAt = t;
    tell(t, { left: "hacked" });
    t += 1500;
    if (second) say(t, second);
    first.sticker = { falls: never, t };
    tell(t, { left: "safe" });
    t += 1700;
  } else if (run.move === "rapid") {
    for (let n = 1; n < run.trips.length + run.waiting; n += 1) {
      const sheet = paper(t, amount, FRONT - n, at({ below: 1 }));
      sheet.legs.push({ spring: settle, t, to: at({ pile: n }) });
      pile.push(sheet);
    }
    t += 1400;
  }

  let answered = first;
  run.trips.forEach((trip, n) => {
    const last = n === run.trips.length - 1;
    const stacked = run.move === "rapid";
    let sheet = pile[n];
    if (!sheet) {
      sheet = paper(t, trip.signed, FRONT, at({ below: 1 }));
      sheet.legs.push({ spring: settle, t, to: rest });
      if (run.move === "lie") {
        // The same lie goes to the next server: this one comes up with its sticker already on.
        sheet.hackedAt = t;
        sheet.sticker = { falls: never, t: -never };
      }
      if (run.move === "replay") tell(t, { sign: "?", right: trip.code });
      if (trip.before) {
        say(t + 200, trip.before);
        tell(t + 200, { code: "google", line: null, sentence: "strict" });
      }
      t += trip.before ? 1900 : 900;
    } else if (n > 0) {
      sheet.z.push({ t, value: FRONT });
      sheet.legs.push({ spring: quick, t, to: rest });
      t += 260;
    }
    answered = sheet;
    sheet.legs.push({ spring: stacked ? quick : slide, t, to: at({ in: 1 }), velocity: n === 0 ? throwSpeed : 0 });
    const goesIn = t;
    if (stacked) tell(goesIn, { right: String(n + 1) });
    t += stacked ? 380 : 600;
    for (const [index, ask] of trip.asks.entries()) {
      plan.asks.push({ t, value: ask });
      tell(t, {
        line: lineBehind(detail.code, ask),
        ...(index === 0 && !stacked && !trip.before && { sentence: "checking" }),
        ...(index === 0 && run.move === "own" && !run.again && { sign: "?", right: printed(trip.arrived) }),
        ...(index === 0 && run.move === "changed" && { captions: ["signed", "arrived"] }),
      });
      t += 480;
    }
    if (!trip.asks.length) t += 260;
    // The checks belong to the test server's last paper. In "lie" a second server reads the next one.
    if (run.move === "lie" ? n === 0 : last) for (let check = 1; check <= run.reads; check += 1) plan.reads.push({ t: goesIn + ((t - goesIn) * check) / run.reads, value: check });
    if (!(run.again && carry?.stamp)) sheet.stamp.push({ t, value: trip.accepted ? "accepted" : "refused" });
    plan.stamps.push({ t, value: trip.accepted });
    const home = last && run.trips.length > 1 ? at({ beside: 1 }) : rest;
    sheet.legs.push({ spring: settle, t, to: home });
    // The ones that never went in stay behind the one that was refused.
    if (last) pile.slice(run.trips.length).forEach((waiting, index) => waiting.legs.push({ spring: settle, t, to: at({ beside: 1, pile: index + 1 }) }));
    if (last) return;
    if (trip.say) say(stacked ? t + 160 : t + 1000, trip.say);
    if (!stacked) tell(t + 1000, { sentence: run.move === "lie" ? "believed" : "usedUp" });
    t += stacked ? 760 : 1700;
    sheet.z.push({ t, value: n - run.trips.length });
    sheet.legs.push({ spring: lay, t, to: at({ aside: 1 }) });
    sheet.fan = n;
    if (stacked) t += 120;
  });

  // The paper shows the result first; the sentence comes once it lies still.
  t += 1000;
  say(t, run.closing);
  plan.details.push({ t, value: answerDetail(run) });
  if (answered.sticker) {
    answered.sticker.falls = t + 300;
    t += 900;
  }
  plan.end = t + 300;
  return plan;
}

const latest = <T,>(steps: Array<Step<T>>, t: number, before: T): T => {
  let value = before;
  for (const step of steps) if (step.t <= t) value = step.value;
  return value;
};
/** With reduced motion every step still appears, at the same moment, but nothing travels. */
const share = (spring: Spring, since: number, still: boolean, velocity = 0) => (since < 0 ? 0 : still || since >= springDuration(spring, velocity) ? 1 : springAt(spring, since / 1000, velocity));

/** Every paper as it is at `t`, those leaving first. */
export function sceneAt(plan: ScenePlan, t: number, still = false): Sheet[] {
  const gone = share(leaveSpring, t, still);
  const leaving = gone >= 1 ? [] : plan.leaving.map((sheet) => ({ ...sheet, pose: mix(sheet.pose, at({ below: 1 }), gone) }));
  const shown = plan.sheets.flatMap((sheet, index): Sheet[] => {
    if (t < sheet.shownAt) return [];
    const { patch, sticker } = sheet;
    return [{
      key: String(index),
      fan: sheet.fan,
      hacked: sheet.hackedAt !== undefined && t >= sheet.hackedAt,
      old: sheet.oldAt !== undefined && t >= sheet.oldAt,
      patch: patch && t >= patch.t ? { landed: share(settle, t - patch.t, still), total: patch.total } : null,
      pose: sheet.legs.reduce((pose, leg) => (leg.t > t ? pose : mix(pose, leg.to, share(leg.spring, t - leg.t, still, leg.velocity))), sheet.from),
      stamp: latest<Stamp | null>(sheet.stamp, t, null),
      sticker: sticker && t >= sticker.t ? { fallen: share(lay, t - sticker.falls, still), landed: share(settle, t - sticker.t, still) } : null,
      total: sheet.total,
      z: latest(sheet.z, t, 0),
    }];
  });
  return [...leaving, ...shown];
}

export const TEAR = `M1 1H199V212${Array.from({ length: 18 }, (_, n) => `L${199 - 11 * (n + 1)} ${n % 2 ? 212 : 220}`).join("")}Z`;
export const SIGNATURE = "M14 140C24 118 37 88 32 80C24 78 19 128 27 139C34 146 45 121 53 122C60 124 50 142 59 142C69 141 73 122 80 123C87 125 77 142 87 141C98 139 102 122 110 123C117 125 107 141 117 140C134 137 152 116 163 96C172 80 178 74 176 82C172 100 146 134 154 139C162 143 174 132 188 126";
/** A turn and a scale about the middle of the thing that turns. */
const about = (x: number, y: number, dx: number, dy: number, turn: number, scale = 1) => `translate(${(x + dx).toFixed(2)} ${(y + dy).toFixed(2)}) rotate(${turn.toFixed(2)}) scale(${scale.toFixed(3)}) translate(${-x} ${-y})`;

const Drawing = memo(function Drawing({ fallen, hacked, landed, old, patch, patchLanded, stamp, sticker, total }: {
  fallen: number; hacked: boolean; landed: number; old: boolean; patch: number | null; patchLanded: number; stamp: Stamp | null; sticker: boolean; total: number;
}) {
  return (
    <svg aria-hidden="true" data-old={old || undefined} focusable="false" viewBox="0 0 200 222">
      <path className="paper-shade" d="M199 6h5v204h-5z" />
      <path className="paper-sheet" d={TEAR} />
      <text fontSize="14" fontWeight="500" x="16" y="31">Phone</text>
      <text data-bad={hacked || undefined} fontSize="14" fontWeight="700" textAnchor="end" x="184" y="31">{hacked ? "hacked" : "safe"}</text>
      <path className="paper-perforation" d="M16 48H184" />
      <text fontSize="14" fontWeight="500" x="16" y="73">Total</text>
      <text fontSize="40" fontWeight="700" textAnchor="middle" x="100" y="112">{printed(total)}</text>
      <path className="paper-signature" d={SIGNATURE} />
      {patch === null ? null : (
        <g transform={about(100, 100, 60 * (1 - patchLanded), -40 * (1 - patchLanded), 14 - 16 * patchLanded, 1.3 - 0.3 * patchLanded)}>
          <rect className="paper-patch" height="44" width="166" x="17" y="78" />
          <text data-bad fontSize="40" fontWeight="700" textAnchor="middle" x="100" y="114">{printed(patch)}</text>
        </g>
      )}
      {stamp ? (
        <g className="paper-stamp" data-stamp={stamp} transform="rotate(-7 100 179)">
          <rect height="38" width="156" x="22" y="160" />
          <text fontSize="25" fontWeight="700" letterSpacing="1" textAnchor="middle" x="100" y="188">{stamp === "accepted" ? "ACCEPTED" : "REFUSED"}</text>
        </g>
      ) : null}
      {sticker ? (
        <g transform={about(159, 26.5, 50 * (1 - landed) + 18 * fallen, -30 * (1 - landed) + 181 * fallen, 20 - 24 * landed + 12 * fallen, 1.4 - 0.4 * landed)}>
          <rect className="paper-sticker" height="25" width="66" x="126" y="14" />
          <text fontSize="15" fontWeight="700" textAnchor="middle" x="159" y="31.5">safe</text>
        </g>
      ) : null}
    </svg>
  );
});

const smallPaper = (x: number, old = false) => (
  <g key={x} transform={`translate(${x} 6)`}>
    <path d="M0 0H34V46L29.75 42.5L25.5 46L21.25 42.5L17 46L12.75 42.5L8.5 46L4.25 42.5L0 46Z" fill={old ? "var(--paper-old)" : "var(--sheet)"} stroke="var(--line-ink)" strokeWidth="1.4" />
    <path d="M6 9H28M6 15H20" stroke="var(--border)" strokeWidth="2.6" />
    <path d="M7 34C10 27 13 27 12 32C16 26 19 27 18 32C22 27 24 29 27 31" fill="none" stroke="var(--accent)" strokeLinecap="round" strokeWidth="1.8" />
  </g>
);
/** What sets each scenario apart, drawn with the paper's own parts for the list, on 96 by 60. */
export const labDrawings: Record<PaperRun["move"], ReactNode> = {
  own: <>{smallPaper(22)}<path d="M50 30H76V56H50Z" fill="#a9d8bb" stroke="var(--line-ink)" /><path d="M56 43L61 48L71 37" fill="none" stroke="var(--line-ink)" strokeWidth="3" /></>,
  replay: <>{smallPaper(14)}{smallPaper(48)}</>,
  changed: <>{smallPaper(14)}<g transform="rotate(-4 58 24)"><path d="M28 12H92V36H28Z" fill="var(--sheet)" stroke="var(--line-ink)" strokeWidth="1.4" /><text fill="var(--adverse-ink)" fontSize="17" fontWeight="700" textAnchor="middle" x="60" y="30">{printed(TOTAL * 10)}</text></g></>,
  late: <>{smallPaper(14, true)}<circle cx="66" cy="30" fill="var(--sheet)" r="18" stroke="var(--line-ink)" strokeWidth="1.8" /><path d="M66 30V18M66 30L75 35" fill="none" stroke="var(--line-ink)" strokeLinecap="round" strokeWidth="2.6" /></>,
  rapid: <>{Array.from({ length: RAPID_PAYMENT_TRIES }, (_, n) => smallPaper(50 - 9 * n))}</>,
  lie: <><path className="object-edge" d="M30 2H60V58H30Z" fill="var(--line-ink)" /><path d="M33.5 8H56.5V50H33.5Z" fill="#46566a" /><g transform="rotate(-6 50 30)"><path d="M22 19H78V41H22Z" fill="var(--paper-sticker)" stroke="var(--line-ink)" strokeWidth="1.4" /><text fill="var(--ink)" fontSize="17" fontWeight="700" textAnchor="middle" x="50" y="36">safe</text></g></>,
};

/** The places as lengths, and what each adds to the tilt in degrees. */
const tilts: Partial<Record<Place, number>> = { aside: -6, late: -3 };
function transformOf({ fan, pose }: Sheet) {
  const away = (["in", "below", "aside", "beside", "pile", "late"] as const).filter((place) => pose[place] !== 0);
  const along = (axis: "x" | "y") => [
    `${pose[axis].toFixed(2)}px`,
    ...away.map((place) => `${pose[place].toFixed(4)} * var(--${place}-${axis})`),
    ...(pose.aside && fan ? [`${(pose.aside * fan).toFixed(4)} * var(--fan-${axis})`] : []),
  ].join(" + ");
  const tilt = away.reduce((sum, place) => sum + pose[place] * (tilts[place] ?? 0), pose.aside * fan * 3);
  return `translate(calc(${along("x")}), calc(${along("y")})) rotate(calc(${tilt.toFixed(2)}deg * var(--tilt)))`;
}

type Stage = { carry: Sheet | null; key: number; leaving: Sheet[]; run: PaperRun | null; throwSpeed: number };
type Hand = { x: number; y: number };

/**
 * One signed payment on paper and the machine that reads it. The paper comes back stamped, and only
 * then does the machine say why. The run is decided in lib/lab.ts; this only shows it.
 */
export function LabPaper({ covered = false, detailed = false, longest, onDetail, onDone, onRead, onSay, onSend, onStamp, paused = false, playing, run, say, total, used = false }: {
  /** Something lies over the machine, so a screen reader passes its picture by. */
  covered?: boolean;
  /** Technical details are on. Switching them moves the machine, so a held paper is let go. */
  detailed?: boolean;
  /** The sentence that needs the most room, so the machine never grows. */
  longest: string;
  /** What Technical details show from now on. */
  onDetail?: (detail: Detail) => void;
  onDone?: (id: string) => void;
  /** How many of the server's six checks the machine has gone through. */
  onRead?: (count: number) => void;
  onSay?: (sentence: string) => void;
  /** The accepted paper was slid in again; it stays in the hand's place until the new run arrives. */
  onSend?: () => void;
  onStamp?: (accepted: boolean) => void;
  paused?: boolean;
  /** Without it a run is shown as it ended. */
  playing: boolean;
  run: PaperRun | null;
  say: string;
  /** On the paper that waits. Null until there is a signed payment. */
  total: number | null;
  /** The accepted paper itself can go in again. */
  used?: boolean;
}) {
  const floor = useRef<HTMLDivElement>(null);
  const [still, setStill] = useState(false);
  const [stage, setStage] = useState<Stage>({ carry: null, key: 0, leaving: [], run, throwSpeed: 0 });
  // The clock belongs to a stage, so a new one is at its beginning from its very first frame.
  const [clock, setClock] = useState({ key: -1, t: 0 });
  const [hand, setHand] = useState<Hand | null>(null);
  const [thrown, setThrown] = useState<{ speed: number } | null>(null);

  const arrival = stage.key === 0 && stage.run === null;
  const plan = useMemo(() => {
    const planned = planScene({ carry: stage.carry, leaving: stage.leaving, run: stage.run, throwSpeed: stage.throwSpeed, total });
    // On arrival the paper simply lies there.
    return arrival ? { ...planned, end: 0, sheets: planned.sheets.map((sheet) => ({ ...sheet, from: rest, legs: [] })) } : planned;
  }, [arrival, stage, total]);
  // `playing` is about `run`. A run that is just being replaced leaves as it was last drawn, cut short or ended.
  const [ended, setEnded] = useState(run !== null && !playing);
  const over = run?.id === stage.run?.id ? run !== null && !playing : ended;
  if (over !== ended) setEnded(over);
  const t = over ? plan.end : clock.key === stage.key ? clock.t : 0;
  const scene = sceneAt(plan, t, still);
  const front = scene.reduce<Sheet | null>((top, sheet) => (!top || sheet.z >= top.z ? sheet : top), null);
  const papers = hand && front ? scene.map((sheet) => (sheet === front ? { ...sheet, pose: { ...sheet.pose, x: hand.x, y: hand.y } } : sheet)) : scene;

  if (run?.id !== stage.run?.id) {
    const lying = papers.map((sheet, index) => ({ ...sheet, key: `${stage.key}.${index}` }));
    const top = front ? lying[scene.indexOf(front)] : null;
    const carry = top && run && (stage.run === null || run.again) ? top : null;
    setStage({ carry, key: stage.key + 1, leaving: lying.filter((sheet) => sheet !== carry), run, throwSpeed: thrown?.speed ?? 0 });
    setHand(null);
    setThrown(null);
  }

  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!query) return;
    const read = () => setStill(query.matches);
    read();
    query.addEventListener?.("change", read);
    return () => query.removeEventListener?.("change", read);
  }, []);

  const heard = useRef({ onDetail, onDone, onRead, onSay, onStamp });
  useEffect(() => { heard.current = { onDetail, onDone, onRead, onSay, onStamp }; });
  const played = useRef({ key: -1, t: -1 });

  useEffect(() => {
    if (over || paused) return;
    if (played.current.key !== stage.key) played.current = { key: stage.key, t: -1 };
    if (played.current.t >= plan.end) return;
    let frame = 0;
    let before: number | null = null;
    const step = (now: number) => {
      const from = played.current.t;
      // A hidden tab stops the frames; the run goes on from the same moment, never with a jump.
      const next = Math.min(plan.end, Math.max(from, 0) + (before === null ? 0 : Math.min(now - before, 64)));
      before = now;
      played.current = { key: stage.key, t: next };
      setClock({ key: stage.key, t: next });
      for (const { t: when, value } of plan.reads) if (when > from && when <= next) heard.current.onRead?.(value);
      for (const { t: when, value } of plan.details) if (when > from && when <= next) heard.current.onDetail?.(value);
      for (const { t: when, value } of plan.stamps) if (when > from && when <= next) heard.current.onStamp?.(value);
      for (const { t: when, value } of plan.sayings) if (when > from && when <= next) heard.current.onSay?.(value);
      if (next < plan.end) frame = requestAnimationFrame(step);
      else if (stage.run) heard.current.onDone?.(stage.run.id);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [over, paused, plan, stage]);

  const grip = useRef<{ pointer: number; sideways: boolean; trail: ReturnType<typeof pointerTrail>; x: number; y: number } | null>(null);
  const back = useRef(0);
  // A key can start a run while a hand holds the paper. That paper is gone, so its pointerup never comes.
  useEffect(() => () => { grip.current = null; cancelAnimationFrame(back.current); }, [stage.key]);

  const letBack = (from: Hand) => {
    if (still) return setHand(null);
    const began = performance.now();
    const step = (now: number) => {
      const seconds = (now - began) / 1000;
      if (seconds * 1000 > springDuration(settle)) return setHand(null);
      const left = 1 - springAt(settle, Math.max(0, seconds));
      setHand({ x: from.x * left, y: from.y * left });
      back.current = requestAnimationFrame(step);
    };
    back.current = requestAnimationFrame(step);
  };

  const letGo = useRef(() => {});
  useEffect(() => {
    letGo.current = () => {
      if (!grip.current) return;
      grip.current = null;
      if (hand) letBack(hand);
    };
  });
  useEffect(() => letGo.current(), [detailed]);

  useEffect(() => {
    if (!thrown) return;
    // No answer came: the paper goes back rather than hanging in the air.
    const timer = window.setTimeout(() => { setThrown(null); setHand(null); }, 4000);
    return () => window.clearTimeout(timer);
  }, [thrown]);

  const idle = stage.run === null ? t >= plan.end : over;
  const sends = Boolean(onSend) && idle && !thrown && used && stage.run?.move === "own";

  const take = (event: PointerEvent<HTMLDivElement>) => {
    // A finger or a pen on the paper scrolls the page.
    if (event.pointerType !== "mouse" || event.button > 0 || grip.current) return;
    cancelAnimationFrame(back.current);
    const now = hand ?? { x: 0, y: 0 };
    const sideways = getComputedStyle(floor.current!).getPropertyValue("--slot").trim() === "side";
    grip.current = { pointer: event.pointerId, sideways, trail: pointerTrail(), x: event.clientX - now.x, y: event.clientY - now.y };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setHand(now);
  };
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    const held = grip.current;
    if (!held || held.pointer !== event.pointerId) return;
    held.trail.add(event.clientX, event.clientY, event.timeStamp);
    const x = event.clientX - held.x;
    const y = event.clientY - held.y;
    // It runs freely towards the slot, and gives like a rubber band everywhere else.
    const towards = (pull: number) => (pull < 0 ? pull : rubberband(pull, 120));
    setHand(held.sideways ? { x: towards(x), y: rubberband(y, 160) } : { x: rubberband(x, 160), y: towards(y) });
  };
  const drop = (event: PointerEvent<HTMLDivElement>) => {
    const held = grip.current;
    if (!held || held.pointer !== event.pointerId) return;
    grip.current = null;
    if (!hand) return;
    const speed = event.type === "pointercancel" ? { x: 0, y: 0 } : held.trail.velocity(event.timeStamp);
    // Where it would come to rest, so a short flick counts as surely as a long pull.
    const end = { x: hand.x + speed.x * 120, y: hand.y + speed.y * 120 };
    if (event.type !== "pointercancel") {
      if (sends && (held.sideways ? end.x : end.y) < -40) {
        const length = (held.sideways ? event.currentTarget.offsetWidth : event.currentTarget.offsetHeight) || 200;
        setThrown({ speed: Math.min(12, Math.max(0, (-(held.sideways ? speed.x : speed.y) * 1000) / length)) });
        return onSend?.();
      }
    }
    letBack(hand);
  };

  const ask = over ? null : latest<string | null>(plan.asks, t, null);

  return (
    <div className="lab-paper">
      <div className="paper-machine">
        <div className="paper-screen" data-reserve={longest}>
          <p data-covered={ask !== null || undefined} role="status"><span key={say}>{say}</span></p>
          {ask === null ? null : <p aria-hidden="true" key={ask}>{ask}</p>}
        </div>
        <span aria-hidden="true" className="paper-slot" />
      </div>
      <div aria-hidden={covered || undefined} aria-label="A signed payment on paper, and the machine that takes it or gives it back." className="paper-floor" ref={floor} role="img">
        {papers.map((sheet) => {
          const movable = sheet.z === front?.z && sends;
          return (
            <div
              className="paper"
              data-held={(movable && hand !== null) || undefined}
              data-movable={movable || undefined}
              data-stamp={sheet.stamp ?? undefined}
              key={`${stage.key}-${sheet.key}`}
              onPointerCancel={movable ? drop : undefined}
              onPointerDown={movable ? take : undefined}
              onPointerMove={movable ? drag : undefined}
              onPointerUp={movable ? drop : undefined}
              style={{ transform: transformOf(sheet), zIndex: sheet.z } as CSSProperties}
            >
              <Drawing
                fallen={sheet.sticker?.fallen ?? 0}
                hacked={sheet.hacked}
                landed={sheet.sticker?.landed ?? 0}
                old={sheet.old}
                patch={sheet.patch?.total ?? null}
                patchLanded={sheet.patch?.landed ?? 0}
                stamp={sheet.stamp}
                sticker={sheet.sticker !== null}
                total={sheet.total}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
