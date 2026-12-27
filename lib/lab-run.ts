import { inWords } from "./in-words";
import { checksFor, HEADER, HELD_BACK, RAPID_PAYMENT_TRIES, REFERENCE_AMOUNT, serverChecks, type CheckId, type Delivery, type LabAnswer } from "./lab";

// What the paper and the machine play: a finished run, decided by `lab.ts`, in the order it happened.

export type PaperTrip = {
  /** The total that arrived, and the one that was signed. They differ only when it was changed on the way. */
  arrived: number;
  signed: number;
  /** The start of its one-time code. */
  code: string;
  /** What the machine asks while it reads, in the order the checks ran. */
  asks: string[];
  accepted: boolean;
  /** Said as this paper comes up, before it goes in. */
  before?: string;
  /** Said once this paper is back, when it isn't the last. */
  say?: string;
};

export type PaperRun = {
  id: string;
  move: LabAnswer["source"];
  /** Whether the server only checks the requests, or charges them. */
  endpoint: LabAnswer["endpoint"];
  /** The visitor's accepted paper goes in again, not a fresh one. */
  again?: true;
  trips: PaperTrip[];
  /** Papers that never went in, because an earlier one was refused. */
  waiting: number;
  /** How many of the six checks the machine gets to before it answers. */
  reads: number;
  /** One line per step before the paper goes in. */
  opening: string[];
  closing: string;
};

/** The sentence that needs the most room. */
export const LONGEST = "The signature is broken. Someone changed it.";

const lines: Record<LabAnswer["source"], { opening?: string[]; between?: string[]; closing: string }> = {
  own: { closing: "Accepted. Nothing was wrong." },
  replay: { between: ["Accepted. Now the same one again."], closing: "Already used. A copy is worthless." },
  changed: { opening: ["Someone sticks a new total on it."], closing: LONGEST },
  late: { opening: ["It lies around for six minutes."], closing: "Too late. It was good for five minutes." },
  rapid: { opening: ["Six payments at once."], between: ["One.", "Two.", "Three."], closing: "That is too many. Three a minute, no more." },
  lie: { opening: ["This phone is hacked.", "It covers that up."], between: ["The test server believes the phone."], closing: "Refused. It asks Google, not the phone." },
};
const REPEATED = "Same payment, charged once.";

/** The server's other checks are listed under Technical details. */
export const questions = { time: "Still fresh?", signature: "Unchanged?", code: "First use?", google: "What does Google say?" } as const;
const questionFor: Partial<Record<CheckId, string>> = questions;

/** A payment's total as the paper prints it. */
export const totalOf = (body: string) => (JSON.parse(body) as { amountMinor: number }).amountMinor / 100;
export const printed = (total: number) => total.toLocaleString("en-US");

function tripFor(endpoint: LabAnswer["endpoint"], { answer, request, signedBody }: Delivery, say?: string): PaperTrip {
  const asks = Object.entries(checksFor(answer, endpoint)).flatMap(([id, status]) => {
    const question = questionFor[id as CheckId];
    return question && (status === "passed" || status === "stopped") ? [question] : [];
  });
  return { arrived: totalOf(request.body), signed: totalOf(signedBody), code: request.headers[HEADER.nonce].slice(0, 6), asks, accepted: answer.kind !== "rejected", say };
}

/** The total on every payment before anyone changes it. */
export const TOTAL = REFERENCE_AMOUNT / 100;
const tries = inWords(RAPID_PAYMENT_TRIES);

/** What the list offers, in the order "Play all" runs them. */
export const labScenarios: Array<{ id: PaperRun["move"]; name: string; line: string }> = [
  { id: "own", name: "Normal payment", line: "Nothing is wrong with it" },
  { id: "replay", name: "Copied payment", line: "The same one is sent twice" },
  { id: "changed", name: "Changed total", line: `${printed(TOTAL)} becomes ${printed(TOTAL * 10)}` },
  { id: "late", name: "Late payment", line: `It arrives ${inWords(HELD_BACK / 60_000)} minutes later` },
  { id: "rapid", name: "Too many at once", line: `${tries[0].toUpperCase()}${tries.slice(1)} payments in one go` },
  { id: "lie", name: "Hacked phone", line: "It says that it is safe" },
];

let runs = 0;

export function paperRunFor({ checks, deliveries, endpoint, outcome, source, strict, waiting }: LabAnswer): PaperRun {
  const { between = [], closing, opening = [] } = lines[source];
  const again = outcome === "repeated" || undefined;
  const trips = deliveries.map((delivery, index) => tripFor(endpoint, delivery, between[index]));
  // The strict server decides from the phone's report, before it gives out a one-time code.
  if (strict) trips.push({ ...trips[0], asks: [questions.google], accepted: strict.decision === "ALLOW", before: "Now the strict server.", say: undefined });
  runs += 1;
  return {
    id: `run-${runs}`,
    move: source,
    endpoint,
    again,
    trips,
    waiting,
    reads: serverChecks.findIndex(({ id }) => checks[id] === "stopped") + 1 || serverChecks.length,
    opening,
    closing: again ? REPEATED : closing,
  };
}
