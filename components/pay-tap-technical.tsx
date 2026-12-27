"use client";

import { CodeLink, DetailPanel, Wrapping } from "./detail-panel";
import { codeLink } from "../lib/pay-rounds";
import { detailLines, detailLink, everySentence, type PayAnswer, type PayDetail } from "../lib/pay-tap-detail";

/** What Payflow answers to a move, and the test behind that. */
function Answer({ more, result, test }: PayAnswer) {
  return (
    <>
      <h4>What Payflow answers</h4>
      <p><code>{result}</code></p>
      <h4>The test for this rule</h4>
      <p><CodeLink href={codeLink(test.file, test.line)}><code><Wrapping text={test.name} /></code></CodeLink></p>
      {more.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
    </>
  );
}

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
          {answer ? <Answer {...answer} /> : <p>Try one, and Payflow’s answer and its test show here.</p>}
        </div>
      )}
    </DetailPanel>
  );
}
