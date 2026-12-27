import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { useState } from "react";
import { LabInstrument } from "./lab-instrument";
import type { ShowPlayer } from "./scenario-player";
import { WorkspaceManagerProvider } from "./workspace-manager";
import { TRUSTGATE_REPO } from "../lib/device-proof";
import { labScenarios } from "../lib/lab-run";

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 12_000 });

function Harness({ onShow, technical = false }: { onShow?: ShowPlayer; technical?: boolean }) {
  const [away, setAway] = useState(false);
  const [foreground, setForeground] = useState(true);
  return (
    <WorkspaceManagerProvider>
      <button onClick={() => setAway(!away)} type="button">Leave or return</button>
      <button onClick={() => setForeground(!foreground)} type="button">Cover or uncover</button>
      {away ? null : <LabInstrument foreground={foreground} onShow={onShow} technical={technical} technicalKey={null} />}
    </WorkspaceManagerProvider>
  );
}

const button = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
const press = (name: string) => fireEvent.click(button(name));
const said = () => screen.getByRole("status").textContent;
const now = () => document.querySelector(".scenario-now")?.textContent;
const listOpen = () => !document.querySelector('[aria-label="Scenarios"]')!.hasAttribute("inert");
const controls = () => within(screen.getByRole("group", { name: "Controls" })).getAllByRole("button").map((key) => key.textContent);
const ended = () => waitFor(() => expect(button("Play again")).toBeTruthy());
const until = (sentence: string) => waitFor(() => expect(said()).toBe(sentence), { interval: 5 });
const rest = (ms = 60) => act(() => new Promise<void>((done) => { setTimeout(done, ms); }));

/** Each frame is 64 ms of the paper's time and about 3 ms of the test's. */
let sentences: string[];
let watcher: MutationObserver;
beforeEach(() => {
  let now = 0;
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => setTimeout(() => frame(now += 64), 2));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  sentences = [];
  watcher = new MutationObserver(() => {
    const line = document.querySelector('[role="status"]')?.textContent;
    if (line && line !== sentences.at(-1)) sentences.push(line);
  });
  watcher.observe(document.body, { characterData: true, childList: true, subtree: true });
});
afterEach(() => { watcher.disconnect(); cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("Break it", () => {
  it("waits for the visitor: a list of six, a silent machine, and nothing runs on arrival", async () => {
    render(<Harness />);
    await rest(200);
    expect([listOpen(), said(), now()]).toEqual([true, "", "6 scenarios Choose one"]);
    const rows = within(screen.getByRole("list", { name: "Scenarios" })).getAllByRole("button");
    expect(rows).toHaveLength(6);
    labScenarios.forEach(({ line, name }, index) => {
      expect(rows[index].textContent).toContain(name);
      expect(rows[index].textContent).toContain(line);
    });
    expect(controls()).toEqual(["Play all six"]);
    expect(screen.queryByRole("img", { name: /signed payment/ })).toBeNull();
  });

  it.each([
    ["Normal payment", ["Accepted. Nothing was wrong."]],
    ["Copied payment", ["Accepted. Now the same one again.", "Already used. A copy is worthless."]],
    ["Changed total", ["Someone sticks a new total on it.", "The signature is broken. Someone changed it."]],
    ["Late payment", ["It lies around for six minutes.", "Too late. It was good for five minutes."]],
    ["Too many at once", ["Six payments at once.", "One.", "Two.", "Three.", "That is too many. Three a minute, no more."]],
    ["Hacked phone", ["This phone is hacked.", "It covers that up.", "The test server believes the phone.", "Now the strict server.", "Refused. It asks Google, not the phone."]],
  ])("%s says its sentences once each, in order, and stays", async (name, expected) => {
    render(<Harness />);
    press(name);
    await until(expected.at(-1)!);
    await ended();
    expect(sentences.filter((line) => !line.endsWith("?"))).toEqual(expected);
    expect([listOpen(), controls()]).toEqual([false, ["Play again", "Next scenario", "All scenarios"]]);
    expect(now()).toContain(name);
  });

  it("starts the next one at once in the middle of a run, which never speaks again", async () => {
    render(<Harness />);
    press("Late payment");
    await until("It lies around for six minutes.");
    press("All scenarios");
    expect([listOpen(), said()]).toEqual([true, ""]);
    press("Changed total");
    await ended();
    await rest();
    expect(said()).toBe("The signature is broken. Someone changed it.");
    expect(sentences).not.toContain("Too late. It was good for five minutes.");
  });

  it("shows a run's end, not its middle, to a visitor who left during it", async () => {
    render(<Harness />);
    press("Hacked phone");
    await until("This phone is hacked.");
    press("Leave or return");
    expect(document.querySelector(".lab")).toBeNull();
    press("Leave or return");
    expect(said()).toBe("Refused. It asks Google, not the phone.");
    expect(controls()[0]).toBe("Play again");
  });

  it("holds a run while the case is off screen, and goes on from there", async () => {
    render(<Harness />);
    press("Hacked phone");
    await until("This phone is hacked.");
    press("Cover or uncover");
    await rest(200);
    expect(said()).toBe("This phone is hacked.");
    press("Cover or uncover");
    await until("Refused. It asks Google, not the phone.");
  });

  it("says so when the page has no WebCrypto, and offers nothing that can't run", async () => {
    vi.stubGlobal("crypto", { getRandomValues: webcrypto.getRandomValues });
    render(<Harness />);
    await until("This demo needs a secure connection (https).");
    expect(screen.queryByRole("list", { name: "Scenarios" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Controls" })).toBeNull();
    expect(now()).toBeUndefined();
  });

  const states = () => [...document.querySelectorAll(".lab-rows-numbered .lab-row-state")].map((state) => state.textContent);
  const waiting = Array(6).fill("Waiting");
  /** Text that can be seen: without what only holds a box open. */
  const shown = (element: Element) => {
    const copy = element.cloneNode(true) as Element;
    copy.querySelectorAll(".lab-size").forEach((size) => size.remove());
    return copy.textContent ?? "";
  };
  const lists = () => shown(document.querySelector(".lab-everything")!);
  const openLists = () => { press("All checks, request and tests"); };

  it("lists every check with the repo's name for it, and gives the answer only once the run has ended", async () => {
    render(<Harness technical />);
    openLists();
    expect(states()).toEqual(waiting);
    press("Copied payment");
    await until("Accepted. Now the same one again.");
    expect(states()).toEqual(waiting);
    expect(lists()).not.toContain("rejected:");
    await ended();
    expect(states()).toEqual(["Passed", "Passed", "Passed", "Payments only", "Stopped here", "Payments only"]);
    expect([...document.querySelectorAll(".lab-rows-numbered code")].map((name) => name.textContent))
      .toEqual(["OUTSIDE_TIME_WINDOW", "UNKNOWN_KEY", "SIGNATURE_MISMATCH", "replayed = true", "CHALLENGE_REUSED", "TOO_MANY_PAYMENTS"]);
    expect(screen.getAllByRole("link").every((link) => link.getAttribute("href")!.startsWith(TRUSTGATE_REPO))).toBe(true);
    expect(lists()).toContain("accepted → rejected: CHALLENGE_REUSED");
    expect(screen.getByRole("region", { name: "How TrustGate decided" })).toBeTruthy();
  });

  it("fills the checks in while the machine reads, stops where it stopped, and empties them for the next run", async () => {
    render(<Harness technical />);
    openLists();
    const seen: string[] = [];
    const rows = new MutationObserver(() => { const now = states().join(); if (now !== seen.at(-1)) seen.push(now); });
    rows.observe(document.querySelector(".lab-rows-numbered")!, { characterData: true, childList: true, subtree: true });
    press("Changed total");
    await until("The signature is broken. Someone changed it.");
    await ended();
    rows.disconnect();
    expect(seen).toEqual([
      "Passed,Waiting,Waiting,Waiting,Waiting,Waiting",
      "Passed,Passed,Waiting,Waiting,Waiting,Waiting",
      "Passed,Passed,Stopped here,Waiting,Waiting,Waiting",
      "Passed,Passed,Stopped here,Payments only,Not reached,Payments only",
    ]);
    press("Next scenario");
    await waitFor(() => expect(now()).toContain("Late payment"));
    expect(states()).toEqual(waiting);
  });

  it("sets the strict server's decision next to the test server's", async () => {
    render(<Harness technical />);
    openLists();
    expect(lists()).not.toContain("strict server:");
    press("Hacked phone");
    await until("Refused. It asks Google, not the phone.");
    await ended();
    expect(lists()).toMatch(/test server: authorize=ALLOW \(.*Play Integrity in test mode\) → processed → strict server: authorize=BLOCK \(.*Play Integrity check invalid\)/);
  });
});

describe("Play all six", () => {
  const closings = [
    "Accepted. Nothing was wrong.",
    "Already used. A copy is worthless.",
    "The signature is broken. Someone changed it.",
    "Too late. It was good for five minutes.",
    "That is too many. Three a minute, no more.",
    "Refused. It asks Google, not the phone.",
  ];

  it("plays them in order, then stays still in the visitor's hands", async () => {
    render(<Harness />);
    const real = window.setTimeout;
    // Three seconds between two of them; waitFor's own timeouts are longer.
    vi.spyOn(window, "setTimeout").mockImplementation(((run: () => void, ms = 0) => real(run, ms === 3000 ? 60 : ms)) as typeof window.setTimeout);
    press("Play all six");
    // Asked after every one of 800 frames; a search by role there takes most of the test's time.
    await waitFor(() => expect(document.querySelector(".scenario-controls button")?.textContent).toBe("Play again"), { timeout: 25_000 });
    expect(sentences.filter((line) => closings.includes(line))).toEqual(closings);
    await rest(200);
    expect([said(), now()]).toEqual([closings[5], "Scenario 6 of 6 Hacked phone"]);
  });

  it("pauses in the middle of a run and resumes, and Next scenario goes on playing", async () => {
    render(<Harness />);
    press("Play all six");
    await waitFor(() => expect(listOpen()).toBe(false));
    press("Pause");
    await rest(250);
    expect([said(), controls()[0]]).toEqual(["", "Resume"]);
    press("Resume");
    await until(closings[0]);
    press("Pause");
    press("Next scenario");
    await until("Accepted. Now the same one again.");
    await until(closings[1]);
    expect(controls()[0]).toBe("Pause");
  });

  it("cuts a run short for the next one, and goes back to the first after the last", async () => {
    render(<Harness />);
    press("Too many at once");
    await until("Six payments at once.");
    press("Next scenario");
    await until("This phone is hacked.");
    press("Next scenario");
    await waitFor(() => expect(now()).toBe("Scenario 1 of 6 Normal payment"));
    await until(closings[0]);
  });

  it("starts the paper only once the page is still, after a choice made with a key", async () => {
    let still = () => {};
    const onShow = vi.fn((onRest: () => void) => { still = onRest; });
    render(<Harness onShow={onShow} />);
    button("Changed total").focus();
    press("Changed total");
    await waitFor(() => expect(onShow).toHaveBeenCalledTimes(1));
    await rest(250);
    expect([said(), controls()[0]]).toEqual(["", "Pause"]);
    act(() => still());
    await until("Someone sticks a new total on it.");
  });

  it("holds still while the case is off screen", async () => {
    render(<Harness />);
    press("Play all six");
    press("Cover or uncover");
    await rest(300);
    expect([said(), now()]).toEqual(["", "Scenario 1 of 6 Normal payment"]);
  });
});
