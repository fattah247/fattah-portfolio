"use client";

import type { ReactNode } from "react";
import { payDrawings, PayTapScene } from "./pay-tap-scene";
import { PayTapTechnical } from "./pay-tap-technical";
import { ScenarioNow, ScenarioPlayer, type ShowPlayer } from "./scenario-player";
import { useScenarioRun } from "./use-scenario-run";
import { payRunFor, payScenarios, RESTING, RESTING_PICTURE, restingScene, type PayMove, type PayScene } from "../lib/pay-tap";
import { waitingDetail } from "../lib/pay-tap-detail";

const rest = { detail: waitingDetail, say: RESTING, scene: restingScene };
const runFor = (move: PayMove, { detailed, from }: { detailed: boolean; from: PayScene }) => payRunFor(move, { detailed, from: from.place });

/**
 * Payflow's "Try it": five scenarios at a card machine, and the checks inside Payflow that answer them. The
 * visitor chooses one from the list, or plays them all, and only that one is on screen.
 */
export function PayTap({ foreground, onShow, technical, technicalKey }: { foreground: boolean; onShow?: ShowPlayer; technical: boolean; technicalKey: ReactNode }) {
  const { answer, covered, detail, picture, player, say, scene } = useScenarioRun({ document: "case:payflow:tap", foreground, rest, runFor, scenarios: payScenarios, technical });
  return (
    <div className="lab pay-tap">
      <div className="lab-head">
        <ScenarioNow player={player} />
        {technicalKey}
      </div>

      <ScenarioPlayer drawings={payDrawings} onShow={onShow} player={player}>
        <PayTapScene covered={covered} picture={picture ?? RESTING_PICTURE} say={say} scene={scene} />
      </ScenarioPlayer>

      <PayTapTechnical answer={answer} detail={detail} shown={technical} />
    </div>
  );
}
