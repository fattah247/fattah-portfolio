import type { CodeExcerpt } from "./pay-rounds";

// The shape of Technical details beside a picture, whichever case fills it in.

export type DetailSign = "=" | "≠" | "<" | "→" | "?";
export type Detail<Code extends string = string, Sign extends DetailSign = DetailSign> = {
  phase: "waiting" | "running" | "answered";
  left: string;
  sign: Sign;
  /** "?" while it isn't known. */
  right: string;
  captions: [left: string, right: string];
  sentence: string;
  code: Code;
  /** The line the band lies on. */
  line: number | null;
  /** The right value is what failed. Only with the answer. */
  wrong: boolean;
};

export type DetailLines = { file: string; lines: Array<{ number: number; text: string }> };

const indentOf = (text: string) => text.length - text.trimStart().length;

/** Lines by their number in the repo, without the indent they share. One that isn't quoted there stops the build. */
export function linesOf(...picks: Array<[excerpt: CodeExcerpt, ...numbers: number[]]>): DetailLines {
  const lines = picks.flatMap(([{ file, from, lines: quoted }, ...numbers]) => numbers.map((number) => {
    const text = quoted[number - from];
    if (text === undefined) throw new Error(`${file} line ${number} isn't quoted`);
    return { number, text };
  }));
  const shared = Math.min(...lines.map(({ text }) => indentOf(text)));
  return { file: picks[0][0].file, lines: lines.map(({ number, text }) => ({ number, text: text.slice(shared) })) };
}
