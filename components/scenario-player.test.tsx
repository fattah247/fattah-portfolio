import { readFileSync } from "node:fs";
import { useState } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScenarioNow, ScenarioPlayer, type ShowPlayer } from "./scenario-player";
import type { ScenarioPlayerModel } from "./use-scenario-player";

afterEach(cleanup);

type Id = "rain" | "wind" | "snow";
const scenarios = [
  { id: "rain", name: "Rain", line: "It is wet" },
  { id: "wind", name: "Wind", line: "The hat is gone" },
  { id: "snow", name: "Snow", line: "It is white" },
] as const;
const drawings: Record<Id, React.ReactNode> = { rain: <path d="M0 0" />, wind: <path d="M1 1" />, snow: <path d="M2 2" /> };

/** The player with a game that only remembers what is on screen. */
function Game({ at = null, main = "Pause", on = {}, onShow }: { at?: number | null; main?: ScenarioPlayerModel["main"]; onShow?: ShowPlayer; on?: Partial<ScenarioPlayerModel<Id>> }) {
  const [place, setPlace] = useState(at);
  const player: ScenarioPlayerModel<Id> = {
    scenarios, place, main,
    choose: (id) => setPlace(scenarios.findIndex((one) => one.id === id)),
    playAll: () => setPlace(0),
    pressMain: () => {},
    next: () => setPlace((from) => ((from ?? 0) + 1) % scenarios.length),
    openList: () => setPlace(null),
    hold: () => {},
    ...on,
  };
  return <><ScenarioNow player={player} /><ScenarioPlayer drawings={drawings} onShow={onShow} player={player}><p>The game</p></ScenarioPlayer></>;
}
const list = () => document.querySelector<HTMLElement>(".scenario-list")!;
const controls = () => within(screen.getByRole("group", { name: "Controls" })).getAllByRole("button").map((button) => button.textContent);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const focusOn = (name: string | RegExp) => screen.getByRole("button", { name }).focus();
const focused = () => document.activeElement?.textContent;

describe("The scenario player", () => {
  it("offers every scenario by its name and its line, in order, and one key for all of them", () => {
    render(<Game />);
    expect(within(screen.getByRole("list", { name: "Scenarios" })).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Wind The hat is gone" })).toBeTruthy();
    expect(controls()).toEqual(["Play all three"]);
    expect(document.querySelector(".scenario-now")?.textContent).toBe("3 scenarios Choose one");
  });

  it("closes the list on a choice, and says which scenario is on", () => {
    const choose = vi.fn();
    const { unmount } = render(<Game on={{ choose }} />);
    press(/^Wind/);
    expect(choose).toHaveBeenCalledExactlyOnceWith("wind");
    unmount();
    render(<Game />);
    press(/^Wind/);
    expect(list().hasAttribute("inert")).toBe(true);
    expect(list().hasAttribute("data-open")).toBe(false);
    expect(controls()).toEqual(["Pause", "Next scenario", "All scenarios"]);
    expect(document.querySelector(".scenario-now")?.textContent).toBe("Scenario 2 of 3 Wind");
    press("All scenarios");
    expect(list().hasAttribute("inert")).toBe(false);
  });

  it.each(["Pause", "Resume", "Play again"] as const)("keeps the three controls in their places with %s", (main) => {
    const pressMain = vi.fn();
    render(<Game at={0} main={main} on={{ pressMain }} />);
    expect(controls()).toEqual([main, "Next scenario", "All scenarios"]);
    press(main);
    expect(pressMain).toHaveBeenCalledOnce();
  });

  it("moves a keyboard's focus to the first control, and back to the scenario it came from", () => {
    render(<Game />);
    focusOn(/^Wind/);
    press(/^Wind/);
    expect(focused()).toBe("Pause");
    focusOn("Next scenario");
    press("Next scenario");
    expect(focused()).toBe("Next scenario");
    focusOn("All scenarios");
    press("All scenarios");
    expect(focused()).toContain("Snow");
  });

  it("moves the focus the same way after mouse clicks that gave the buttons no focus, as in Safari", () => {
    render(<Game />);
    const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }), { detail: 1 });
    click(/^Wind/);
    expect(focused()).toBe("Pause");
    click("Next scenario");
    expect(focused()).toBe("Next scenario");
    click("All scenarios");
    expect(focused()).toContain("Snow");
    click("Play all three");
    expect(focused()).toBe("Pause");
  });

  it("moves the focus to the first control after Play all", () => {
    render(<Game />);
    focusOn("Play all three");
    press("Play all three");
    expect(focused()).toBe("Pause");
  });

  it.each([/^Wind/, "Play all three"])("asks for the controls to be shown after %s with a key, and holds the story until the page is still", (name) => {
    let rest = () => {};
    const [hold, onShow] = [vi.fn(), vi.fn<ShowPlayer>((onRest) => { rest = onRest; })];
    render(<Game on={{ hold }} onShow={onShow} />);
    focusOn(name);
    press(name);
    expect(onShow).toHaveBeenCalledTimes(1);
    expect(hold.mock.calls).toEqual([[true]]);
    rest();
    expect(hold.mock.calls).toEqual([[true], [false]]);
    focusOn("Next scenario");
    press("Next scenario");
    expect(hold.mock.calls).toEqual([[true], [false], [true]]);
    rest();
    focusOn("All scenarios");
    press("All scenarios");
    // The list only needs the row that gets the focus.
    expect(onShow.mock.calls.map(([, what]) => what)).toEqual(["start", "start", "focus"]);
  });

  it.each([/^Wind/, "Play all three"])("leaves the page where it is after %s with a mouse or a finger", (name) => {
    const onShow = vi.fn();
    render(<Game onShow={onShow} />);
    focusOn(name);
    fireEvent.click(screen.getByRole("button", { name }), { detail: 1 });
    expect(focused()).toBe("Pause");
    focusOn("Next scenario");
    fireEvent.click(screen.getByRole("button", { name: "Next scenario" }), { detail: 1 });
    focusOn("All scenarios");
    fireEvent.click(screen.getByRole("button", { name: "All scenarios" }), { detail: 1 });
    expect(onShow).not.toHaveBeenCalled();
  });

  it.each(["Pause", "Resume", "Play again"] as const)("never moves the page for %s, with a key or without", (main) => {
    const onShow = vi.fn();
    render(<Game at={0} main={main} onShow={onShow} />);
    focusOn(main);
    press(main);
    fireEvent.click(screen.getByRole("button", { name: main }), { detail: 1 });
    expect(onShow).not.toHaveBeenCalled();
  });

  it("asks for the top of the game after a tap that left it less high than the list was, also where a tap doesn't focus", () => {
    const heights = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(() => (list().hasAttribute("data-open") ? 900 : 500));
    const [hold, onShow] = [vi.fn(), vi.fn((onRest: () => void) => onRest())];
    render(<Game on={{ hold }} onShow={onShow} />);
    fireEvent.click(screen.getByRole("button", { name: /^Snow/ }), { detail: 1 });
    expect(onShow.mock.calls).toEqual([[expect.any(Function), "top"]]);
    expect(hold.mock.calls).toEqual([[true], [false]]);
    expect(focused()).toBe("Pause");
    fireEvent.click(screen.getByRole("button", { name: "All scenarios" }), { detail: 1 });
    expect(onShow).toHaveBeenCalledTimes(1);
    heights.mockRestore();
  });

  it("leaves the focus alone when it was elsewhere and no pointer clicked", () => {
    render(<Game />);
    press(/^Wind/);
    expect(document.activeElement).toBe(document.body);
    press("All scenarios");
    expect(document.activeElement).toBe(document.body);
  });

  it("announces nothing itself: the game's own line does", () => {
    const { container } = render(<Game at={1} />);
    expect(container.querySelector("[aria-live], [role='status'], [role='alert']")).toBeNull();
  });
});

describe("scenarios.css", () => {
  const css = readFileSync("app/scenarios.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

  it("only fades the list, and not for a visitor who asked for less motion", () => {
    const moving = css.indexOf("@media (prefers-reduced-motion: no-preference)");
    expect(moving).toBeGreaterThan(0);
    expect(css.slice(0, moving)).not.toMatch(/\btransition\b|\banimation\b/);
    expect(css).not.toMatch(/@keyframes|transform/);
    // Only the frame and its name row glide aside for the details; the list and the controls stay where they are in it.
    const gliding = css.split("}").filter((rule) => rule.includes("translate"));
    expect(gliding.length).toBeGreaterThan(0);
    for (const rule of gliding) {
      const head = rule.slice(0, rule.lastIndexOf("{"));
      for (const selector of head.slice(head.lastIndexOf("{") + 1).split(",")) {
        expect(selector.trim().split(/\s+/).at(-1)?.replace(/:.*$/, "")).toMatch(/^\.(scenario-frame|scenario-now|instrument-technical)$/);
      }
    }
  });

  it("belongs to no case", () => {
    expect(`${css}${readFileSync("components/scenario-player.tsx", "utf8")}`).not.toMatch(/pay|tap-|paper|card|lab-(?:key|mode)/i);
  });

  it("has no text below 12px", () => {
    const sizes = Array.from(css.matchAll(/font(?:-size)?:[^;]*?(\d*\.\d+|\d+)rem/g), ([, size]) => Number(size) * 16);
    expect(sizes.length).toBeGreaterThan(5);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
  });
});
