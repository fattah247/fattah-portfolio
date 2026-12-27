import { describe, expect, it } from "vitest";
import { emptyFlow, flowStep, naiveStep, emptyNaive, PAYOUT_FEE, PAYOUT_NET, paymentStory, playBoth, playFlow, type FlowInput } from "./payment-flow";
import { projectScenario } from "./scenarios";

const send = (webhook: Extract<FlowInput, { kind: "webhook" }>["webhook"]): FlowInput => ({ kind: "webhook", webhook });
const outcomes = (inputs: FlowInput[]) => playFlow(inputs).entries.map((entry) => [entry.outcome, entry.http].filter(Boolean).join(" "));

describe("payment flow (Payflow's ProviderWebhookService, settlement and bank leg)", () => {
  it("answers a repeat from the inbox and a restated status as known news, capturing once (scenario duplicate-webhook)", () => {
    const world = playFlow([send("success"), send("again"), send("new-id"), send("late-authorized")]);
    expect(world.entries.map((entry) => `${entry.outcome} ${entry.http}`)).toEqual(["APPLIED 200", "DUPLICATE_IGNORED 200", "DUPLICATE_IGNORED 200", "STALE_IGNORED 200"]);
    expect(world.status).toBe("SUCCESS");
    expect(world.journals).toEqual(["CAPTURE"]);
    expect(Object.keys(world.inbox)).toHaveLength(3);
  });

  it("holds a wrong amount, defers the corrected event while held, and applies its redelivery after release (scenario amount-mismatch)", () => {
    const world = playFlow([send("wrong-amount"), send("success"), { kind: "release" }, send("again")]);
    expect(world.entries.map((entry) => [entry.outcome, entry.http].filter(Boolean).join(" "))).toEqual(["SENT_TO_REVIEW 202", "PAYMENT_ON_HOLD 409", "RELEASED", "APPLIED 200"]);
    expect(world.status).toBe("SUCCESS");
    // RELEASE_PAYMENT resolves the review case it answered, so nothing is left waiting for a person.
    expect(world.reviewCases).toEqual([]);
    expect(playFlow([send("wrong-amount")]).reviewCases).toEqual(["AMOUNT_MISMATCH"]);
    // The deferred event left no inbox row, which is why its redelivery could be applied.
    expect(world.journals).toEqual(["CAPTURE"]);
  });

  it("pays out net of the provider's fee and reconciles only with both the report and a landed credit (scenario bank-reconciliation)", () => {
    expect([PAYOUT_FEE, PAYOUT_NET]).toEqual([2250, 747750]);
    const reportFirst = playFlow([send("success"), { kind: "settle" }, { kind: "report", matches: true }]);
    expect(reportFirst).toMatchObject({ status: "SETTLED", payout: "IN_TRANSIT", reportMatched: true });
    expect(reportFirst.entries.at(-1)!.outcome).toBe("MATCHED_AWAITING_BANK");
    const landed = flowStep(reportFirst, { kind: "statement", statement: "credit" });
    expect(landed).toMatchObject({ status: "RECONCILED", payout: "LANDED" });
    // Whichever evidence comes second reconciles: the landing first, then the report.
    const bankFirst = playFlow([send("success"), { kind: "settle" }, { kind: "statement", statement: "credit" }, { kind: "report", matches: true }]);
    expect(bankFirst.status).toBe("RECONCILED");
  });

  it("breaks a payout whose credit never arrives, keeps the payment settled, and opens a break for treasury (scenario missing-credit)", () => {
    const world = playFlow([send("success"), { kind: "settle" }, { kind: "report", matches: true }, { kind: "statement", statement: "no-credit" }]);
    expect(world).toMatchObject({ status: "SETTLED", payout: "BROKEN", breaks: ["MISSING_CREDIT"] });
  });

  it("opens a review case for a report that disagrees without holding the payment", () => {
    const world = playFlow([send("success"), { kind: "report", matches: false }]);
    expect(world.status).toBe("SUCCESS");
    expect(world.reviewCases).toEqual(["REPORT_MISMATCH"]);
  });

  it("skips a held payment at settlement and keeps a credit without a reference in suspense", () => {
    expect(outcomes([send("success"), send("wrong-amount"), { kind: "settle" }]).at(-1)).toBe("NOTHING_TO_SETTLE");
    const suspense = playFlow([send("success"), { kind: "settle" }, { kind: "statement", statement: "no-reference" }]);
    expect(suspense).toMatchObject({ payout: "IN_TRANSIT", breaks: ["UNMATCHED_CREDIT"] });
    expect(outcomes([send("success"), { kind: "settle" }, { kind: "statement", statement: "credit" }, { kind: "statement", statement: "reimport" }]).at(-1)).toBe("ALREADY_IMPORTED");
  });

  it("answers a repeated payment request with the first payment (PaymentIntentIdempotencyTest)", () => {
    const order = { reference: "ORDER-1", amount: 50_000 };
    const ask = (key: string, asked = order): FlowInput => ({ kind: "request", key, order: asked });
    const twice = playFlow([ask("same-key-001"), ask("same-key-001")]);
    expect(outcomes([ask("same-key-001"), ask("same-key-001")])).toEqual(["PAYMENT_INTENT_CREATED 201", "IDEMPOTENCY_REPLAYED 200"]);
    expect(twice.payments).toEqual([{ key: "same-key-001", order }]);
    expect(twice.audit).toEqual(["PAYMENT_INTENT_CREATED", "RISK_DECISION", "IDEMPOTENCY_REPLAYED"]);

    // Another order under a used key is refused, and the first payment stays the only one.
    const reused = playFlow([ask("same-key-002"), ask("same-key-002", { reference: "ORDER-2", amount: 75_000 })]);
    expect(reused.entries.at(-1)).toMatchObject({ outcome: "IDEMPOTENCY_KEY_REUSED", http: 422 });
    expect(reused.payments).toEqual([{ key: "same-key-002", order }]);
    expect(playFlow([ask("key-1"), ask("key-2")]).payments).toHaveLength(2);
  });

  it("refuses a message with a wrong signature before every other check, and saves nothing (WebhookSignatureTest)", () => {
    const forged = playFlow([send("forged")]);
    expect(forged.entries).toMatchObject([{ outcome: "INVALID_SIGNATURE", http: 401 }]);
    expect({ ...forged, entries: [] }).toEqual(emptyFlow);
    for (const before of [[send("success")], [send("wrong-amount")]]) {
      const world = playFlow(before);
      expect({ ...flowStep(world, send("forged")), entries: world.entries }).toEqual(world);
    }
    // The provider's own message still counts afterwards.
    expect(outcomes([send("forged"), send("success"), send("forged"), send("again")])).toEqual(["INVALID_SIGNATURE 401", "APPLIED 200", "INVALID_SIGNATURE 401", "DUPLICATE_IGNORED 200"]);
  });

  it("shows, beside it, what a system without an inbox that trusts the provider would have done", () => {
    const { flow, naive } = playBoth(paymentStory({ delivery: "duplicate", amount: "matches", bank: "landed" }));
    expect(flow.journals.filter((journal) => journal === "CAPTURE")).toHaveLength(1);
    expect(naive.captures).toBe(3);
    const late = naiveStep(naiveStep(emptyNaive, send("success"), emptyFlow), send("late-authorized"), emptyFlow);
    expect(late).toMatchObject({ status: "AUTHORIZED", overwritten: 1 });
    expect(projectScenario("payflow", { delivery: "duplicate" }, "designed").find((node) => node.id === "money")?.value).toBe("RECONCILED");
    expect(projectScenario("payflow", { delivery: "duplicate" }, "baseline").find((node) => node.id === "money")?.value).toBe("CAPTURED TWICE");
    expect(projectScenario("payflow", { delivery: "once", bank: "missing" }, "designed").find((node) => node.id === "money")?.value).toBe("BREAK OPEN");
    expect(projectScenario("payflow", { delivery: "once", bank: "missing" }, "baseline").find((node) => node.id === "money")?.value).toBe("RECONCILED WITHOUT THE BANK");
  });
});
