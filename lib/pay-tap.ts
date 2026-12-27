import { answerDetails, checkDetail, payAnswers, printed, steps, waitingDetail, type PayAnswer, type PayDetail, type PayOutcome } from "./pay-tap-detail";
import { emptyFlow, PAYMENT_AMOUNT, playFlow, WRONG_AMOUNT, type FlowEntry, type FlowInput, type FlowWorld } from "./payment-flow";
import type { CueId } from "./sound/engine";

// What the card machine and Payflow play: a finished run, answered by `payment-flow.ts`, as a list of
// pictures with their times. The repo starts at the shop's request, so the machine is only the setting.

export type PayMove = "once" | "twice" | "amount" | "fake" | "lost";
/** The checks the picture shows, in the order the repo runs them. */
export type PayCheck = "signature" | "new" | "amount" | "unpaid";

export type PayScene = {
  place: "shop" | "payflow" | "later";
  corner: "At the shop" | "At the shop, 1st tap" | "At the shop, 2nd tap" | "Inside Payflow" | "Days later";
  screen: "ask" | "checking" | "silent" | "paid";
  /** The card is held to the machine. */
  tapping: boolean;
  /** The forged message, seen at the shop. */
  arriving: boolean;
  message: { amount: number; forged: boolean } | null;
  check: PayCheck | null;
  /** "Check n of 4". Null in the fake, which stops at the first. */
  count: 1 | 2 | 3 | 4 | null;
  verdict: "pass" | "hold" | "refused" | null;
  /** The marker in "Order 12 so far". */
  orderPaid: boolean;
  taps: "first" | "asking" | "refused" | null;
  transfer: "none" | "moving" | "lost";
  /** Also the number of dots. */
  day: 0 | 1 | 2 | 3;
  /** Payflow's notice about the missing money. */
  told: boolean;
};

/** Everything on screen from `at` on, in milliseconds from the start of the run. */
export type PayShot = { at: number; scene: PayScene; say: string; detail: PayDetail; cue?: CueId };
/** `closing` and `picture` describe the last shot. */
export type PayRun = { move: PayMove; shots: PayShot[]; end: number; closing: string; picture: string; answer: PayAnswer };

export const restingScene: PayScene = {
  place: "shop", corner: "At the shop", screen: "ask", tapping: false, arriving: false, message: null, check: null, count: null,
  verdict: null, orderPaid: false, taps: null, transfer: "none", day: 0, told: false,
};

const PRICE = printed(PAYMENT_AMOUNT);
/** What the list offers, in the order "Play all five" runs them. */
export const payScenarios: Array<{ id: PayMove; name: string; line: string }> = [
  { id: "once", name: "Normal payment", line: "Everything goes right" },
  { id: "twice", name: "Paying twice", line: "The card is tapped again" },
  { id: "amount", name: "Wrong amount", line: `${printed(WRONG_AMOUNT)} instead of ${PRICE}` },
  { id: "fake", name: "Fake message", line: "Someone says it is paid" },
  { id: "lost", name: "Lost money", line: "It never reaches the bank" },
];

export const RESTING = `A customer pays ${PRICE} for order 12.`;
export const RESTING_PICTURE = `A card machine asks for ${PRICE}. A card is next to it.`;

const asks: Record<PayCheck, string> = {
  signature: "Did the card company sign it?",
  new: "Is this message new?",
  amount: "Is the amount right?",
  unpaid: "Is order 12 still unpaid?",
};

const lines = {
  answers: "The card company answers. Payflow checks it.",
  nobodyPaid: "Nobody has paid for order 12 yet.",
  forgedComes: "But a message comes in that says it is paid.",
  mismatch: "The signatures do not match.",
  silent: "The machine gets no answer.",
  secondTap: "So the card is tapped again, for the same order.",
  firstWorked: "But the first tap had worked. Order 12 is paid.",
  secondAsks: `The second tap asks for the same ${PRICE}.`,
  sends: "The card company sends the shop its money.",
  day1: "Day 1. It has not reached the shop’s bank.",
  day2: "Day 2. Still waiting.",
  day3: "Day 3. It should be there by now.",
  nothing: "The card company says “sent”. The bank got nothing.",
};

type Ending = { closing: string; picture: (entry: FlowEntry) => string };
const endings: Record<PayOutcome, Ending> = {
  APPLIED: { closing: "Every check passed. Order 12 is paid.", picture: () => "The order went from not paid to paid. The card machine says paid and prints a receipt." },
  IDEMPOTENCY_REPLAYED: { closing: "Order 12 is already paid, so the card is not charged again.", picture: () => `Payments for order 12. First tap, ${PRICE}, paid. Second tap, ${PRICE}, not charged.` },
  SENT_TO_REVIEW: { closing: "The amount is wrong, so a person checks it first.", picture: ({ event }) => `The card company says paid ${printed(event!.amount)}. The order is ${PRICE}. It is on hold.` },
  INVALID_SIGNATURE: { closing: "It is a fake, so order 12 stays unpaid.", picture: () => `A message says order 12 is paid, ${PRICE}. Its signature is not the card company’s signature on file. It is refused.` },
  MISSING_CREDIT: { closing: "So the money is lost somewhere in between.", picture: () => `The card company says it sent ${PRICE}. It never reaches the shop’s bank, which has nothing on day 3. Payflow says ${PRICE} is missing, ask the shop’s bank.` },
};

/** Every sentence of the strip, so it can keep room for the longest. */
export const everyLine: string[] = [RESTING, ...Object.values(asks), ...Object.values(lines), ...Object.values(endings).map(({ closing }) => closing)];

const moveInputs: Record<PayMove, FlowInput[]> = (() => {
  const request: FlowInput = { kind: "request", key: "key-12", order: { reference: "ORDER-12", amount: PAYMENT_AMOUNT } };
  const paid: FlowInput = { kind: "webhook", webhook: "success" };
  return {
    once: [request, paid],
    twice: [request, paid, request],
    amount: [request, { kind: "webhook", webhook: "wrong-amount" }],
    fake: [request, { kind: "webhook", webhook: "forged" }],
    lost: [request, paid, { kind: "settle" }, { kind: "report", matches: true }, { kind: "statement", statement: "no-credit" }],
  };
})();
/** Order 11 was paid before, so its message is in the records and order 12's is the second. */
const orderEleven: FlowWorld = { ...emptyFlow, inbox: { evt1: { id: "evt1", status: "SUCCESS", amount: PAYMENT_AMOUNT } }, nextEvent: 2 };

/** Which checks a message got to before its answer, and what the last one said. */
type Stop = { checks: PayCheck[]; verdict: NonNullable<PayScene["verdict"]>; cue: CueId; why?: string };
const stops: Partial<Record<PayOutcome, Stop>> = {
  APPLIED: { checks: ["signature", "new", "amount", "unpaid"], verdict: "pass", cue: "pay.let-in" },
  SENT_TO_REVIEW: { checks: ["signature", "new", "amount"], verdict: "hold", cue: "pay.report-differs" },
  INVALID_SIGNATURE: { checks: ["signature"], verdict: "refused", cue: "pol.block", why: lines.mismatch },
};

/** Technical details follow the picture a moment later, as they do beside TrustGate's paper. */
const BEHIND = 110;
/** How much longer a step stays while Technical details are open, so both can be read. */
const DETAILED = 1.45;

type Change = { scene?: Partial<PayScene>; say?: string; detail?: PayDetail; cue?: CueId };
type Reel = { shots: PayShot[]; show: (change: Change) => void; hold: (ms: number) => void; read: (ms: number) => void };

function newReel(detailed: boolean): Reel {
  const shots: PayShot[] = [];
  let at = 0;
  return {
    shots,
    show({ cue, detail, say, scene }) {
      const last = shots.at(-1) ?? { scene: restingScene, say: RESTING, detail: waitingDetail };
      const answer = detail?.phase === "answered";
      const shot: PayShot = { at, scene: { ...last.scene, ...scene }, say: say ?? last.say, detail: detail && answer ? detail : last.detail, ...(cue && { cue }) };
      shots.push(shot);
      if (detail && !answer) shots.push({ at: at + BEHIND, scene: shot.scene, say: shot.say, detail });
    },
    hold(ms) { at += ms; },
    read(ms) { at += detailed ? ms * DETAILED : ms; },
  };
}

/** The picture needs longer to come back out of Payflow than to start again at the shop. */
const settling = (from: PayScene["place"]) => (from === "payflow" ? 860 : 300);

function tapCard({ hold, show }: Reel, after: Change) {
  show({ scene: { tapping: true } });
  hold(500);
  show({ scene: { screen: "checking" } });
  hold(620);
  show({ ...after, scene: { tapping: false, ...after.scene } });
}

/** One message goes through the checks until one of them stops it, or none does. */
function messageStory(reel: Reel, from: PayScene["place"], outcome: PayOutcome, { checks, cue, verdict, why }: Stop, { event }: FlowEntry) {
  const { hold, read, show } = reel;
  const forged = outcome === "INVALID_SIGNATURE";
  if (forged) {
    show({ say: lines.nobodyPaid });
    hold(1700 + (from === "payflow" ? 860 : 0));
    show({ say: lines.forgedComes, scene: { arriving: true } });
    hold(1800);
  } else {
    show({ say: RESTING });
    hold(settling(from));
    tapCard(reel, { say: lines.answers });
    hold(500);
  }
  show({ scene: { place: "payflow", corner: "Inside Payflow" } });
  hold(640);
  show({ scene: { message: { amount: event!.amount, forged } } });
  hold(420);
  const passes = verdict === "pass";
  checks.forEach((check, index) => {
    const last = index === checks.length - 1;
    const count = checks.length > 1 ? ((index + 1) as PayScene["count"]) : null;
    show({ say: asks[check], scene: { check, count, verdict: null }, detail: checkDetail(check, last && !passes ? outcome : undefined) });
    read(760);
    if (!last) {
      show({ scene: { verdict: "pass" } });
      read(600);
    }
  });
  const { closing } = endings[outcome];
  const detail = answerDetails[outcome];
  if (passes) {
    show({ scene: { verdict } });
    read(700);
    show({ say: closing, scene: { orderPaid: true } });
    hold(1200);
    show({ cue, detail, scene: { place: "shop", corner: "At the shop", screen: "paid" } });
  } else if (why) {
    show({ cue, scene: { verdict } });
    hold(350);
    show({ say: why });
    read(1700);
    show({ say: closing, detail });
  } else {
    show({ cue, detail, say: closing, scene: { verdict } });
  }
}

function secondTapStory(reel: Reel, from: PayScene["place"], outcome: PayOutcome) {
  const { hold, read, show } = reel;
  show({ say: RESTING });
  hold(settling(from));
  show({ scene: { corner: "At the shop, 1st tap" } });
  hold(900);
  tapCard(reel, {});
  hold(700);
  show({ say: lines.silent, scene: { screen: "silent" } });
  hold(1500);
  show({ say: lines.secondTap, scene: { corner: "At the shop, 2nd tap", screen: "ask" } });
  hold(900);
  tapCard(reel, { say: lines.firstWorked, detail: steps.firstTap, scene: { place: "payflow", corner: "Inside Payflow", taps: "first" } });
  read(2300);
  show({ say: lines.secondAsks, detail: steps.secondTap, scene: { taps: "asking" } });
  read(1700);
  show({ cue: "pay.stopped", say: endings[outcome].closing, detail: answerDetails[outcome], scene: { taps: "refused" } });
}

function lostMoneyStory({ hold, read, show }: Reel, from: PayScene["place"], outcome: PayOutcome) {
  show({ say: lines.sends, scene: { place: "later", corner: "Days later", screen: "paid" } });
  hold((from === "later" ? 150 : 0) + 700);
  show({ scene: { transfer: "moving" } });
  hold(1700);
  show({ say: lines.day1, detail: steps.bank, scene: { day: 1 } });
  read(1600);
  show({ say: lines.day2, scene: { day: 2 } });
  read(1600);
  show({ say: lines.day3, scene: { day: 3 } });
  read(1600);
  show({ cue: "pay.book-down", say: lines.nothing, scene: { transfer: "lost" } });
  read(2200);
  show({ say: endings[outcome].closing, detail: answerDetails[outcome], scene: { told: true } });
}

const isDrawn = (outcome: string): outcome is PayOutcome => outcome in endings;

/** `from`: where the picture is when the run starts, since coming back from Payflow takes longer. */
export function payRunFor(move: PayMove, { detailed, from = "shop" }: { detailed: boolean; from?: PayScene["place"] }): PayRun {
  const entry = playFlow(moveInputs[move], orderEleven).entries.at(-1)!;
  const { outcome } = entry;
  if (!isDrawn(outcome)) throw new Error(`The card machine has no picture for ${outcome}`);
  const reel = newReel(detailed);
  const stop = stops[outcome];
  if (stop) messageStory(reel, from, outcome, stop, entry);
  else if (outcome === "MISSING_CREDIT") lostMoneyStory(reel, from, outcome);
  else secondTapStory(reel, from, outcome);
  const { shots } = reel;
  return { move, shots, end: shots[shots.length - 1].at, closing: endings[outcome].closing, picture: endings[outcome].picture(entry), answer: payAnswers[outcome] };
}
