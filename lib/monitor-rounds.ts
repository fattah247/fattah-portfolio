/*
 * Case 02's toy, "try to fool the monitor": four short rounds at one shop, the page iYup watches.
 * Two inspectors, lab-a and lab-b (the two regions' ping agents), knock on it every 30 s, time the
 * answer on a stopwatch against the page's 1 s limit, and radio what they found to iYup's board (the
 * status page's `target_status`), whose headline is the majority's verdict. The pager beside it is
 * the alert rules: it fills one step per check while a rule's condition holds and rings once the
 * condition has held for the rule's `for:` time. Each round is one way to fool a monitor: a slow
 * page, a page closed in one place, an inspector gone silent, a page closed everywhere.
 *
 * Every reading, line and answer comes from `runUptime` (lib/uptime.ts), which follows the iYup repo;
 * the comparison is `naiveView`, a health-only monitor in one region that the site models and the
 * repo never runs. Time is counted in checks, 30 s each: a round's trick starts right after the
 * opening's last normal check, so a rule that needs 2 checks rings 1 minute after the page changed.
 * A closed page or a wrong parcel gets knocked on up to three times per check, as the agent retries
 * those failures twice before it reports.
 * Each round's proof is `uptimeProofFor` at the round's last check, so it quotes only the excerpts
 * already checked against the pinned commit.
 */

import { type Proof } from "./pay-rounds";
import {
  alertFor,
  alertSeverity,
  CHECK_INTERVAL_S,
  CHECK_RETRIES,
  DEGRADED_AFTER_MS,
  firing,
  GROUP_WAIT_S,
  headlineOf,
  naiveView,
  runUptime,
  type AlertName,
  type CheckResult,
  type Region,
  type RegionView,
  type Tick,
  type UptimeConditions,
  type Verdict,
} from "./uptime";
import { uptimeProofFor } from "./uptime-proof";

/** Every check iYup has made so far, in order. */
export type World = Tick[];
export const emptyWorld: World = [];

/** One more check, 30 s after the last, under the conditions. */
export const step = (world: World, conditions: UptimeConditions): World => runUptime(conditions, 1, world);

export type Speaker = Region | "board" | "pager" | "narrator";

/**
 * What happens in a round, in order. `checks` makes `count` checks under `conditions`, one every
 * 30 s; each plays as `checkBeats` lists it, and the board and the pager answer through its beats.
 * A long run can be skipped: `play` applies it at once.
 */
export type Moment =
  | { kind: "say"; who: Speaker; text: string }
  | { kind: "checks"; conditions: UptimeConditions; count: number }
  /** The normal opening recalled in one line, its checks made at once (a repeated opening). */
  | { kind: "recap"; text: string; conditions: UptimeConditions; count: number };

/** The readings a question can be about. */
export type Reading = "board" | "pager";

export type RoundId = "slow" | "region" | "silent" | "outage";

export type Round = {
  id: RoundId;
  trick: string;
  /** One line on the trick's card. */
  hint: string;
  /** The case's conditions this round plays, so the Result chapter and the address follow it. */
  conditions: UptimeConditions;
  before: Moment[];
  question: string;
  /**
   * What the question is about, its subject first. These readings would give the answer away, so
   * they show "?" and say nothing from the trick's first check until the question is answered; the
   * camera turns to the first when the question opens.
   */
  asks: Reading[];
  choices: Array<{ id: string; label: string }>;
  after: Moment[];
  /** The right choice, read from the world at the end of the round. */
  answer: (end: World) => string;
  /** The choice the comparison's behaviour matches, so a wrong guess that equals it can be named. */
  basicAnswer: (end: World) => string;
  /** Why, in everyday words. */
  why: string;
  /** What the round measures, for the comparison and for iYup. */
  compare: (end: World) => { measure: string; basic: string; iyup: string };
  proof: Proof;
};

/** Every check the moments make, after `from`. */
export function play(moments: Moment[], from: World = emptyWorld): World {
  return moments.reduce((world, moment) => (moment.kind === "checks" || moment.kind === "recap" ? runUptime(moment.conditions, moment.count, world) : world), from);
}

/* ------------------------------------------------------------------- Words */

const limit = `${DEGRADED_AFTER_MS / 1000} s`;

/** A run of checks as time on the clock: 2 checks are 1 minute. */
export function duration(checks: number) {
  const seconds = checks * CHECK_INTERVAL_S;
  if (seconds % 60) return `${seconds} seconds`;
  const minutes = seconds / 60;
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}

/** What an inspector found, or, on the board, that a region's last report is too old to count. */
export type Heard = "quick" | "slow" | "closed" | "wrong-parcel" | "no-word";

/** How the shop answered one knock. */
const answerOf = (result: CheckResult): Exclude<Heard, "no-word"> =>
  result.reason === "http_5xx" ? "closed" : result.reason === "body_mismatch" ? "wrong-parcel" : result.slow ? "slow" : "quick";

/** What the board holds for a region, in the scene's words. */
export function heardOf(view: RegionView): Heard {
  if (view.state === "unknown") return "no-word";
  if (view.state === "down") return view.reason === "body_mismatch" ? "wrong-parcel" : "closed";
  return view.slow ? "slow" : "quick";
}

const found: Record<Exclude<Heard, "no-word">, string> = { quick: "found it quick", slow: "found it slow", closed: "found it closed", "wrong-parcel": "got a wrong parcel" };

/** The board's line: what each inspector found, then its headline. */
export function boardSays(tick: Tick): string {
  const heard = tick.views.map((view) => ({ region: view.region, heard: heardOf(view) }));
  const quiet = heard.filter((item) => item.heard === "no-word");
  const told = heard.filter((item) => item.heard !== "no-word") as Array<{ region: Region; heard: Exclude<Heard, "no-word"> }>;
  const said = !told.length
    ? "No word from either"
    : told.length === 2 && told[0].heard === told[1].heard
      ? `Both ${found[told[0].heard]}`
      : [...quiet.map((item) => `No word from ${item.region}`), ...told.map((item) => `${item.region} ${found[item.heard]}`)].join(", ");
  return `${said}: ${tick.headline}`;
}

/** Each alert's plain name on the pager; Technical details shows the rule's own name. */
export const alertWords: Record<AlertName, string> = { TargetDown: "Down", TargetSlow: "Slow", TargetRegionalFailure: "Down in one place", PingAgentDown: "Inspector quiet" };

function ringLine(name: AlertName, tick: Tick) {
  const held = duration(alertFor[name]);
  if (name === "TargetDown") return `Down for ${held}, so I page someone.`;
  if (name === "TargetSlow") return `Slow for ${held}, so I send a warning.`;
  if (name === "TargetRegionalFailure") return `Down in one place for ${held}, so I send a warning.`;
  const quiet = tick.views.find((view) => !view.reporting)?.region ?? "An inspector";
  return `${quiet} has been quiet for ${held}, so I send a warning.`;
}

/** The alerts that start ringing on the latest check, most serious first. */
const rangNow = (world: World) => {
  const tick = world.at(-1);
  if (!tick) return [];
  const before = world.at(-2);
  return firing(tick).filter((alert) => !before || !firing(before).some((other) => other.name === alert.name));
};

/** The ring in the repo's terms: the rule's `for:`, and Alertmanager's wait before it notifies. */
const ringTechnical = (name: AlertName) =>
  `${name} fires after for: ${(alertFor[name] * CHECK_INTERVAL_S) / 60}m (${alertSeverity[name]}); Alertmanager waits group_wait: ${GROUP_WAIT_S}s before the first notification.`;

/** What the pager says when it rings on the latest check (in the repo's terms with `technical`), or null when it doesn't. */
export function pagerSays(world: World, technical = false): string | null {
  const alert = rangNow(world)[0];
  if (!alert) return null;
  return technical ? ringTechnical(alert.name) : ringLine(alert.name, world.at(-1)!);
}

/* ------------------------------------------------------------------- Beats */

/**
 * The latest check as the scene plays it, left to right: each inspector whose agent runs knocks
 * (`knocks` times: a retried failure gets two more) and the shop answers (its stopwatch stops), each
 * radio reports or stays silent, the board answers, and the pager moves for every alert whose
 * condition holds.
 */
export type Beat =
  | { kind: "knock"; region: Region; knocks: number; technical: string }
  | { kind: "answer"; region: Region; answer: Exclude<Heard, "no-word">; ms: number; slow: boolean; technical: string }
  | { kind: "radio"; region: Region; heard: boolean }
  | { kind: "board"; verdict: Verdict; headline: string; line: string; regions: Array<{ region: Region; heard: Heard; technical: string }>; technical: string }
  | { kind: "pager"; alert: AlertName; word: string; filled: number; of: number; rings: boolean; firing: boolean; muted: boolean; severity: "critical" | "warning"; line: string | null; technicalLine: string | null; technical: string };

const regionTechnical = (view: RegionView) =>
  view.state === "unknown" ? `unknown (${view.stale ? "stale" : "pending"})` : view.state === "down" ? `down ${view.reason}` : view.slow ? "up, slow" : "up";

export function checkBeats(world: World): Beat[] {
  const tick = world.at(-1);
  if (!tick) return [];
  const rang = rangNow(world).map((alert) => alert.name);
  const beats: Beat[] = [];
  for (const result of tick.results) {
    beats.push({ kind: "knock", region: result.region, knocks: result.attempts, technical: `attempts=${result.attempts}/${1 + CHECK_RETRIES} (retries: ${CHECK_RETRIES})` });
  }
  for (const result of tick.results) {
    beats.push({
      kind: "answer",
      region: result.region,
      answer: answerOf(result),
      ms: result.latencyMs,
      slow: result.slow,
      technical: `reason=${result.reason} latency=${result.latencyMs}ms${result.slow ? " slow=true" : ""}`,
    });
  }
  for (const view of tick.views) beats.push({ kind: "radio", region: view.region, heard: tick.results.some((result) => result.region === view.region) });
  beats.push({
    kind: "board",
    verdict: tick.verdict,
    headline: tick.headline,
    line: boardSays(tick),
    regions: tick.views.map((view) => ({ region: view.region, heard: heardOf(view), technical: regionTechnical(view) })),
    technical: `target_status: ${tick.verdict === "slow" ? "up, slow" : tick.verdict}`,
  });
  const held = tick.alerts.filter((alert) => alert.pendingFor > 0).sort((a, b) => (alertSeverity[a.name] === "critical" ? -1 : 0) - (alertSeverity[b.name] === "critical" ? -1 : 0));
  for (const alert of held) {
    const of = alertFor[alert.name];
    const rings = rang.includes(alert.name);
    beats.push({
      kind: "pager",
      alert: alert.name,
      word: alertWords[alert.name],
      filled: Math.min(alert.pendingFor, of),
      of,
      rings,
      firing: alert.firing,
      muted: alert.muted,
      severity: alertSeverity[alert.name],
      line: rings ? ringLine(alert.name, tick) : null,
      technicalLine: rings ? ringTechnical(alert.name) : null,
      technical: `${alert.name} ${alert.firing ? "firing" : `pending ${alert.pendingFor}/${of}`}${alert.muted ? ", muted" : ""} (${alertSeverity[alert.name]})`,
    });
  }
  return beats;
}

/* ------------------------------------------------------------------ Rounds */

const NORMAL: UptimeConditions = { page: "quick", scope: "both", agent: "reporting" };
/** The opening's normal checks; a round's trick starts right after them. */
export const OPENING_CHECKS = 2;

/** The checks since the round's trick began. */
export const trickOf = (world: World) => world.slice(OPENING_CHECKS);

/** Both inspectors find the page quick, and the board says "Yup.". */
const opening: Moment[] = [
  { kind: "say", who: "narrator", text: `lab-a and lab-b check the page every ${CHECK_INTERVAL_S} seconds.` },
  { kind: "say", who: "lab-a", text: `I time the page: over ${limit} counts as slow.` },
  { kind: "checks", conditions: NORMAL, count: OPENING_CHECKS },
];
const normalEnd = play(opening).at(-1)!;
const recap = `Same start: both ${found[heardOf(normalEnd.views[0]) as Exclude<Heard, "no-word">]}, and the board says “${normalEnd.headline}”`;

/** How many checks into the trick something first rings, or null if nothing does. */
const ringsAt = (trick: Tick[]) => {
  const index = trick.findIndex((tick) => firing(tick).length > 0);
  return index < 0 ? null : index + 1;
};
/** How many checks into the trick the comparison first pages, or null if it never does. */
const basicPagesAt = (trick: Tick[]) => {
  const index = trick.findIndex((tick) => naiveView(tick).pages);
  return index < 0 ? null : index + 1;
};
/** A choice about when the pager rings: on the trick's first check, after a number of checks, or never. */
const whenId = (checks: number | null) => (checks === null ? "never" : checks === 1 ? "at-once" : `after-${checks}`);
const afterChoice = (checks: number) => ({ id: whenId(checks), label: `After ${duration(checks)}` });

const pagerWords = (checks: number | null, critical: boolean) =>
  checks === null ? "Never rings" : `${critical ? "Pages someone" : "Warns"} ${checks === 1 ? "at once" : `after ${duration(checks)}`}`;

/** When the comparison pages and when iYup's pager rings, from the trick's first check. */
function pagerCompare(end: World) {
  const trick = trickOf(end);
  const rings = ringsAt(trick);
  const critical = rings !== null && firing(trick[rings - 1]).some((alert) => alertSeverity[alert.name] === "critical");
  return { basic: pagerWords(basicPagesAt(trick), true), iyup: pagerWords(rings, critical) };
}

/** Whether each calls the page down, and what its pager does. */
function callCompare(end: World) {
  const trick = trickOf(end);
  const { basic, iyup } = pagerCompare(end);
  const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
  const calls = (down: boolean) => (down ? "Down" : "Up");
  return {
    basic: `${calls(trick.some((tick) => naiveView(tick).says === "down"))}: it ${lower(basic)}`,
    iyup: `${calls(trick.some((tick) => tick.verdict === "down"))}: it ${lower(iyup)}`,
  };
}

const SLOW: UptimeConditions = { page: "slow", scope: "both", agent: "reporting" };
const REGION: UptimeConditions = { page: "error", scope: "lab-b", agent: "reporting" };
const SILENT: UptimeConditions = { page: "quick", scope: "both", agent: "stopped" };
const OUTAGE: UptimeConditions = { page: "error", scope: "both", agent: "reporting" };

const say = (who: Speaker, text: string): Moment => ({ kind: "say", who, text });
const checks = (conditions: UptimeConditions, count: number): Moment => ({ kind: "checks", conditions, count });

const drafts: Array<Omit<Round, "proof">> = [
  {
    id: "slow",
    trick: "Slow the page",
    hint: `Make the page take longer than its ${limit} limit.`,
    conditions: SLOW,
    before: [...opening, say("narrator", "Now the page answers, but slowly."), checks(SLOW, 1)],
    question: `Both stopwatches pass ${limit}. When does the pager ring?`,
    asks: ["pager"],
    choices: [{ id: whenId(1), label: "Right away" }, afterChoice(alertFor.TargetSlow), { id: whenId(null), label: "Never" }],
    after: [say("narrator", "The page stays slow, check after check."), checks(SLOW, alertFor.TargetSlow - 1)],
    answer: (end) => whenId(ringsAt(trickOf(end))),
    basicAnswer: (end) => whenId(basicPagesAt(trickOf(end))),
    why: `A slow page still works, so the board says “${headlineOf.slow}” at once, and the pager warns only once it has been slow for ${duration(alertFor.TargetSlow)}.`,
    compare: (end) => ({ measure: "The pager", ...pagerCompare(end) }),
  },
  {
    id: "region",
    trick: "Close it in one place",
    hint: "Close the page to lab-b, and leave it open for lab-a.",
    conditions: REGION,
    before: [...opening, say("narrator", "Now the page is closed to lab-b only."), checks(REGION, 1)],
    question: "Only lab-b finds it closed. What does the board say?",
    asks: ["board"],
    choices: (["up", "down", "unknown"] as const).map((verdict) => ({ id: verdict, label: headlineOf[verdict] })),
    after: [checks(REGION, 1), say("narrator", "lab-b keeps finding it closed."), checks(REGION, alertFor.TargetRegionalFailure - 2)],
    answer: (end) => end.at(-1)!.verdict,
    basicAnswer: (end) => naiveView(end.at(-1)!).says,
    why: `One of two isn't a majority, so the board says “${headlineOf.up}” The pager only warns, after ${duration(alertFor.TargetRegionalFailure)}.`,
    compare: (end) => ({ measure: "The page is called", ...callCompare(end) }),
  },
  {
    id: "silent",
    trick: "Silence an inspector",
    hint: "Stop lab-b's inspector: no more knocks, no more reports.",
    conditions: SILENT,
    before: [...opening, say("narrator", "Now lab-b's inspector stops, and its radio goes quiet."), checks(SILENT, 1)],
    question: "lab-b's radio goes quiet. Is the page down?",
    asks: ["board", "pager"],
    choices: [{ id: "page", label: "Yes, page someone" }, { id: "warn", label: "No, warn that lab-b is quiet" }],
    after: [say("narrator", "lab-a keeps checking, and lab-b stays quiet."), checks(SILENT, alertFor.PingAgentDown - 1)],
    answer: (end) => (trickOf(end).some((tick) => tick.verdict === "down" || firing(tick).some((alert) => alertSeverity[alert.name] === "critical")) ? "page" : "warn"),
    basicAnswer: (end) => (basicPagesAt(trickOf(end)) === null ? "warn" : "page"),
    why: `Silence isn't “closed”: the board leaves lab-b out at once and goes by lab-a alone. After ${duration(alertFor.PingAgentDown)} the pager warns that lab-b is quiet.`,
    compare: (end) => ({ measure: "The page is called", ...callCompare(end) }),
  },
  {
    id: "outage",
    trick: "Close it everywhere",
    hint: "Close the page to lab-a and lab-b alike.",
    conditions: OUTAGE,
    before: [...opening, say("narrator", "Now the page is closed to everyone."), checks(OUTAGE, 1)],
    question: "Both find it closed. How soon does the pager ring?",
    asks: ["pager"],
    choices: [{ id: whenId(1), label: "At once" }, afterChoice(alertFor.TargetDown), afterChoice(alertFor.TargetSlow)],
    after: [say("narrator", "The page stays closed."), checks(OUTAGE, alertFor.TargetDown - 1)],
    answer: (end) => whenId(ringsAt(trickOf(end))),
    basicAnswer: (end) => whenId(basicPagesAt(trickOf(end))),
    why: `Both agree, so the board says “${headlineOf.down}” at once. The pager waits ${duration(alertFor.TargetDown)}, so a single closed check never pages anyone.`,
    compare: (end) => ({ measure: "The pager", ...pagerCompare(end) }),
  },
];

export const rounds: Round[] = drafts.map((draft) => ({ ...draft, proof: uptimeProofFor(draft.conditions, play([...draft.before, ...draft.after]).at(-1)!) }));

/**
 * A round's opening: in full the first time; after that the normal run is recalled in one line, since
 * an opening seen once only makes the visitor wait the second time.
 */
export function openingFor(round: Round, firstTime: boolean): Moment[] {
  if (firstTime) return round.before;
  const startsWith = opening.every((moment, index) => round.before[index] === moment);
  if (!startsWith) return round.before;
  return [{ kind: "recap", text: recap, conditions: NORMAL, count: OPENING_CHECKS }, ...round.before.slice(opening.length)];
}

/** The world at the end of a round. */
export const roundEnd = (round: Round) => play([...round.before, ...round.after]);

/** The round whose conditions the case is set to, if any. */
export function roundFor(conditions: Record<string, string>) {
  return rounds.findIndex((round) => Object.entries(round.conditions).every(([key, value]) => conditions[key] === value));
}
