import { act, cleanup, configure, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import type { ComponentProps } from "react";
import { LabInstrument } from "./lab-instrument";
import type { LabPaper } from "./lab-paper";
import { WorkspaceManagerProvider } from "./workspace-manager";
import * as lab from "../lib/lab";
import { RESTING } from "../lib/lab-run";

vi.setConfig({ testTimeout: 20_000 });
configure({ asyncUtilTimeout: 12_000 });

type Paper = ComponentProps<typeof LabPaper>;
const paper = vi.hoisted(() => ({ props: null as unknown }));
vi.mock("../lib/lab", async (original) => ({ ...(await original<typeof import("../lib/lab")>()) }));
vi.mock("./lab-paper", () => ({ LabPaper: (props: unknown) => { paper.props = props; return null; } }));
const now = () => paper.props as Paper;

beforeEach(() => { vi.stubGlobal("crypto", webcrypto); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** Slides the paper in and lets the run play to its end. */
async function send() {
  const before = now().run?.id;
  act(() => now().onSend!());
  await waitFor(() => expect(now().playing && now().run!.id !== before).toBe(true));
  act(() => now().onDone?.(now().run!.id));
  return now().run!;
}

describe("the paper in the visitor's hand", () => {
  it("is the same payment until it is slid away, then a new one", async () => {
    render(<WorkspaceManagerProvider><LabInstrument foreground technical={false} technicalKey={null} /></WorkspaceManagerProvider>);
    expect([now().total, now().run, now().say]).toEqual([null, null, RESTING]);
    await waitFor(() => expect(now().total).toBe(1250));

    expect((await send()).again).toBeUndefined();
    expect([now().used, now().say]).toEqual([true, "Accepted. Nothing was wrong."]);
    expect((await send()).again).toBe(true);
    expect(now().say).toBe("Same payment, charged once.");

    act(() => now().onClear!());
    expect([now().run, now().used, now().say]).toEqual([null, false, RESTING]);
    expect((await send()).again).toBeUndefined();
    expect(now().say).toBe("Accepted. Nothing was wrong.");
  });

  it("can't be slid while Watch plays, and comes fresh when Watch starts", async () => {
    render(<WorkspaceManagerProvider><LabInstrument foreground technical={false} technicalKey={null} /></WorkspaceManagerProvider>);
    await waitFor(() => expect(now().total).toBe(1250));
    const { id } = await send();
    act(() => screen.getByRole("button", { name: "Watch" }).click());
    await waitFor(() => expect(now().run!.id).not.toBe(id));
    expect([now().run!.move, now().run!.again, now().onSend, now().onClear]).toEqual(["own", undefined, undefined, undefined]);
  });

  it("doesn't end the next step of Watch when the run before it finishes late", async () => {
    render(<WorkspaceManagerProvider><LabInstrument foreground technical={false} technicalKey={null} /></WorkspaceManagerProvider>);
    await waitFor(() => expect(now().total).toBe(1250));
    act(() => screen.getByRole("button", { name: "Watch" }).click());
    await waitFor(() => expect(now().playing).toBe(true));
    act(() => screen.getByRole("button", { name: "Pause" }).click());
    act(() => screen.getByRole("button", { name: "Next step" }).click());
    act(() => now().onDone?.(now().run!.id));
    await waitFor(() => expect(now().run!.move).toBe("replay"));
    expect([now().playing, now().paused]).toEqual([true, false]);
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  });

  it("doesn't let the run before it speak or end once the next step is answered", async () => {
    render(<WorkspaceManagerProvider><LabInstrument foreground technical={false} technicalKey={null} /></WorkspaceManagerProvider>);
    await waitFor(() => expect(now().total).toBe(1250));
    act(() => screen.getByRole("button", { name: "Watch" }).click());
    await waitFor(() => expect(now().playing).toBe(true));
    const before = now().run!.id;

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
    act(() => screen.getByRole("button", { name: "Next step" }).click());
    await waitFor(() => expect(now().run!.move).toBe("replay"));
    expect([now().playing, now().say]).toEqual([true, ""]);
  });
});
