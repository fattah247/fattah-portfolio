import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PayTapTechnical } from "./pay-tap-technical";
import { payRunFor, type PayMove } from "../lib/pay-tap";
import { answerDetails, detailLines, detailLink, payAnswers, waitingDetail, type PayAnswer, type PayDetail } from "../lib/pay-tap-detail";

afterEach(cleanup);

const moves: PayMove[] = ["once", "twice", "amount", "fake", "lost"];
const panel = (detail: PayDetail = waitingDetail, answer: PayAnswer | null = null) => <PayTapTechnical answer={answer} detail={detail} shown />;
const more = () => screen.getByRole("button", { name: "Answer and test" });
const region = () => screen.getByRole("region", { name: "How Payflow decided" });

describe("Payflow's Technical details", () => {
  it("shows each step of each move as one comparison, one sentence and at most one marked line", () => {
    for (const move of moves) {
      for (const { detail } of payRunFor(move, { detailed: true }).shots) {
        render(panel(detail));
        const seen = (selector: string) => Array.from(region().querySelectorAll(`${selector} .lab-new`), (part) => part.textContent);
        expect(seen(".lab-values")).toEqual([detail.left, detail.sign, detail.right]);
        expect(seen(".lab-captions")).toEqual(detail.captions);
        expect(seen(".lab-sentence")).toEqual([detail.sentence]);
        expect(Array.from(region().querySelectorAll(".lab-lines [data-marked]"), (line) => line.getAttribute("data-n"))).toEqual(detail.line === null ? [] : [String(detail.line)]);
        cleanup();
      }
    }
  }, 30_000);

  it("reads the arrow as from and to, not as a sign", () => {
    render(panel(answerDetails.APPLIED));
    expect(screen.getByRole("img", { name: "before unpaid, now paid" })).toBeTruthy();
  });

  it("links the deciding line with the answer, and only the file before that", () => {
    const { rerender } = render(panel());
    const link = () => region().querySelector("a")!;
    expect(link().getAttribute("href")).toBe(detailLink("checks", null));
    for (const detail of Object.values(answerDetails)) {
      rerender(panel(detail));
      expect(link().getAttribute("href")).toBe(detailLink(detail.code, detail.line));
      expect(link().querySelector(".lab-new")!.textContent).toBe(`${detailLines[detail.code].file.split("/").at(-1)}, line ${detail.line}`);
    }
  });

  it("opens to a sentence before the first answer", () => {
    render(panel());
    expect(more().getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more());
    expect(more().getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(more().getAttribute("aria-controls")!)!.textContent).toBe("Try one, and Payflow’s answer and its test show here.");
  });

  it("opens to what Payflow answers and the test behind it, word for word", () => {
    const { rerender } = render(panel());
    fireEvent.click(more());
    for (const [outcome, answer] of Object.entries(payAnswers)) {
      rerender(panel(answerDetails[outcome as keyof typeof answerDetails], answer));
      const list = document.getElementById(more().getAttribute("aria-controls")!)!;
      expect(Array.from(list.querySelectorAll("h4"), ({ textContent }) => textContent)).toEqual(["What Payflow answers", "The test for this rule"]);
      expect(Array.from(list.querySelectorAll("code"), ({ textContent }) => textContent)).toEqual([answer.result, answer.test.name]);
      expect(list.querySelector("a")!.getAttribute("href")).toMatch(new RegExp(`/${answer.test.file}#L${answer.test.line}$`));
      for (const paragraph of answer.more) expect(list.textContent).toContain(paragraph);
    }
  });
});
