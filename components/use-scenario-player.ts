"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { useSound } from "./sound-provider";

export type PlayableScenario<Id extends string> = { id: Id; name: string; line: string };

/** What the list, the controls and the line above the frame are drawn from. */
export type ScenarioPlayerModel<Id extends string = string> = {
  scenarios: ReadonlyArray<PlayableScenario<Id>>;
  /** Which one is on screen, from 0. Null while the list is open. */
  place: number | null;
  /** The first control's word. */
  main: "Pause" | "Resume" | "Play again";
  choose: (id: Id) => void;
  playAll: () => void;
  pressMain: () => void;
  next: () => void;
  openList: () => void;
  /** Keep the story at its first moment while the page still moves to show it. */
  hold: (held: boolean) => void;
};

/** Between two scenarios of "Play all", and after Resume when the next one was already due. */
const BETWEEN = 3000;
const RESUMED = 500;

/** `all`: go on to the next one by itself, `wait` after this one ends. */
type Pace = { all: boolean; paused: boolean; wait: number };
const atRest: Pace = { all: false, paused: false, wait: BETWEEN };

type Game<Id extends string> = {
  scenarios: ReadonlyArray<PlayableScenario<Id>>;
  /** The scenario on screen, null for none. The game keeps it, with its window. */
  current: Id | null;
  ended: boolean;
  foreground: boolean;
  /** Start this one from its beginning. */
  onStart: (id: Id) => void;
  /** Leave the scenario and go back to rest. */
  onLeave: () => void;
};

/**
 * Which of a case's scenarios plays, and when the next one starts. The game plays them on its own clock: it
 * says when one has ended, and holds still while `paused`.
 */
export function useScenarioPlayer<Id extends string>({ current, ended, foreground, onLeave, onStart, scenarios }: Game<Id>): { all: boolean; paused: boolean; player: ScenarioPlayerModel<Id> } {
  const { play } = useSound();
  const [{ all, paused, wait }, setPace] = useState(atRest);
  const [pageMoves, setPageMoves] = useState(false);
  const place = current === null ? null : scenarios.findIndex(({ id }) => id === current);
  // Asked of the one on screen: a game may need a moment before the next one shows.
  const goesOn = all && place !== scenarios.length - 1;

  const start = (index: number, playAll: boolean) => {
    setPace({ ...atRest, all: playAll });
    onStart(scenarios[index].id);
  };
  const next = () => {
    if (place !== null) start((place + 1) % scenarios.length, goesOn);
  };

  const due = goesOn && ended && !paused && foreground;
  const goOn = useEffectEvent(next);
  useEffect(() => {
    if (!due) return;
    const timer = window.setTimeout(() => goOn(), wait);
    return () => window.clearTimeout(timer);
  }, [due, wait]);

  const over = ended && !goesOn;
  return {
    /** "Play all" is on, and another one follows. */
    all: goesOn,
    paused: paused || pageMoves,
    player: {
      scenarios,
      place,
      main: over ? "Play again" : paused ? "Resume" : "Pause",
      choose: (id) => start(scenarios.findIndex((scenario) => scenario.id === id), false),
      playAll: () => {
        play("ui.key-on");
        start(0, true);
      },
      pressMain: () => {
        if (over && place !== null) start(place, false);
        else setPace({ all, paused: !paused, wait: ended ? RESUMED : BETWEEN });
      },
      next,
      openList: () => {
        setPace(atRest);
        onLeave();
      },
      hold: setPageMoves,
    },
  };
}
