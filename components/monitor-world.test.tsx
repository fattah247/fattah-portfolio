import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MonitorWorld } from "./monitor-world";
import { monitorMaps } from "./monitor-sprites";
import { pixelPalette } from "./pixel-objects";
import { rounds } from "../lib/monitor-rounds";
import { scenarios } from "../lib/scenarios";

const iyup = scenarios.find((scenario) => scenario.slug === "iyup")!;
const world = () => document.querySelector(".monitor-world")!;
const phaseNow = () => world().getAttribute("data-phase");
/** Every line put on screen, in order, and the most lines ever on screen at once. */
const said: string[] = [];
let most = 0;
const note = () => {
  const lines = document.querySelectorAll(".monitor-world .pw-bubble, .monitor-world .pw-narration");
  most = Math.max(most, lines.length);
  const text = document.querySelector(".monitor-world .pw-bubble-text, .monitor-world .pw-narration")?.textContent;
  if (text && said.at(-1) !== text) said.push(text);
};
function until(phase: string, each?: () => void) {
  note();
  for (let turn = 0; turn < 2000 && phaseNow() !== phase; turn += 1) {
    act(() => vi.advanceTimersByTime(100));
    note();
    each?.();
  }
  act(() => vi.advanceTimersByTime(0));
}
const pick = (name: RegExp) => fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name }));
const reduceMotion = (matches: boolean) =>
  Object.defineProperty(window, "matchMedia", { configurable: true, value: vi.fn((query: string) => ({ addEventListener: vi.fn(), matches, media: query, removeEventListener: vi.fn() })) });

// Each test plays whole rounds on fake timers, which can pass 5 s when the machine is busy.
describe("MonitorWorld", { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.useFakeTimers();
    said.length = 0;
    most = 0;
    reduceMotion(false);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("opens on a normal run, then plays the slow page to the model's answer, one line at a time", () => {
    const onChanges = vi.fn();
    render(<MonitorWorld conditions={iyup.defaults} isDefault onChange={vi.fn()} onChanges={onChanges} technical={false} />);
    expect(world().getAttribute("data-world")).toBe("monitor");
    expect(document.querySelector(".pw-goal")?.textContent).toBe("Try to fool the monitor.");
    pick(/^Slow the page/);
    until("ask");
    expect(said.slice(0, 3)).toEqual(["lab-a and lab-b check the page every 30 seconds.", "I time the page: over 1 s counts as slow.", "Both found it quick: Yup."]);
    expect(said).toContain("Both found it slow: Yup… mostly.");
    expect(document.querySelector(".pw-question")?.textContent).toBe(rounds[0].question);
    // The pager would give the answer away, so it shows "?" while the question is open.
    expect(within(screen.getByRole("group", { name: "The pager" })).getByText("?")).toBeTruthy();
    // The story's conditions are the first round's, so nothing needed changing.
    expect(onChanges).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "After 5 minutes" }));
    expect(document.querySelector(".pw-band-note")?.textContent).toBe("Your guess: “After 5 minutes”. Watch.");
    until("result");
    expect(said.at(-1)).toBe("Slow for 5 minutes, so I send a warning.");
    expect(document.querySelector('[data-chip="clock"] b')?.textContent).toBe("10:45:30");
    expect(document.querySelector(".pw-verdict")?.textContent).toBe("Right.");
    expect(document.querySelector(".pw-why")?.textContent).toBe(rounds[0].why);
    expect(document.querySelector('.pw-compare-side[data-side="basic"]')?.textContent).toBe("A health-only monitor in one region (comparison)Never rings");
    expect(document.querySelector('.pw-compare-side[data-side="system"]')?.textContent).toBe("iYupWarns after 5 minutes");
    expect(most).toBe(1);
    expect(screen.getByRole("button", { name: /^Next trick: close it in one place/ })).toBeTruthy();
  });

  it("hides the board during the region question, names the comparison when the guess is its answer, and skips the opening after the first visit", () => {
    const onChanges = vi.fn();
    render(<MonitorWorld conditions={iyup.defaults} isDefault onChange={vi.fn()} onChanges={onChanges} technical={false} />);
    pick(/^Close it in one place/);
    expect(onChanges).toHaveBeenCalledTimes(1);
    expect(onChanges.mock.calls[0][0]).toEqual({ page: "error", scope: "lab-b" });
    until("ask");
    expect(document.querySelector('[data-chip="lab-b"] b')?.textContent).toBe("closed, after 3 knocks");
    expect(within(screen.getByRole("group", { name: "iYup's board" })).getByText("?")).toBeTruthy();
    expect(said).not.toContain("lab-a found it quick, lab-b found it closed: Yup.");

    fireEvent.click(screen.getByRole("button", { name: "Nope." }));
    until("result");
    expect(said).toContain("lab-a found it quick, lab-b found it closed: Yup.");
    expect(document.querySelector(".pw-verdict")?.textContent).toBe("Not quite: it's “Yup.”");
    expect(document.querySelector(".pw-echo")?.textContent).toBe("That's what the comparison, a health-only monitor in one region, would do.");

    said.length = 0;
    fireEvent.click(screen.getByRole("button", { name: /^Next trick/ }));
    until("ask");
    expect(said[0]).toBe("Same start: both found it quick, and the board says “Yup.”");
    expect(said).not.toContain("lab-a and lab-b check the page every 30 seconds.");
  });

  it("skips a long run to its last check, where the pager still rings", () => {
    render(<MonitorWorld conditions={iyup.defaults} isDefault onChange={vi.fn()} technical={false} />);
    pick(/^Slow the page/);
    until("ask");
    fireEvent.click(screen.getByRole("button", { name: "Never" }));
    // Into the run of slow checks, then Skip ahead.
    act(() => vi.advanceTimersByTime(6000));
    const clock = () => document.querySelector('[data-chip="clock"] b')?.textContent ?? "";
    expect(clock() < "10:44:00").toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Skip ahead" }));
    act(() => vi.advanceTimersByTime(0));
    // The last check, at 5 minutes of slow, plays in full.
    expect(clock()).toBe("10:45:30");
    expect(said).not.toContain("Slow for 5 minutes, so I send a warning.");
    until("result");
    expect(said.at(-1)).toBe("Slow for 5 minutes, so I send a warning.");
    expect(document.querySelector(".pw-verdict")?.textContent).toBe("Not quite: it's “After 5 minutes”.");
    expect(document.querySelector(".pw-echo")?.textContent).toBe("That's what the comparison, a health-only monitor in one region, would do.");
  });

  it("silences lab-b, and shows the repo's names with Technical details, the ring's group_wait included", () => {
    render(<MonitorWorld conditions={rounds[2].conditions} isDefault={false} onChange={vi.fn()} technical />);
    pick(/^Silence an inspector/);
    until("ask");
    expect(document.querySelector('[data-actor="lab-b"] [data-object]')?.getAttribute("data-object")).toBe("inspector-b-off");
    expect(document.querySelector('[data-chip="lab-b"] b')?.textContent).toBe("unreachable");
    fireEvent.click(screen.getByRole("button", { name: "No, warn that lab-b is quiet" }));
    until("result");
    expect(said.at(-1)).toBe("PingAgentDown fires after for: 2m (warning); Alertmanager waits group_wait: 30s before the first notification.");
    const board = screen.getByRole("group", { name: "target_status" });
    expect(within(board).getByText("target_status: up")).toBeTruthy();
    expect(board.textContent).toContain("unknown (pending)");
    expect(document.querySelector(".pw-verdict")?.textContent).toBe("Right.");
    expect(screen.getByRole("region", { name: "How iYup decided" })).toBeTruthy();
  });

  it("plays the outage the same with reduced motion: nothing crosses, and the readings and lines say it all", () => {
    reduceMotion(true);
    render(<MonitorWorld conditions={iyup.defaults} isDefault onChange={vi.fn()} technical={false} />);
    pick(/^Close it everywhere/);
    until("ask", () => expect(document.querySelectorAll(".pw-move")).toHaveLength(0));
    expect(said).toContain("Both found it closed: Nope.");
    fireEvent.click(screen.getByRole("button", { name: "After 1 minute" }));
    until("result");
    expect(said.at(-1)).toBe("Down for 1 minute, so I page someone.");
    expect(document.querySelector('[data-actor="pager"] [data-object]')?.getAttribute("data-object")).toBe("pager-page");
    expect(document.querySelector(".pw-verdict")?.textContent).toBe("Right.");
  });

  it("draws every sprite with the site's palette letters only, in even rows", () => {
    for (const [name, rows] of Object.entries(monitorMaps)) {
      expect(new Set(rows.map((row) => row.length)).size, name).toBe(1);
      for (const row of rows) for (const colour of row) if (colour !== ".") expect(pixelPalette).toHaveProperty(colour);
    }
  });
});
