import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useScenarioPlayer } from "./use-scenario-player";

type Id = "one" | "two" | "three";
const scenarios = (["one", "two", "three"] as const).map((id) => ({ id, name: id, line: id }));

/** A game that ends only when told to. */
function open() {
  const started: Id[] = [];
  const onLeave = vi.fn(() => view.rerender({ current: null, ended: false, foreground: true }));
  type Props = { current: Id | null; ended: boolean; foreground: boolean };
  const view = renderHook((props: Props) => useScenarioPlayer({ ...props, scenarios, onLeave, onStart: (id) => { started.push(id); } }), { initialProps: { current: null, ended: false, foreground: true } as Props });
  const show = (ended: boolean, foreground = true) => view.rerender({ current: started.at(-1) ?? null, ended, foreground });
  const press = (key: "playAll" | "pressMain" | "next" | "openList") => act(() => view.result.current.player[key]());
  return {
    press,
    show,
    started,
    hold: (held: boolean) => act(() => view.result.current.player.hold(held)),
    choose: (id: Id) => act(() => view.result.current.player.choose(id)),
    now: () => { const { paused, player } = view.result.current; return { main: player.main, paused, place: player.place }; },
  };
}
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("opens on the list, and a chosen scenario plays once and stays", () => {
  const { choose, now, press, show, started } = open();
  expect(now()).toEqual({ main: "Pause", paused: false, place: null });
  choose("two");
  show(false);
  expect(now()).toEqual({ main: "Pause", paused: false, place: 1 });
  show(true);
  expect(now().main).toBe("Play again");
  wait(60_000);
  expect(started).toEqual(["two"]);
  press("pressMain");
  expect(started).toEqual(["two", "two"]);
});

it("plays all three, 3 s after each end, and stops at the last", () => {
  const { now, press, show, started } = open();
  press("playAll");
  for (const count of [1, 2]) {
    show(false);
    wait(60_000);
    expect(started).toHaveLength(count);
    show(true);
    expect(now().main).toBe("Pause");
    wait(2999);
    // A new drawing in between, such as Technical details, doesn't start the wait again.
    show(true);
    expect(started).toHaveLength(count);
    wait(1);
    expect(started).toHaveLength(count + 1);
  }
  show(true);
  expect(now().main).toBe("Play again");
  wait(60_000);
  expect(started).toEqual(["one", "two", "three"]);
});

it("holds with Pause: 500 ms after Resume when the next one was due, the full wait otherwise", () => {
  const { now, press, show, started } = open();
  press("playAll");
  show(false);
  press("pressMain");
  expect(now()).toEqual({ main: "Resume", paused: true, place: 0 });
  press("pressMain");
  show(true);
  wait(2999);
  expect(started).toEqual(["one"]);
  press("pressMain");
  wait(60_000);
  expect(started).toEqual(["one"]);
  press("pressMain");
  wait(499);
  expect(started).toEqual(["one"]);
  wait(1);
  expect(started).toEqual(["one", "two"]);
});

it("waits while its window is covered", () => {
  const { press, show, started } = open();
  press("playAll");
  show(true, false);
  wait(60_000);
  expect(started).toEqual(["one"]);
  show(true);
  wait(3000);
  expect(started).toEqual(["one", "two"]);
});

it("goes on with Next scenario, also while paused, keeps playing all, and starts over after the last", () => {
  const { choose, now, press, show, started } = open();
  press("playAll");
  show(false);
  press("pressMain");
  press("next");
  show(false);
  expect(now()).toEqual({ main: "Pause", paused: false, place: 1 });
  show(true);
  wait(3000);
  show(true);
  press("next");
  show(true);
  wait(60_000);
  expect(started).toEqual(["one", "two", "three", "one"]);
  choose("three");
  show(false);
  press("next");
  show(true);
  wait(60_000);
  expect(started.slice(4)).toEqual(["three", "one"]);
});

it("says Pause until the last one is on screen, also when that one takes a moment to start", () => {
  const { now, press, show, started } = open();
  press("playAll");
  show(true);
  wait(3000);
  show(false);
  show(true);
  wait(3000);
  // "three" was asked for, and "two" is still on screen.
  expect(started).toEqual(["one", "two", "three"]);
  expect(now()).toEqual({ main: "Pause", paused: false, place: 1 });
  show(true);
  expect(now()).toEqual({ main: "Play again", paused: false, place: 2 });
});

it("ends everything with All scenarios", () => {
  const { now, press, show, started } = open();
  press("playAll");
  show(true);
  press("openList");
  expect(now()).toEqual({ main: "Pause", paused: false, place: null });
  wait(60_000);
  expect(started).toEqual(["one"]);
});

it("holds the story while the page moves, and still says Pause", () => {
  const { choose, hold, now, show } = open();
  choose("two");
  show(false);
  hold(true);
  expect(now()).toEqual({ main: "Pause", paused: true, place: 1 });
  hold(false);
  expect(now()).toEqual({ main: "Pause", paused: false, place: 1 });
});
