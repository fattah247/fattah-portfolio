"use client";

import { AnswerAndTest } from "./answer-and-test";
import { DetailPanel } from "./detail-panel";
import { detailLines, detailLink, everySentence, type WatchAnswer, type WatchDetail } from "../lib/shop-watch-detail";
import { iyupCodeLink } from "../lib/uptime-proof";

/** iYup's Technical details, beside or under the picture. `answer` belongs to the last run that ended, null before the first. */
export function ShopWatchTechnical({ answer, detail, shown }: { answer: WatchAnswer | null; detail: WatchDetail; shown: boolean }) {
  return (
    <DetailPanel
      blocks={detailLines}
      detail={detail}
      hrefFor={detailLink}
      label="How iYup decided"
      more={{ show: "Answer and test", hide: "Answer and test" }}
      sentences={everySentence}
      shown={shown}
    >
      {({ id, leaving }) => (
        <div className="lab-everything" data-leaving={leaving} id={id} inert={leaving}>
          <AnswerAndTest answer={answer} hrefFor={iyupCodeLink} name="iYup" />
        </div>
      )}
    </DetailPanel>
  );
}
