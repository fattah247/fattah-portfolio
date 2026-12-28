// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import {
  canonicalize,
  checksFor,
  createPhone,
  HEADER,
  HELD_BACK,
  LabBench,
  LabServer,
  reasonOf,
  runMove,
  signingInput,
  type LabPhone,
  type LabRequest,
} from "./lab";
import { printed, totalOf } from "./lab-run";
import { scenarios, trustgateResult } from "./scenarios";

const START = Date.parse("2026-12-22T05:00:00.000Z");
let phone: LabPhone;
beforeAll(async () => { phone = await createPhone(crypto); });

const statuses = (checks: ReturnType<typeof checksFor>) => Object.values(checks);

describe("the phone's signature", () => {
  it("covers the repo's eight lines, ending in the body's hash", async () => {
    const { deliveries: [{ request }], signingInput: input } = await runMove("changed", crypto, phone, START);
    const lines = input.split("\n");
    expect(lines.slice(0, 5)).toEqual(["POST", "/payments/reference", "2026-12-22T05:00:00.000Z", request.headers[HEADER.nonce], phone.keyId]);
    expect(lines.slice(5, 7)).toEqual(["", ""]);
    expect(lines[7]).toMatch(/^[0-9a-f]{64}$/);
    expect(lines).toHaveLength(8);
    expect(phone.keyId).toMatch(/^k_[0-9a-f]{16}$/);
  });

  it("signs the body in the repo's field order, without spaces", () => {
    expect(canonicalize({ payee: "trustgate-store", merchantReference: "TG-2026-12-22", currency: "IDR", amountMinor: 125_000 }))
      .toBe('{"amountMinor":125000,"currency":"IDR","merchantReference":"TG-2026-12-22","payee":"trustgate-store"}');
  });
});

describe("the four attacks of the app's Lab", () => {
  it.each([
    ["replay", "CHALLENGE_REUSED"],
    ["changed", "SIGNATURE_MISMATCH"],
    ["late", "OUTSIDE_TIME_WINDOW"],
    ["rapid", "TOO_MANY_PAYMENTS"],
  ] as const)("%s ends in %s", async (move, reason) => {
    const answer = await runMove(move, crypto, phone, START);
    expect(answer.outcome).toBe("stopped");
    expect(reasonOf(answer)).toBe(reason);
  });

  it("accepts the first copy of a replay, and charges exactly three of six", async () => {
    expect((await runMove("replay", crypto, phone, START)).deliveries.map(({ answer }) => answer.kind)).toEqual(["accepted", "rejected"]);
    const rapid = await runMove("rapid", crypto, phone, START);
    expect(rapid.deliveries.map(({ answer }) => answer.kind)).toEqual(["processed", "processed", "processed", "rejected"]);
    expect(rapid.waiting).toBe(2);
  });

  it("gives the same answer however often a move is run", async () => {
    for (let run = 0; run < 3; run += 1) expect((await runMove("rapid", crypto, phone, START)).deliveries).toHaveLength(4);
  });

  it("stops at the check that failed and never reaches the ones after it", async () => {
    expect(statuses((await runMove("late", crypto, phone, START)).checks)).toEqual(["stopped", "unreached", "unreached", "skipped", "unreached", "skipped"]);
    expect(statuses((await runMove("changed", crypto, phone, START)).checks)).toEqual(["passed", "passed", "stopped", "skipped", "unreached", "skipped"]);
    expect(statuses((await runMove("replay", crypto, phone, START)).checks)).toEqual(["passed", "passed", "passed", "skipped", "stopped", "skipped"]);
    expect(statuses((await runMove("rapid", crypto, phone, START)).checks)).toEqual(["passed", "passed", "passed", "passed", "passed", "stopped"]);
    expect(new Set(statuses(checksFor(null, "pay")))).toEqual(new Set(["idle"]));
  });
});

describe("a phone that lies about itself", () => {
  it("is paid by the development server and blocked by the strict one, from the same report", async () => {
    const answer = await runMove("lie", crypto, phone, START);
    expect(answer.outcome).toBe("through");
    expect(answer.report?.authorization).toMatchObject({ decision: "ALLOW", reasons: ["No problems found", "Play Integrity in test mode"] });
    expect(answer.strict).toEqual({ decision: "BLOCK", level: "HIGH", reasons: ["No problems found", "Play Integrity check invalid"], nonce: null });
  });

  it("isn't signed off by a strict server without Google's answer", async () => {
    const { report } = await runMove("lie", crypto, phone, START);
    const strict = new LabServer(crypto, () => START, "strict");
    strict.register(phone);
    expect(await strict.authorizePayment(phone.keyId, { ...report!, integrityToken: null })).toMatchObject({ decision: "REQUIRE CONFIRMATION", nonce: null });
  });

  it("can't have someone else sign for it, reuse another report's answer, or be believed about a phone that admits a problem", async () => {
    const { report } = await runMove("lie", crypto, phone, START);
    const server = new LabServer(crypto, () => START);
    server.register(phone);
    const other = await createPhone(crypto);
    expect((await server.authorizePayment(phone.keyId, { ...report!, signature: await other.sign(report!.evidence) })).reasons).toEqual(["Report not signed by this phone"]);
    expect((await server.authorizePayment(phone.keyId, { ...report!, integrityToken: "mock:0" })).decision).toBe("BLOCK");
    const honest = report!.evidence.replace('"root_package","detected":false', '"root_package","detected":true');
    expect((await server.authorizePayment(phone.keyId, { ...report!, evidence: honest, signature: await phone.sign(honest) })).reasons).toContain("Root app installed");
  });
});

describe("the payment in the visitor's hands", () => {
  it("is charged once, and sent again only gets the first result back", async () => {
    const bench = await LabBench.open(crypto, START);
    const payment = await bench.newPayment();
    const first = await bench.send(payment);
    expect(first.outcome).toBe("accepted");
    expect(new Set(statuses(first.checks))).toEqual(new Set(["passed"]));
    const again = await bench.send(payment);
    expect(again.outcome).toBe("repeated");
    expect(statuses(again.checks)).toEqual(["passed", "passed", "passed", "stopped", "unreached", "unreached"]);
    expect(bench.chargedPayments).toBe(1);
  });

  it("ends as the case's Result says: a changed total is refused and nothing is charged", async () => {
    const story = scenarios.find((scenario) => scenario.slug === "trustgate")!;
    expect(story.consequence).toBe("The phone signed 1,250, but 12,500 arrived. The server noticed and refused it.");
    expect(trustgateResult).toEqual({ baseline: "Charges 12,500", designed: "Refused, nothing charged" });

    const bench = await LabBench.open(crypto, START);
    const signed = await bench.newPayment();
    expect(printed(totalOf(signed.body))).toBe("1,250");
    const changed = { ...signed, body: signed.body.replace('"amountMinor":125000', '"amountMinor":1250000') };
    expect(printed(totalOf(changed.body))).toBe("12,500");

    const refused = await bench.send(changed);
    expect(refused.endpoint).toBe("pay");
    expect(refused.deliveries[0].answer).toEqual({ kind: "rejected", reason: "SIGNATURE_MISMATCH" });
    expect(bench.chargedPayments).toBe(0);
    // The refusal leaves no trace: the genuine payment is a first charge, not a repeat.
    expect((await bench.send(signed)).deliveries[0].answer).toEqual({ kind: "processed", replayed: false });
    expect(bench.chargedPayments).toBe(1);
  });

  it("is refused on the paying address when it arrives late, and charges nothing", async () => {
    let clock = START;
    const server = new LabServer(crypto, () => clock);
    const bench = await LabBench.open(crypto, START);
    server.register(bench.phone);
    const signed = await bench.newPayment();
    clock = Date.parse(signed.headers[HEADER.timestamp]) + HELD_BACK;
    expect(await server.pay(signed)).toEqual({ kind: "rejected", reason: "OUTSIDE_TIME_WINDOW" });
    expect(server.chargedPayments).toBe(0);
  });

  it("never runs an honest visitor into the payment limit", async () => {
    const bench = await LabBench.open(crypto, START);
    for (let index = 0; index < 6; index += 1) expect((await bench.send(await bench.newPayment())).outcome).toBe("accepted");
  });
});

describe("the server's own rules", () => {
  const setup = async () => {
    let clock = START;
    const server = new LabServer(crypto, () => clock);
    server.register(phone);
    const { request } = (await runMove("replay", crypto, phone, START)).deliveries[0];
    const resign = async (headers: Record<string, string>): Promise<LabRequest> => {
      const next = { ...request, headers: { ...request.headers, ...headers } };
      return { ...next, headers: { ...next.headers, [HEADER.signature]: await phone.sign(await signingInput(crypto, next)) } };
    };
    return { server, request, resign, wait: (ms: number) => { clock += ms; } };
  };

  it("refuses every signed header that changes", async () => {
    const { server, resign } = await setup();
    const request = await resign({ [HEADER.nonce]: server.issueVerificationChallenge(phone.keyId) });
    for (const [name, value] of [[HEADER.timestamp, new Date(START + 1000).toISOString()], [HEADER.nonce, "0".repeat(32)], [HEADER.idempotencyKey, "pay_1"], [HEADER.signature, "not base64!"]]) {
      expect(await server.check({ ...request, headers: { ...request.headers, [name]: value } })).toEqual({ kind: "rejected", reason: "SIGNATURE_MISMATCH" });
    }
    expect(await server.check(request)).toEqual({ kind: "accepted" });
  });

  it("names a missing header, a bad time, an unknown phone, and a code it never issued", async () => {
    const { server, request, resign } = await setup();
    const other = await createPhone(crypto);
    expect(await server.check(await resign({ [HEADER.nonce]: "" }))).toEqual({ kind: "rejected", reason: "MISSING_HEADERS" });
    expect(await server.check(await resign({ [HEADER.nonce]: "a\nb" }))).toEqual({ kind: "rejected", reason: "MISSING_HEADERS" });
    expect(await server.check(await resign({ [HEADER.timestamp]: "soon" }))).toEqual({ kind: "rejected", reason: "MALFORMED_TIMESTAMP" });
    expect(await server.check(await resign({ [HEADER.keyId]: other.keyId }))).toEqual({ kind: "rejected", reason: "UNKNOWN_KEY" });
    expect(await server.check(request)).toEqual({ kind: "rejected", reason: "UNKNOWN_CHALLENGE" });
  });

  it("takes a payment for exactly the five minutes of its window", async () => {
    const { server, resign, wait } = await setup();
    const request = await resign({ [HEADER.nonce]: server.issueVerificationChallenge(phone.keyId) });
    wait(5 * 60_000);
    expect(await server.check(request)).toEqual({ kind: "accepted" });
    wait(1);
    expect(await server.check(request)).toEqual({ kind: "rejected", reason: "OUTSIDE_TIME_WINDOW" });
  });
});
