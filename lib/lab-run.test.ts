// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { createPhone, LabBench, runMove, type LabPhone, type MoveId } from "./lab";
import { labScenarios, LONGEST, paperRunFor, type PaperRun } from "./lab-run";

const START = Date.parse("2026-12-22T05:00:00.000Z");
let phone: LabPhone;
beforeAll(async () => { phone = await createPhone(crypto); });

const play = async (move: MoveId) => paperRunFor(await runMove(move, crypto, phone, START));
/** Each paper as "what the machine asked: its stamp". */
const seen = ({ trips }: PaperRun) => trips.map(({ accepted, asks }) => `${asks.join(" ")} ${accepted ? "ACCEPTED" : "REFUSED"}`);
const ACCEPTED = "Still fresh? Unchanged? First use? ACCEPTED";
const REFUSED = "Still fresh? Unchanged? First use? REFUSED";

it("offers the six scenarios in the order they play, with the model's own numbers", () => {
  expect(labScenarios.map(({ id, line, name }) => [id, name, line])).toEqual([
    ["own", "Normal payment", "Nothing is wrong with it"],
    ["replay", "Copied payment", "The same one is sent twice"],
    ["changed", "Changed total", "1,250 becomes 12,500"],
    ["late", "Late payment", "It arrives six minutes later"],
    ["rapid", "Too many at once", "Six payments in one go"],
    ["lie", "Hacked phone", "It says that it is safe"],
  ]);
});

describe("the runs the paper and the machine play", () => {
  it("accepts an honest payment, and answers the same paper from the ledger without charging again", async () => {
    const bench = await LabBench.open(crypto, START);
    const payment = await bench.newPayment();
    const first = paperRunFor(await bench.send(payment));
    const again = paperRunFor(await bench.send(payment));
    expect([first.again, seen(first), first.closing]).toEqual([undefined, [ACCEPTED], "Accepted. Nothing was wrong."]);
    // The server finds a repeat in its ledger before it looks at the code.
    expect([again.again, seen(again), again.closing]).toEqual([true, ["Still fresh? Unchanged? ACCEPTED"], "Same payment, charged once."]);
    expect([first.reads, again.reads]).toEqual([6, 4]);
    expect(again.id).not.toBe(first.id);
    expect(bench.chargedPayments).toBe(1);
  });

  it("accepts a payment once and refuses its copy at the used code", async () => {
    const run = await play("replay");
    expect(seen(run)).toEqual([ACCEPTED, REFUSED]);
    expect(run.trips.map((trip) => trip.say)).toEqual(["Accepted. Now the same one again.", undefined]);
    expect([run.again, run.closing]).toEqual([undefined, "Already used. A copy is worthless."]);
  });

  it("refuses a changed total at the signature, and is the only move where the totals differ", async () => {
    const run = await play("changed");
    expect(seen(run)).toEqual(["Still fresh? Unchanged? REFUSED"]);
    expect([run.trips[0].signed, run.trips[0].arrived]).toEqual([1250, 12_500]);
    for (const move of ["replay", "late", "rapid", "lie"] as const) {
      expect((await play(move)).trips.every(({ arrived, signed }) => arrived === 1250 && signed === 1250), move).toBe(true);
    }
  });

  it("refuses a late payment at the clock", async () => {
    expect(seen(await play("late"))).toEqual(["Still fresh? REFUSED"]);
  });

  it("accepts three of six, refuses the fourth for coming too soon, and leaves two behind", async () => {
    const run = await play("rapid");
    expect(seen(run)).toEqual([ACCEPTED, ACCEPTED, ACCEPTED, REFUSED]);
    expect(run.trips.map((trip) => trip.say)).toEqual(["One.", "Two.", "Three.", undefined]);
    expect(run.waiting).toBe(2);
  });

  it("lets a phone that fakes a safe report past the test server, and has the strict one refuse it", async () => {
    const run = await play("lie");
    expect(seen(run)).toEqual([ACCEPTED, "What does Google say? REFUSED"]);
    expect(run.trips.map(({ before, say }) => [before, say])).toEqual([[undefined, "The test server believes the phone."], ["Now the strict server.", undefined]]);
    expect(run.closing).toBe("Refused. It asks Google, not the phone.");
    expect(run.opening).toEqual(["This phone is hacked.", "It covers that up."]);
  });

  it("counts the checks up to the one that stopped the paper", async () => {
    const moves = ["late", "changed", "replay", "rapid", "lie"] as const;
    expect(await Promise.all(moves.map(async (move) => (await play(move)).reads))).toEqual([1, 3, 5, 6, 6]);
  });

  it("knows its longest sentence, so the machine's screen keeps room for it", async () => {
    const runs = await Promise.all((["replay", "changed", "late", "rapid", "lie"] as const).map(play));
    const said = runs.flatMap((run) => [...run.opening, ...run.trips.flatMap(({ before = [], say = [] }) => [before, say].flat()), run.closing]);
    expect(Math.max(...said.map((line) => line.length))).toBe(LONGEST.length);
  });
});
