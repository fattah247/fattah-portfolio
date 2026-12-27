import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { ShopWatch } from "./shop-watch";
import { ShopWatchScene } from "./shop-watch-scene";
import { SoundContext } from "./sound-provider";
import { WorkspaceManagerProvider } from "./workspace-manager";
import { RESTING, restingScene, watchRunFor, watchScenarios, type WatchMove } from "../lib/shop-watch";
import { iyupCodeLink } from "../lib/uptime-proof";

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
        {away ? null : <ShopWatch foreground={foreground} technical={technical} technicalKey={<button aria-pressed={technical} onClick={() => setTechnical(!technical)} type="button">Technical details</button>} />}
      </WorkspaceManagerProvider>
    </SoundContext.Provider>
  );
}

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const list = () => within(screen.getByRole("list", { name: "Scenarios" }));
const choose = (move: WatchMove) => fireEvent.click(list().getByRole("button", { name: new RegExp(`^${watchScenarios.find(({ id }) => id === move)!.name}`) }));
const controls = () => within(screen.getByRole("group", { name: "Controls" })).getAllByRole("button").map((key) => key.textContent);
const said = () => screen.getByRole("status").textContent;
const stage = () => document.querySelector<HTMLElement>(".watch-stage")!;
const picture = () => stage().getAttribute("aria-label");
const phone = () => stage().querySelector<HTMLElement>(".watch-phone")!.dataset.notice;
const clock = () => stage().querySelector(".watch-time")!.textContent;
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const quick = (move: WatchMove) => watchRunFor(move, { detailed: false });
/** A frame of slack on both sides of a moment. */
const FRAME = 40;

beforeEach(() => {
  vi.useFakeTimers();
  play.mockClear();
  Object.defineProperty(window, "matchMedia", { configurable: true, value: vi.fn((query: string) => ({ addEventListener: vi.fn(), matches: false, media: query, removeEventListener: vi.fn() })) });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("iYup's shop", () => {
  it("waits for the visitor with a list of six, and nothing runs on arrival", () => {
    render(<Harness />);
    wait(5000);
    expect(list().getAllByRole("button")).toHaveLength(6);
    expect(controls()).toEqual(["Play all six"]);
    expect([said(), cues()]).toEqual(["", []]);
    expect(screen.queryByRole("img", { name: /Your shop/ })).toBeNull();
  });

  it.each(watchScenarios.map(({ id, name }) => [name, id] as const))("%s says each sentence at its time and ends with its picture", (_, move) => {
    render(<Harness />);
    const run = quick(move);
    choose(move);
    expect(controls()).toEqual(["Pause", "Next scenario", "All scenarios"]);
    let now = 0;
    for (const { at, say } of run.shots.filter((shot, index, all) => index > 0 && shot.say !== all[index - 1].say)) {
      wait(at - FRAME - now);
      expect(said()).not.toBe(say);
      wait(2 * FRAME);
      now = at + FRAME;
      expect(said()).toBe(say);
    }
    wait(run.end - now + FRAME);
    const { notice, time } = run.shots.at(-1)!.scene;
    expect([said(), picture(), phone(), clock()]).toEqual([run.closing, run.picture, notice?.kind, time]);
    expect(cues()).toEqual(run.shots.flatMap(({ cue }) => cue ?? []));
    expect(controls()[0]).toBe("Play again");
  });

  it("plays all six in order, three seconds apart, and rings once, at the end", () => {
    render(<Harness />);
    press("Play all six");
    for (const { id } of watchScenarios) {
      const run = quick(id);
      wait(run.end + 2 * FRAME);
      expect(said()).toBe(run.closing);
      wait(3000);
    }
    wait(60_000);
    expect(said()).toBe("Now your phone rings: the shop is down.");
    expect(cues()).toEqual(["svc.blind", "svc.blind", "svc.blind", "svc.alarm"]);
  });

  it("holds still while its window is covered or it is paused", () => {
    render(<Harness />);
    choose("down");
    wait(3000);
    const before = [said(), clock()];
    press("Cover or uncover");
    wait(60_000);
    press("Pause");
    press("Cover or uncover");
    wait(60_000);
    expect([said(), clock()]).toEqual(before);
    press("Resume");
    wait(quick("down").end);
    expect([said(), cues()]).toEqual([quick("down").closing, ["svc.alarm"]]);
  });

  it("takes the message off the phone and turns its clock back when a scenario starts or the list opens", () => {
    render(<Harness />);
    choose("slow");
    wait(20_000);
    expect([phone(), clock()]).toEqual(["message", "10:45"]);
    press("Play again");
    expect([phone(), clock(), said()]).toEqual([undefined, "10:40", RESTING]);
    wait(20_000);
    press("All scenarios");
    expect([phone(), clock(), said()]).toEqual([undefined, "10:40", ""]);
  });

  it("keeps a finished run with its window and doesn't play it again", () => {
    render(<Harness />);
    choose("one");
    wait(20_000);
    const ended = [said(), picture(), phone(), clock()];
    play.mockClear();
    press("Leave or return");
    press("Leave or return");
    wait(20_000);
    expect([said(), picture(), phone(), clock()]).toEqual(ended);
    expect(cues()).toEqual([]);
  });

  it("opens Technical details to iYup's answer, its test and what the picture leaves out", () => {
    render(<Harness />);
    press("Technical details");
    press("Answer and test");
    expect(screen.getByText("Try one, and iYup’s answer and its test show here.")).toBeTruthy();
    choose("down");
    wait(30_000);
    const panel = screen.getByRole("region", { name: "How iYup decided" });
    expect(within(panel).getByRole("img", { name: "failed 2 of 2, the shop down" })).toBeTruthy();
    expect(within(panel).getByRole("link").getAttribute("href")).toBe(iyupCodeLink("config/alert.rules.yml", 50));
    expect(screen.getByText("down, TargetDown (critical)")).toBeTruthy();
    expect(screen.getByRole("link", { name: /hard-down target fires TargetDown/ }).getAttribute("href")).toBe(iyupCodeLink("config/alert.rules.test.yml", 10));
    expect(screen.getByText(/the repo waits another 30 seconds/)).toBeTruthy();
  });
});

describe("the shop's picture", () => {
  it("draws every shot of every scenario from the same parts, so a new press goes on from what is on screen", () => {
    const { rerender } = render(<ShopWatchScene picture="A picture." say={RESTING} scene={restingScene} />);
    const parts = [".watch-phone", ".watch-notice", ".watch-place:first-child", ".watch-place:nth-child(2)"].map((part) => [part, stage().querySelector(part)] as const);
    for (const { id } of watchScenarios) {
      for (const shot of quick(id).shots) {
        rerender(<ShopWatchScene picture="A picture." say={shot.say} scene={shot.scene} />);
        for (const [part, element] of parts) expect(stage().querySelector(part), `${id} at ${shot.at}: ${part}`).toBe(element);
      }
    }
  }, 30_000);

  it("is one picture with one description, and nothing in it takes the focus or is read out", () => {
    render(<ShopWatchScene picture="A picture." say="A sentence." scene={restingScene} />);
    expect(screen.getAllByRole("img")).toHaveLength(1);
    expect(stage().querySelector("a, button, input, [tabindex], [role], [aria-live]")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("A sentence.");
  });
});
