import { trustgateCodeLink, TRUSTGATE_REPO } from "./device-proof";
import { HELD_BACK, PAYMENT_LIMIT, REFERENCE_AMOUNT, TIME_WINDOW } from "./lab";
import { chargeOnceExcerpt, codeExcerpt, countExcerpt, invalidExcerpt, paymentCodeExcerpt, reusedExcerpt, signatureExcerpt, timeExcerpt } from "./lab-proof";
import { printed, questions, type PaperRun } from "./lab-run";
import type { CodeExcerpt } from "./pay-rounds";

// What Technical details says beside the paper. `planScene` decides when, on the paper's own clock.

export type DetailCode = "check" | "pay" | "again" | "signature" | "repeated" | "reused" | "time" | "limit" | "google";
export type Detail = {
  phase: "waiting" | "running" | "answered";
  left: string;
  sign: "=" | "≠" | "<" | "?";
  /** "?" while it isn't known. */
  right: string;
  captions: [left: string, right: string];
  sentence: string;
  code: DetailCode;
  /** The line the band lies on. */
  line: number | null;
  /** The right value is what failed. Only with the answer. */
  wrong: boolean;
};

export type DetailLines = { file: string; lines: Array<{ number: number; text: string }> };

/** Lines by their number in the repo. One that isn't quoted there stops the build. */
function linesOf(...picks: Array<[excerpt: CodeExcerpt, ...numbers: number[]]>): DetailLines {
  const lines = picks.flatMap(([{ file, from, lines: quoted }, ...numbers]) => numbers.map((number) => {
    const text = quoted[number - from];
    if (text === undefined) throw new Error(`${file} line ${number} isn't quoted in lab-proof.ts`);
    return { number, text };
  }));
  return { file: picks[0][0].file, lines };
}

/** While it runs: a line for each of the machine's questions, in its order. With the answer: the lines that decided. */
export const detailLines: Record<DetailCode, DetailLines> = {
  check: linesOf([timeExcerpt, 797], [signatureExcerpt, 814], [codeExcerpt, 692]),
  pay: linesOf([timeExcerpt, 797], [signatureExcerpt, 814], [paymentCodeExcerpt, 741]),
  again: linesOf([timeExcerpt, 797], [signatureExcerpt, 814], [chargeOnceExcerpt, 728]),
  signature: linesOf([signatureExcerpt, 814, 815, 816, 817]),
  repeated: linesOf([chargeOnceExcerpt, 728, 729, 730]),
  reused: linesOf([reusedExcerpt, 845, 846]),
  time: linesOf([timeExcerpt, 797, 798, 799]),
  limit: linesOf([countExcerpt, 464, 465, 466]),
  google: linesOf([invalidExcerpt, 75, 82]),
};

/** The marked line in the repo, or the file while nothing is decided. */
export function detailLink(code: DetailCode, line: number | null) {
  const { file } = detailLines[code];
  return line === null ? `${TRUSTGATE_REPO}/${file}` : trustgateCodeLink(file, line);
}

const order = [questions.time, questions.signature, questions.code] as string[];
/** The line behind a question of the machine's. */
export const lineBehind = (code: DetailCode, question: string) => detailLines[code].lines[Math.max(0, order.indexOf(question))].number;

const MINUTE = 60_000;
const sentencesFor = (signed: string, arrived: string) => ({
  waiting: "The server compares what was signed with what arrives.",
  signed: `The phone signed this payment for ${signed}.`,
  changedTotal: "The total is new. The signature is still the old one.",
  again: "The same payment arrives a second time.",
  copy: "The phone signed this payment, with a code that works once.",
  usedUp: "The first one went through, so its code is used up.",
  late: "The time counts from the moment the phone signed.",
  rapid: "The server counts the payments of the last minute.",
  report: "The phone writes its own report.",
  believed: "The report says safe, and the test server takes its word.",
  strict: "The strict server also asks Google.",
  checking: "The server checks it line by line.",
  accepted: "The signature fits what arrived, so the payment goes through.",
  repeated: "It was paid the first time, so nothing is charged again.",
  reused: "The code in each payment works once. This one is used up.",
  forged: `The phone signed ${signed}, so its signature doesn’t fit ${arrived}.`,
  expired: `A signed payment is only good for ${TIME_WINDOW / MINUTE} minutes.`,
  tooMany: `The test server takes ${PAYMENT_LIMIT.count} payments a minute, then stops.`,
  unproven: "The strict server wants Google’s proof, not the phone’s word.",
});
export type DetailSentence = keyof ReturnType<typeof sentencesFor>;

const REFERENCE_TOTAL = REFERENCE_AMOUNT / 100;
const totalsOf = ({ trips: [{ arrived, signed }] }: PaperRun) => [printed(signed), printed(arrived)] as const;
export const sentenceOf = (run: PaperRun, sentence: DetailSentence) => sentencesFor(...totalsOf(run))[sentence];
const reference = sentencesFor(printed(REFERENCE_TOTAL), printed(REFERENCE_TOTAL * 10));
/** Every sentence it can show, so the panel keeps room for the longest. */
export const everySentence = Object.values(reference);

export const minutes = (count: number) => `${count} min`;
/** How long a late payment lies around. */
export const LATE_MINUTES = HELD_BACK / MINUTE;

/** Before anything is sent. */
export const waitingDetail = (total: number | null): Detail => ({
  phase: "waiting", left: printed(total ?? REFERENCE_TOTAL), sign: "=", right: "?", captions: ["signed", "arrived"],
  sentence: reference.waiting, code: "pay", line: null, wrong: false,
});

type Shown = Pick<Detail, "captions" | "left" | "right"> & { sentence: DetailSentence };
const openings: Record<PaperRun["move"], (run: PaperRun) => Shown> = {
  own: (run) => run.again
    ? { left: "paid", right: "?", captions: ["first time", "again"], sentence: "again" }
    : { left: totalsOf(run)[0], right: "?", captions: ["signed", "arrived"], sentence: "signed" },
  replay: ({ trips }) => ({ left: trips[0].code, right: "?", captions: ["first", "copy"], sentence: "copy" }),
  changed: (run) => ({ left: totalsOf(run)[0], right: "?", captions: ["signed", "now"], sentence: "signed" }),
  late: () => ({ left: minutes(TIME_WINDOW / MINUTE), right: minutes(0), captions: ["allowed", "took"], sentence: "late" }),
  rapid: () => ({ left: String(PAYMENT_LIMIT.count), right: "0", captions: ["allowed", "sent"], sentence: "rapid" }),
  lie: () => ({ left: "safe", right: "?", captions: ["phone", "Google"], sentence: "report" }),
};

/** As a run begins, before its paper goes in. */
export function openingDetail(run: PaperRun): Detail {
  const { sentence, ...shown } = openings[run.move](run);
  return { phase: "running", sign: shown.right === "?" ? "=" : "?", ...shown, sentence: sentenceOf(run, sentence), code: run.again ? "again" : run.endpoint, line: null, wrong: false };
}

type Decided = Pick<Detail, "code" | "line" | "sign"> & Partial<Pick<Detail, "captions">> & { right: string; sentence: DetailSentence };
const answers: Record<PaperRun["move"], (run: PaperRun) => Decided> = {
  own: (run) => run.again
    ? { sign: "=", right: "paid", sentence: "repeated", code: "repeated", line: 730 }
    : { sign: "=", right: totalsOf(run)[1], sentence: "accepted", code: "signature", line: 815 },
  replay: ({ trips }) => ({ sign: "=", right: trips[trips.length - 1].code, sentence: "reused", code: "reused", line: 846 }),
  changed: (run) => ({ sign: "≠", right: totalsOf(run)[1], captions: ["signed", "arrived"], sentence: "forged", code: "signature", line: 817 }),
  late: () => ({ sign: "<", right: minutes(LATE_MINUTES), sentence: "expired", code: "time", line: 798 }),
  rapid: ({ trips }) => ({ sign: "<", right: String(trips.length), sentence: "tooMany", code: "limit", line: 465 }),
  lie: () => ({ sign: "≠", right: "no proof", sentence: "unproven", code: "google", line: 82 }),
};

/** The answer, as the machine says its last sentence and for anyone coming back to a finished run. */
export function answerDetail(run: PaperRun): Detail {
  const { sentence, ...decided } = answers[run.move](run);
  return { ...openingDetail(run), ...decided, phase: "answered", sentence: sentenceOf(run, sentence), wrong: run.move !== "own" };
}
