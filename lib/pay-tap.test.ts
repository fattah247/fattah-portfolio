import { describe, expect, it } from "vitest";
import { everyLine, payFlowFor, payRunFor, payScenarios, RESTING, restingScene, type PayMove, type PayRun, type PayShot } from "./pay-tap";
import { answerDetails } from "./pay-tap-detail";
import { cues } from "./sound/engine";
import { payflowResult } from "./scenarios";

const quick = (move: PayMove) => payRunFor(move, { detailed: false });
const moves: PayMove[] = ["once", "twice", "amount", "fake", "lost"];
/** What changed, in order, each once. */
const changes = <T>(run: PayRun, of: (shot: PayShot) => T) => run.shots.map(of).filter((value, index, all) => index === 0 || JSON.stringify(value) !== JSON.stringify(all[index - 1]));
const told = (run: PayRun) => run.shots.filter(({ say }, index, all) => say !== all[index - 1]?.say).map(({ at, say }) => [at, say]);
const heard = (run: PayRun) => run.shots.flatMap(({ at, cue }) => (cue ? [[at, cue]] : []));

it("offers the five scenarios in the order they play, with the model's amounts", () => {
  expect(payScenarios.map(({ id, name }) => [id, name])).toEqual([["once", "Normal payment"], ["twice", "Paying twice"], ["amount", "Wrong amount"], ["fake", "Fake message"], ["lost", "Lost money"]]);
  expect(payScenarios[2].line).toBe("740,000 instead of 750,000");
});

describe("the card machine's runs", () => {
  it("pays once: four checks in the repo's order, then the receipt", () => {
    const run = quick("once");
    expect(told(run)).toEqual([
      [0, RESTING],
      [1420, "The card company answers. Payflow checks it."],
      [2980, "Did the card company sign it?"],
      [4340, "Is this message new?"],
      [5700, "Is the amount right?"],
      [7060, "Is order 12 still unpaid?"],
      [8520, "Every check passed. Order 12 is paid."],
    ]);
    expect(changes(run, ({ scene: { check, count, verdict } }) => [check, count, verdict])).toEqual([
      [null, null, null],
      ["signature", 1, null], ["signature", 1, "pass"], ["new", 2, null], ["new", 2, "pass"],
      ["amount", 3, null], ["amount", 3, "pass"], ["unpaid", 4, null], ["unpaid", 4, "pass"],
    ]);
    expect(changes(run, ({ scene: { screen, tapping } }) => `${screen}${tapping ? ", card held" : ""}`)).toEqual(["ask", "ask, card held", "checking, card held", "checking", "paid"]);
    expect(changes(run, ({ scene }) => scene.corner)).toEqual(["At the shop", "Inside Payflow", "At the shop"]);
    expect(run.shots.at(-1)).toMatchObject({ at: 9720, scene: { orderPaid: true, place: "shop", screen: "paid" }, detail: { phase: "answered" } });
    expect(heard(run)).toEqual([[9720, "pay.let-in"]]);
  });

  it("pays twice: no answer, a second tap, and the first payment given back", () => {
    const run = quick("twice");
    expect(told(run)).toEqual([
      [0, RESTING],
      [3020, "The machine gets no answer."],
      [4520, "So the card is tapped again, for the same order."],
      [6540, "But the first tap had worked. Order 12 is paid."],
      [8840, "The second tap asks for the same 750,000."],
      [10540, "Order 12 is already paid, so the card is not charged again."],
    ]);
    expect(changes(run, ({ scene }) => scene.corner)).toEqual(["At the shop", "At the shop, 1st tap", "At the shop, 2nd tap", "Inside Payflow"]);
    expect(changes(run, ({ scene }) => scene.taps)).toEqual([null, "first", "asking", "refused"]);
    expect(changes(run, ({ scene }) => scene.screen)).toEqual(["ask", "checking", "silent", "ask", "checking"]);
    expect(heard(run)).toEqual([[10540, "pay.stopped"]]);
  });

  it(`holds the case's Result true: "${payflowResult.designed}" in Payflow, "${payflowResult.baseline}" without payment keys`, () => {
    const repo = payFlowFor("twice");
    expect(repo.entries.at(-1)?.outcome).toBe("IDEMPOTENCY_REPLAYED");
    expect(repo.payments).toHaveLength(1);
    const keyless = payFlowFor("twice", { keyless: true });
    expect(keyless.entries.filter((entry) => entry.outcome === "PAYMENT_INTENT_CREATED")).toHaveLength(2);
    expect(keyless.payments).toHaveLength(2);
    expect(payflowResult).toEqual({ baseline: "Charged twice", designed: "Charged once" });
  });

  it("holds a changed amount at the third check", () => {
    const run = quick("amount");
    expect(changes(run, ({ scene: { check, verdict } }) => `${check} ${verdict}`)).toEqual(["null null", "signature null", "signature pass", "new null", "new pass", "amount null", "amount hold"]);
    const last = run.shots.at(-1)!;
    expect(last).toMatchObject({ at: 6460, say: "The amount is wrong, so a person checks it first.", scene: { message: { amount: 740_000, forged: false }, orderPaid: false, place: "payflow" } });
    expect(heard(run)).toEqual([[6460, "pay.report-differs"]]);
  });

  it("refuses a fake at its signature, gives the reason, and leaves the order unpaid", () => {
    const run = quick("fake");
    expect(told(run)).toEqual([
      [0, "Nobody has paid for order 12 yet."],
      [1700, "But a message comes in that says it is paid."],
      [4560, "Did the card company sign it?"],
      [5670, "The signatures do not match."],
      [7370, "It is a fake, so order 12 stays unpaid."],
    ]);
    expect(run.shots.every(({ scene }) => scene.count === null && !scene.orderPaid && !scene.tapping && scene.screen === "ask")).toBe(true);
    expect(changes(run, ({ scene }) => scene.arriving)).toEqual([false, true]);
    expect(run.shots.at(-1)!.scene).toMatchObject({ message: { amount: 750_000, forged: true }, verdict: "refused" });
    expect(heard(run)).toEqual([[5320, "pol.block"]]);
  });

  it("loses the money on the way and says so after the third day", () => {
    const run = quick("lost");
    expect(told(run)).toEqual([
      [0, "The card company sends the shop its money."],
      [2400, "Day 1. It has not reached the shop’s bank."],
      [4000, "Day 2. Still waiting."],
      [5600, "Day 3. It should be there by now."],
      [7200, "The card company says “sent”. The bank got nothing."],
      [9400, "So the money is lost somewhere in between."],
    ]);
    expect(changes(run, ({ scene: { day, told: said, transfer } }) => [transfer, day, said])).toEqual([["none", 0, false], ["moving", 0, false], ["moving", 1, false], ["moving", 2, false], ["moving", 3, false], ["lost", 3, false], ["lost", 3, true]]);
    expect(run.shots.every(({ scene }) => scene.place === "later")).toBe(true);
    expect(heard(run)).toEqual([[7200, "pay.book-down"]]);
  });

  it.each(moves)("%s ends with its answer, described and in the strip's room", (move) => {
    const run = quick(move);
    const last = run.shots.at(-1)!;
    expect([last.at, last.say]).toEqual([run.end, run.closing]);
    expect(Object.values(answerDetails)).toContain(last.detail);
    expect(run.shots.slice(0, -1).every(({ detail }) => detail.phase !== "answered" && !detail.wrong)).toBe(true);
    expect(run.shots.every(({ say }) => everyLine.includes(say))).toBe(true);
    expect(run.shots.every(({ at }, index, all) => index === 0 || at > all[index - 1].at)).toBe(true);
    expect(heard(run)).toHaveLength(1);
    expect(heard(run).every(([, cue]) => cue in cues)).toBe(true);
    // Nothing of the run before is left on its first picture.
    expect(run.shots[0].scene).toMatchObject({ arriving: false, check: null, count: null, day: 0, message: null, orderPaid: false, taps: null, tapping: false, told: false, transfer: "none", verdict: null });
  });

  it("describes each ending from what the model answered", () => {
    expect(moves.map((move) => quick(move).picture)).toEqual([
      "The order went from not paid to paid. The card machine says paid and prints a receipt.",
      "Payments for order 12. First tap, 750,000, paid. Second tap, 750,000, not charged.",
      "The card company says paid 740,000. The order is 750,000. It is on hold.",
      "A message says order 12 is paid, 750,000. Its signature is not the card company’s signature on file. It is refused.",
      "The card company says it sent 750,000. It never reaches the shop’s bank, which has nothing on day 3. Payflow says 750,000 is missing, ask the shop’s bank.",
    ]);
  });

  it.each(moves)("%s keeps the same pictures with Technical details open, and only waits longer", (move) => {
    const slow = payRunFor(move, { detailed: true });
    const without = ({ shots }: PayRun) => shots.map(({ cue, detail, say, scene }) => ({ cue, detail, say, scene }));
    expect(without(slow)).toEqual(without(quick(move)));
    expect(slow.end).toBeGreaterThan(quick(move).end);
  });

  it("stretches only the steps that are read, by 1.45", () => {
    expect(payRunFor("once", { detailed: true }).end - quick("once").end).toBeCloseTo((4 * 760 + 3 * 600 + 700) * 0.45);
    expect(payRunFor("twice", { detailed: true }).end - quick("twice").end).toBeCloseTo((2300 + 1700) * 0.45);
    expect(payRunFor("lost", { detailed: true }).end - quick("lost").end).toBeCloseTo((3 * 1600 + 2200) * 0.45);
  });

  it("gives the picture time to come back from where the last run ended", () => {
    const later = (move: PayMove, from: "payflow" | "later") => payRunFor(move, { detailed: false, from }).end - quick(move).end;
    expect([later("once", "payflow"), later("twice", "payflow"), later("fake", "payflow"), later("lost", "payflow")]).toEqual([560, 560, 860, 0]);
    expect([later("once", "later"), later("fake", "later"), later("lost", "later")]).toEqual([0, 0, 150]);
  });

  it("rests with a card next to the machine and nothing decided", () => {
    expect(restingScene).toMatchObject({ place: "shop", screen: "ask", verdict: null, orderPaid: false });
  });
});
