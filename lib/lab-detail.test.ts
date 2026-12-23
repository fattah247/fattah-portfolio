// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { planScene } from "../components/lab-paper";
import { createPhone, LabBench, runMove, type LabPhone, type MoveId } from "./lab";
import { answerDetail, detailLines, detailLink, everySentence, openingDetail, waitingDetail, type Detail } from "./lab-detail";
import { paperRunFor, type PaperRun } from "./lab-run";
import { TRUSTGATE_REPO } from "./device-proof";

const START = Date.parse("2026-12-22T05:00:00.000Z");
let phone: LabPhone;
let own: PaperRun;
let again: PaperRun;
beforeAll(async () => {
  phone = await createPhone(crypto);
  const bench = await LabBench.open(crypto, START);
  const payment = await bench.newPayment();
  own = paperRunFor(await bench.send(payment));
  again = paperRunFor(await bench.send(payment));
});
const play = async (move: MoveId) => paperRunFor(await runMove(move, crypto, phone, START));

const values = ({ left, right, sign }: Detail) => `${left} ${sign} ${right}`;
const lying = ({ code, line }: Detail) => `${code} ${line ?? "-"}`;
/** What changed, in order, each once. */
const changes = (run: PaperRun, of: (detail: Detail) => string) => planScene({ run, total: 1250 }).details.map(({ value }) => of(value)).filter((text, index, all) => text !== all[index - 1]);
const sentence = (detail: Detail) => detail.sentence;

const CHECKING = "The server checks it line by line.";
const SIGNED = "The phone signed this payment for 1,250.";

describe("the steps of Technical details", () => {
  it("compares the totals when a payment is sent", () => {
    expect(changes(own, values)).toEqual(["1,250 = ?", "1,250 ? 1,250", "1,250 = 1,250"]);
    expect(changes(own, lying)).toEqual(["pay -", "pay 797", "pay 814", "pay 741", "signature 815"]);
    expect(changes(own, sentence)).toEqual([SIGNED, CHECKING, "The signature fits what arrived, so the payment goes through."]);
  });

  it("finds the same payment in the ledger", () => {
    expect(changes(again, values)).toEqual(["paid = ?", "paid = paid"]);
    expect(changes(again, lying)).toEqual(["again -", "again 797", "again 814", "repeated 730"]);
    expect(changes(again, sentence)).toEqual(["The same payment arrives a second time.", CHECKING, "It was paid the first time, so nothing is charged again."]);
  });

  it("shows the copy's code, which is the first one's", async () => {
    const run = await play("replay");
    const code = run.trips[0].code;
    expect(code).toMatch(/^[0-9a-f]{6}$/);
    expect(changes(run, values)).toEqual([`${code} = ?`, `${code} ? ${code}`, `${code} = ${code}`]);
    expect(changes(run, lying)).toEqual(["check -", "check 797", "check 814", "check 692", "check 797", "check 814", "check 692", "reused 846"]);
    expect(changes(run, sentence)).toEqual([
      "The phone signed this payment, with a code that works once.", CHECKING, "The first one went through, so its code is used up.", CHECKING,
      "The code in each payment works once. This one is used up.",
    ]);
  });

  it("follows a changed total from the paper to the server", async () => {
    const run = await play("changed");
    expect(changes(run, values)).toEqual(["1,250 = ?", "1,250 ? 12,500", "1,250 ≠ 12,500"]);
    expect(changes(run, ({ captions }) => captions.join())).toEqual(["signed,now", "signed,arrived"]);
    expect(changes(run, lying)).toEqual(["check -", "check 797", "check 814", "signature 817"]);
    expect(changes(run, sentence)).toEqual([SIGNED, "The total is new. The signature is still the old one.", CHECKING, "The phone signed 1,250, so its signature doesn’t fit 12,500."]);
  });

  it("counts the minutes of a late payment evenly while it ages", async () => {
    const run = await play("late");
    expect(changes(run, values)).toEqual([..."0123456"].map((minute) => `5 min ? ${minute} min`).concat("5 min < 6 min"));
    expect(changes(run, lying)).toEqual(["check -", "check 797", "time 798"]);
    expect(changes(run, sentence)).toEqual(["The time counts from the moment the phone signed.", CHECKING, "A signed payment is only good for 5 minutes."]);
    const at = planScene({ run, total: 1250 }).details.slice(1, 7).map(({ t }) => t);
    at.slice(1).forEach((t, index) => expect(t - at[index]).toBeCloseTo(2500 / 6));
  });

  it("counts each of the six as it goes in, up to the one too many", async () => {
    const run = await play("rapid");
    expect(changes(run, values)).toEqual(["3 ? 0", "3 ? 1", "3 ? 2", "3 ? 3", "3 ? 4", "3 < 4"]);
    expect(changes(run, sentence)).toEqual(["The server counts the payments of the last minute.", "The test server takes 3 payments a minute, then stops."]);
    expect(changes(run, lying).at(-1)).toBe("limit 465");
    const plan = planScene({ run, total: 1250 });
    const goesIn = plan.sheets.flatMap(({ legs }) => legs.filter(({ to }) => to.in === 1).map(({ t }) => t));
    expect(plan.details.filter(({ value }, index, all) => index > 0 && value.phase === "running" && value.right !== all[index - 1].value.right).map(({ t }) => t)).toEqual(goesIn.map((t) => t + 110));
  });

  it("follows what the phone writes, then asks Google", async () => {
    const run = await play("lie");
    expect(changes(run, values)).toEqual(["safe = ?", "hacked = ?", "safe = ?", "safe ≠ no proof"]);
    expect(changes(run, lying)).toEqual(["pay -", "pay 797", "pay 814", "pay 741", "google -", "google 75", "google 82"]);
    expect(changes(run, sentence)).toEqual([
      "The phone writes its own report.", CHECKING, "The report says safe, and the test server takes its word.", "The strict server also asks Google.",
      "The strict server wants Google’s proof, not the phone’s word.",
    ]);
  });

  it("keeps each step behind the paper's own, and answers with the closing sentence", async () => {
    for (const run of [own, again, ...await Promise.all((["replay", "changed", "late", "rapid", "lie"] as const).map(play))]) {
      const { asks, details, end, sayings } = planScene({ run, total: 1250 });
      const times = details.map(({ t }) => t);
      expect(times, run.move).toEqual([...times].sort((a, b) => a - b));
      expect(details[0], run.move).toEqual({ t: 110, value: openingDetail(run) });
      const questions = asks.filter(({ value }) => value !== null).map(({ t }) => t + 110);
      expect(times, run.move).toEqual(expect.arrayContaining(questions));
      expect(details.at(-1), run.move).toEqual({ t: sayings.at(-1)!.t, value: answerDetail(run) });
      expect(details.at(-1)!.t, run.move).toBeLessThan(end);
      // Red and the verdict wait for the answer.
      expect(details.slice(0, -1).every(({ value }) => value.phase === "running" && !value.wrong), run.move).toBe(true);
      expect(details.at(-1)!.value.wrong, run.move).toBe(run.move !== "own");
    }
  });
});

describe("the words and lines behind the steps", () => {
  it("lists every sentence a step can say, so the panel keeps room for it", async () => {
    const said = new Set([waitingDetail(null).sentence]);
    for (const run of [own, again, ...await Promise.all((["replay", "changed", "late", "rapid", "lie"] as const).map(play))]) for (const { value } of planScene({ run, total: 1250 }).details) said.add(value.sentence);
    expect([...said].sort()).toEqual([...everySentence].sort());
  });

  it("marks only lines it shows, and links them at the pinned commit", async () => {
    for (const run of [own, again, ...await Promise.all((["replay", "changed", "late", "rapid", "lie"] as const).map(play))]) for (const { value: { code, line } } of planScene({ run, total: 1250 }).details) {
      if (line !== null) expect(detailLines[code].lines.map(({ number }) => number), `${run.move} ${code}`).toContain(line);
    }
    expect(detailLink("signature", 817)).toBe(`${TRUSTGATE_REPO}/${detailLines.signature.file}#L817`);
    expect(detailLink("google", null)).toBe(`${TRUSTGATE_REPO}/${detailLines.google.file}`);
  });

  it("waits with the visitor's own total and nothing to compare it with", () => {
    expect(waitingDetail(1250)).toEqual(waitingDetail(null));
    expect([values(waitingDetail(1250)), waitingDetail(1250).phase, waitingDetail(1250).line]).toEqual(["1,250 = ?", "waiting", null]);
  });
});
