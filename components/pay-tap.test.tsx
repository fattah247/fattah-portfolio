import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { PayTap } from "./pay-tap";
import { SoundContext } from "./sound-provider";
import { WorkspaceManagerProvider } from "./workspace-manager";
import { payRunFor, payScenarios, RESTING, type PayMove } from "../lib/pay-tap";

const play = vi.fn();
const cues = () => play.mock.calls.map(([id]) => id).filter((id) => !id.startsWith("ui."));

function Harness() {
  const [away, setAway] = useState(false);
  const [foreground, setForeground] = useState(true);
  const [technical, setTechnical] = useState(false);
  return (
    <SoundContext.Provider value={{ level: "quiet", setLevel: vi.fn(), play }}>
      <WorkspaceManagerProvider>
        <button onClick={() => setAway(!away)} type="button">Leave or return</button>
        <button onClick={() => setForeground(!foreground)} type="button">Cover or uncover</button>
        {away ? null : <PayTap foreground={foreground} technical={technical} technicalKey={<button aria-pressed={technical} onClick={() => setTechnical(!technical)} type="button">Technical details</button>} />}
      </WorkspaceManagerProvider>
    </SoundContext.Provider>
  );
}

const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => fireEvent.click(button(name));
const list = () => within(screen.getByRole("list", { name: "Scenarios" }));
const nameOf = (move: PayMove) => payScenarios.find(({ id }) => id === move)!.name;
const choose = (move: PayMove) => fireEvent.click(list().getByRole("button", { name: new RegExp(`^${nameOf(move)}`) }));
const listOpen = () => document.querySelector('[aria-label="Scenarios"]')?.hasAttribute("inert") === false;
const controls = () => within(screen.getByRole("group", { name: "Controls" })).getAllByRole("button").map((key) => key.textContent);
const said = () => screen.getByRole("status").textContent;
const picture = () => screen.getByRole("img", { name: /order 12|card machine|card company/i }).getAttribute("aria-label");
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const quick = (move: PayMove) => payRunFor(move, { detailed: false });
/** A frame of slack on both sides of a moment. */
const FRAME = 40;

/** Every sentence of the live region, a repeated one counted again. */
let sentences: string[];
let watcher: MutationObserver;
const heardSo = async () => { await act(async () => {}); return sentences.filter(Boolean); };
beforeEach(() => {
  vi.useFakeTimers();
  play.mockClear();
  Object.defineProperty(window, "matchMedia", { configurable: true, value: vi.fn((query: string) => ({ addEventListener: vi.fn(), matches: false, media: query, removeEventListener: vi.fn() })) });
  sentences = [];
  watcher = new MutationObserver(() => {
    const line = document.querySelector('[role="status"]')?.textContent ?? "";
    if (line !== sentences.at(-1)) sentences.push(line);
  });
  watcher.observe(document.body, { characterData: true, childList: true, subtree: true });
});
afterEach(() => { watcher.disconnect(); cleanup(); vi.useRealTimers(); });

describe("Payflow's card machine", () => {
  it("waits for the visitor: a list of five, nothing under it to read, and nothing runs on arrival", () => {
    render(<Harness />);
    wait(5000);
    expect(listOpen()).toBe(true);
    const rows = list().getAllByRole("button");
    payScenarios.forEach(({ line, name }, index) => {
      expect(rows[index].textContent).toContain(name);
      expect(rows[index].textContent).toContain(line);
    });
    expect(rows).toHaveLength(5);
    expect(controls()).toEqual(["Play all five"]);
    expect(said()).toBe("");
    expect(screen.queryByRole("img", { name: /card machine/i })).toBeNull();
    expect(cues()).toEqual([]);
  });

  it.each(payScenarios.map(({ id, name }) => [name, id] as const))("%s says each sentence at its time and ends with its picture", (name, move) => {
    render(<Harness />);
    const run = quick(move);
    choose(move);
    expect(listOpen()).toBe(false);
    expect(screen.getByText(name, { selector: ".lab-head *" })).toBeTruthy();
    expect(controls()).toEqual(["Pause", "Next scenario", "All scenarios"]);
    let now = 0;
    const lines = run.shots.filter(({ say }, index, all) => index > 0 && say !== all[index - 1].say);
    for (const { at, say } of lines) {
      wait(at - FRAME - now);
      expect(said()).not.toBe(say);
      wait(2 * FRAME);
      now = at + FRAME;
      expect(said()).toBe(say);
    }
    wait(run.end - now + FRAME);
    expect([said(), picture()]).toEqual([run.closing, run.picture]);
    expect(cues()).toEqual(run.shots.flatMap(({ cue }) => cue ?? []));
    expect(controls()[0]).toBe("Play again");
    wait(20_000);
    expect(said()).toBe(run.closing);
  });

  it("starts another scenario at once in the middle of one, which never speaks or ends again", async () => {
    render(<Harness />);
    choose("once");
    wait(3200);
    expect(said()).toBe("Did the card company sign it?");
    sentences.length = 0;
    press("All scenarios");
    expect([listOpen(), said()]).toEqual([true, ""]);
    choose("fake");
    expect(said()).toBe("Nobody has paid for order 12 yet.");
    wait(30_000);
    expect(cues()).toEqual(["pol.block"]);
    expect(said()).toBe("It is a fake, so order 12 stays unpaid.");
    expect(await heardSo()).not.toContain("Is this message new?");
  });

  it("gives the picture its time to come back when Next scenario is pressed inside Payflow", () => {
    render(<Harness />);
    choose("twice");
    wait(9000);
    press("Next scenario");
    wait(1420 + 560 - FRAME);
    expect(said()).toBe(RESTING);
    wait(2 * FRAME);
    expect(said()).toBe("The card company answers. Payflow checks it.");
  });

  it("plays from the start whatever is chosen after All scenarios, also after a finished one", () => {
    render(<Harness />);
    choose("lost");
    wait(20_000);
    press("All scenarios");
    choose("once");
    wait(20 * FRAME);
    expect(said()).toBe(RESTING);
    expect(controls()[0]).toBe("Pause");
    wait(quick("once").end);
    expect(said()).toBe(quick("once").closing);
  });

  it("announces the resting sentence when a scenario starts with it, and again when it is played again", async () => {
    render(<Harness />);
    choose("once");
    await heardSo();
    wait(FRAME);
    expect(await heardSo()).toEqual([RESTING]);
    wait(quick("once").end + FRAME);
    sentences.length = 0;
    press("Play again");
    await heardSo();
    wait(FRAME);
    expect(await heardSo()).toEqual([RESTING]);
    wait(quick("once").end + 2 * FRAME);
    expect(cues()).toEqual(["pay.let-in", "pay.let-in"]);
  });

  it("holds the run while its window is covered, and goes on from there", () => {
    render(<Harness />);
    choose("twice");
    wait(3020 - 200);
    press("Cover or uncover");
    wait(60_000);
    expect(said()).toBe(RESTING);
    press("Cover or uncover");
    wait(200 - FRAME);
    expect(said()).toBe(RESTING);
    wait(3 * FRAME);
    expect(said()).toBe("The machine gets no answer.");
  });

  it("keeps a finished run with its window and doesn't play it again", () => {
    render(<Harness />);
    choose("lost");
    wait(20_000);
    const ended = [said(), picture()];
    play.mockClear();
    press("Leave or return");
    press("Leave or return");
    expect([said(), picture()]).toEqual(ended);
    wait(20_000);
    expect([said(), picture()]).toEqual(ended);
    expect(cues()).toEqual([]);
  });

  it("comes back with the list when its window closed on the list", () => {
    render(<Harness />);
    choose("once");
    wait(3000);
    press("All scenarios");
    press("Leave or return");
    press("Leave or return");
    expect([listOpen(), said()]).toEqual([true, ""]);
  });

  it("comes back finished, with its own answer, from a run that was cut off", () => {
    render(<Harness />);
    choose("once");
    wait(20_000);
    press("Technical details");
    press("All scenarios");
    choose("fake");
    wait(2000);
    press("Leave or return");
    press("Leave or return");
    expect([said(), picture()]).toEqual([quick("fake").closing, quick("fake").picture]);
    press("Answer and test");
    expect(screen.getByText("401, INVALID_SIGNATURE")).toBeTruthy();
  });

  const pictured = () => document.querySelector<HTMLElement>(".tap-stage")!.dataset;

  it("goes back to rest with All scenarios in the middle of a run, and never shows its end", () => {
    render(<Harness />);
    const resting = { ...pictured() };
    for (const { id } of payScenarios) {
      choose(id);
      wait(3200);
      press("All scenarios");
      expect({ ...pictured() }, id).toEqual(resting);
      expect(document.querySelector(".tap-stage")!.getAttribute("aria-label"), id).not.toBe(quick(id).picture);
    }
  });

  it.each(["Next scenario", "Play again"])("starts from the end of a run found again finished with %s, not from its beginning", (key) => {
    render(<Harness />);
    choose("fake");
    wait(2000);
    press("Leave or return");
    press("Leave or return");
    const { place } = quick("fake").shots.at(-1)!.scene;
    expect(pictured().place).toBe(place);
    press(key);
    const next = key === "Play again" ? "fake" : payScenarios[payScenarios.findIndex(({ id }) => id === "fake") + 1].id;
    expect(pictured().place).toBe(payRunFor(next, { detailed: false, from: place }).shots[0].scene.place);
  });

  it("keeps the run's place when Technical details are switched in the middle of it", () => {
    render(<Harness />);
    const [normal, slow] = [quick("once"), payRunFor("once", { detailed: true })];
    const at = (run: typeof normal, say: string) => run.shots.find((shot) => shot.say === say)!.at;
    const [first, second] = ["Did the card company sign it?", "Is this message new?"];
    choose("once");
    // Halfway through the wait before the first verdict.
    wait(at(normal, first) + 110 + 325);
    press("Technical details");
    expect(said()).toBe(first);
    expect(screen.getByRole("region", { name: "How Payflow decided" })).toBeTruthy();
    const halfLeft = (at(slow, second) - at(slow, first) - 110 - (760 * 1.45 - 110) / 2);
    wait(halfLeft - 2 * FRAME);
    expect(said()).toBe(first);
    wait(4 * FRAME);
    expect(said()).toBe(second);
    press("Technical details");
    expect(said()).toBe(second);
    wait(20_000);
    expect(cues()).toEqual(["pay.let-in"]);
  });

  it("keeps the last answer under Technical details while the next run plays", () => {
    render(<Harness />);
    press("Technical details");
    press("Answer and test");
    choose("once");
    wait(30_000);
    expect(screen.getByText("APPLIED")).toBeTruthy();
    press("Next scenario");
    wait(30_000);
    expect(screen.getByText("200 OK, Idempotent-Replayed: true")).toBeTruthy();
    press("Next scenario");
    wait(1000);
    expect(screen.getByText("200 OK, Idempotent-Replayed: true")).toBeTruthy();
    wait(30_000);
    expect(screen.getByText("SENT_TO_REVIEW, reason AMOUNT_MISMATCH")).toBeTruthy();
  });
});

describe("Play all five", () => {
  it("plays them in order, three seconds apart, and stays at the last", () => {
    render(<Harness />);
    press("Play all five");
    let from: "shop" | "payflow" | "later" = "shop";
    for (const { id, name } of payScenarios) {
      const run = payRunFor(id, { detailed: false, from });
      expect(screen.getByText(name, { selector: ".lab-head *" })).toBeTruthy();
      wait(run.end + 2 * FRAME);
      expect(said()).toBe(run.closing);
      expect(controls()[0]).toBe(id === "lost" ? "Play again" : "Pause");
      wait(3000 - 4 * FRAME);
      expect(said()).toBe(run.closing);
      wait(4 * FRAME);
      from = run.shots.at(-1)!.scene.place;
    }
    wait(60_000);
    expect(said()).toBe("So the money is lost somewhere in between.");
    expect(cues()).toEqual(["pay.let-in", "pay.stopped", "pay.report-differs", "pol.block", "pay.book-down"]);
  });

  it("holds the picture with Pause, and Resume goes on from it", () => {
    render(<Harness />);
    press("Play all five");
    wait(3200);
    press("Pause");
    expect(controls()[0]).toBe("Resume");
    wait(60_000);
    expect(said()).toBe("Did the card company sign it?");
    press("Resume");
    wait(1400);
    expect(said()).toBe("Is this message new?");
  });

  it("ends at once with All scenarios", () => {
    render(<Harness />);
    press("Play all five");
    wait(3200);
    press("All scenarios");
    play.mockClear();
    wait(60_000);
    expect([listOpen(), said(), cues()]).toEqual([true, "", []]);
  });
});
