"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSound } from "./sound-provider";
import { useScenarioPlayer, type PlayableScenario } from "./use-scenario-player";
import { useWorkspaceManager } from "./workspace-manager";
import type { Detail } from "../lib/detail";
import type { Run, Shot } from "../lib/reel";

/** `from`: what was on screen when it started. */
type Start<Id, Scene> = { move: Id; from: Scene };
/** Kept with the case's window. `earlier` is the run before this one: its answer stays until the new one is in. */
type Session<Id, Scene, Said extends Detail, Answer> = { start: Start<Id, Scene> | null; earlier: Run<Scene, Said, Answer> | null };
const beginning = { shot: 0, share: 0 };

type Game<Id extends string, Scene, Said extends Detail, Answer> = {
  /** Where the case's window keeps it. */
  document: string;
  foreground: boolean;
  rest: Pick<Shot<Scene, Said>, "detail" | "say" | "scene">;
  /** Must be the same function every time. */
  runFor: (move: Id, options: { detailed: boolean; from: Scene }) => Run<Scene, Said, Answer>;
  scenarios: ReadonlyArray<PlayableScenario<Id>>;
  technical: boolean;
};

/** Plays a case's scenarios as lists of pictures, on one clock that Pause and a covered window hold still. */
export function useScenarioRun<Id extends string, Scene, Said extends Detail, Answer>({ document, foreground, rest, runFor, scenarios, technical }: Game<Id, Scene, Said, Answer>) {
  type Kept = Session<Id, Scene, Said, Answer>;
  const { readDocumentState, writeDocumentState } = useWorkspaceManager();
  const { play } = useSound();
  const [session, setSession] = useState<Kept>(() => (readDocumentState("work", document)?.data?.session as Kept | undefined) ?? { start: null, earlier: null });
  const { earlier, start } = session;
  const run = useMemo(() => start && runFor(start.move, { detailed: technical, from: start.from }), [runFor, start, technical]);
  /** The shot on screen. Null once the run has ended, and for a run found again with its window. */
  const [playing, setPlaying] = useState<number | null>(null);
  /** For one frame, when a run starts with the sentence already there, so it is announced again. */
  const [hushed, setHushed] = useState(false);
  /** Where the clock is: the shot, and how much of the wait after it has passed, from 0 to 1. A change of pace keeps both. */
  const clock = useRef(beginning);

  useEffect(() => { writeDocumentState("work", document, { data: { session } }); }, [document, session, writeDocumentState]);

  const finished = playing === null ? run : earlier;
  const { detail, say, scene } = run?.shots[playing ?? run.shots.length - 1] ?? rest;

  const begin = (move: Id) => {
    const [first] = runFor(move, { detailed: false, from: scene }).shots;
    setSession({ earlier: finished, start: { move, from: scene } });
    clock.current = beginning;
    setHushed(first.say === say);
    setPlaying(0);
  };
  const leave = () => {
    setSession({ start: null, earlier: null });
    setPlaying(null);
  };

  const sound = useRef(play);
  useEffect(() => { sound.current = play; }, [play]);
  const running = run !== null && playing !== null;
  const { paused, player } = useScenarioPlayer({ current: start?.move ?? null, ended: run !== null && !running, foreground, onLeave: leave, onStart: begin, scenarios });
  const held = !foreground || paused;

  useEffect(() => {
    if (!run || !running || held) return;
    let frame = 0;
    let before: number | null = null;
    const { shots } = run;
    const tick = (now: number) => {
      // A hidden tab stops the frames; the run goes on from the same moment, never with a jump.
      let passed = before === null ? 0 : Math.min(now - before, 64);
      before = now;
      setHushed(false);
      let { share, shot: index } = clock.current;
      while (index < shots.length - 1) {
        const wait = shots[index + 1].at - shots[index].at;
        const left = wait * (1 - share);
        if (passed < left) {
          share += passed / wait;
          break;
        }
        passed -= left;
        share = 0;
        index += 1;
        const { cue } = shots[index];
        if (cue) sound.current(cue);
      }
      clock.current = { shot: index, share };
      if (index < shots.length - 1) {
        setPlaying(index);
        frame = requestAnimationFrame(tick);
        return;
      }
      setPlaying(null);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [held, run, running]);

  return { answer: finished?.answer ?? null, covered: start === null, detail, picture: finished?.picture ?? null, player, say: hushed ? "" : say, scene };
}
