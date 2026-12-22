import {
  assessDevice,
  blockOnAnySignal,
  confirmPayment,
  decisionEvent,
  deviceChecks,
  HIGH_SCORE_THRESHOLD,
  MEDIUM_SCORE_THRESHOLD,
  SCREEN_LOCK,
  WHILE_WAITING,
  type ConfirmationResult,
  type DeviceAssessment,
  type GateDecision,
} from "./device-risk";

/*
 * Case 03's rounds, "try to get a risky payment past the door". Every answer, reason and comparison
 * is computed from `lib/device-risk.ts`, which follows the TrustGate repo; none is written by hand.
 */

export type GateRoundId = "weak" | "serious" | "pile" | "wait";
export type GateChoice = { id: string; label: string };

/** A phone with these checks found, and a screen lock unless told otherwise. */
export const phoneWith = (found: string[], lock: "set" | "none" = "set"): Record<string, string> => ({
  ...Object.fromEntries(deviceChecks.map((check) => [check.id, found.includes(check.id) ? "found" : "clear"])),
  [SCREEN_LOCK]: lock,
});

const doorChoices: GateChoice[] = [
  { id: "ALLOW", label: "Let it in" },
  { id: "REQUIRE CONFIRMATION", label: "Ask for the screen lock" },
  { id: "BLOCK", label: "Turn it away" },
];
const waitChoices: GateChoice[] = [
  { id: "SENT", label: "Yes, it's confirmed" },
  { id: "STOPPED", label: "No, the phone stops it" },
];

/** The checks found on each round's phone, as the repo's own ids. */
const rounds0: Array<{ id: GateRoundId; trick: string; hint: string; found: string[]; meanwhile?: string[] }> = [
  { id: "weak", trick: "A few weak signs", hint: "a test build, not from an app store", found: ["test_keys", "installer_source_unknown"] },
  { id: "serious", trick: "One serious check", hint: "a root app, and nothing else", found: ["root_package"] },
  { id: "pile", trick: "Pile up small checks", hint: "an emulator, a debug build, not from an app store", found: ["emulator_fingerprint", "app_debuggable", "installer_source_unknown"] },
  { id: "wait", trick: "Change the phone while it waits", hint: "a debugger attaches at the screen lock", found: ["test_keys", "installer_source_unknown"], meanwhile: ["debugger_connected"] },
];

export type GateRound = {
  id: GateRoundId;
  trick: string;
  hint: string;
  /** The case's conditions for this round's phone, so the Result and the address follow it. */
  conditions: Record<string, string>;
  /** What the server sees at the door. */
  run: DeviceAssessment;
  /** Checks found while the payment waits for the screen lock, and the phone's own re-check before signing. */
  meanwhile?: { found: string[]; now: DeviceAssessment; confirmation: ConfirmationResult };
  question: string;
  choices: GateChoice[];
  /** The model's answer, one of the choices' ids. */
  answer: string;
  why: string;
  /** The comparison's one line, from a gate that blocks on any signal. */
  comparison: string;
  /** The choice the comparison lands on, when the question is one it answers too. */
  basicAnswer?: string;
};

const points = (score: number) => `${score} ${score === 1 ? "point" : "points"}`;
const plainName = (id: string) => deviceChecks.find((check) => check.id === id)?.name ?? id;

/** Why the server answered as it did, in everyday words, from the model's own reason. */
export function doorReason(run: DeviceAssessment) {
  if (run.reason.kind === "severe") {
    return `${plainName(run.reason.checks[0])} is a serious check: one of those turns a phone away on its own, whatever the total.`;
  }
  if (run.reason.kind === "score") {
    return run.reason.threshold === HIGH_SCORE_THRESHOLD
      ? `Small checks add up: ${points(run.score)} reaches the house rule of ${HIGH_SCORE_THRESHOLD}, so the phone is turned away.`
      : `${points(run.score)} reaches the house rule of ${MEDIUM_SCORE_THRESHOLD}: the bouncer asks for the screen lock, and the payment is signed once it's given.`;
  }
  return run.score
    ? `${points(run.score)} stays under the house rule of ${MEDIUM_SCORE_THRESHOLD}, so the phone walks in and the payment is signed.`
    : "Nothing was found, so the phone walks in and the payment is signed.";
}

/** The comparison's line: a gate that blocks on any signal, against what the server did. */
export function comparisonLine(conditions: Record<string, string>, run: DeviceAssessment) {
  if (blockOnAnySignal(conditions) !== "BLOCK") return "Nothing was found, so it lets the phone in too.";
  if (run.decision === "BLOCK") return "It turns this phone away too.";
  if (run.decision === "REQUIRE CONFIRMATION") return "It turns away an honest phone that only needed the screen lock.";
  return "It turns away a low-risk phone over one weak sign.";
}

export const gateRounds: GateRound[] = rounds0.map(({ id, trick, hint, found, meanwhile }) => {
  // The round's whole phone, including what changes while it waits, so the address names every round.
  const conditions = { ...phoneWith(found), [WHILE_WAITING]: meanwhile ? "debugger" : "none" };
  const run = assessDevice(conditions);
  if (meanwhile) {
    const now = assessDevice(phoneWith([...found, ...meanwhile]));
    const confirmation = confirmPayment(run, now);
    return {
      id, trick, hint, conditions, run,
      meanwhile: { found: meanwhile, now, confirmation },
      question: "They confirm with the screen lock. Does the payment go?",
      choices: waitChoices,
      answer: confirmation.outcome === "SENT" ? "SENT" : "STOPPED",
      why: confirmation.outcome === "BLOCKED"
        ? `Before signing, the phone checks itself again. ${plainName(meanwhile[0])} is now a serious check, so the app stops the payment itself, and nothing is signed.`
        : "Before signing, the phone checks itself again, finds nothing new, and the payment is signed.",
      comparison: comparisonLine(conditions, run),
    };
  }
  return {
    id, trick, hint, conditions, run,
    question: `${points(run.score)}. What does the bouncer do?`,
    choices: doorChoices,
    answer: run.decision,
    why: doorReason(run),
    comparison: comparisonLine(conditions, run),
    basicAnswer: blockOnAnySignal(conditions),
  };
});

/**
 * A round's question as asked now: after a phone with the same points was already played, the
 * question points out the match, which is the round's lesson.
 */
export function questionFor(round: GateRound, tried: string[]) {
  const earlier = gateRounds.find((other) => other.id !== round.id && tried.includes(other.id) && !other.meanwhile && other.run.score === round.run.score);
  if (round.meanwhile || !earlier || gateRounds.indexOf(earlier) > gateRounds.indexOf(round)) return round.question;
  return `This one has ${points(round.run.score)} too. What now?`;
}

/** The first visit opens on a clean phone walking in, so normal is seen before the trick. */
export const openingPhone = assessDevice(phoneWith([]));

/** The round a case's conditions name (its phone's checks and screen lock), or -1. */
export function gateRoundFor(conditions: Record<string, string>) {
  const fallback = (key: string) => (key === SCREEN_LOCK ? "set" : key === WHILE_WAITING ? "none" : "clear");
  return gateRounds.findIndex((round) => Object.entries(round.conditions).every(([key, value]) => (conditions[key] ?? fallback(key)) === value));
}

/** How the bouncer's answer reads: in everyday words, or the repo's decision and log event. */
export const doorWord: Record<GateDecision, { plain: string; technical: string; tone: "confirmed" | "uncertain" | "adverse" }> = {
  ALLOW: { plain: "Let in", technical: "ALLOW", tone: "confirmed" },
  "REQUIRE CONFIRMATION": { plain: "Screen lock first", technical: "REQUIRE_CONFIRMATION", tone: "uncertain" },
  BLOCK: { plain: "Turned away", technical: "BLOCK", tone: "adverse" },
};

/** The phone's logbook entry for the server's decision (`recordGateDecision`), in either voice. */
export const logEntry = (decision: GateDecision, technical: boolean) => (technical ? decisionEvent[decision] : doorWord[decision].plain);
