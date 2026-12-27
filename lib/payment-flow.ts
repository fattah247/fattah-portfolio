/*
 * Case 01's model, taken from the Payflow Reliability repo (fattah247/payflow-reliability) so the
 * site says what the code does:
 *
 * - a payment request carries the shop's key (`PaymentIntentService`): a key not seen before makes a
 *   payment (201), the same key and order gives the first payment back (200, Idempotent-Replayed),
 *   and the same key with another order is refused (422 IDEMPOTENCY_KEY_REUSED);
 * - a message whose signature doesn't match stops before all else (`WebhookSignatureVerifier`):
 *   401 INVALID_SIGNATURE, and nothing is saved;
 * - a provider webhook runs `ProviderWebhookService`'s decision flow in its order: the event inbox
 *   (same event again → DUPLICATE_IGNORED 200), a payment on hold (→ 409 PAYMENT_ON_HOLD, nothing
 *   recorded, so the provider redelivers), an amount that disagrees (→ SENT_TO_REVIEW 202,
 *   AMOUNT_MISMATCH, and a holdable payment goes to MANUAL_REVIEW), a status already recorded under
 *   a new event id (→ DUPLICATE_IGNORED), AUTHORIZED after capture (→ STALE_IGNORED), and
 *   otherwise APPLIED, with a CAPTURE journal when the payment succeeds;
 * - an operator's RELEASE_PAYMENT returns a held payment to the state it was held from and resolves
 *   its review case (`ReviewWorkflowService`; no second operator is needed to release);
 * - settlement pays out captures net of the provider's fee (`payout-fee-bps: 30`), skips held
 *   payments (→ 409 NOTHING_TO_SETTLE), and sends the payout under its derived key `payout-<batch>`;
 * - a payout lands only on a bank credit whose reference is the payout's (PFB…), whose amount is
 *   the provider's net and whose value date is in the window; a missing credit breaks it
 *   (BROKEN, MISSING_CREDIT, owner TREASURY); a credit with no reference waits in suspense with an
 *   open break; a statement imported again is ALREADY_IMPORTED;
 * - a payment is RECONCILED only with both a matching row in the provider's report and a landed
 *   payout (`PaymentReconciler`); a report row that disagrees opens a review case and holds nothing.
 *
 * The repo has no switch that turns any of this off, so neither does the simulator.
 *
 * Alongside it, `naive` runs the same inputs through a system without an event inbox that trusts
 * the provider's report. It is a comparison for the site, not code from the repo.
 */

export const CURRENCY = "IDR";
/** One payment, priced like the repo's bank-reconciliation scenario: 750,000 − 2,250 fee = 747,750. */
export const PAYMENT_AMOUNT = 750_000;
export const WRONG_AMOUNT = 740_000;
export const FEE_BPS = 30;
export const PAYOUT_FEE = Math.round((PAYMENT_AMOUNT * FEE_BPS) / 10_000);
export const PAYOUT_NET = PAYMENT_AMOUNT - PAYOUT_FEE;
export const VALUE_DATE_WINDOW_DAYS = 2;
export const PAYOUT_REFERENCE = "PFB7F3A2C914E";

export type PaymentStatus = "PENDING" | "AUTHORIZED" | "SUCCESS" | "SETTLED" | "RECONCILED" | "MANUAL_REVIEW";
export type PayoutStatus = "NONE" | "IN_TRANSIT" | "LANDED" | "BROKEN";

/** What the repo fingerprints to tell a repeated request from another one under the same key. */
export type PaymentOrder = { reference: string; amount: number };

/** The provider's webhooks a visitor can send. "forged" only claims to be the provider's. */
export type WebhookKind = "success" | "again" | "new-id" | "late-authorized" | "wrong-amount" | "forged";
export type StatementKind = "credit" | "no-credit" | "no-reference" | "reimport";

export type FlowInput =
  | { kind: "request"; key: string; order: PaymentOrder }
  | { kind: "webhook"; webhook: WebhookKind }
  | { kind: "release" }
  | { kind: "settle" }
  | { kind: "report"; matches: boolean }
  | { kind: "statement"; statement: StatementKind };

/** The repo's own outcome names. */
export type FlowOutcome =
  | "PAYMENT_INTENT_CREATED" | "IDEMPOTENCY_REPLAYED" | "IDEMPOTENCY_KEY_REUSED" | "INVALID_SIGNATURE"
  | "APPLIED" | "DUPLICATE_IGNORED" | "STALE_IGNORED" | "SENT_TO_REVIEW" | "PAYMENT_ON_HOLD"
  | "RELEASED" | "BATCH_CREATED" | "NOTHING_TO_SETTLE"
  | "MATCHED_AWAITING_BANK" | "RECONCILED" | "MATCHED_NO_ACTION" | "ALREADY_RECONCILED" | "MISMATCH"
  | "LANDED" | "MISSING_CREDIT" | "UNMATCHED_CREDIT" | "ALREADY_IMPORTED" | "NO_PAYOUT_YET";

export type FlowTone = "neutral" | "confirmed" | "uncertain" | "adverse";

export type ProviderEvent = { id: string; status: "SUCCESS" | "AUTHORIZED"; amount: number };

export type FlowEntry = {
  n: number;
  input: FlowInput;
  outcome: FlowOutcome;
  /** The HTTP answer to a payment request or a webhook. */
  http?: number;
  event?: ProviderEvent;
  tone: FlowTone;
  /** What happened, in everyday words. */
  plain: string;
  /** The mechanism, in the repo's terms. */
  hood: string;
};

export type FlowWorld = {
  status: PaymentStatus;
  heldFrom: PaymentStatus | null;
  /** The payments the shop's requests made, each under its key. */
  payments: Array<{ key: string; order: PaymentOrder }>;
  /** Inbox rows: event id → its payload, as the repo keeps them. */
  inbox: Record<string, ProviderEvent>;
  /** Statuses recorded on the provider transaction. */
  recorded: Array<ProviderEvent["status"]>;
  lastEvent: ProviderEvent | null;
  nextEvent: number;
  journals: string[];
  audit: string[];
  /** Review cases still open for a person. */
  reviewCases: string[];
  breaks: string[];
  payout: PayoutStatus;
  reportMatched: boolean;
  statementImported: boolean;
  bankLines: number;
  entries: FlowEntry[];
};

export const emptyFlow: FlowWorld = {
  status: "PENDING",
  heldFrom: null,
  payments: [],
  inbox: {},
  recorded: [],
  lastEvent: null,
  nextEvent: 1,
  journals: [],
  audit: [],
  reviewCases: [],
  breaks: [],
  payout: "NONE",
  reportMatched: false,
  statementImported: false,
  bankLines: 0,
  entries: [],
};

export const statusWord: Record<PaymentStatus, string> = {
  PENDING: "Waiting",
  AUTHORIZED: "Authorized",
  SUCCESS: "Paid",
  SETTLED: "Paid out",
  RECONCILED: "Reconciled",
  MANUAL_REVIEW: "On hold",
};

export const payoutWord: Record<PayoutStatus, string> = { NONE: "not paid out", IN_TRANSIT: "on its way", LANDED: "in the bank", BROKEN: "credit missing" };

const HOLDABLE: PaymentStatus[] = ["PENDING", "AUTHORIZED", "SUCCESS", "SETTLED", "RECONCILED"];
const idr = (amount: number) => `${amount.toLocaleString("en-US")} ${CURRENCY}`;
const eventId = (n: number) => `evt${n}`;

/** The event a webhook button sends, given what was sent before. */
function eventFor(world: FlowWorld, kind: WebhookKind): ProviderEvent | null {
  if (kind === "again") return world.lastEvent;
  const id = eventId(world.nextEvent);
  if (kind === "late-authorized") return { id, status: "AUTHORIZED", amount: PAYMENT_AMOUNT };
  if (kind === "wrong-amount") return { id, status: "SUCCESS", amount: WRONG_AMOUNT };
  return { id, status: "SUCCESS", amount: PAYMENT_AMOUNT };
}

/** Whichever evidence arrives second makes the payment RECONCILED: the report row or the landing. */
function reconcile(world: FlowWorld): FlowWorld {
  if (world.status !== "SETTLED" || !world.reportMatched || world.payout !== "LANDED") return world;
  return { ...world, status: "RECONCILED", audit: [...world.audit, "PAYMENT_RECONCILED"] };
}

/** The open review cases once one is resolved: only the first case of that reason closes. */
function resolveCase(cases: string[], reason: string) {
  const index = cases.indexOf(reason);
  return index < 0 ? cases : [...cases.slice(0, index), ...cases.slice(index + 1)];
}

type Step = Omit<FlowEntry, "n" | "input">;

function record(world: FlowWorld, input: FlowInput, step: Step, next: Partial<FlowWorld>): FlowWorld {
  const updated = { ...world, ...next };
  const entry: FlowEntry = { n: world.entries.length + 1, input, ...step };
  return { ...updated, entries: [...updated.entries, entry] };
}

/** One input against the payment, through the repo's rules. */
export function flowStep(world: FlowWorld, input: FlowInput): FlowWorld {
  if (input.kind === "request") {
    const { key, order } = input;
    const first = world.payments.find((payment) => payment.key === key);
    if (!first) {
      return record(world, input, {
        outcome: "PAYMENT_INTENT_CREATED", http: 201, tone: "neutral",
        plain: `The shop asked for ${idr(order.amount)} with a new key, so a payment was made.`,
        hood: `Idempotency-Key ${key} not seen → 201 · audit PAYMENT_INTENT_CREATED, RISK_DECISION`,
      }, { payments: [...world.payments, { key, order }], audit: [...world.audit, "PAYMENT_INTENT_CREATED", "RISK_DECISION"] });
    }
    if (first.order.reference !== order.reference || first.order.amount !== order.amount) {
      return record(world, input, {
        outcome: "IDEMPOTENCY_KEY_REUSED", http: 422, tone: "adverse",
        plain: "The shop used the same key for another order, so the request was refused.",
        hood: `Idempotency-Key ${key} seen, another fingerprint → 422 IDEMPOTENCY_KEY_REUSED · no payment, no audit`,
      }, {});
    }
    return record(world, input, {
      outcome: "IDEMPOTENCY_REPLAYED", http: 200, tone: "confirmed",
      plain: "The shop asked again with the same key, so it got the first payment back and no second one was made.",
      hood: `Idempotency-Key ${key} seen, same fingerprint → 200, Idempotent-Replayed: true · audit IDEMPOTENCY_REPLAYED`,
    }, { audit: [...world.audit, "IDEMPOTENCY_REPLAYED"] });
  }

  if (input.kind === "webhook") {
    const event = eventFor(world, input.webhook);
    if (!event) return world;
    // The signature is checked before the event is read, so nothing about a forged one is kept.
    if (input.webhook === "forged") {
      return record(world, input, {
        outcome: "INVALID_SIGNATURE", http: 401, event, tone: "adverse",
        plain: "A message said the order is paid, but the provider didn't sign it. It was refused and nothing was saved.",
        hood: "signature ≠ HMAC of the body with the shared secret → 401 INVALID_SIGNATURE · no inbox row, no audit",
      }, {});
    }
    const nextEvent = input.webhook === "again" ? world.nextEvent : world.nextEvent + 1;
    const says = event.status === "SUCCESS" ? (event.amount === PAYMENT_AMOUNT ? "“paid”" : `“paid ${idr(event.amount)}”`) : "“authorized”";
    const base = { event, lastEvent: event, nextEvent };

    // 1. The inbox: an event id seen before is answered without running anything again.
    if (world.inbox[event.id]) {
      return record(world, input, {
        outcome: "DUPLICATE_IGNORED", http: 200, event, tone: "confirmed",
        plain: `The provider sent ${says} again. It's already in the inbox, so we answered “got it” and changed nothing.`,
        hood: `inbox has ${event.id}, same payload → 200 DUPLICATE_IGNORED · audit DUPLICATE_WEBHOOK_IGNORED`,
      }, { ...base, audit: [...world.audit, "DUPLICATE_WEBHOOK_IGNORED"] });
    }
    // 2. A held payment takes nothing new; nothing is recorded, so the provider redelivers later.
    if (world.status === "MANUAL_REVIEW") {
      return record(world, input, {
        outcome: "PAYMENT_ON_HOLD", http: 409, event, tone: "uncertain",
        plain: `The provider sent ${says} while the payment is on hold. We asked it to try again later: nothing is recorded until a person decides.`,
        hood: `payment MANUAL_REVIEW → 409 PAYMENT_ON_HOLD (retryable) · audit WEBHOOK_DEFERRED · no inbox row`,
      }, { ...base, audit: [...world.audit, "WEBHOOK_DEFERRED"] });
    }
    const inbox = { ...world.inbox, [event.id]: event };
    // 3. An amount that disagrees holds the payment for a person.
    if (event.amount !== PAYMENT_AMOUNT) {
      const holdable = HOLDABLE.includes(world.status);
      return record(world, input, {
        outcome: "SENT_TO_REVIEW", http: 202, event, tone: "uncertain",
        plain: `The provider says ${idr(event.amount)} was paid, but the payment is ${idr(PAYMENT_AMOUNT)}. It's on hold until a person checks it.`,
        hood: `${event.id} amount ${event.amount} ≠ ${PAYMENT_AMOUNT} → 202 SENT_TO_REVIEW AMOUNT_MISMATCH · ${holdable ? `${world.status} → MANUAL_REVIEW` : "already final"} · review case · audit WEBHOOK_SENT_TO_REVIEW`,
      }, { ...base, inbox, status: holdable ? "MANUAL_REVIEW" : world.status, heldFrom: holdable ? world.status : world.heldFrom, reviewCases: [...world.reviewCases, "AMOUNT_MISMATCH"], audit: [...world.audit, "WEBHOOK_SENT_TO_REVIEW"] });
    }
    // 4. The same status under a new event id is news already known.
    if (world.recorded.includes(event.status)) {
      return record(world, input, {
        outcome: "DUPLICATE_IGNORED", http: 200, event, tone: "confirmed",
        plain: `The provider restated ${says} under a new message id. That status is already recorded, so nothing changed.`,
        hood: `${event.id} new, status ${event.status} already recorded on the transaction → 200 DUPLICATE_IGNORED · inbox row · audit WEBHOOK_IGNORED`,
      }, { ...base, inbox, audit: [...world.audit, "WEBHOOK_IGNORED"] });
    }
    // 5. AUTHORIZED after the capture is old news.
    const captured = world.journals.includes("CAPTURE");
    if (event.status === "AUTHORIZED" && captured) {
      return record(world, input, {
        outcome: "STALE_IGNORED", http: 200, event, tone: "confirmed",
        plain: `A late ${says} arrived after the payment was already paid. Old news: noted, and the payment stays paid.`,
        hood: `${event.id} AUTHORIZED after capture → 200 STALE_IGNORED · inbox row · audit WEBHOOK_IGNORED`,
      }, { ...base, inbox, recorded: [...world.recorded, event.status], audit: [...world.audit, "WEBHOOK_IGNORED"] });
    }
    // 6. Applied: the payment moves, and a capture books its journal.
    const to: PaymentStatus = event.status === "SUCCESS" ? "SUCCESS" : "AUTHORIZED";
    return record(world, input, {
      outcome: "APPLIED", http: 200, event, tone: "confirmed",
      plain: event.status === "SUCCESS"
        ? `The provider sent ${says}. The payment went from ${statusWord[world.status].toLowerCase()} to paid, and the capture is booked once.`
        : `The provider sent ${says}. The payment is authorized, waiting for the capture.`,
      hood: `${event.id} new · ${world.status} → ${to} → 200 APPLIED · audit TRANSACTION_STATE_CHANGED${to === "SUCCESS" ? " · ledger CAPTURE" : ""}`,
    }, { ...base, inbox, status: to, recorded: [...world.recorded, event.status], journals: to === "SUCCESS" ? [...world.journals, "CAPTURE"] : world.journals, audit: [...world.audit, "TRANSACTION_STATE_CHANGED"] });
  }

  if (input.kind === "release") {
    if (world.status !== "MANUAL_REVIEW" || !world.heldFrom) return world;
    return record(world, input, {
      outcome: "RELEASED", tone: "neutral",
      plain: `A person checked it and released the payment back to ${statusWord[world.heldFrom].toLowerCase()}. The provider's next delivery can now be applied.`,
      hood: `review case resolved: RELEASE_PAYMENT → MANUAL_REVIEW → ${world.heldFrom} · audit PAYMENT_STATE_CHANGED`,
    }, { status: world.heldFrom, heldFrom: null, reviewCases: resolveCase(world.reviewCases, "AMOUNT_MISMATCH"), audit: [...world.audit, "PAYMENT_STATE_CHANGED"] });
  }

  if (input.kind === "settle") {
    const held = world.status === "MANUAL_REVIEW";
    if (world.status !== "SUCCESS" || world.payout !== "NONE") {
      return record(world, input, {
        outcome: "NOTHING_TO_SETTLE", tone: held ? "confirmed" : "neutral",
        plain: held ? "Settlement skipped the payment: it's on hold, so it waits for a person, not for the money." : world.payout !== "NONE" ? "Already paid out: nothing settles twice." : "Nothing to pay out yet: the payment hasn't been paid.",
        hood: `settlement run → 409 NOTHING_TO_SETTLE${held ? " · held payment skipped, not failed" : ""}`,
      }, {});
    }
    return record(world, input, {
      outcome: "BATCH_CREATED", tone: "neutral",
      plain: `Paid out: ${idr(PAYMENT_AMOUNT)}, less the provider's fee of ${idr(PAYOUT_FEE)}, so ${idr(PAYOUT_NET)} is on its way to the bank. It isn't settled until the bank says so.`,
      hood: `batch → SUCCESS → SETTLED · ledger PAYOUT · outbox payout-<batch> · provider: gross ${PAYMENT_AMOUNT} − fee ${PAYOUT_FEE} = net ${PAYOUT_NET} · IN_TRANSIT, reference ${PAYOUT_REFERENCE}`,
    }, { status: "SETTLED", payout: "IN_TRANSIT", journals: [...world.journals, "PAYOUT"], audit: [...world.audit, "PAYMENT_SETTLED"] });
  }

  if (input.kind === "report") {
    if (!input.matches) {
      return record(world, input, {
        outcome: "MISMATCH", tone: "uncertain",
        plain: "The provider's daily report disagrees with our records. A review case is opened for a person; the payment itself keeps its state.",
        hood: "report row ≠ payment → MISMATCH · review case REPORT_MISMATCH · audit RECONCILIATION_MISMATCH_FOUND · no hold",
      }, { reviewCases: [...world.reviewCases, "REPORT_MISMATCH"], audit: [...world.audit, "RECONCILIATION_MISMATCH_FOUND"] });
    }
    if (world.status === "RECONCILED") return record(world, input, { outcome: "ALREADY_RECONCILED", tone: "neutral", plain: "The report matches, and the payment was already reconciled.", hood: "report row → ALREADY_RECONCILED" }, {});
    if (world.status !== "SETTLED") {
      return record(world, input, {
        outcome: "MATCHED_NO_ACTION", tone: "neutral",
        plain: "The report matches, but the payment hasn't been paid out yet, so there's nothing to reconcile.",
        hood: `report row matches, payment ${world.status} → MATCHED_NO_ACTION`,
      }, {});
    }
    const matched = { ...world, reportMatched: true };
    const after = reconcile(matched);
    return record(world, input, after.status === "RECONCILED"
      ? { outcome: "RECONCILED", tone: "confirmed", plain: "The provider's report matches, and the bank already holds the money: the payment is reconciled.", hood: "report row matches · payout LANDED → SETTLED → RECONCILED" }
      : {
        outcome: "MATCHED_AWAITING_BANK", tone: "neutral",
        plain: "The provider's report matches. That's its word, not the money: the payment waits for the bank statement.",
        hood: "report row matches, payout not landed → MATCHED_AWAITING_BANK · stays SETTLED",
      }, { reportMatched: true, status: after.status, audit: after.audit });
  }

  // The bank statement.
  const statement = input.statement;
  if (statement === "reimport") {
    if (!world.statementImported) return record(world, input, { outcome: "NO_PAYOUT_YET", tone: "neutral", plain: "No statement has been imported yet.", hood: "no statement to re-import" }, {});
    return record(world, input, {
      outcome: "ALREADY_IMPORTED", tone: "confirmed",
      plain: "The bank sent the same statement again. It was already imported, so nothing is booked twice.",
      hood: "statement id + line references seen → ALREADY_IMPORTED/0",
    }, {});
  }
  if (world.payout === "NONE") {
    return record(world, input, statement === "no-credit"
      ? { outcome: "NO_PAYOUT_YET", tone: "neutral", plain: "Nothing has been paid out, so no credit is expected yet.", hood: "no payout in transit" }
      : {
        outcome: "UNMATCHED_CREDIT", tone: "uncertain",
        plain: "Money arrived that no payout explains. It waits in suspense, with an open break for treasury.",
        hood: "credit, no payout to match → bank_suspense · break UNMATCHED_CREDIT (48h)",
      }, statement === "no-credit" ? {} : { statementImported: true, bankLines: world.bankLines + 1, breaks: [...world.breaks, "UNMATCHED_CREDIT"] });
  }
  if (statement === "no-credit") {
    if (world.payout !== "IN_TRANSIT") return record(world, input, { outcome: "NO_PAYOUT_YET", tone: "neutral", plain: "No payout is waiting for a credit.", hood: `payout ${world.payout}` }, {});
    return record(world, input, {
      outcome: "MISSING_CREDIT", tone: "adverse",
      plain: `Every statement up to the value date plus ${VALUE_DATE_WINDOW_DAYS} days is in, and the money never arrived. The payout is broken, treasury owns the break, and the payment stays paid out, not reconciled.`,
      hood: `statements through value date + ${VALUE_DATE_WINDOW_DAYS}d, no credit → IN_TRANSIT → BROKEN(MISSING_CREDIT) · break MISSING_CREDIT, owner TREASURY, due 24h · payment stays SETTLED`,
    }, { payout: "BROKEN", statementImported: true, breaks: [...world.breaks, "MISSING_CREDIT"] });
  }
  const referenced = statement === "credit";
  if (!referenced) {
    return record(world, input, {
      outcome: "UNMATCHED_CREDIT", tone: "uncertain",
      plain: `${idr(PAYOUT_NET)} arrived with no reference. The amount fits, but the amount alone proves nothing: it waits in suspense with an open break.`,
      hood: `credit ${PAYOUT_NET}, no EndToEndId → bank_suspense · break UNMATCHED_CREDIT (48h) · payout stays ${world.payout}`,
    }, { statementImported: true, bankLines: world.bankLines + 1, breaks: [...world.breaks, "UNMATCHED_CREDIT"] });
  }
  if (world.payout === "LANDED") return record(world, input, { outcome: "ALREADY_IMPORTED", tone: "neutral", plain: "That credit is already booked.", hood: "line already matched" }, {});
  const landed = reconcile({ ...world, payout: "LANDED", statementImported: true, bankLines: world.bankLines + 1, journals: [...world.journals, "PAYOUT_LANDED"] });
  return record(world, input, {
    outcome: "LANDED", tone: "confirmed",
    plain: landed.status === "RECONCILED"
      ? `The bank shows ${idr(PAYOUT_NET)} with the payout's reference: the money landed, and with the report already matching, the payment is reconciled.`
      : `The bank shows ${idr(PAYOUT_NET)} with the payout's reference: the money landed. It's reconciled once the provider's report matches too.`,
    hood: `credit EndToEndId ${PAYOUT_REFERENCE}, ${PAYOUT_NET} = provider net, value date in window → LANDED · ledger PAYOUT_LANDED (bank_cash + provider_fees = gross)${landed.status === "RECONCILED" ? " · SETTLED → RECONCILED" : ""}`,
  }, { ...landed, entries: world.entries });
}

export const playFlow = (inputs: readonly FlowInput[], from: FlowWorld = emptyFlow) => inputs.reduce(flowStep, from);

/* ------------------------------------------------------------- Comparison */

/** The same inputs through a system without an event inbox that trusts the provider's report. */
export type NaiveWorld = {
  status: PaymentStatus;
  captures: number;
  overwritten: number;
  wrongAmount: number;
  reconciledWithoutBank: number;
  bankHasMoney: boolean;
  /** What it did with the latest input, in everyday words. */
  last: string;
};

export const emptyNaive: NaiveWorld = { status: "PENDING", captures: 0, overwritten: 0, wrongAmount: 0, reconciledWithoutBank: 0, bankHasMoney: false, last: "" };

export function naiveStep(world: NaiveWorld, input: FlowInput, flow: FlowWorld): NaiveWorld {
  if (input.kind === "webhook") {
    const event = input.webhook === "again" ? flow.lastEvent : { status: input.webhook === "late-authorized" ? "AUTHORIZED" : "SUCCESS", amount: input.webhook === "wrong-amount" ? WRONG_AMOUNT : PAYMENT_AMOUNT };
    if (!event) return world;
    if (event.status === "AUTHORIZED") {
      const over = world.status === "SUCCESS" || world.status === "SETTLED" || world.status === "RECONCILED";
      return { ...world, status: "AUTHORIZED", overwritten: world.overwritten + (over ? 1 : 0), last: over ? "Wrote the old “authorized” over “paid”." : "Marked it authorized." };
    }
    const wrong = event.amount !== PAYMENT_AMOUNT;
    const captures = world.captures + 1;
    return {
      ...world,
      status: world.status === "SETTLED" || world.status === "RECONCILED" ? world.status : "SUCCESS",
      captures,
      wrongAmount: world.wrongAmount + (wrong ? 1 : 0),
      last: wrong ? `Took ${idr(event.amount)} as paid in full.` : captures > 1 ? `Booked the capture again (${captures} times).` : "Booked the capture.",
    };
  }
  if (input.kind === "settle") return world.status === "SUCCESS" ? { ...world, status: "SETTLED", last: "Paid it out." } : { ...world, last: "Nothing to pay out." };
  if (input.kind === "report") {
    if (!input.matches) return { ...world, last: "Ignored a report that disagrees." };
    if (world.status !== "SETTLED") return { ...world, last: "Nothing to reconcile." };
    return { ...world, status: "RECONCILED", reconciledWithoutBank: world.reconciledWithoutBank + (world.bankHasMoney ? 0 : 1), last: world.bankHasMoney ? "Marked it reconciled." : "Marked it reconciled on the provider's word, with no money in the bank." };
  }
  if (input.kind === "statement") {
    if (input.statement === "credit" || input.statement === "no-reference") return { ...world, bankHasMoney: true, last: "Saw money arrive." };
    if (input.statement === "no-credit") return { ...world, last: world.status === "RECONCILED" ? "Still says reconciled; the bank never paid." : "Didn't notice the missing money." };
    return { ...world, last: "Booked the statement again." };
  }
  return world;
}

/** Runs the repo and the comparison side by side over the same inputs. */
export function playBoth(inputs: readonly FlowInput[]) {
  let flow = emptyFlow;
  let naive = emptyNaive;
  for (const input of inputs) {
    naive = naiveStep(naive, input, flow);
    flow = flowStep(flow, input);
  }
  return { flow, naive };
}

/* ------------------------------------------------------------------ Story */

/** The case's story for a set of conditions: the deliveries, then the money's path to the bank. */
export function paymentStory(conditions: Record<string, string>): FlowInput[] {
  // A wrong amount runs the repo's amount-mismatch scenario: held, the corrected event waits (409),
  // a person releases the payment, and the provider's redelivery of the corrected event applies.
  const inputs: FlowInput[] = conditions.amount === "differs"
    ? [{ kind: "webhook", webhook: "wrong-amount" }, { kind: "webhook", webhook: "success" }, { kind: "release" }, { kind: "webhook", webhook: "again" }]
    : [{ kind: "webhook", webhook: "success" }];
  if (conditions.delivery === "duplicate") inputs.push({ kind: "webhook", webhook: "again" }, { kind: "webhook", webhook: "new-id" });
  if (conditions.delivery === "out-of-order") inputs.push({ kind: "webhook", webhook: "late-authorized" });
  inputs.push({ kind: "settle" }, { kind: "report", matches: true });
  inputs.push({ kind: "statement", statement: conditions.bank === "missing" ? "no-credit" : "credit" });
  return inputs;
}
