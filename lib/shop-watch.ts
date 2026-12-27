import { newReel, type Reel, type Run, type Shot } from "./reel";
import { answerDetails, answerNotes, seconds, steps, waitingDetail, type WatchAnswer, type WatchDetail, type WatchOutcome } from "./shop-watch-detail";
import type { CueId } from "./sound/engine";
import { alertSeverity, clockOf, firing, headlineOf, QUICK_MS, runUptime, SLOW_MS, STORY_CHECKS, type AlertName, type Region, type Tick, type UptimeConditions } from "./uptime";

// Your shop's page, opened from two places, and the phone beside it: finished runs, answered by `uptime.ts`,
// as lists of pictures with their times. The phone hears of an alert only once its rule's `for:` has passed.

export type WatchMove = "normal" | "hiccup" | "slow" | "one" | "silent" | "down";

/** What one place sees now. `took` is the time beside the mark, such as "0.2 s". */
export type WatchView = { state: "idle" | "loading" | "open" | "slow" | "failed" | "silent"; took?: string };
export type WatchMark = "ok" | "slow" | "bad" | "none";

export type WatchScene = {
  a: WatchView;
  b: WatchView;
  /** How each place's checks went, the oldest first. The last eleven show. */
  marks: { a: WatchMark[]; b: WatchMark[] };
  /** The phone's clock, such as "10:45". */
  time: string;
  /** iYup's own words for the shop. */
  headline: string;
  notice: { kind: "message" | "ring"; text: string } | null;
};

export type WatchShot = Shot<WatchScene, WatchDetail>;
export type WatchRun = Run<WatchScene, WatchDetail, WatchAnswer>;
type WatchReel = Reel<WatchScene, WatchDetail>;

const timeAt = (n: number) => clockOf(n).slice(0, 5);
const idle: WatchView = { state: "idle" };
const loading: WatchView = { state: "loading" };
const failed: WatchView = { state: "failed" };

export const restingScene: WatchScene = { a: idle, b: idle, marks: { a: [], b: [] }, time: timeAt(0), headline: headlineOf.up, notice: null };

/** What the list offers, in the order "Play all six" runs them. */
export const watchScenarios: Array<{ id: WatchMove; name: string; line: string }> = [
  { id: "normal", name: "Normal day", line: "The page opens fast" },
  { id: "hiccup", name: "Short hiccup", line: "One try fails, the next works" },
  { id: "slow", name: "Slow page", line: "It opens, but too slowly" },
  { id: "one", name: "Down in one place", line: "Only place B can’t open it" },
  { id: "silent", name: "Silent checker", line: "Place B stops reporting" },
  { id: "down", name: "Down everywhere", line: "Nobody can open it" },
];

export const RESTING = "Two places open your shop every 30 seconds.";
export const RESTING_PICTURE = "Your shop’s website, opened from place A and place B, and your phone. iYup says “Yup.”";

const NORMAL: UptimeConditions = { page: "quick", scope: "both", agent: "reporting" };

/** The checks up to the one at which something is sent. */
function untilSent(conditions: UptimeConditions) {
  const ticks = runUptime(conditions, STORY_CHECKS);
  return ticks.slice(0, ticks.findIndex((tick) => firing(tick).length > 0) + 1);
}

const checksOf: Record<WatchMove, () => Tick[]> = {
  normal: () => runUptime(NORMAL, 5),
  hiccup: () => runUptime(NORMAL, 3, runUptime({ ...NORMAL, page: "hiccup", scope: "lab-b" }, 1)),
  slow: () => untilSent({ ...NORMAL, page: "slow" }),
  one: () => untilSent({ ...NORMAL, page: "error", scope: "lab-b" }),
  silent: () => untilSent({ ...NORMAL, agent: "stopped" }),
  down: () => untilSent({ ...NORMAL, page: "error" }),
};

const resultOf = (tick: Tick, region: Region) => tick.results.find((result) => result.region === region);

function viewOf(tick: Tick, region: Region): WatchView {
  const result = resultOf(tick, region);
  if (!result) return { state: "silent" };
  if (!result.up) return failed;
  return result.slow ? { state: "slow", took: seconds(SLOW_MS) } : { state: "open", took: seconds(QUICK_MS) };
}

function markOf(tick: Tick, region: Region): WatchMark {
  const result = resultOf(tick, region);
  if (!result) return "none";
  if (!result.up) return "bad";
  return result.slow ? "slow" : "ok";
}

/** The windows and the clock after check `n`. */
const checked = (ticks: Tick[], n: number): Partial<WatchScene> => {
  const marks = (region: Region) => ticks.slice(0, n + 1).map((tick) => markOf(tick, region));
  return { a: viewOf(ticks[n], "lab-a"), b: viewOf(ticks[n], "lab-b"), marks: { a: marks("lab-a"), b: marks("lab-b") }, time: timeAt(ticks[n].n) };
};

const notices: Record<AlertName, string> = {
  TargetSlow: "Your shop is slow",
  TargetRegionalFailure: "Place\u00a0B can’t open it",
  PingAgentDown: "Checker\u00a0B is silent",
  TargetDown: "Your shop is down",
};

/** `picture` follows the shot the run ends on. */
const endings: Record<WatchOutcome, { closing: string; picture: string }> = {
  fast: { closing: "So iYup says “Yup.” and your phone stays quiet.", picture: "The page opens in 0.2 seconds in both places. iYup says “Yup.” The phone is quiet." },
  recovered: { closing: "One bad try is no alarm. Your phone stays quiet.", picture: "Place B failed once and then opened the page. iYup says “Yup.” The phone is quiet." },
  TargetSlow: { closing: "Now your phone gets a message, without ringing.", picture: "The page takes 1.5 seconds in both places. iYup says “Yup… mostly.” The phone shows a message: your shop is slow." },
  TargetRegionalFailure: { closing: "Now your phone gets a message, without ringing.", picture: "Place A opens the page, place B can’t. iYup says “Yup.” The phone shows a message: place B can’t open it." },
  PingAgentDown: { closing: "The message is about the checker, not about your shop.", picture: "Place A opens the page, place B is silent. iYup says “Yup.” The phone shows a message: checker B is silent." },
  TargetDown: { closing: "Now your phone rings: the shop is down.", picture: "Nobody can open the page. iYup says “Nope.” The phone rings: your shop is down." },
};

/** The first check: both places open the page, and what they see comes in. */
function firstCheck({ hold, show }: WatchReel, seen: Partial<WatchScene>, say = RESTING) {
  show({ say });
  hold(1300);
  show({ scene: { a: loading, b: loading } });
  hold(seen.a?.state === "slow" ? 1500 : 800);
  show({ scene: seen });
  hold(200);
}

/** The checks after the first, quickly. */
function moreChecks({ hold, show }: WatchReel, ticks: Tick[]) {
  ticks.slice(1).forEach((_, index) => {
    show({ scene: checked(ticks, index + 1) });
    hold(300);
  });
}

/** Everything before the last sentence, which `endings` says. */
const stories: Record<WatchMove, (reel: WatchReel, ticks: Tick[]) => void> = {
  normal(reel, ticks) {
    const { hold, read, show } = reel;
    firstCheck(reel, checked(ticks, 0));
    show({ say: "The page opens fast in both places.", detail: steps.fast });
    read(1500);
    moreChecks(reel, ticks);
    hold(500);
  },
  hiccup(reel, ticks) {
    const { hold, read, show } = reel;
    const { a, b, marks } = checked(ticks, 0);
    firstCheck(reel, { a, b: failed, marks: { a: marks!.a, b: [] } }, "This time, the first try fails in place B.");
    show({ detail: steps.mayRetry });
    read(1500);
    show({ say: "Place B tries again before it says anything.", scene: { b: loading } });
    read(1700);
    show({ say: "The second try works.", detail: steps.retryWorks, scene: { b, marks } });
    read(1700);
    moreChecks(reel, ticks);
    hold(400);
  },
  slow(reel, ticks) {
    const { hold, read, show } = reel;
    firstCheck(reel, checked(ticks, 0));
    show({ say: "The page opens, but it takes 1.5 seconds.", detail: steps.slow });
    read(1900);
    show({ say: `It works, but slowly. iYup says “${ticks[0].headline}”`, scene: { headline: ticks[0].headline } });
    read(1900);
    show({ say: "It stays slow for five minutes.", detail: steps.slowWaits });
    hold(500);
    moreChecks(reel, ticks);
    hold(300);
  },
  one(reel, ticks) {
    const { hold, read, show } = reel;
    firstCheck(reel, checked(ticks, 0));
    show({ say: "Only place B can’t open the page.", detail: steps.oneFails });
    read(1900);
    show({ say: "Place A still can, so the shop is not down." });
    read(1900);
    show({ say: "Place B keeps failing for five minutes.", detail: steps.oneWaits });
    hold(500);
    moreChecks(reel, ticks);
    hold(300);
  },
  silent(reel, ticks) {
    const { hold, read, show } = reel;
    firstCheck(reel, checked(ticks, 0));
    show({ say: "Place B stops answering iYup.", detail: steps.silent });
    read(1900);
    show({ say: "No news is not bad news. Place A still opens the page." });
    read(2000);
    show({ say: "Place B stays silent for two minutes.", detail: steps.silentWaits });
    hold(500);
    moreChecks(reel, ticks);
    hold(500);
  },
  down(reel, ticks) {
    const { hold, read, show } = reel;
    firstCheck(reel, { a: failed, b: failed });
    show({ say: "Nobody can open the page.", detail: steps.allTry });
    read(1300);
    show({ say: "Both places try three times.", scene: { a: loading, b: loading } });
    hold(700);
    for (let left = resultOf(ticks[0], "lab-a")!.attempts - 2; left > 0; left -= 1) {
      show({ scene: { a: failed, b: failed } });
      hold(500);
      show({ scene: { a: loading, b: loading } });
      hold(700);
    }
    show({ scene: checked(ticks, 0) });
    hold(500);
    show({ say: `Every try failed. iYup says “${ticks[0].headline}”`, detail: steps.allFail, scene: { headline: ticks[0].headline } });
    read(1900);
    show({ say: "It stays down for one minute.", detail: steps.downWaits });
    hold(700);
    moreChecks(reel, ticks);
    hold(600);
  },
};

const cueOf = { critical: "svc.alarm", warning: "svc.blind" } satisfies Record<string, CueId>;

export function watchRunFor(move: WatchMove, { detailed }: { detailed: boolean }): WatchRun {
  const ticks = checksOf[move]();
  const last = ticks.at(-1)!;
  const [alert] = firing(last);
  const outcome: WatchOutcome = alert?.name ?? (ticks.some(({ results }) => results.some(({ attempts }) => attempts > 1)) ? "recovered" : "fast");
  const reel = newReel<WatchScene, WatchDetail>({ scene: restingScene, say: RESTING, detail: waitingDetail }, detailed);
  stories[move](reel, ticks);

  const { closing, picture } = endings[outcome];
  const detail = answerDetails[outcome];
  if (alert) {
    const severity = alertSeverity[alert.name];
    reel.show({ cue: cueOf[severity], detail, say: closing, scene: { notice: { kind: severity === "critical" ? "ring" : "message", text: notices[alert.name] } } });
  } else {
    reel.show({ detail, say: closing });
  }
  const sent = alert ? `${alert.name} (${alertSeverity[alert.name]})` : "no alert";
  const { shots } = reel;
  return { shots, end: shots[shots.length - 1].at, closing, picture, answer: { result: `${last.verdict === "slow" ? "up and slow" : last.verdict}, ${sent}`, ...answerNotes[outcome] } };
}
