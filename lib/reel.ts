import type { Detail } from "./detail";
import type { CueId } from "./sound/engine";

// A scenario as a list of pictures with their times. `use-scenario-run.ts` plays it.

/** Everything on screen from `at` on, in milliseconds from the start of the run. */
export type Shot<Scene, Said extends Detail> = { at: number; scene: Scene; say: string; detail: Said; cue?: CueId };
/** `closing` and `picture` describe the last shot. */
export type Run<Scene, Said extends Detail, Answer> = { shots: Array<Shot<Scene, Said>>; end: number; closing: string; picture: string; answer: Answer };

export type Change<Scene, Said extends Detail> = { scene?: Partial<Scene>; say?: string; detail?: Said; cue?: CueId };
export type Reel<Scene, Said extends Detail> = {
  shots: Array<Shot<Scene, Said>>;
  show: (change: Change<Scene, Said>) => void;
  hold: (ms: number) => void;
  /** Like `hold`, and longer while Technical details are open. */
  read: (ms: number) => void;
};

/** Technical details follow the picture a moment later, as they do beside TrustGate's paper. */
const BEHIND = 110;
/** How much longer a step stays while Technical details are open, so both can be read. */
const DETAILED = 1.45;

/** `rest` is on screen before the first shot. */
export function newReel<Scene, Said extends Detail>(rest: Omit<Shot<Scene, Said>, "at" | "cue">, detailed: boolean): Reel<Scene, Said> {
  const shots: Array<Shot<Scene, Said>> = [];
  let at = 0;
  return {
    shots,
    show({ cue, detail, say, scene }) {
      const last = shots.at(-1) ?? rest;
      const answer = detail?.phase === "answered";
      const shot = { at, scene: { ...last.scene, ...scene }, say: say ?? last.say, detail: detail && answer ? detail : last.detail, ...(cue && { cue }) };
      shots.push(shot);
      if (detail && !answer) shots.push({ at: at + BEHIND, scene: shot.scene, say: shot.say, detail });
    },
    hold(ms) { at += ms; },
    read(ms) { at += detailed ? ms * DETAILED : ms; },
  };
}
