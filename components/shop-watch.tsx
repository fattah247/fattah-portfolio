"use client";

import type { ReactNode } from "react";
import { ScenarioNow, ScenarioPlayer, type ShowPlayer } from "./scenario-player";
import { ShopWatchScene, watchDrawings } from "./shop-watch-scene";
import { ShopWatchTechnical } from "./shop-watch-technical";
import { useScenarioRun } from "./use-scenario-run";
import { RESTING, RESTING_PICTURE, restingScene, watchRunFor, watchScenarios } from "../lib/shop-watch";
import { waitingDetail } from "../lib/shop-watch-detail";

const rest = { detail: waitingDetail, say: RESTING, scene: restingScene };

/**
 * Service observability's "Try it": your shop's page, open in two places, and your phone. Six scenarios ask
 * whether the phone rings. The visitor chooses one from the list, or plays them all.
 */
export function ShopWatch({ foreground, onShow, technical, technicalKey }: { foreground: boolean; onShow?: ShowPlayer; technical: boolean; technicalKey: ReactNode }) {
  const { answer, covered, detail, picture, player, say, scene } = useScenarioRun({ document: "case:iyup:shop", foreground, rest, runFor: watchRunFor, scenarios: watchScenarios, technical });
  return (
    <div className="lab shop-watch">
      <div className="lab-head">
        <ScenarioNow player={player} />
        {technicalKey}
      </div>

      <ScenarioPlayer drawings={watchDrawings} onShow={onShow} player={player}>
        <ShopWatchScene covered={covered} picture={picture ?? RESTING_PICTURE} say={say} scene={scene} />
      </ScenarioPlayer>

      <ShopWatchTechnical answer={answer} detail={detail} shown={technical} />
    </div>
  );
}
