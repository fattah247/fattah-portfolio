"use client";

import { AnswerAndTest } from "./answer-and-test";
import { DetailPanel } from "./detail-panel";
import { codeLink } from "../lib/pay-rounds";
import { detailLines, detailLink, everySentence, type PayAnswer, type PayDetail } from "../lib/pay-tap-detail";

/** Payflow's Technical details, beside or under the picture. `answer` belongs to the last run that ended, null before the first. */
export function PayTapTechnical({ answer, detail, shown }: { answer: PayAnswer | null; detail: PayDetail; shown: boolean }) {
  return (
    <DetailPanel
      blocks={detailLines}
      detail={detail}
      hrefFor={detailLink}
      label="How Payflow decided"
      more={{ show: "Answer and test", hide: "Answer and test" }}
      sentences={everySentence}
      shown={shown}
    >
      {({ id, leaving }) => (
        <div className="lab-everything" data-leaving={leaving} id={id} inert={leaving}>
          <AnswerAndTest answer={answer} hrefFor={codeLink} name="Payflow" />
        </div>
      )}
    </DetailPanel>
  );
}
