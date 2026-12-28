/** Lines quoted from a case's repo: the file, the first line's number, and the lines. */
export type CodeExcerpt = { file: string; from: number; lines: string[] };
export type Proof = {
  request: string[];
  code: CodeExcerpt[];
  notes: string[];
  result: string;
  tests: Array<{ file: string; line: number; name: string }>;
};

/** The repo at the commit these excerpts were read from, so every link shows the same lines. */
export const REPO_AT = "https://github.com/fattah247/Payflow-reliability/blob/a31cccd177b9a241abefccdcf3a0eb597a0cb7b6";
export const codeLink = (file: string, from: number, to = from) => `${REPO_AT}/${file}#L${from}${to > from ? `-L${to}` : ""}`;
