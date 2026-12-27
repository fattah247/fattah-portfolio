// TrustGate's request signing and the server that checks it, ported from the commit `device-proof.ts` pins.
// Not ported, because nothing here can reach them: revoked keys, confirmations, habit checks and the daily amount.
// Nor are the strict policy's key attestation and new-phone rule, which could only make its answer stricter.

import { assessDevice, deviceChecks, type GateDecision, type RiskLevel } from "./device-risk";

const MINUTE = 60_000;
/** `ReferenceSigningScheme.TIME_WINDOW`, also `CHALLENGE_LIFETIME`. */
export const TIME_WINDOW = 5 * MINUTE;
/** `PaymentLimits.development()`. */
export const PAYMENT_LIMIT = { count: 3, window: MINUTE } as const;
export const RAPID_PAYMENT_TRIES = 6;
/** The app dates its held-back copy the window plus `LATE_DELIVERY_MARGIN` (1 minute) ago. */
export const HELD_BACK = TIME_WINDOW + MINUTE;

const METHOD = "POST";
const PATH = "/payments/reference";
export const HEADER = {
  timestamp: "X-Request-Timestamp",
  nonce: "X-Request-Nonce",
  keyId: "X-Key-Id",
  idempotencyKey: "Idempotency-Key",
  signature: "X-Request-Signature",
} as const;

/** `PaymentRequestPayload`, with the amount in minor units: 125000 is IDR 1,250. */
export type Payload = { amountMinor: number; currency: string; merchantReference: string; payee: string };

export const REFERENCE_AMOUNT = 125_000;
const referencePayment = (at: number): Payload => ({
  amountMinor: REFERENCE_AMOUNT,
  currency: "IDR",
  merchantReference: `TG-${new Date(at).toISOString().slice(0, 10)}`,
  payee: "trustgate-store",
});

/** The exact body that gets hashed: kotlinx's field order, no spaces. */
export const canonicalize = ({ amountMinor, currency, merchantReference, payee }: Payload) => JSON.stringify({ amountMinor, currency, merchantReference, payee });

export type LabRequest = { method: string; path: string; headers: Record<string, string>; body: string };

/** The Web Crypto calls used here, so a test can stand in for them. */
export type LabCrypto = Pick<Crypto, "getRandomValues" | "subtle">;

const utf8 = (text: string) => new TextEncoder().encode(text);
const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
function decodeOrNull(value: string) {
  try {
    return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

const ECDSA = { name: "ECDSA", namedCurve: "P-256" } as const;
const SHA256_WITH_ECDSA = { name: "ECDSA", hash: "SHA-256" } as const;

async function sha256(crypto: LabCrypto, value: string | ArrayBuffer) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", typeof value === "string" ? utf8(value) : value));
}
const sha256Hex = async (crypto: LabCrypto, value: string | ArrayBuffer) => hex(await sha256(crypto, value));
const randomHex = (crypto: LabCrypto, length: number) => hex(crypto.getRandomValues(new Uint8Array(length)));

/** `ReferenceSigningScheme.signingInput`: one value per line. The empty line is the confirmation, which these payments don't need. */
export async function signingInput(crypto: LabCrypto, request: LabRequest) {
  const { headers } = request;
  return [
    request.method,
    request.path,
    headers[HEADER.timestamp],
    headers[HEADER.nonce],
    headers[HEADER.keyId],
    headers[HEADER.idempotencyKey] ?? "",
    "",
    await sha256Hex(crypto, request.body),
  ].join("\n");
}

/** The phone: a key pair whose private half can sign and can't be read out. */
export type LabPhone = { keyId: string; publicKey: CryptoKey; sign: (input: string) => Promise<string> };

export async function createPhone(crypto: LabCrypto): Promise<LabPhone> {
  const pair = await crypto.subtle.generateKey(ECDSA, false, ["sign", "verify"]);
  const keyId = `k_${(await sha256Hex(crypto, await crypto.subtle.exportKey("spki", pair.publicKey))).slice(0, 16)}`;
  return {
    keyId,
    publicKey: pair.publicKey,
    // WebCrypto returns the signature's two numbers side by side; Android wraps the same two in DER.
    sign: async (input) => encode(new Uint8Array(await crypto.subtle.sign(SHA256_WITH_ECDSA, pair.privateKey, utf8(input)))),
  };
}

async function signRequest(crypto: LabCrypto, phone: LabPhone, { payload, nonce, at, idempotencyKey }: { payload: Payload; nonce: string; at: number; idempotencyKey?: string }): Promise<LabRequest> {
  const request: LabRequest = {
    method: METHOD,
    path: PATH,
    headers: {
      [HEADER.timestamp]: new Date(at).toISOString(),
      [HEADER.nonce]: nonce,
      [HEADER.keyId]: phone.keyId,
      ...(idempotencyKey ? { [HEADER.idempotencyKey]: idempotencyKey } : {}),
    },
    body: canonicalize(payload),
  };
  return { ...request, headers: { ...request.headers, [HEADER.signature]: await phone.sign(await signingInput(crypto, request)) } };
}

/** The `RejectionReason`s this port can answer with. */
export type RejectionReason =
  | "MISSING_HEADERS"
  | "MALFORMED_TIMESTAMP"
  | "OUTSIDE_TIME_WINDOW"
  | "UNKNOWN_KEY"
  | "SIGNATURE_MISMATCH"
  | "UNKNOWN_CHALLENGE"
  | "CHALLENGE_REUSED"
  | "IDEMPOTENCY_CONFLICT"
  | "TOO_MANY_PAYMENTS"
  | "PAYMENT_CHANGED";

/** The server's checks in plain words, in the order it runs them. Two of them guard payments only. */
export const serverChecks = [
  { id: "time", name: "Sent within 5 minutes of signing" },
  { id: "key", name: "Signed by a registered phone" },
  { id: "signature", name: "Nothing changed since signing" },
  { id: "charged", name: "Not charged already", paymentsOnly: true },
  { id: "code", name: "One-time code not used yet" },
  { id: "limit", name: "Within the payment limit", paymentsOnly: true },
] as const;
export type CheckId = (typeof serverChecks)[number]["id"];
/** `skipped`: the check belongs to payments, and this request was only checked. */
export type CheckStatus = "idle" | "passed" | "stopped" | "unreached" | "skipped";

const checkBehind: Record<RejectionReason, CheckId> = {
  MISSING_HEADERS: "time",
  MALFORMED_TIMESTAMP: "time",
  OUTSIDE_TIME_WINDOW: "time",
  UNKNOWN_KEY: "key",
  SIGNATURE_MISMATCH: "signature",
  IDEMPOTENCY_CONFLICT: "charged",
  UNKNOWN_CHALLENGE: "code",
  CHALLENGE_REUSED: "code",
  PAYMENT_CHANGED: "code",
  TOO_MANY_PAYMENTS: "limit",
};

export type ServerAnswer =
  | { kind: "accepted" }
  | { kind: "processed"; replayed: boolean }
  | { kind: "rejected"; reason: RejectionReason };

/** Where each check stood when the server answered: the first failure answers and the rest never run. */
export function checksFor(answer: ServerAnswer | null, endpoint: "check" | "pay"): Record<CheckId, CheckStatus> {
  const stoppedAt: CheckId | null = answer?.kind === "rejected" ? checkBehind[answer.reason] : answer?.kind === "processed" && answer.replayed ? "charged" : null;
  let reached = true;
  return Object.fromEntries(serverChecks.map((check) => {
    if (!answer) return [check.id, "idle"];
    if (endpoint === "check" && "paymentsOnly" in check) return [check.id, "skipped"];
    if (!reached) return [check.id, "unreached"];
    if (check.id !== stoppedAt) return [check.id, "passed"];
    reached = false;
    return [check.id, "stopped"];
  })) as Record<CheckId, CheckStatus>;
}

/** One request as the server received it. */
export type Delivery = {
  /** The body the phone signed; `request.body` is what arrived. */
  signedBody: string;
  request: LabRequest;
  answer: ServerAnswer;
};

/** What the phone says about itself before a payment (`DeviceEvidence`), as the exact text it signs. */
export type Report = { evidence: string; signature: string; integrityToken: string | null };
export type Authorization = { decision: GateDecision; level: RiskLevel; reasons: string[]; nonce: string | null };
export type PolicyName = "development" | "strict";

type Challenge = { purpose: "VERIFICATION" | "PAYMENT"; keyId: string; expiresAt: number; boundHash?: string };

const levels: RiskLevel[] = ["LOW", "MEDIUM", "HIGH"];

/** `ReferenceBackend.kt` under the development or strict rules of `RiskPolicy.kt` and `BackendPolicy.kt`. */
export class LabServer {
  private readonly keys = new Map<string, CryptoKey>();
  private readonly live = new Map<string, Challenge>();
  private readonly spent = new Set<string>();
  private readonly ledger = new Map<string, { fingerprint: string; at: number }>();

  constructor(
    private readonly crypto: LabCrypto,
    private readonly now: () => number,
    private readonly policy: PolicyName = "development",
  ) {}

  get chargedPayments() {
    return this.ledger.size;
  }

  register(phone: LabPhone) {
    this.keys.set(phone.keyId, phone.publicKey);
  }

  /** A one-time code for a request that is only checked, with nothing charged. */
  issueVerificationChallenge(keyId: string) {
    return this.issueChallenge({ purpose: "VERIFICATION", keyId });
  }

  /** Decides from the phone's signed report, and on ALLOW issues the one-time code this payment must sign. */
  async authorizePayment(keyId: string, report: Report): Promise<Authorization> {
    const refuse = (reason: string): Authorization => ({ decision: "BLOCK", level: "HIGH", reasons: [reason], nonce: null });
    const key = this.keys.get(keyId);
    if (!key) return refuse("Unknown phone");
    if (!(await this.verify(key, report.evidence, report.signature))) return refuse("Report not signed by this phone");
    const evidence = JSON.parse(report.evidence) as { collectedAt: string; signals: Array<{ id: string; detected: boolean }>; payment: Payload };
    if (Math.abs(this.now() - Date.parse(evidence.collectedAt)) > TIME_WINDOW) return refuse("Report out of date");

    const device = assessDevice(Object.fromEntries(evidence.signals.map((signal) => [signal.id, signal.detected ? "found" : "clear"])));
    const reasons = device.found.length ? device.found.map((check) => check.name) : ["No problems found"];
    let level = device.level;
    const note = (reason: string, atLeast: RiskLevel) => {
      reasons.push(reason);
      level = levels[Math.max(levels.indexOf(level), levels.indexOf(atLeast))];
    };
    // RiskPolicy.assess: a strict server has Google decode the answer, and Google never issued a made-up one.
    // The development policy reads it itself, and holds it to the report's hash.
    if (report.integrityToken === null) {
      if (this.policy === "strict") note("No Play Integrity check", "MEDIUM");
    } else if (this.policy === "strict") {
      note("Play Integrity check invalid", "HIGH");
    } else if (report.integrityToken !== `mock:${await sha256Hex(this.crypto, report.evidence)}`) {
      note("Play Integrity check was for a different request", "HIGH");
    } else {
      note("Play Integrity in test mode", "LOW");
    }
    if (this.recentPayments() >= PAYMENT_LIMIT.count) note("Too many payments. Try again in a few minutes", "HIGH");

    const decision: GateDecision = level === "LOW" ? "ALLOW" : level === "MEDIUM" ? "REQUIRE CONFIRMATION" : "BLOCK";
    const nonce = decision === "ALLOW" ? this.issueChallenge({ purpose: "PAYMENT", keyId, boundHash: await sha256Hex(this.crypto, canonicalize(evidence.payment)) }) : null;
    return { decision, level, reasons, nonce };
  }

  /** `POST /payments/reference/check`: checks a signed request and spends its code, charging nothing. */
  async check(request: LabRequest): Promise<ServerAnswer> {
    const failed = await this.checkSignature(request);
    if (failed) return { kind: "rejected", reason: failed };
    const nonce = request.headers[HEADER.nonce];
    if (!this.challengeFor(nonce, "VERIFICATION", request.headers[HEADER.keyId])) return { kind: "rejected", reason: this.missingChallengeReason(nonce) };
    this.spend(nonce);
    return { kind: "accepted" };
  }

  /** `POST /payments/reference`: charges at most once per charge-once key. */
  async pay(request: LabRequest): Promise<ServerAnswer> {
    const rejected = (reason: RejectionReason): ServerAnswer => ({ kind: "rejected", reason });
    const failed = await this.checkSignature(request);
    if (failed) return rejected(failed);
    const { [HEADER.idempotencyKey]: idempotencyKey, [HEADER.nonce]: nonce, [HEADER.keyId]: keyId } = request.headers;
    if (!idempotencyKey) return rejected("MISSING_HEADERS");
    const bodyHash = await sha256Hex(this.crypto, request.body);
    const fingerprint = `${request.path}|${bodyHash}`;
    const entry = this.ledger.get(`${keyId}|${idempotencyKey}`);
    if (entry) return entry.fingerprint === fingerprint ? { kind: "processed", replayed: true } : rejected("IDEMPOTENCY_CONFLICT");

    const challenge = this.challengeFor(nonce, "PAYMENT", keyId);
    if (!challenge) return rejected(this.missingChallengeReason(nonce));
    if (challenge.boundHash !== bodyHash) return rejected("PAYMENT_CHANGED");
    this.spend(nonce);
    // Checked when charging, so codes collected in advance can't add up past the limit.
    if (this.recentPayments() >= PAYMENT_LIMIT.count) return rejected("TOO_MANY_PAYMENTS");
    this.ledger.set(`${keyId}|${idempotencyKey}`, { fingerprint, at: this.now() });
    return { kind: "processed", replayed: false };
  }

  async receive(endpoint: "check" | "pay", request: LabRequest, signedBody = request.body): Promise<Delivery> {
    return { signedBody, request, answer: await this[endpoint](request) };
  }

  /** The checks every signed request passes first, in `checkSignature`'s order. */
  private async checkSignature(request: LabRequest): Promise<RejectionReason | null> {
    const { [HEADER.timestamp]: timestamp, [HEADER.nonce]: nonce, [HEADER.keyId]: keyId, [HEADER.signature]: signature } = request.headers;
    if (![timestamp, nonce, keyId, signature].every((value) => value?.trim())) return "MISSING_HEADERS";
    // The signed values are joined with line breaks, so one inside a value could shift the others.
    if ([timestamp, nonce, keyId, request.headers[HEADER.idempotencyKey]].some((value) => value?.includes("\n"))) return "MISSING_HEADERS";
    const signedAt = Date.parse(timestamp);
    if (Number.isNaN(signedAt)) return "MALFORMED_TIMESTAMP";
    if (Math.abs(this.now() - signedAt) > TIME_WINDOW) return "OUTSIDE_TIME_WINDOW";
    const key = this.keys.get(keyId);
    if (!key) return "UNKNOWN_KEY";
    return (await this.verify(key, await signingInput(this.crypto, request), signature)) ? null : "SIGNATURE_MISMATCH";
  }

  private async verify(key: CryptoKey, input: string, signature: string) {
    const presented = decodeOrNull(signature);
    return presented !== null && this.crypto.subtle.verify(SHA256_WITH_ECDSA, key, presented, utf8(input));
  }

  private issueChallenge(challenge: Omit<Challenge, "expiresAt">) {
    const nonce = randomHex(this.crypto, 16);
    this.live.set(nonce, { ...challenge, expiresAt: this.now() + TIME_WINDOW });
    return nonce;
  }

  /** The live code `nonce` names. Nothing is spent here, so a refused forgery can't burn the real request's code. */
  private challengeFor(nonce: string, purpose: Challenge["purpose"], keyId: string) {
    const challenge = this.live.get(nonce);
    return challenge && challenge.purpose === purpose && challenge.keyId === keyId && challenge.expiresAt >= this.now() ? challenge : null;
  }

  private missingChallengeReason(nonce: string): RejectionReason {
    return this.spent.has(nonce) ? "CHALLENGE_REUSED" : "UNKNOWN_CHALLENGE";
  }

  private spend(nonce: string) {
    this.live.delete(nonce);
    this.spent.add(nonce);
  }

  private recentPayments() {
    const since = this.now() - PAYMENT_LIMIT.window;
    return [...this.ledger.values()].filter((entry) => entry.at > since).length;
  }
}

/** The app's four Lab tests (`LabTest` in `LabScreen.kt`), and the site's own `lie`, which its Lab doesn't have. */
export type MoveId = "replay" | "changed" | "late" | "rapid" | "lie";

export type Outcome = "stopped" | "accepted" | "repeated" | "through";

export type LabAnswer = {
  source: MoveId | "own";
  outcome: Outcome;
  /** Every request the server received, in order; the last one decided the outcome. */
  deliveries: Delivery[];
  /** Payments that were never sent, because one before them was refused. */
  waiting: number;
  checks: Record<CheckId, CheckStatus>;
  endpoint: "check" | "pay";
  /** What the server put back together to check the last signature. */
  signingInput: string;
  report?: Report & { authorization: Authorization };
  /** What a strict server says to the same report. */
  strict?: Authorization;
};

export const reasonOf = ({ deliveries }: LabAnswer) => {
  const last = deliveries[deliveries.length - 1].answer;
  return last.kind === "rejected" ? last.reason : null;
};

/** A signed report that finds nothing. A rooted phone can sign the same one. */
async function signReport(crypto: LabCrypto, phone: LabPhone, at: number, payment: Payload): Promise<Report> {
  const evidence = JSON.stringify({
    deviceKeyId: phone.keyId,
    collectedAt: new Date(at).toISOString(),
    signals: deviceChecks.map(({ id }) => ({ id, detected: false })),
    simulated: false,
    payment,
    utcOffsetMinutes: null,
  });
  return { evidence, signature: await phone.sign(evidence), integrityToken: `mock:${await sha256Hex(crypto, evidence)}` };
}

/** Asks to pay, then signs the payment with the code the server gives. */
async function signedPayment(crypto: LabCrypto, phone: LabPhone, server: LabServer, now: () => number) {
  const payload = referencePayment(now());
  const report = await signReport(crypto, phone, now(), payload);
  const authorization = await server.authorizePayment(phone.keyId, report);
  if (!authorization.nonce) throw new Error(authorization.reasons.join(", "));
  const request = await signRequest(crypto, phone, { payload, nonce: authorization.nonce, at: now(), idempotencyKey: `pay_${randomHex(crypto, 16)}` });
  return { report: { ...report, authorization }, request };
}

async function answerFor(crypto: LabCrypto, answer: Pick<LabAnswer, "source" | "endpoint" | "deliveries" | "report" | "strict"> & { waiting?: number }): Promise<LabAnswer> {
  const last = answer.deliveries[answer.deliveries.length - 1];
  const outcome: Outcome = last.answer.kind === "rejected"
    ? "stopped"
    : last.answer.kind === "processed" && last.answer.replayed ? "repeated" : answer.source === "own" ? "accepted" : "through";
  return { waiting: 0, ...answer, outcome, checks: checksFor(last.answer, answer.endpoint), signingInput: await signingInput(crypto, last.request) };
}

/**
 * Runs one move against a server of its own, so one attack's payments never count against the next.
 * Time is the server's: "late" moves its clock on and delivers the same request.
 */
export async function runMove(move: MoveId, crypto: LabCrypto, phone: LabPhone, startedAt = Date.now()): Promise<LabAnswer> {
  let clock = startedAt;
  const now = () => clock;
  const server = new LabServer(crypto, now);
  server.register(phone);

  if (move === "lie") {
    const { request, report } = await signedPayment(crypto, phone, server, now);
    const deliveries = [await server.receive("pay", request)];
    const strict = new LabServer(crypto, now, "strict");
    strict.register(phone);
    return answerFor(crypto, { source: move, endpoint: "pay", deliveries, report, strict: await strict.authorizePayment(phone.keyId, report) });
  }
  if (move === "rapid") {
    const payments: LabRequest[] = [];
    for (let index = 0; index < RAPID_PAYMENT_TRIES; index += 1) payments.push((await signedPayment(crypto, phone, server, now)).request);
    const deliveries: Delivery[] = [];
    for (const request of payments) {
      deliveries.push(await server.receive("pay", request));
      if (deliveries[deliveries.length - 1].answer.kind === "rejected") break;
    }
    return answerFor(crypto, { source: move, endpoint: "pay", deliveries, waiting: payments.length - deliveries.length });
  }

  const payload = referencePayment(clock);
  const request = await signRequest(crypto, phone, { payload, nonce: server.issueVerificationChallenge(phone.keyId), at: clock });
  if (move === "late") clock += HELD_BACK;
  const arriving = move === "changed" ? { ...request, body: canonicalize({ ...payload, amountMinor: payload.amountMinor * 10 }) } : request;
  const deliveries = [await server.receive("check", arriving, request.body)];
  if (move === "replay") deliveries.push(await server.receive("check", request));
  return answerFor(crypto, { source: move, endpoint: "check", deliveries });
}

/** The visitor's own phone, server and clock. The clock only moves when the phone signs the next payment. */
export class LabBench {
  private clock: number;
  private readonly server: LabServer;

  private constructor(private readonly crypto: LabCrypto, readonly phone: LabPhone, startedAt: number) {
    this.clock = startedAt;
    this.server = new LabServer(crypto, () => this.clock);
    this.server.register(phone);
  }

  static async open(crypto: LabCrypto, startedAt = Date.now()) {
    return new LabBench(crypto, await createPhone(crypto), startedAt);
  }

  get chargedPayments() {
    return this.server.chargedPayments;
  }

  /** A fresh signed payment, more than a minute after the last, so the payment limit never blocks an honest one. */
  async newPayment(): Promise<LabRequest> {
    this.clock += PAYMENT_LIMIT.window + 1000;
    return (await signedPayment(this.crypto, this.phone, this.server, () => this.clock)).request;
  }

  async send(request: LabRequest): Promise<LabAnswer> {
    return answerFor(this.crypto, { source: "own", endpoint: "pay", deliveries: [await this.server.receive("pay", request)] });
  }
}
