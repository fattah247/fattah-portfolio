"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { payDrawings, PayTapScene } from "./pay-tap-scene";
import { PayTapTechnical } from "./pay-tap-technical";
import { ScenarioNow, ScenarioPlayer, type ShowPlayer } from "./scenario-player";
import { useSound } from "./sound-provider";
import { useScenarioPlayer } from "./use-scenario-player";
import { useWorkspaceManager } from "./workspace-manager";
import { payRunFor, payScenarios, RESTING, RESTING_PICTURE, restingScene, type PayMove, type PayRun, type PayScene } from "../lib/pay-tap";
import { waitingDetail } from "../lib/pay-tap-detail";

/** `from`: where the picture was when it started. */
type Start = { move: PayMove; from: PayScene["place"] };
/** Kept with the case's window. `earlier` is the run before this one: its answer stays until the new one is in. */
type Session = { start: Start | null; earlier: PayRun | null };
const emptySession: Session = { start: null, earlier: null };
const beginning = { shot: 0, share: 0 };
const DOCUMENT = "case:payflow:tap";

/**
 * Payflow's "Try it": five scenarios at a card machine, and the checks inside Payflow that answer them. The
 * visitor chooses one from the list, or plays them all, and only that one is on screen.
 */
export function PayTap({ foreground, onShow, technical, technicalKey }: { foreground: boolean; onShow?: ShowPlayer; technical: boolean; technicalKey: ReactNode }) {
  const { readDocumentState, writeDocumentState } = useWorkspaceManager();
  const { play } = useSound();
  const [session, setSession] = useState<Session>(() => (readDocumentState("work", DOCUMENT)?.data?.session as Session | undefined) ?? emptySession);
  const { earlier, start } = session;
  const run = useMemo(() => start && payRunFor(start.move, { detailed: technical, from: start.from }), [start, technical]);
  /** The shot on screen. Null once the run has ended, and for a run found again with its window. */
  const [playing, setPlaying] = useState<number | null>(null);
  /** For one frame, when a run starts with the sentence already there, so it is announced again. */
  const [hushed, setHushed] = useState(false);
  /** Where the clock is: the shot, and how much of the wait after it has passed, from 0 to 1. A change of pace keeps both. */
  const clock = useRef(beginning);

  useEffect(() => { writeDocumentState("work", DOCUMENT, { data: { session } }); }, [session, writeDocumentState]);

  const shot = run?.shots[playing ?? run.shots.length - 1];
  const finished = playing === null ? run : earlier;
  const { detail, say, scene } = shot ?? { detail: waitingDetail, say: RESTING, scene: restingScene };

  const begin = (move: PayMove) => {
    const [first] = payRunFor(move, { detailed: false }).shots;
    setSession({ earlier: finished, start: { move, from: scene.place } });
    clock.current = beginning;
    setHushed(first.say === say);
    setPlaying(0);
  };
  const leave = () => {
    setSession(emptySession);
    setPlaying(null);
  };

  const sound = useRef(play);
  useEffect(() => { sound.current = play; }, [play]);
  const running = run !== null && playing !== null;
  const { paused, player } = useScenarioPlayer({ current: start?.move ?? null, ended: run !== null && !running, foreground, onLeave: leave, onStart: begin, scenarios: payScenarios });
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

  return (
    <div className="lab pay-tap">
      <div className="lab-head">
        <ScenarioNow player={player} />
        {technicalKey}
      </div>

      <ScenarioPlayer drawings={payDrawings} onShow={onShow} player={player}>
        <PayTapScene covered={start === null} picture={finished?.picture ?? RESTING_PICTURE} say={hushed ? "" : say} scene={scene} />
      </ScenarioPlayer>

      <PayTapTechnical answer={finished?.answer ?? null} detail={detail} shown={technical} />
    </div>
  );
}
