import { linesOf, type Detail, type DetailLines } from "./detail";
import type { Proof } from "./pay-rounds";
import { CHECK_RETRIES, DEGRADED_AFTER_MS, QUICK_MS, regions, SLOW_MS, type AlertName } from "./uptime";
import { IYUP_REPO, iyupCodeLink, retryExcerpt, rules, triesExcerpt, upExcerpt, verdictExcerpt } from "./uptime-proof";

// What Technical details says beside the shop. `watchRunFor` decides when.

export type WatchCode = "limit" | "tries" | "vote" | AlertName;
export type WatchDetail = Detail<WatchCode>;

export const detailLines: Record<WatchCode, DetailLines> = {
  limit: linesOf([retryExcerpt, 128]),
  tries: linesOf([triesExcerpt, 107, 108], [retryExcerpt, 121]),
  vote: linesOf([verdictExcerpt, 231, 240], [upExcerpt, 249]),
  TargetSlow: linesOf([rules.TargetSlow, 77, 78, 79, 81]),
  TargetRegionalFailure: linesOf([rules.TargetRegionalFailure, 64, 66, 68]),
  PingAgentDown: linesOf([rules.PingAgentDown, 197, 199, 201]),
  TargetDown: linesOf([rules.TargetDown, 50, 51, 52, 54]),
};

/** The marked line in the repo, or the file while nothing is decided. */
export function detailLink(code: WatchCode, line: number | null) {
  const { file } = detailLines[code];
  return line === null ? `${IYUP_REPO}/${file}` : iyupCodeLink(file, line);
}

export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

type Compared = Pick<WatchDetail, "captions" | "left" | "right" | "sign">;
const fast: Compared = { left: seconds(QUICK_MS), sign: "<", right: seconds(DEGRADED_AFTER_MS), captions: ["took", "limit"] };
const slow: Compared = { left: seconds(DEGRADED_AFTER_MS), sign: "<", right: seconds(SLOW_MS), captions: ["limit", "took"] };
const tries: Compared = { left: "1 try", sign: "<", right: `${1 + CHECK_RETRIES} tries`, captions: ["failed", "allowed"] };
const oneFailed: Compared = { left: `1 of ${regions.length}`, sign: "≠", right: "most", captions: ["failed", "needed"] };
const allFailed: Compared = { left: `${regions.length} of ${regions.length}`, sign: "→", right: "down", captions: ["failed", "the shop"] };
const noNews: Compared = { left: "no news", sign: "≠", right: "down", captions: ["place B", "the shop"] };

/** Before anything is opened, and as a run begins. */
export const waitingDetail: WatchDetail = { ...slow, phase: "waiting", sign: "?", right: "?", sentence: "iYup opens the page every 30 seconds and times it.", code: "limit", line: null, wrong: false };

const running = (compared: Compared, code: WatchCode, line: number, sentence: string): WatchDetail => ({ ...compared, phase: "running", sentence, code, line, wrong: false });
export const steps = {
  fast: running(fast, "limit", 128, "Each place compares the time with the page’s own limit."),
  mayRetry: running(tries, "tries", 108, "A place may try up to three times before it reports anything."),
  retryWorks: running(tries, "tries", 121, "The second try opens the page, so the loop ends."),
  slow: running(slow, "limit", 128, "Longer than the page’s own limit counts as slow."),
  slowWaits: running(slow, "TargetSlow", 79, "The rule waits until it has been slow for five minutes."),
  oneFails: running(oneFailed, "vote", 240, "Down needs more than half of the places."),
  oneWaits: running(oneFailed, "TargetRegionalFailure", 66, "The rule for one failing place waits five minutes."),
  silent: running(noNews, "vote", 231, "A place without fresh news is left out of the vote."),
  silentWaits: running(noNews, "PingAgentDown", 199, "The rule for a silent checker waits two minutes."),
  allTry: running(tries, "tries", 108, "Each place tries three times first."),
  allFail: running(allFailed, "vote", 240, "More than half of the places failed."),
  downWaits: running(allFailed, "TargetDown", 52, "The rule waits one minute, in case it comes back."),
};

/** What a run ends on: the alert that is sent, or how the page did when none is. */
export type WatchOutcome = "fast" | "recovered" | AlertName;

const answered = (compared: Compared, code: WatchCode, line: number, sentence: string, wrong = false): WatchDetail => ({ ...compared, phase: "answered", sentence, code, line, wrong });
export const answerDetails: Record<WatchOutcome, WatchDetail> = {
  fast: answered(fast, "limit", 128, "Under the limit in both places, so nothing is sent."),
  recovered: answered(tries, "tries", 121, "The page opened in the end, so the check counts as up."),
  TargetSlow: answered(slow, "TargetSlow", 77, "Slow in both places for five minutes, so TargetSlow warns.", true),
  TargetRegionalFailure: answered(oneFailed, "TargetRegionalFailure", 64, "One place out of two is worth a warning, not an alarm."),
  PingAgentDown: answered(noNews, "PingAgentDown", 197, "The warning names the checker. The shop still counts as up."),
  TargetDown: answered(allFailed, "TargetDown", 50, "Down in both places for a minute, so TargetDown rings.", true),
};

/** Every sentence it can show, so the panel keeps room for the longest. */
export const everySentence = [waitingDetail, ...Object.values(steps), ...Object.values(answerDetails)].map(({ sentence }) => sentence);

/** Behind "Answer and test". `more` is one paragraph each. */
export type WatchAnswer = { result: string; test: Proof["tests"][number]; more: string[] };

const PROBE_TEST = "services/ping-agent/probe_test.go";
const RULES_TEST = "config/alert.rules.test.yml";
const GROUP_WAIT = "Before the first message of an alert, the repo waits another 30 seconds. The picture leaves that out.";
/** `result` comes from the model, in `watchRunFor`. */
export const answerNotes: Record<WatchOutcome, Omit<WatchAnswer, "result">> = {
  fast: { test: { file: PROBE_TEST, line: 54, name: "TestCheckUp" }, more: ["The two places are two agents, lab-a and lab-b. In the repo’s demo both run on one machine."] },
  recovered: { test: { file: PROBE_TEST, line: 66, name: "TestCheckRecoversOnRetry" }, more: ["Up to three tries, with half a second and then one second between them. The failed try is still counted, so it can be looked up later."] },
  TargetSlow: { test: { file: RULES_TEST, line: 179, name: "a slow target warns after five minutes" }, more: ["Each page has its own limit. One second is the limit of the repo’s demo page.", GROUP_WAIT] },
  TargetRegionalFailure: { test: { file: RULES_TEST, line: 59, name: "one of two regions failing warns but does not page; both failing pages" }, more: ["Down needs more than half of the places. With three places, two failing would be down.", GROUP_WAIT] },
  PingAgentDown: { test: { file: RULES_TEST, line: 252, name: "one of two agents down is a warning only" }, more: ["A checker without fresh news is left out of the vote. It never counts as down.", GROUP_WAIT] },
  TargetDown: { test: { file: RULES_TEST, line: 10, name: "hard-down target fires TargetDown after a minute, with the reason" }, more: ["Warnings and critical alerts go to different receivers. The picture draws them as a quiet message and a ringing phone.", GROUP_WAIT] },
};
