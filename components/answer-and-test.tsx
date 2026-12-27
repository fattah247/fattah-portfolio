import { CodeLink, Wrapping } from "./detail-panel";
import type { Proof } from "../lib/pay-rounds";

/** Behind "Answer and test": what the case's repo answers and the test behind it, or a sentence before the first answer. */
export function AnswerAndTest({ answer, hrefFor, name }: {
  answer: { more: string[]; result: string; test: Proof["tests"][number] } | null;
  hrefFor: (file: string, line: number) => string;
  name: string;
}) {
  if (!answer) return <p>Try one, and {name}’s answer and its test show here.</p>;
  const { more, result, test } = answer;
  return (
    <>
      <h4>What {name} answers</h4>
      <p><code>{result}</code></p>
      <h4>The test for this rule</h4>
      <p><CodeLink href={hrefFor(test.file, test.line)}><code><Wrapping text={test.name} /></code></CodeLink></p>
      {more.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
    </>
  );
}
