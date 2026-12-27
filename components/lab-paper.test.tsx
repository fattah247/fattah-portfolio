import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { labDrawings, LabPaper, planScene, sceneAt } from "./lab-paper";
import { labScenarios, type PaperRun, type PaperTrip } from "../lib/lab-run";

const trip = (part: Partial<PaperTrip> = {}): PaperTrip => ({ accepted: true, arrived: 1250, code: "a1b2c3", asks: ["Still fresh?", "Unchanged?", "First use?"], signed: 1250, ...part });
const runOf = (move: PaperRun["move"], part: Partial<PaperRun> = {}): PaperRun => ({ id: move, move, endpoint: "pay", reads: 6, trips: [trip()], waiting: 0, opening: [], closing: "Done.", ...part });

const own = runOf("own", { closing: "Accepted. Nothing was wrong." });
const copy = runOf("replay", { trips: [trip({ say: "Accepted. Now the same one again." }), trip({ accepted: false })], closing: "Already used. A copy is worthless." });
const changed = runOf("changed", { reads: 3, opening: ["Someone sticks a new total on it."], trips: [trip({ accepted: false, arrived: 12500, asks: ["Still fresh?", "Unchanged?"] })] });
const late = runOf("late", { reads: 1, opening: ["It lies around for six minutes."], trips: [trip({ accepted: false, asks: ["Still fresh?"] })] });
const six = runOf("rapid", { opening: ["Six payments at once."], waiting: 2, trips: [...["One.", "Two.", "Three."].map((say) => trip({ asks: [], say })), trip({ accepted: false, asks: [] })] });
const lie = runOf("lie", {
  opening: ["This phone is hacked.", "It covers that up."],
  trips: [trip({ say: "The test server believes the phone." }), trip({ accepted: false, asks: ["What does Google say?"], before: "Now the strict server." })],
});

const planOf = (run: PaperRun | null) => planScene({ run, total: 1250 });
const ended = (run: PaperRun) => { const plan = planOf(run); return sceneAt(plan, plan.end); };
const lines = (run: PaperRun) => planOf(run).sayings.map(({ value }) => value);

describe("the scene of a run", () => {
  it("stamps each paper with what the server answered", () => {
    expect(ended(own).map((sheet) => sheet.stamp)).toEqual(["accepted"]);
    expect(ended(copy).map((sheet) => sheet.stamp)).toEqual(["accepted", "refused"]);
    expect(ended(late).map((sheet) => [sheet.old, sheet.stamp])).toEqual([[true, "refused"]]);
  });

  it("sticks the total that arrived over the one that was signed, before the paper goes in", () => {
    const plan = planOf(changed);
    const goesIn = plan.sheets[0].legs.find((leg) => leg.to.in === 1)!.t;
    const [before] = sceneAt(plan, goesIn);
    expect(before.total).toBe(1250);
    expect(before.patch).toEqual({ landed: 1, total: 12500 });
    expect(ended(own)[0].patch).toBeNull();
  });

  it("ends Send six with three taken, one refused and the last two never stamped", () => {
    const scene = ended(six);
    expect(scene.map((sheet) => sheet.stamp)).toEqual(["accepted", "accepted", "accepted", "refused", null, null]);
    expect(scene.map((sheet) => sheet.pose.aside)).toEqual([1, 1, 1, 0, 0, 0]);
    expect(Math.max(...scene.map((sheet) => sheet.z))).toBe(scene[3].z);
  });

  it("covers a hacked phone with a sticker, which falls off only at the strict server", () => {
    const plan = planOf(lie);
    const said = plan.sayings.map(({ t }) => t);
    expect(sceneAt(plan, 1000)[0]).toMatchObject({ hacked: true, sticker: null });
    expect(sceneAt(plan, said[2])[0].sticker).toEqual({ fallen: 0, landed: 1 });
    // The second paper comes up already covered.
    expect(sceneAt(plan, said[3])[1]).toMatchObject({ hacked: true, sticker: { fallen: 0, landed: 1 } });
    expect(ended(lie)).toMatchObject([
      { stamp: "accepted", sticker: { fallen: 0 }, pose: { aside: 1 } },
      { hacked: true, stamp: "refused", sticker: { fallen: 1 }, pose: { beside: 1 } },
    ]);
  });

  it("shows the result on the paper before it is said, and says every line once", () => {
    for (const run of [own, copy, changed, late, six, lie]) {
      const plan = planOf(run);
      expect(plan.sayings.at(-1)!.t - plan.stamps.at(-1)!.t, run.move).toBeGreaterThanOrEqual(900);
      expect(plan.end, run.move).toBeGreaterThan(plan.sayings.at(-1)!.t);
      const expected = [...run.opening, ...run.trips.flatMap(({ before, say }) => [before ?? [], say ?? []].flat()), run.closing];
      expect(lines(run)).toEqual(expected);
      // A question never stays up over a sentence.
      expect(plan.asks.at(-1)!.value).toBeNull();
    }
  });

  it("slides the same paper in again, with the stamp it already has", () => {
    const carry = ended(own)[0];
    const plan = planScene({ carry, run: runOf("own", { again: true, id: "again" }), total: 1250 });
    expect(plan.sheets).toHaveLength(1);
    expect(sceneAt(plan, 0)[0]).toMatchObject({ pose: carry.pose, stamp: "accepted" });
  });

  it("clears the old papers while a fresh one comes up", () => {
    const plan = planScene({ leaving: ended(copy), run: changed, total: 1250 });
    expect(sceneAt(plan, 0)).toHaveLength(3);
    expect(sceneAt(plan, 0)[2]).toMatchObject({ pose: { below: 1 }, stamp: null });
    expect(sceneAt(plan, plan.end)).toHaveLength(1);
  });

  it("moves nothing under reduced motion: a paper is either in one place or in the next", () => {
    for (const run of [copy, late, six, lie]) {
      const plan = planOf(run);
      for (let t = 0; t <= plan.end; t += 40) for (const sheet of sceneAt(plan, t, true)) for (const share of [sheet.pose.in, sheet.pose.below, sheet.pose.aside, sheet.pose.beside, sheet.pose.late]) expect([0, 1]).toContain(share);
    }
  });
});

describe("the paper and the machine", () => {
  let now = 0;
  beforeEach(() => {
    now = 0;
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => setTimeout(() => frame(now += 40), 1));
    vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
  const pass = (frames: number) => act(() => { vi.advanceTimersByTime(frames); });
  const papers = () => Array.from(document.querySelectorAll(".paper"));
  const base = { longest: "The longest sentence.", playing: false, say: "Accepted. Nothing was wrong.", total: 1250 };
  const slide = (dx: number, dy: number, pointerType = "mouse") => {
    const paper = document.querySelector(".paper[data-movable]")!;
    fireEvent.pointerDown(paper, { clientX: 100, clientY: 100, pointerId: 1, pointerType });
    fireEvent.pointerMove(paper, { clientX: 100 + dx, clientY: 100 + dy, pointerId: 1, pointerType });
    fireEvent.pointerUp(paper, { clientX: 100 + dx, clientY: 100 + dy, pointerId: 1, pointerType });
  };

  it("waits with one unstamped paper, and with none until a payment is signed", () => {
    const { rerender } = render(<LabPaper {...base} run={null} total={null} />);
    expect(papers()).toHaveLength(0);
    rerender(<LabPaper {...base} run={null} />);
    expect(papers()).toHaveLength(1);
    expect(papers()[0].textContent).toBe("PhonesafeTotal1,250");
    expect(screen.getByRole("status").textContent).toBe(base.say);
  });

  it("plays a run once: its sentences, its stamps, then its end", () => {
    const [onDone, onSay, onStamp] = [vi.fn(), vi.fn(), vi.fn()];
    render(<LabPaper {...base} onDone={onDone} onSay={onSay} onStamp={onStamp} playing run={copy} />);
    pass(400);
    expect(onSay.mock.calls.flat()).toEqual(["Accepted. Now the same one again.", "Already used. A copy is worthless."]);
    expect(onStamp.mock.calls.flat()).toEqual([true, false]);
    expect(onDone.mock.calls).toEqual([["replay"]]);
  });

  it("shows the machine's questions to the eye only, over a sentence that stays in place", () => {
    render(<LabPaper {...base} playing run={own} say="" />);
    pass(32);
    const [status, ask] = Array.from(document.querySelectorAll(".paper-screen > p"));
    expect(ask.textContent).toBe("Still fresh?");
    expect(ask.getAttribute("aria-hidden")).toBe("true");
    expect(status.getAttribute("role")).toBe("status");
  });

  it("holds still while paused and goes on from the same moment", () => {
    const onDone = vi.fn();
    const { rerender } = render(<LabPaper {...base} onDone={onDone} playing run={own} />);
    pass(20);
    rerender(<LabPaper {...base} onDone={onDone} paused playing run={own} />);
    const held = papers()[0].getAttribute("style");
    pass(300);
    expect(papers()[0].getAttribute("style")).toBe(held);
    expect(onDone).not.toHaveBeenCalled();
    rerender(<LabPaper {...base} onDone={onDone} playing run={own} />);
    pass(200);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("shows a finished run as it ended, to someone coming back to it", () => {
    const onSay = vi.fn();
    render(<LabPaper {...base} onSay={onSay} run={copy} say={copy.closing} />);
    expect(papers().map((paper) => paper.getAttribute("data-stamp"))).toEqual(["accepted", "refused"]);
    pass(50);
    expect(onSay).not.toHaveBeenCalled();
  });

  it("sends the accepted paper again when it is slid towards the slot, and not for a small pull", () => {
    const onSend = vi.fn();
    render(<LabPaper {...base} onSend={onSend} run={own} used />);
    slide(0, -20);
    pass(60);
    expect(onSend).not.toHaveBeenCalled();
    slide(0, 90);
    pass(60);
    expect(onSend).not.toHaveBeenCalled();
    slide(0, -90);
    expect(onSend).toHaveBeenCalledTimes(1);
    // It is on its way: a second grip finds nothing to hold.
    expect(document.querySelector(".paper[data-movable]")).toBeNull();
  });

  it("lets only an accepted paper of your own be held, not one that waits or was refused", () => {
    const onSend = vi.fn();
    const { rerender } = render(<LabPaper {...base} onSend={onSend} run={null} />);
    expect(document.querySelector(".paper[data-movable]")).toBeNull();
    rerender(<LabPaper {...base} onSend={onSend} run={changed} used />);
    expect(document.querySelector(".paper[data-movable]")).toBeNull();
    rerender(<LabPaper {...base} onSend={onSend} run={own} used />);
    slide(0, -90);
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("goes in again only with a mouse, since a finger or a pen on it scrolls the page", () => {
    const onSend = vi.fn();
    render(<LabPaper {...base} onSend={onSend} run={own} used />);
    slide(0, -90, "touch");
    slide(0, -90, "pen");
    expect([onSend.mock.calls.length, document.querySelector("[data-held]")]).toEqual([0, null]);
    slide(0, -90);
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("lets go of a held paper when a run starts, so the next one can be held", () => {
    const onSend = vi.fn();
    const { rerender } = render(<LabPaper {...base} onSend={onSend} run={own} used />);
    fireEvent.pointerDown(document.querySelector(".paper[data-movable]")!, { clientX: 100, clientY: 100, pointerId: 7, pointerType: "mouse" });
    rerender(<LabPaper {...base} onSend={onSend} playing run={{ ...own, id: "again" }} used />);
    pass(400);
    rerender(<LabPaper {...base} onSend={onSend} run={{ ...own, id: "again" }} used />);
    slide(0, -90);
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  const stamps = () => papers().map((paper) => paper.getAttribute("data-stamp")).filter(Boolean);
  const places = () => papers().map((paper) => paper.getAttribute("style"));

  it.each([["All scenarios", null], ["Next scenario", own]])("leaves from where it is when %s cuts a run short, with only the stamps it has", (_, next) => {
    for (const [run, frames, had] of [[late, 20, []], [six, 20, []], [copy, 80, ["accepted"]]] as const) {
      const { rerender, unmount } = render(<LabPaper {...base} playing run={run} />);
      pass(frames);
      const before = places();
      expect(stamps(), run.move).toEqual(had);
      rerender(<LabPaper {...base} playing={next !== null} run={next} say="" />);
      expect(stamps(), run.move).toEqual(had);
      expect(places().slice(0, before.length), run.move).toEqual(before);
      unmount();
    }
  });

  it.each([["Next scenario", own], ["Play again", { ...copy, id: "again" }], ["All scenarios", null]])("leaves from its end when %s follows a run that was found again finished", (_, next) => {
    const { rerender } = render(<LabPaper {...base} run={copy} />);
    const before = places();
    expect(stamps()).toEqual(["accepted", "refused"]);
    rerender(<LabPaper {...base} playing={next !== null} run={next} say="" />);
    expect(stamps()).toEqual(["accepted", "refused"]);
    expect(places().slice(0, before.length)).toEqual(before);
  });

  it("leaves from its end after a run that ended on screen", () => {
    const { rerender } = render(<LabPaper {...base} playing run={copy} />);
    pass(400);
    rerender(<LabPaper {...base} run={copy} />);
    const before = places();
    rerender(<LabPaper {...base} playing run={own} say="" />);
    expect(stamps()).toEqual(["accepted", "refused"]);
    expect(places().slice(0, before.length)).toEqual(before);
  });

  it("hides its picture from a screen reader while the list covers it", () => {
    const { rerender } = render(<LabPaper {...base} covered run={null} />);
    expect(screen.queryByRole("img")).toBeNull();
    rerender(<LabPaper {...base} run={null} />);
    expect(screen.getByRole("img")).not.toBeNull();
  });

  it("has a drawing for every scenario on the list", () => {
    expect(Object.keys(labDrawings)).toEqual(labScenarios.map(({ id }) => id));
  });

  it("springs back when Technical details are switched under the hand, and can be held again", () => {
    const onSend = vi.fn();
    const shown = (detailed: boolean) => <LabPaper detailed={detailed} longest="" onSend={onSend} playing={false} run={own} say="" total={1250} used />;
    const { rerender } = render(shown(false));
    const paper = document.querySelector(".paper[data-movable]")!;
    const resting = paper.getAttribute("style");
    fireEvent.pointerDown(paper, { clientX: 100, clientY: 100, pointerId: 1, pointerType: "mouse" });
    fireEvent.pointerMove(paper, { clientX: 130, clientY: 100, pointerId: 1, pointerType: "mouse" });
    expect(paper.getAttribute("style")).not.toBe(resting);
    rerender(shown(true));
    // The hand is still down, but it holds nothing any more.
    fireEvent.pointerMove(paper, { clientX: 300, clientY: 100, pointerId: 1, pointerType: "mouse" });
    fireEvent.pointerUp(paper, { clientX: 300, clientY: 100, pointerId: 1, pointerType: "mouse" });
    expect(onSend).not.toHaveBeenCalled();
    pass(400);
    expect(paper.getAttribute("style")).toBe(resting);
    fireEvent.pointerDown(paper, { clientX: 100, clientY: 100, pointerId: 2, pointerType: "mouse" });
    expect(paper.getAttribute("data-held")).toBe("true");
  });

  it("reads the checks one by one, up to the stamp of the one that stopped it", () => {
    for (const run of [own, copy, changed, late, six, lie]) {
      const plan = planOf(run);
      const stamp = plan.stamps[run.move === "lie" ? 0 : plan.stamps.length - 1].t;
      expect(plan.reads.map(({ value }) => value), run.move).toEqual([1, 2, 3, 4, 5, 6].slice(0, run.reads));
      expect(plan.reads.at(-1)!.t, run.move).toBeCloseTo(stamp);
    }
    const onRead = vi.fn();
    render(<LabPaper {...base} onRead={onRead} playing run={lie} />);
    pass(500);
    expect(onRead.mock.calls.flat()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("can't be slid while Watch plays", () => {
    render(<LabPaper {...base} run={null} />);
    expect(document.querySelector(".paper[data-movable]")).toBeNull();
  });
});
