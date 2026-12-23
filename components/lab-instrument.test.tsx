import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { useState } from "react";
import { LabInstrument } from "./lab-instrument";
import { WorkspaceManagerProvider } from "./workspace-manager";
import { TRUSTGATE_REPO } from "../lib/device-proof";

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 12_000 });

function Harness({ technical = false }: { technical?: boolean }) {
  const [away, setAway] = useState(false);
  const [foreground, setForeground] = useState(true);
  return (
    <WorkspaceManagerProvider>
      <button onClick={() => setAway(!away)} type="button">Leave or return</button>
      <button onClick={() => setForeground(!foreground)} type="button">Cover or uncover</button>
      {away ? null : <LabInstrument foreground={foreground} technical={technical} technicalKey={null} />}
    </WorkspaceManagerProvider>
  );
}

const RESTING = "Slide the payment in, or try to cheat.";
const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => fireEvent.click(button(name));
const said = () => screen.getByRole("status").textContent;
const running = () => document.querySelector('.lab-key[aria-pressed="true"]')?.textContent ?? null;
const idle = () => waitFor(() => expect(button("Send it").getAttribute("aria-disabled")).toBeNull());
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
  it("waits for the visitor: one sentence, six keys, and nothing runs on arrival", async () => {
    render(<Harness />);
    await idle();
    await rest();
    expect(said()).toBe(RESTING);
    expect(within(screen.getByRole("group", { name: "Send it or attack it" })).getAllByRole("button").map((key) => key.textContent))
      .toEqual(["Send it", "Copy it", "Change the total", "Send it late", "Send six", "Fake a safe phone"]);
    expect(running()).toBeNull();
  });

  it.each([
    ["Send it", ["Accepted. Nothing was wrong."]],
    ["Copy it", ["Accepted. Now the same one again.", "Already used. A copy is worthless."]],
    ["Change the total", ["Someone sticks a new total on it.", "The signature is broken. Someone changed it."]],
    ["Send it late", ["It lies around for six minutes.", "Too late. It was good for five minutes."]],
    ["Send six", ["Six payments at once.", "One.", "Two.", "Three.", "That is too many. Three a minute, no more."]],
    ["Fake a safe phone", ["This phone is hacked.", "It covers that up.", "The test server believes the phone.", "Now the strict server.", "Refused. It asks Google, not the phone."]],
  ])("%s says its sentences once each, in order", async (key, expected) => {
    render(<Harness />);
    await idle();
    sentences.length = 0;
    button(key).focus();
    press(key);
    await until(expected.at(-1)!);
    await idle();
    expect(sentences.filter((line) => line !== RESTING && !line.endsWith("?"))).toEqual(expected);
    expect(document.activeElement).toBe(button(key));
  });

  it("runs one move at a time: every key is unavailable until it ends", async () => {
    render(<Harness />);
    await idle();
    press("Send it late");
    press("Change the total");
    await waitFor(() => expect(running()).toBe("Send it late"));
    expect(screen.getAllByRole("button").filter((key) => key.classList.contains("lab-key")).every((key) => key.getAttribute("aria-disabled") === "true")).toBe(true);
    press("Change the total");
    await until("Too late. It was good for five minutes.");
    await idle();
    await rest();
    expect(said()).toBe("Too late. It was good for five minutes.");
  });

  it("charges the payment once however often it is sent, and signs a new one after an attack", async () => {
    render(<Harness />);
    for (const [key, closing] of [
      ["Send it", "Accepted. Nothing was wrong."],
      ["Send it", "Same payment, charged once."],
      ["Send it", "Same payment, charged once."],
      ["Copy it", "Already used. A copy is worthless."],
      ["Send it", "Accepted. Nothing was wrong."],
    ]) {
      await idle();
      press(key);
      await waitFor(() => expect(running()).toBe(key));
      await until(closing);
    }
  });

  it("shows a run's end, not its middle, to a visitor who left during it", async () => {
    render(<Harness />);
    await idle();
    press("Fake a safe phone");
    await until("This phone is hacked.");
    press("Leave or return");
    expect(document.querySelector(".lab")).toBeNull();
    press("Leave or return");
    expect(said()).toBe("Refused. It asks Google, not the phone.");
    expect(running()).toBeNull();
    await idle();
  });

  it("holds a run while the case is off screen, and goes on from there", async () => {
    render(<Harness />);
    await idle();
    press("Fake a safe phone");
    await until("This phone is hacked.");
    press("Cover or uncover");
    await rest(200);
    expect(said()).toBe("This phone is hacked.");
    press("Cover or uncover");
    await until("Refused. It asks Google, not the phone.");
  });

  it("says so when the page has no WebCrypto, and runs nothing", async () => {
    vi.stubGlobal("crypto", { getRandomValues: webcrypto.getRandomValues });
    render(<Harness />);
    await until("This demo needs a secure connection (https).");
    press("Copy it");
    press("Watch");
    await rest();
    expect(said()).toBe("This demo needs a secure connection (https).");
    expect(button("Play").getAttribute("aria-pressed")).toBe("true");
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
  const openLists = async () => { await idle(); press("All checks, request and tests"); };

  it("lists every check with the repo's name for it, and gives the answer only once the run has ended", async () => {
    render(<Harness technical />);
    await openLists();
    expect(states()).toEqual(waiting);
    press("Copy it");
    await until("Accepted. Now the same one again.");
    expect(states()).toEqual(waiting);
    expect(lists()).not.toContain("rejected:");
    await idle();
    expect(states()).toEqual(["Passed", "Passed", "Passed", "Payments only", "Stopped here", "Payments only"]);
    expect([...document.querySelectorAll(".lab-rows-numbered code")].map((name) => name.textContent))
      .toEqual(["OUTSIDE_TIME_WINDOW", "UNKNOWN_KEY", "SIGNATURE_MISMATCH", "replayed = true", "CHALLENGE_REUSED", "TOO_MANY_PAYMENTS"]);
    expect(screen.getAllByRole("link").every((link) => link.getAttribute("href")!.startsWith(TRUSTGATE_REPO))).toBe(true);
    expect(lists()).toContain("accepted → rejected: CHALLENGE_REUSED");
    expect(screen.getByRole("region", { name: "How TrustGate decided" })).toBeTruthy();
  });

  it("fills the checks in while the machine reads, stops where it stopped, and empties them for the next run", async () => {
    render(<Harness technical />);
    await openLists();
    const seen: string[] = [];
    const rows = new MutationObserver(() => { const now = states().join(); if (now !== seen.at(-1)) seen.push(now); });
    rows.observe(document.querySelector(".lab-rows-numbered")!, { characterData: true, childList: true, subtree: true });
    press("Change the total");
    await until("The signature is broken. Someone changed it.");
    await idle();
    rows.disconnect();
    expect(seen).toEqual([
      "Passed,Waiting,Waiting,Waiting,Waiting,Waiting",
      "Passed,Passed,Waiting,Waiting,Waiting,Waiting",
      "Passed,Passed,Stopped here,Waiting,Waiting,Waiting",
      "Passed,Passed,Stopped here,Payments only,Not reached,Payments only",
    ]);
    press("Send it late");
    await waitFor(() => expect(running()).toBe("Send it late"));
    expect(states()).toEqual(waiting);
  });

  it("sets the strict server's decision next to the test server's", async () => {
    render(<Harness technical />);
    await openLists();
    expect(lists()).not.toContain("strict server:");
    press("Fake a safe phone");
    await until("Refused. It asks Google, not the phone.");
    await idle();
    expect(lists()).toMatch(/test server: authorize=ALLOW \(.*Play Integrity in test mode\) → processed → strict server: authorize=BLOCK \(.*Play Integrity check invalid\)/);
  });
});

describe("Break it, watched", () => {
  const closings = [
    "Accepted. Nothing was wrong.",
    "Already used. A copy is worthless.",
    "The signature is broken. Someone changed it.",
    "Too late. It was good for five minutes.",
    "That is too many. Three a minute, no more.",
    "Refused. It asks Google, not the phone.",
  ];

  it("plays the six moves in order, then stays still in the visitor's hands", async () => {
    render(<Harness />);
    await idle();
    const real = window.setTimeout;
    // The pauses for reading are a few seconds each; waitFor's own timeouts are longer.
    vi.spyOn(window, "setTimeout").mockImplementation(((run: () => void, ms = 0) => real(run, ms > 1000 && ms < 5000 ? 60 : ms)) as typeof window.setTimeout);
    sentences.length = 0;
    press("Watch");
    await waitFor(() => expect(button("Play").getAttribute("aria-pressed")).toBe("true"), { timeout: 25_000 });
    expect(sentences.filter((line) => closings.includes(line))).toEqual(closings);
    await rest(200);
    expect(said()).toBe(closings[5]);
    await idle();
  });

  it("starts with a fresh payment, even after the visitor's own was sent", async () => {
    render(<Harness />);
    await idle();
    press("Send it");
    await until(closings[0]);
    await idle();
    sentences.length = 0;
    press("Watch");
    await until("");
    await until(closings[0]);
  });

  it("pauses in the middle of a move, resumes, and steps on without rolling", async () => {
    render(<Harness />);
    await idle();
    press("Watch");
    await until("");
    press("Pause");
    await rest(250);
    expect(said()).toBe("");
    press("Resume");
    await until(closings[0]);
    press("Pause");
    press("Next step");
    await until("Accepted. Now the same one again.");
    expect(button("Pause")).toBeTruthy();
    await waitFor(() => expect(button("Resume")).toBeTruthy());
    expect(said()).toBe(closings[1]);
  });

  it("cuts a move short for the next one, and ends after the last", async () => {
    render(<Harness />);
    await idle();
    press("Watch");
    await until("");
    for (const opening of ["Accepted. Now the same one again.", "Someone sticks a new total on it.", "It lies around for six minutes."]) {
      press("Next step");
      await until(opening);
    }
    press("Next step");
    await until("");
    press("Next step");
    await until("This phone is hacked.");
    button("Next step").focus();
    press("Next step");
    expect(said()).toBe(closings[5]);
    expect(document.activeElement).toBe(button("Play"));
    await idle();
  });

  it("hands over at once, with the move on screen finished", async () => {
    render(<Harness />);
    await idle();
    press("Watch");
    await until("");
    press("Next step");
    await until("Accepted. Now the same one again.");
    button("Take over").focus();
    press("Take over");
    expect(said()).toBe(closings[1]);
    expect(document.activeElement).toBe(button("Play"));
    await idle();
    press("Send it");
    await until(closings[0]);
  });

  it("holds still while the case is off screen", async () => {
    render(<Harness />);
    await idle();
    press("Watch");
    press("Cover or uncover");
    await rest(200);
    expect([RESTING, ""]).toContain(said());
  });
});
