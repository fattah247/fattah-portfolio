import { act, cleanup, configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { useState } from "react";
import { LabInstrument } from "./lab-instrument";
import { WorkspaceManagerProvider } from "./workspace-manager";
import type { Detail } from "../lib/lab-detail";

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 12_000 });

/** Everything Technical details were told, each once. */
let told: string[] = [];
const lineOf = ({ left, phase, right, sign }: Detail) => `${phase}: ${left} ${sign} ${right}`;
vi.mock("./lab-technical", () => ({
  LabTechnical: ({ detail }: { detail: Detail }) => {
    if (told.at(-1) !== lineOf(detail)) told.push(lineOf(detail));
    return null;
  },
}));

function Harness() {
  const [away, setAway] = useState(false);
  return (
    <WorkspaceManagerProvider>
      <button onClick={() => setAway(!away)} type="button">Leave or return</button>
      {away ? null : <LabInstrument foreground technical technicalKey={null} />}
    </WorkspaceManagerProvider>
  );
}

const button = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
const press = (name: string) => fireEvent.click(button(name));
const ended = () => waitFor(() => expect(button("Play again")).toBeTruthy());
const until = (line: string) => waitFor(() => expect(told.at(-1)).toBe(line), { interval: 3 });
const rest = (ms = 80) => act(() => new Promise<void>((done) => { setTimeout(done, ms); }));

const WAITING = "waiting: 1,250 = ?";
const LATE = ["running: 5 min ? 0 min", ...[1, 2, 3, 4, 5, 6].map((minute) => `running: 5 min ? ${minute} min`), "answered: 5 min < 6 min"];
const CHANGED = ["running: 1,250 = ?", "running: 1,250 ? 12,500", "answered: 1,250 ≠ 12,500"];

beforeEach(() => {
  let now = 0;
  told = [];
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => setTimeout(() => frame(now += 64), 2));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Technical details follow the paper", () => {
  it("wait, follow the run, answer, and do the same when it is played again", async () => {
    render(<Harness />);
    expect(told).toEqual([WAITING]);
    for (const key of ["Changed total", "Play again"]) {
      press(key);
      await until(CHANGED[0]);
      await until(CHANGED.at(-1)!);
      await ended();
    }
    expect(told).toEqual([WAITING, ...CHANGED, ...CHANGED]);
  });

  it("go quiet when the list opens, also in the middle of a run", async () => {
    render(<Harness />);
    press("Changed total");
    await until(CHANGED.at(-1)!);
    press("All scenarios");
    expect(told.at(-1)).toBe(WAITING);
    press("Late payment");
    await until(LATE[3]);
    press("All scenarios");
    const over = told.length;
    expect(told.at(-1)).toBe(WAITING);
    await rest();
    expect(told).toHaveLength(over);
  });

  it("show the answer at once to someone coming back, without playing it", async () => {
    render(<Harness />);
    press("Late payment");
    await until(LATE.at(-1)!);
    await ended();
    press("Leave or return");
    told = [];
    press("Leave or return");
    await rest();
    expect(told).toEqual([LATE.at(-1)]);
  });

  it("stop with Pause and go on from the same step", async () => {
    render(<Harness />);
    press("Play all six");
    await until("answered: 1,250 = 1,250");
    for (let step = 0; step < 3; step += 1) {
      press("Next scenario");
      await rest(30);
    }
    await until(LATE[3]);
    press("Pause");
    const held = told.length;
    await rest();
    expect(told).toHaveLength(held);
    press("Resume");
    await until(LATE.at(-1)!);
    expect(told.slice(held - 1)).toEqual(LATE.slice(LATE.indexOf(told[held - 1])));
  });

  it("drop the rest of a move that Next scenario cuts short", async () => {
    render(<Harness />);
    press("Play all six");
    await until("running: 1,250 = ?");
    press("Next scenario");
    await waitFor(() => expect(told.at(-1)).toMatch(/^running: [0-9a-f]{6} = \?$/), { interval: 3 });
    const from = told.length - 1;
    await waitFor(() => expect(told.at(-1)).toMatch(/^answered: ([0-9a-f]{6}) = \1$/), { interval: 3 });
    expect(told.slice(from).map((line) => line.replace(/[0-9a-f]{6}/g, "code"))).toEqual(["running: code = ?", "running: code ? code", "answered: code = code"]);
  });
});
