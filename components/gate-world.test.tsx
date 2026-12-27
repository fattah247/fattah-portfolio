import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GateWorld } from "./gate-world";
import { gateRounds } from "../lib/gate-rounds";
import { scenarios } from "../lib/scenarios";

const phaseNow = () => document.querySelector('[data-world="gate"]')?.getAttribute("data-phase");
/** Every line put on screen, in order, sampled as the round plays. */
const said: string[] = [];
const note = () => {
  const text = document.querySelector('[data-world="gate"] .pw-bubble-text, [data-world="gate"] .pw-narration')?.textContent;
  if (text && said.at(-1) !== text) said.push(text);
};
function until(phase: string) {
  note();
  for (let turn = 0; turn < 400 && phaseNow() !== phase; turn += 1) {
    act(() => vi.advanceTimersByTime(100));
    note();
  }
  act(() => vi.advanceTimersByTime(0));
}

describe("GateWorld", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    said.length = 0;
    Object.defineProperty(window, "matchMedia", { configurable: true, value: vi.fn((query: string) => ({ addEventListener: vi.fn(), matches: false, media: query, removeEventListener: vi.fn() })) });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("opens on a clean phone, then plays the first trick to the model's answer", () => {
    const onChanges = vi.fn();
    render(<GateWorld conditions={scenarios[2].defaults} isDefault onChange={vi.fn()} onChanges={onChanges} technical={false} />);
    fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: /^A few weak signs/ }));
    until("ask");
    expect(said[0]).toBe("First, a clean phone, so you see a normal visit.");
    expect(said).toContain("0 points. Come in.");
    expect(document.querySelector(".pw-question")?.textContent).toBe("3 points. What does the bouncer do?");
    // The story's phone is the first round's, so nothing needed changing.
    expect(onChanges).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Ask for the screen lock" }));
    until("result");
    expect(said).toContain("Here's my screen lock.");
    expect(document.querySelector(".pw-verdict")?.textContent).toBe("Right.");
    expect(document.querySelector(".pw-why")?.textContent).toBe(gateRounds[0].why);
    expect(document.querySelector('.pw-compare-side[data-side="basic"]')?.textContent).toBe("Block on any signal (comparison)Turned away");
    // After a weak phone with 3 points, the serious one's question points out the match.
    fireEvent.click(screen.getByRole("button", { name: /^Next trick: one serious check/ }));
    until("ask");
    expect(document.querySelector(".pw-question")?.textContent).toBe("This one has 3 points too. What now?");
  });

  it("hides the risk while asking, keeps the guess pressed, and names the comparison when the guess is its answer", () => {
    render(<GateWorld conditions={scenarios[2].defaults} isDefault onChange={vi.fn()} technical={false} />);
    fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: /^A few weak signs/ }));
    until("ask");
    expect(document.querySelector('[data-chip="points"] b')?.textContent).toBe("3 points, ?");
    const logAtAsk = document.querySelector('[data-chip="log"] b')?.textContent;
    fireEvent.click(screen.getByRole("button", { name: "Turn it away" }));
    act(() => vi.advanceTimersByTime(100));
    expect(screen.getByRole("button", { name: "Turn it away" }).getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".pw-band-note")?.textContent).toBe("Your guess: “Turn it away”. Watch.");
    // The logbook keeps what it said at the question until the play reaches the result.
    for (let turn = 0; turn < 120 && document.querySelector(".pay-world")?.getAttribute("data-phase") !== "result"; turn += 1) {
      expect(document.querySelector('[data-chip="log"] b')?.textContent).toBe(logAtAsk);
      act(() => vi.advanceTimersByTime(250));
    }
    until("result");
    expect(document.querySelector(".pw-verdict")?.textContent).toBe("Not quite: it's “Ask for the screen lock”.");
    expect(document.querySelector(".pw-echo")?.textContent).toBe("That's what the comparison, block on any signal, would do.");
    expect(document.querySelector('[data-chip="points"] b')?.textContent).toBe("3 points, medium risk");
    expect(document.querySelector('[data-chip="log"] b')?.textContent).not.toBe(logAtAsk);
  });

  it("sets a round's phone as the case's conditions in one change, and skips the opening after the first visit", () => {
    const onChanges = vi.fn();
    render(<GateWorld conditions={scenarios[2].defaults} isDefault onChange={vi.fn()} onChanges={onChanges} technical={false} />);
    fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: /^One serious check/ }));
    expect(onChanges).toHaveBeenCalledTimes(1);
    expect(onChanges.mock.calls[0][0]).toMatchObject({ root_package: "found", test_keys: "clear", installer_source_unknown: "clear" });
    until("ask");
    // Played first, the serious phone gets round 1's plain question.
    expect(document.querySelector(".pw-question")?.textContent).toBe("3 points. What does the bouncer do?");
    fireEvent.click(screen.getByRole("button", { name: "Ask for the screen lock" }));
    until("result");
    expect(document.querySelector(".pw-verdict")?.textContent).toBe("Not quite: it's “Turn it away”.");

    // Lines from here on belong to the second visit.
    said.length = 0;
    fireEvent.click(screen.getByRole("button", { name: /^Next trick/ }));
    until("ask");
    expect(said).not.toContain("First, a clean phone, so you see a normal visit.");
  });

  it("stops the waiting payment on the phone's own re-check, and shows the repo's names with Technical details", () => {
    render(<GateWorld conditions={gateRounds[3].conditions} isDefault={false} onChange={vi.fn()} technical />);
    fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: /^Change the phone while it waits/ }));
    until("ask");
    expect(within(screen.getByRole("list", { name: "signals" })).getByText("debugger_connected HIGH(+3)")).toBeTruthy();
    expect(document.querySelector(".pw-question")?.textContent).toBe("They confirm with the screen lock. Does the payment go?");
    fireEvent.click(screen.getByRole("button", { name: "No, the phone stops it" }));
    until("result");
    expect(document.querySelector(".pw-verdict")?.textContent).toBe("Right.");
    expect(document.querySelector('[data-chip="log"] b')?.textContent).toBe("SENSITIVE_ACTION_BLOCKED");
    expect(screen.getByRole("region", { name: "How TrustGate decided" })).toBeTruthy();
  });
});
