import { describe, expect, it } from "vitest";
import { payRunFor, type PayMove, type PayRun } from "./pay-tap";
import { answerDetails, detailLines, detailLink, everySentence, waitingDetail, type PayDetail } from "./pay-tap-detail";
import { REPO_AT } from "./pay-rounds";

const quick = (move: PayMove) => payRunFor(move, { detailed: false });
/** What changed, in order, each once. */
const changes = (run: PayRun, of: (detail: PayDetail) => string) => run.shots.map(({ detail }) => of(detail)).filter((text, index, all) => text !== all[index - 1]);
const values = ({ left, right, sign }: PayDetail) => `${left} ${sign} ${right}`;
const lying = ({ code, line }: PayDetail) => `${code} ${line ?? "-"}`;

describe("the steps of Payflow's Technical details", () => {
  it.each<[PayMove, string[], string[]]>([
    ["once", ["750,000 = ?", "signed = theirs", "evt2 ≠ evt1", "750,000 = 750,000", "unpaid → paid"], ["checks -", "signature 50", "checks 96", "checks 115", "checks 145", "paid 165"]],
    ["twice", ["750,000 = ?", "key-12 → new", "key-12 ? key-12", "key-12 = key-12"], ["checks -", "key 199", "key 200"]],
    ["amount", ["750,000 = ?", "signed = theirs", "evt2 ≠ evt1", "750,000 ? 740,000", "750,000 ≠ 740,000"], ["checks -", "signature 50", "checks 96", "checks 115", "amount 116"]],
    ["fake", ["750,000 = ?", "expected ? signed", "expected ≠ forged"], ["checks -", "signature 50", "forged 55"]],
    ["lost", ["750,000 = ?", "747,750 ? 0", "747,750 ≠ 0"], ["checks -", "missing 114", "missing 138"]],
  ])("compares, for %s, what the picture is at", (move, compared, marked) => {
    expect(changes(quick(move), values)).toEqual(compared);
    expect(changes(quick(move), lying)).toEqual(marked);
  });

  it("follows the picture 110 ms behind, and comes together with the closing sentence", () => {
    const { shots } = quick("amount");
    shots.forEach((shot, index) => {
      if (index === 0 || shot.detail === shots[index - 1].detail) return;
      const drawn = shots.findIndex(({ scene, say }) => scene === shot.scene && say === shot.say);
      expect(shot.at - shots[drawn].at).toBe(shot.detail.phase === "answered" ? 0 : 110);
    });
  });

  it("marks a line it shows, and links to it", () => {
    for (const { code, line } of Object.values(answerDetails)) {
      expect(detailLines[code].lines.map(({ number }) => number)).toContain(line);
      expect(detailLink(code, line)).toBe(`${REPO_AT}/${detailLines[code].file}#L${line}`);
    }
    expect(detailLink("checks", waitingDetail.line)).toBe(`${REPO_AT}/${detailLines.checks.file}`);
  });

  it("keeps room for every sentence, and marks as wrong only what failed", () => {
    for (const move of ["once", "twice", "amount", "fake", "lost"] as const) for (const { detail } of quick(move).shots) expect(everySentence).toContain(detail.sentence);
    expect(Object.entries(answerDetails).filter(([, { wrong }]) => wrong).map(([outcome]) => outcome)).toEqual(["SENT_TO_REVIEW", "INVALID_SIGNATURE", "MISSING_CREDIT"]);
  });
});
