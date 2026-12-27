import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { LabTechnical } from "./lab-technical";
import { LabBench, runMove, type LabAnswer, type MoveId } from "../lib/lab";
import { answerDetail, detailLines, everySentence, openingDetail, waitingDetail, type Detail } from "../lib/lab-detail";
import { labProofFor } from "../lib/lab-proof";
import { paperRunFor } from "../lib/lab-run";

const answers = {} as Record<MoveId | "own", LabAnswer>;
beforeAll(async () => {
  const bench = await LabBench.open(globalThis.crypto);
  answers.own = await bench.send(await bench.newPayment());
  for (const move of ["replay", "changed", "late", "rapid", "lie"] as const) answers[move] = await runMove(move, globalThis.crypto, bench.phone);
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const panel = (detail: Detail, answer: LabAnswer | null = null, more: Partial<Parameters<typeof LabTechnical>[0]> = {}) => <LabTechnical answer={answer} detail={detail} read={0} reading={null} shown {...more} />;
const answered = (answer: LabAnswer) => panel(answerDetail(paperRunFor(answer)), answer);
const openList = () => fireEvent.click(screen.getByRole("button", { name: "All checks, request and tests" }));
/** Text that can be seen: without what only holds room or is leaving. */
const seen = (element: Element) => {
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll(".lab-size, .lab-old, .sr-only").forEach((unseen) => unseen.remove());
  return copy.textContent ?? "";
};
const linesIn = (element: Element) => Array.from(element.querySelectorAll(".lab-code-line"), (line) => `${line.getAttribute("data-n")} ${line.textContent?.trim()}`);
const values = (container: HTMLElement) => Array.from(container.querySelectorAll(".lab-values > span"), seen);

describe("Technical details of Break it", () => {
  it("says each answer as one comparison, one sentence and one marked line", () => {
    for (const answer of Object.values(answers)) {
      const detail = answerDetail(paperRunFor(answer));
      const { container } = render(answered(answer));
      expect(values(container)).toEqual([detail.left, detail.sign, detail.right]);
      expect(Array.from(container.querySelectorAll(".lab-captions > span"), seen)).toEqual(detail.captions);
      expect(seen(container.querySelector(".lab-sentence")!)).toBe(detail.sentence);
      expect(linesIn(container.querySelector(".lab-lines .lab-new")!)).toEqual(detailLines[detail.code].lines.map(({ number, text }) => `${number} ${text.trim()}`));
      const marked = container.querySelectorAll(".lab-lines [data-marked]");
      expect(Array.from(marked, (line) => line.getAttribute("data-n"))).toEqual([String(detail.line)]);
      cleanup();
    }
  });

  it("shows red only for a value that failed, and only with the answer", () => {
    const run = paperRunFor(answers.changed);
    const { container, rerender } = render(panel(openingDetail(run)));
    expect(container.querySelector("[data-wrong]")).toBeNull();
    rerender(answered(answers.changed));
    expect(seen(container.querySelector("[data-wrong]")!)).toBe("12,500");
    rerender(answered(answers.own));
    expect(container.querySelector("[data-wrong]")).toBeNull();
  });

  it("reads the comparison out in words, and announces nothing by itself", () => {
    const { container, rerender } = render(answered(answers.changed));
    expect(screen.getByRole("img", { name: "signed 1,250, not the same as arrived 12,500" })).toBeTruthy();
    rerender(panel(waitingDetail(1250)));
    expect(screen.getByRole("img", { name: "signed 1,250, arrived not known yet" })).toBeTruthy();
    expect(container.querySelector("[aria-live], [role=status], [role=alert]")).toBeNull();
  });

  it("moves only the text that changed", () => {
    const run = paperRunFor(answers.changed);
    const { container, rerender } = render(panel(openingDetail(run)));
    expect(container.querySelectorAll("[data-enters], .lab-old")).toHaveLength(0);
    const [left, , right] = Array.from(container.querySelectorAll(".lab-values > span"));
    const kept = left.firstElementChild;
    rerender(panel({ ...openingDetail(run), right: "12,500", sign: "?" }));
    expect(left.firstElementChild).toBe(kept);
    expect(right.querySelector(".lab-old")?.textContent).toBe("?");
    expect(right.querySelector(".lab-old")?.getAttribute("aria-hidden")).toBe("true");
    expect(seen(right)).toBe("12,500");
  });

  it("keeps the link in place while its words change, so a keyboard stays on it", () => {
    const { rerender } = render(panel(openingDetail(paperRunFor(answers.changed))));
    const link = screen.getByRole("link");
    expect(link.textContent).toContain("ReferenceBackend.kt");
    link.focus();
    rerender(answered(answers.changed));
    expect(document.activeElement).toBe(link);
    expect(seen(link)).toBe("ReferenceBackend.kt, line 817");
    expect(link.getAttribute("href")).toMatch(/#L817$/);
  });

  it("opens the whole file while a question is asked, as its quiet link says", () => {
    render(panel({ ...openingDetail(paperRunFor(answers.changed)), line: 814 }));
    const link = screen.getByRole("link");
    expect(seen(link)).toBe("ReferenceBackend.kt");
    expect(link.getAttribute("href")).toMatch(/ReferenceBackend\.kt$/);
  });

  it("is out of reach from the first frame when switched off, and leaves nothing behind", () => {
    vi.useFakeTimers();
    const detail = answerDetail(paperRunFor(answers.changed));
    const { container, rerender } = render(panel(detail, answers.changed));
    openList();
    expect(container.querySelectorAll("a, button").length).toBeGreaterThan(5);
    rerender(panel(detail, answers.changed, { shown: false }));
    const reachable = Array.from(container.querySelectorAll("a, button, section, h4")).filter((element) => !element.closest("[inert]"));
    expect(reachable).toEqual([]);
    act(() => { vi.advanceTimersByTime(100); });
    expect(container.childElementCount).toBe(0);
  });

  it("keeps room for every sentence and block, and hides that room from everyone", () => {
    const { container } = render(panel(waitingDetail(1250)));
    const rooms = Array.from(container.querySelectorAll(".lab-size"));
    const texts = rooms.map(({ textContent }) => textContent);
    for (const sentence of everySentence) expect(texts).toContain(sentence);
    expect(container.querySelectorAll(".lab-lines .lab-size")).toHaveLength(Object.keys(detailLines).length);
    openList();
    for (const room of container.querySelectorAll(".lab-size")) {
      expect(room.getAttribute("aria-hidden")).toBe("true");
      expect(room.querySelector("a, button")).toBeNull();
    }
  });

  it("fades out before it goes, and comes back if it is switched on again meanwhile", () => {
    vi.useFakeTimers();
    const detail = waitingDetail(1250);
    const { container, rerender } = render(panel(detail));
    const section = () => container.querySelector(".lab-technical");
    rerender(panel(detail, null, { shown: false }));
    expect(section()?.hasAttribute("data-leaving")).toBe(true);
    expect(section()?.hasAttribute("inert")).toBe(true);
    rerender(panel(detail));
    act(() => { vi.advanceTimersByTime(500); });
    expect(section()?.hasAttribute("data-leaving")).toBe(false);
    rerender(panel(detail, null, { shown: false }));
    act(() => { vi.advanceTimersByTime(500); });
    expect(section()).toBeNull();
  });
});

describe("All checks, request and tests", () => {
  const states = (container: HTMLElement) => Array.from(container.querySelectorAll(".lab-rows-numbered .lab-row-state"), ({ textContent }) => textContent);

  it("fills in a check only once the machine has read it, and nothing else before the end", () => {
    const { container } = render(panel(openingDetail(paperRunFor(answers.changed)), null, { read: 3, reading: answers.changed }));
    openList();
    expect(states(container)).toEqual(["Passed", "Passed", "Stopped here", "Waiting", "Waiting", "Waiting"]);
    expect(seen(container)).not.toContain("rejected:");
  });

  it("marks the field that decided", () => {
    const marked = (move: keyof typeof answers) => {
      const { container } = render(answered(answers[move]));
      openList();
      const state = container.querySelector(".lab-request [data-decided] .lab-row-state")?.textContent;
      cleanup();
      return state;
    };
    expect(marked("replay")).toBe("Already used");
    expect(marked("changed")).toBe("Changed since signing");
    expect(marked("late")).toBe("Too old");
    expect(marked("rapid")).toBeUndefined();
  });

  it("calls only what was signed signed: the path is the one in the signed text", () => {
    for (const answer of Object.values(answers)) {
      const { container } = render(answered(answer));
      openList();
      const [method, path] = seen(container.querySelector(".lab-request > li .lab-row-value")!).split(" ");
      expect(answer.signingInput.split("\n")).toEqual(expect.arrayContaining([method, path]));
      cleanup();
    }
  });

  it("shows every quoted line, note and test of an answer, unchanged", () => {
    for (const answer of Object.values(answers)) {
      const { container } = render(answered(answer));
      openList();
      const proof = labProofFor(answer);
      const excerpts = Array.from(container.querySelectorAll(".lab-excerpt")).filter((excerpt) => !excerpt.closest(".lab-size"));
      expect(excerpts.map(linesIn)).toEqual(proof.code.map(({ from, lines }) => lines.map((line, index) => `${from + index} ${line.trim()}`)));
      const { line } = answerDetail(paperRunFor(answer));
      expect(excerpts.flatMap((excerpt) => Array.from(excerpt.querySelectorAll("[data-marked]"), (marked) => marked.getAttribute("data-n")))).toEqual([String(line)]);
      for (const text of [...proof.notes, ...proof.tests.map(({ name }) => name), proof.result]) expect(seen(container)).toContain(text);
      cleanup();
    }
  }, 30_000);

  it("keeps the last answer in place, stepped back, until the next one is there", () => {
    const { container, rerender } = render(answered(answers.changed));
    openList();
    const list = () => container.querySelector(".lab-everything")!;
    expect(list().hasAttribute("data-last")).toBe(false);
    rerender(panel(openingDetail(paperRunFor(answers.late)), null, { reading: answers.late }));
    expect(list().hasAttribute("data-last")).toBe(true);
    expect(seen(list())).toContain("rejected: SIGNATURE_MISMATCH");
    expect(list().querySelector(".lab-excerpt [data-marked]")?.getAttribute("data-n")).toBe("817");
    rerender(answered(answers.late));
    expect(list().hasAttribute("data-last")).toBe(false);
    expect(seen(list())).toContain("rejected: OUTSIDE_TIME_WINDOW");
  });

  it("stays open for the next run", () => {
    const { container, rerender } = render(answered(answers.changed));
    expect(container.querySelector(".lab-everything")).toBeNull();
    openList();
    rerender(panel(openingDetail(paperRunFor(answers.late)), null, { reading: answers.late }));
    rerender(answered(answers.late));
    expect(screen.getByRole("button", { name: "Hide checks, request and tests" }).getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector(".lab-everything")).not.toBeNull();
  });
});
