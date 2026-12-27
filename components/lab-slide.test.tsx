import { act, cleanup, configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import type { ComponentProps } from "react";
import { LabInstrument } from "./lab-instrument";
import type { LabPaper } from "./lab-paper";
import { WorkspaceManagerProvider } from "./workspace-manager";
import * as lab from "../lib/lab";

vi.setConfig({ testTimeout: 20_000 });
configure({ asyncUtilTimeout: 12_000 });

type Paper = ComponentProps<typeof LabPaper>;
const paper = vi.hoisted(() => ({ props: null as unknown }));
vi.mock("../lib/lab", async (original) => ({ ...(await original<typeof import("../lib/lab")>()) }));
vi.mock("./lab-paper", () => ({ labDrawings: {}, LabPaper: (props: unknown) => { paper.props = props; return null; } }));
const now = () => paper.props as Paper;

beforeEach(() => { vi.stubGlobal("crypto", webcrypto); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const open = () => render(<WorkspaceManagerProvider><LabInstrument foreground technical={false} technicalKey={null} /></WorkspaceManagerProvider>);
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}`) }));
const rest = (ms = 80) => act(() => new Promise<void>((done) => { setTimeout(done, ms); }));
/** Waits for the run after `before`. */
const next = async (before?: string) => { await waitFor(() => expect(now().playing && now().run!.id !== before).toBe(true)); return now().run!; };
const end = () => act(() => now().onDone?.(now().run!.id));

describe("the accepted payment", () => {
  it("can go in again and is charged once, until a new one is played", async () => {
    open();
    expect([now().run, now().say, now().onSend, now().covered]).toEqual([null, "", undefined, true]);
    press("Normal payment");
    let run = await next();
    expect([run.move, run.again, now().covered]).toEqual(["own", undefined, false]);
    end();
    for (let time = 0; time < 2; time += 1) {
      expect(now().used).toBe(true);
      act(() => now().onSend!());
      run = await next(run.id);
      expect(run.again).toBe(true);
      end();
      expect(now().say).toBe("Same payment, charged once.");
    }
    press("Play again");
    expect((await next(run.id)).again).toBeUndefined();
    end();
    expect(now().say).toBe("Accepted. Nothing was wrong.");
  });

  it("can't go in again under Play all six, after an attack, or behind the list", async () => {
    open();
    press("Play all six");
    let run = await next();
    end();
    expect([run.move, now().onSend]).toEqual(["own", undefined]);
    press("Next scenario");
    run = await next(run.id);
    end();
    expect([run.move, now().onSend]).toEqual(["replay", undefined]);
    press("All scenarios");
    press("Normal payment");
    await next(run.id);
    end();
    expect(now().onSend).toBeDefined();
    press("All scenarios");
    expect([now().run, now().onSend, now().say]).toEqual([null, undefined, ""]);
  });
});

describe("a run that is still being signed", () => {
  /** Holds the phone's key back until `ready`. */
  const slowKey = () => {
    let ready = () => {};
    const make = lab.LabBench.open;
    vi.spyOn(lab.LabBench, "open").mockImplementation(async (...asked) => {
      await new Promise<void>((done) => { ready = done; });
      return make(...asked);
    });
    return () => act(async () => ready());
  };

  it("waits for the phone's key, and the last scenario chosen is the one that starts", async () => {
    const ready = slowKey();
    open();
    press("Late payment");
    press("Changed total");
    await rest();
    expect([now().run, now().covered]).toEqual([null, true]);
    await ready();
    const run = await next();
    expect(run.move).toBe("changed");
    await rest();
    expect(now().run!.id).toBe(run.id);
  });

  it("keeps Play all six when it was pressed before the key was ready", async () => {
    const ready = slowKey();
    open();
    press("Play all six");
    await ready();
    await next();
    end();
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  });

  it("never starts behind the list", async () => {
    open();
    press("Normal payment");
    await next();
    press("Next scenario");
    press("All scenarios");
    await rest(200);
    expect([now().run, now().playing, now().say, now().covered]).toEqual([null, false, "", true]);
    press("Hacked phone");
    expect((await next()).move).toBe("lie");
  });

  it("isn't ended by the run before it, which finishes late", async () => {
    open();
    press("Play all six");
    await next();
    press("Pause");
    press("Next scenario");
    act(() => now().onDone?.(now().run!.id));
    await waitFor(() => expect(now().run!.move).toBe("replay"));
    expect([now().playing, now().paused]).toEqual([true, false]);
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  });

  it("isn't spoken for or ended by the run before it once it is answered", async () => {
    open();
    press("Play all six");
    const { id: before } = await next();

    // The old paper keeps going in every gap between the server's answer and the new paper being drawn.
    const answered = lab.runMove;
    vi.spyOn(lab, "runMove").mockImplementation(async (...asked) => {
      const answer = await answered(...asked);
      void (async () => {
        for (let gap = 0; gap < 20; gap += 1) {
          await null;
          if (now().run!.id !== before) return;
          now().onSay?.("From the run before.");
          now().onDone?.(before);
        }
      })();
      return answer;
    });
    press("Next scenario");
    await waitFor(() => expect(now().run!.move).toBe("replay"));
    expect([now().playing, now().say]).toEqual([true, ""]);
  });
});
