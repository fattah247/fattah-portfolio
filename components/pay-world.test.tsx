import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PayWorld } from "./pay-world";
import { SoundContext } from "./sound-provider";
import { REPO_AT, roundEnd, rounds } from "../lib/pay-rounds";
import { scenarios, type Conditions } from "../lib/scenarios";

/** Lets the pay world play until it reaches a phase: the question ("ask") or the "result". */
function untilPhase(phase: string) {
  for (let turn = 0; turn < 160 && document.querySelector(".pay-world")?.getAttribute("data-phase") !== phase; turn += 1) act(() => vi.advanceTimersByTime(500));
  // One act holds every render until it ends, so the last beat's render needs one more.
  act(() => vi.advanceTimersByTime(0));
}

/** Picks a trick in the pay world, answers its question, and plays on to the result. */
function playTrick(trick: string, answer: string) {
  fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: new RegExp(`^${trick}`) }));
  untilPhase("ask");
  fireEvent.click(screen.getByRole("button", { name: answer }));
  untilPhase("result");
}

/** The one line the pay world says now: who says it, the stamp on Payflow's answer, and the words. */
function lineNow() {
  const bubble = document.querySelector(".pw-bubble");
  if (!bubble) return document.querySelector(".pw-narration")?.textContent ?? "";
  const stamp = bubble.querySelector(".pw-bubble-stamp")?.textContent;
  return `${bubble.querySelector(".pw-bubble-head b")?.textContent}${stamp ? ` [${stamp}]` : ""}: ${bubble.querySelector(".pw-bubble-text")?.textContent}`;
}

const text = (selector: string) => document.querySelector(selector)?.textContent;
const suggestedTrick = () => text(".pw-trick[data-suggested] b");

const play = vi.fn();
const onChanges = vi.fn();

/** Stands in for the case, which owns the conditions and the Technical details key. */
function Harness() {
  const [held, setHeld] = useState<Conditions>(scenarios[0].defaults);
  const [technical, setTechnical] = useState(false);
  const change = (changes: Conditions) => {
    onChanges(changes);
    setHeld((now) => ({ ...now, ...changes }));
  };
  return (
    <SoundContext.Provider value={{ level: "quiet", setLevel: vi.fn(), play }}>
      <button aria-pressed={technical} onClick={() => setTechnical(!technical)} type="button">Technical details</button>
      <PayWorld conditions={held} isDefault={false} onChange={(key, value) => change({ [key]: value })} onChanges={change} technical={technical} />
    </SoundContext.Provider>
  );
}
const renderPayflow = () => render(<Harness />);

describe("PayWorld", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    play.mockClear();
    onChanges.mockClear();
    Object.defineProperty(window, "matchMedia", { configurable: true, value: vi.fn((query: string) => ({ addEventListener: vi.fn(), matches: false, media: query, removeEventListener: vi.fn() })) });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  /** The pay world: pick a trick, answer its question, and read the result back. */
  const notebookLines = () => Array.from(document.querySelectorAll(".pw-note"), (note) => note.textContent);
  const textOnScreen = () => document.querySelectorAll(".pw-bubble, .pw-narration").length;
  const result = () => ({ verdict: text(".pw-verdict"), basic: text('.pw-compare-side[data-side="basic"] b'), payflow: text('.pw-compare-side[data-side="payflow"] b') });
  it("offers four tricks, sets the scene one line at a time, asks, then shows Payflow next to a basic system", () => {
    renderPayflow();
    expect(Array.from(document.querySelectorAll(".pw-trick b"), (name) => name.textContent)).toEqual(["Sent twice", "Old message", "Wrong amount", "Lost money"]);
    expect(suggestedTrick()).toBe("Sent twice");
    expect(document.querySelector(".pw-trick[data-suggested] .pw-option-hand")).toBeTruthy();
    expect(text(".pw-goal")).toBe("Try to break the payment. Get Payflow’s books wrong, or lose the shop’s money.");
    expect(notebookLines()).toEqual(["empty"]);

    // The scene plays one line at a time, each held long enough to read: the card company charges the card and tells Payflow, which writes #1 down.
    fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: /^Sent twice/ }));
    const heard: string[] = [];
    for (let turn = 0; turn < 120 && document.querySelector(".pay-world")?.getAttribute("data-phase") !== "ask"; turn += 1) {
      act(() => vi.advanceTimersByTime(250));
      expect(textOnScreen()).toBeLessThanOrEqual(1);
      const now = lineNow();
      if (now && heard.at(-1) !== now) heard.push(now);
    }
    act(() => vi.advanceTimersByTime(0));
    expect(heard).toEqual([
      "Customer: Here's my card: 750,000.",
      "Card company: Card charged: 750,000. Telling Payflow.",
      "Payflow [New]: New message #1. I note it and record the 750,000.",
      "Payflow's “got it” gets lost on the way back to the card company.",
      "Card company: No reply… I'll send #1 again. And again.",
    ]);
    expect(notebookLines()).toEqual(["#1 paid"]);
    expect(textOnScreen()).toBe(0);
    expect(text(".pw-question")).toBe("The card company sends #1 two more times. How much will Payflow's books say the shop got?");
    expect(Array.from(document.querySelectorAll(".pw-choice"), (choice) => choice.textContent)).toEqual(["750,000", "1,500,000", "2,250,000"]);

    fireEvent.click(screen.getByRole("button", { name: "1,500,000" }));
    untilPhase("result");
    expect(lineNow()).toBe("Payflow [Already noted]: #1 is already in my notebook. Nothing changes.");
    expect(result()).toEqual({ verdict: "Not quite: it's “750,000”.", basic: "2,250,000", payflow: "750,000" });
    expect(text('.pw-chip[data-chip="books"] b')).toBe("750,000");
    expect(screen.getByRole("button", { name: /^Next trick: old message/ })).toBeTruthy();

    // How Payflow decided: the repo's lines that decided it, its answer, and the test that holds it, linked at one commit.
    expect(screen.queryByRole("region", { name: "How Payflow decided" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "How Payflow decided" }));
    const proof = within(screen.getByRole("region", { name: "How Payflow decided" }));
    expect(proof.getByRole("link", { name: /^ProviderWebhookService\.java:93–98/ }).getAttribute("href")).toBe(`${REPO_AT}/src/main/java/id/fatarc/portfolio/payflowreliability/payment/ProviderWebhookService.java#L93-L98`);
    expect(proof.getByText("shouldIgnoreAnExactRedeliveryWithoutOpeningAReviewCaseOrPostingTwice")).toBeTruthy();
    expect(proof.getByText(/^evt1: 200 APPLIED/)).toBeTruthy();

    // The next trick doesn't make the visitor sit through the same opening: the sale is recalled in one line.
    fireEvent.click(screen.getByRole("button", { name: /^Next trick: old message/ }));
    const next: string[] = [];
    for (let turn = 0; turn < 120 && document.querySelector(".pay-world")?.getAttribute("data-phase") !== "ask"; turn += 1) {
      act(() => vi.advanceTimersByTime(250));
      const now = lineNow();
      if (now && next.at(-1) !== now) next.push(now);
    }
    expect(next).toEqual([
      "Same sale again: the card company charged 750,000, and #1 is in Payflow's notebook.",
      "The card company's earlier message, “card approved”, got stuck on a slow line.",
    ]);
    expect(notebookLines()).toEqual(["#1 paid"]);
  });

  it("lands each receipt's sound as it reaches Payflow, marks the guess, and jolts the missing money", () => {
    renderPayflow();
    const cues = () => play.mock.calls.map(([id]) => id);
    const trick = (name: string) => fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: new RegExp(`^${name}`) }));

    trick("Sent twice");
    expect(cues().at(-1)).toBe("pay.start-over");
    untilPhase("ask");
    // Message #1 is heard as it lands in Payflow's notebook.
    expect(play).toHaveBeenCalledWith("pay.let-in");
    play.mockClear();
    // The two resends go out 0.45 s apart, each crossing in 1.8 s and turned away as it lands: each cue
    // starts 120 ms ahead of its knock.
    fireEvent.click(screen.getByRole("button", { name: "750,000" }));
    const stopped = () => cues().filter((cue) => cue === "pay.stopped").length;
    act(() => vi.advanceTimersByTime(1_679));
    expect(stopped()).toBe(0);
    act(() => vi.advanceTimersByTime(2));
    expect(stopped()).toBe(1);
    act(() => vi.advanceTimersByTime(450));
    expect(stopped()).toBe(2);
    untilPhase("result");
    expect(cues().at(-1)).toBe("pay.check-on");

    // Lost money: Payflow's payout request reaches the card company, its report reaches Payflow, and the missing credit lands sour, with a jolt.
    fireEvent.click(screen.getByRole("button", { name: "All tricks" }));
    trick("Lost money");
    untilPhase("ask");
    expect(cues().slice(-2)).toEqual(["pay.book-back", "sys.file-open"]);
    fireEvent.click(screen.getByRole("button", { name: "Yes, the report says it was sent" }));
    untilPhase("result");
    expect(cues().slice(-2)).toEqual(["pay.book-down", "pay.check-off"]);
    expect(document.querySelector(".pw-bubble")?.getAttribute("data-hit")).toBe("bad");
  });

  it("hides the answer while asking, keeps the guess pressed, and names the comparison when the guess is its answer", () => {
    renderPayflow();
    fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: /^Sent twice/ }));
    untilPhase("ask");
    // The books would give the answer away, so they read "?" while the question is open.
    expect(text('.pay-world [data-chip="books"] b')).toBe("?");
    // Three times the sale is what the comparison's books say, not Payflow's.
    fireEvent.click(screen.getByRole("button", { name: "2,250,000" }));
    act(() => vi.advanceTimersByTime(100));
    expect(screen.getByRole("button", { name: "2,250,000" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "750,000" }).hasAttribute("disabled")).toBe(true);
    expect(text(".pw-band-note")).toBe("Your guess: “2,250,000”. Watch.");
    untilPhase("result");
    expect(text(".pw-verdict")).toBe("Not quite: it's “750,000”.");
    expect(text(".pw-echo")).toBe("That's what the comparison, trusting every message, would do.");
  });

  it("plays on after a guess made while paused, and ignores a tap that lands on Skip ahead as it appears", () => {
    renderPayflow();
    fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: /^Sent twice/ }));
    act(() => vi.advanceTimersByTime(100));
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    // Paused, Skip ahead steps a beat at a time up to the question.
    for (let turn = 0; turn < 60 && document.querySelector(".pay-world")?.getAttribute("data-phase") !== "ask"; turn += 1) {
      fireEvent.click(screen.getByRole("button", { name: "Skip ahead" }));
      act(() => vi.advanceTimersByTime(10));
    }
    expect(document.querySelector(".pw-view")?.hasAttribute("data-paused")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "750,000" }));
    expect(document.querySelector(".pw-view")?.hasAttribute("data-paused")).toBe(false);
    const beat = () => document.querySelector(".pw-view")?.getAttribute("data-beat");
    const before = beat();
    // A second tap of the same finger, a moment later, on what's now under it.
    fireEvent.click(screen.getByRole("button", { name: "Skip ahead" }), { detail: 1 });
    expect(beat()).toBe(before);
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  });

  it("finishes a moving message with Skip ahead, while a tap on the scene does nothing", () => {
    renderPayflow();
    fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: /^Sent twice/ }));
    // Wait for message #1 to set off from the card company.
    for (let turn = 0; turn < 200 && !document.querySelector('.pw-move [class="pw-move-tag"]'); turn += 1) act(() => vi.advanceTimersByTime(50));
    expect(notebookLines()).toEqual(["empty"]);
    fireEvent.click(document.querySelector(".pw-view")!);
    expect(document.querySelector(".pw-move")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Skip ahead" }));
    expect(document.querySelector(".pw-move")).toBeNull();
    expect(notebookLines()).toEqual(["#1 paid"]);
    expect(lineNow()).toBe("Payflow [New]: New message #1. I note it and record the 750,000.");
  });

  it("steps exactly one beat with Skip ahead while paused, and stays paused", () => {
    renderPayflow();
    fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: /^Sent twice/ }));
    for (let turn = 0; turn < 200 && !document.querySelector(".pw-bubble, .pw-narration"); turn += 1) act(() => vi.advanceTimersByTime(50));
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    const beat = () => Number(document.querySelector(".pw-view")?.getAttribute("data-beat"));
    const before = beat();
    const said = lineNow();
    act(() => vi.advanceTimersByTime(5000));
    expect(beat()).toBe(before);
    fireEvent.click(screen.getByRole("button", { name: "Skip ahead" }));
    expect(beat()).toBe(before + 1);
    expect(lineNow()).not.toBe(said);
    // Still held: time passes and nothing moves on until Resume.
    act(() => vi.advanceTimersByTime(5000));
    expect(beat()).toBe(before + 1);
    expect(screen.getByRole("button", { name: "Resume" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    act(() => vi.advanceTimersByTime(5000));
    expect(beat()).toBeGreaterThan(before + 1);
  });

  it.each(rounds.map((round) => [round.trick, round] as const))("says Right when the guess for “%s” matches what Payflow does", (trick, round) => {
    renderPayflow();
    const end = roundEnd(round);
    playTrick(trick, round.choices.find((choice) => choice.id === round.answer(end))!.label);
    const { basic, payflow } = round.compare(end);
    expect(result()).toEqual({ verdict: "Right.", basic, payflow });
    // The trick's conditions become the case's.
    expect(Object.assign({ ...scenarios[0].defaults }, ...onChanges.mock.calls.flat())).toMatchObject(round.conditions);
  });

  it("speaks in everyday words until the visitor asks for technical details", () => {
    renderPayflow();
    const toggle = screen.getByRole("button", { name: "Technical details" });
    playTrick("Sent twice", "750,000");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(text(".pw-frame")).not.toMatch(/evt\d|SUCCESS|APPLIED|DUPLICATE|\b200\b|inbox/);

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect([text(".pw-notebook-title"), ...notebookLines()]).toEqual(["provider_events", "evt1 SUCCESS 750000"]);
    expect(text(".pw-bubble-stamp")).toBe("200 DUPLICATE_IGNORED");
    // With technical details, the proof is open from the start.
    expect(screen.getByRole("region", { name: "How Payflow decided" })).toBeTruthy();
  });
});
