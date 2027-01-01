"use client";

import { useEffectEvent, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { focusClicked } from "./focus-clicked";
import { ChevronIcon } from "./icons";
import { inWords } from "../lib/in-words";
import type { ScenarioPlayerModel } from "./use-scenario-player";

/** The line above the frame: which scenario is on screen, or how many there are to choose from. */
export function ScenarioNow<Id extends string>({ player: { place, scenarios } }: { player: ScenarioPlayerModel<Id> }) {
  return (
    <p className="scenario-now">
      <span>{place === null ? `${scenarios.length} scenarios` : `Scenario ${place + 1} of ${scenarios.length}`}</span>{" "}
      <b>{place === null ? "Choose one" : scenarios[place].name}</b>
    </p>
  );
}

/** What has to come into sight. "start" is the top of the game, as far as the focus stays in sight. */
export type Shown = "focus" | "start" | "top";
/** Moves the page for that, and calls back once it is still, at once if it needn't move. */
export type ShowPlayer = (onRest: () => void, what: Shown) => void;

/**
 * The frame of a case's "Try it": a list of scenarios that lies over the game (`children`) until one is
 * chosen, and the controls under both. The game hides its own content from a screen reader while it is covered.
 * `drawings` are the insides of an svg of 96 by 60. `onShow` moves the page. It is asked after a key
 * started a scenario or opened the list, and after a tap that left the game less high than the list was.
 */
export function ScenarioPlayer<Id extends string>({ children, drawings, onShow, player }: { children: ReactNode; drawings: Record<Id, ReactNode>; onShow?: ShowPlayer; player: ScenarioPlayerModel<Id> }) {
  const { choose, hold, main, next, openList, place, playAll, pressMain, scenarios } = player;
  const open = place === null;
  const frame = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const cameFrom = useRef(0);
  const focusFollows = useRef(false);
  const byKeyboard = useRef(false);
  const height = useRef(0);

  /** The pressed button goes away, so the focus moves on, but only if it was there. */
  const leave = (event: MouseEvent, press: () => void) => {
    // Enter and Space click without a pointer's count.
    byKeyboard.current = event.detail === 0;
    focusFollows.current = frame.current?.contains(document.activeElement) ?? false;
    cameFrom.current = place ?? 0;
    height.current = stage.current?.offsetHeight ?? 0;
    press();
  };
  /** The story waits while the page moves. */
  const show = (what: Shown) => {
    if (!onShow) return;
    hold(true);
    onShow(() => hold(false), what);
  };
  const goNext = (event: MouseEvent) => {
    next();
    if (event.detail === 0 && frame.current?.contains(document.activeElement)) show("start");
  };
  const moveOn = useEffectEvent(() => {
    const focuses = focusFollows.current;
    focusFollows.current = false;
    if (focuses) {
      const button = open ? list.current?.querySelectorAll("button")[cameFrom.current] : controls.current?.querySelector("button");
      button?.focus({ preventScroll: true });
    }
    // With large text the list is higher than the game, whose top can then end up above the page.
    const shrank = !open && (stage.current?.offsetHeight ?? 0) < height.current;
    if (byKeyboard.current) {
      if (focuses) show(open ? "focus" : "start");
    } else if (shrank) show("top");
  });
  useLayoutEffect(() => moveOn(), [open]);

  return (
    <div className="scenario-frame" onClickCapture={focusClicked} ref={frame}>
      <div className="scenario-screen" ref={stage}>
        {children}
        <ol aria-label="Scenarios" className="scenario-list" data-open={open || undefined} inert={!open} ref={list}>
          {scenarios.map(({ id, line, name }, index) => (
            <li key={id}>
              <button onClick={(event) => leave(event, () => choose(id))} type="button">
                <span aria-hidden="true" className="scenario-number">{index + 1}</span>
                <svg aria-hidden="true" className="scenario-drawing" viewBox="0 0 96 60">{drawings[id]}</svg>
                <span className="scenario-words"><b>{name}</b> <span>{line}</span></span>
                <ChevronIcon direction="right" />
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div aria-label="Controls" className="scenario-controls" data-open={open || undefined} ref={controls} role="group">
        {open ? <button key="all" onClick={(event) => leave(event, playAll)} type="button">Play all {inWords(scenarios.length)}</button> : (
          <>
            <button key="main" onClick={pressMain} type="button">{main}</button>
            <button key="next" onClick={goNext} type="button">Next scenario</button>
            <button key="list" onClick={(event) => leave(event, openList)} type="button">All scenarios</button>
          </>
        )}
      </div>
    </div>
  );
}
