import { describe, expect, it } from "vitest";
import { RESTING, restingScene, watchRunFor, watchScenarios, type WatchMove, type WatchRun, type WatchShot } from "./shop-watch";
import { answerDetails, detailLines, everySentence, type WatchDetail } from "./shop-watch-detail";
import { cues } from "./sound/engine";
import { alertFor, CHECK_INTERVAL_S, headlineOf, type AlertName } from "./uptime";

const quick = (move: WatchMove) => watchRunFor(move, { detailed: false });
const moves: WatchMove[] = ["normal", "hiccup", "slow", "one", "silent", "down"];
/** What changed, in order, each once. */
const changes = <T>(run: WatchRun, of: (shot: WatchShot) => T) => run.shots.map(of).filter((value, index, all) => index === 0 || JSON.stringify(value) !== JSON.stringify(all[index - 1]));
const told = (run: WatchRun) => run.shots.filter(({ say }, index, all) => say !== all[index - 1]?.say).map(({ at, say }) => [at, say]);
const heard = (run: WatchRun) => run.shots.flatMap(({ at, cue }) => (cue ? [[at, cue]] : []));
const states = (run: WatchRun) => changes(run, ({ scene: { a, b } }) => `${a.state} ${b.state}`);
const last = (run: WatchRun) => run.shots.at(-1)!;
/** Minutes and seconds on the clock since the first check, from the number of checks it has seen. */
const minutesPassed = (run: WatchRun) => ((last(run).scene.marks.a.length - 1) * CHECK_INTERVAL_S) / 60;

it("offers the six scenarios in the order they play", () => {
  expect(watchScenarios.map(({ id, name }) => [id, name])).toEqual([["normal", "Normal day"], ["hiccup", "Short hiccup"], ["slow", "Slow page"], ["one", "Down in one place"], ["silent", "Silent checker"], ["down", "Down everywhere"]]);
});

describe("the shop's runs", () => {
  it.each<[WatchMove, string, WatchRun["shots"][number]["scene"]["notice"], string]>([
    ["normal", "Yup.", null, "10:42"],
    ["hiccup", "Yup.", null, "10:41"],
    ["slow", "Yup… mostly.", { kind: "message", text: "Your shop is slow" }, "10:45"],
    ["one", "Yup.", { kind: "message", text: "Place\u00a0B can’t open it" }, "10:45"],
    ["silent", "Yup.", { kind: "message", text: "Checker\u00a0B is silent" }, "10:42"],
    ["down", "Nope.", { kind: "ring", text: "Your shop is down" }, "10:41"],
  ])("%s ends with iYup saying %s and the phone as it should be", (move, headline, notice, time) => {
    expect(last(quick(move)).scene).toMatchObject({ headline, notice, time });
  });

  it("rings the phone only when the shop is down everywhere, and stays silent on a quiet day", () => {
    expect(moves.map((move) => heard(quick(move)).map(([, cue]) => cue))).toEqual([[], [], ["svc.blind"], ["svc.blind"], ["svc.blind"], ["svc.alarm"]]);
    expect(heard(quick("down")).every(([, cue]) => cue in cues)).toBe(true);
  });

  it.each<[WatchMove, AlertName, number]>([["slow", "TargetSlow", 5], ["one", "TargetRegionalFailure", 5], ["silent", "PingAgentDown", 2], ["down", "TargetDown", 1]])("%s sends nothing until the whole of %s's waiting time has passed", (move, name, minutes) => {
    const run = quick(move);
    expect(run.answer.result).toContain(name);
    expect(minutesPassed(run)).toBe(minutes);
    expect(alertFor[name] * CHECK_INTERVAL_S).toBe(minutes * 60);
    expect(run.shots.slice(0, -1).every(({ scene }) => scene.notice === null)).toBe(true);
    expect(last(run).scene.time).toBe(`10:${40 + minutes}`);
    // The sentence on screen names the same time as the clock.
    const word = ["one minute", "two minutes", "", "", "five minutes"][minutes - 1];
    expect(run.shots.some(({ say }) => say.includes(word))).toBe(true);
    expect(run.shots.some(({ detail }) => detail.sentence.includes(word))).toBe(true);
  });

  it("opens the page in both places on a normal day", () => {
    const run = quick("normal");
    expect(told(run)).toEqual([[0, RESTING], [2300, "The page opens fast in both places."], [5500, "So iYup says “Yup.” and your phone stays quiet."]]);
    expect(states(run)).toEqual(["idle idle", "loading loading", "open open"]);
    expect(last(run).scene.a.took).toBe("0.2 s");
  });

  it("lets place B fail once and try again, and counts the check as good", () => {
    const run = quick("hiccup");
    expect(told(run)).toEqual([
      [0, "This time, the first try fails in place B."],
      [3800, "Place B tries again before it says anything."],
      [5500, "The second try works."],
      [8500, "One bad try is no alarm. Your phone stays quiet."],
    ]);
    expect(states(run)).toEqual(["idle idle", "loading loading", "open failed", "open loading", "open open"]);
    expect(changes(run, ({ scene }) => scene.marks.b.join(" "))).toEqual(["", "ok", "ok ok", "ok ok ok", "ok ok ok ok"]);
  });

  it("calls a slow page slow, never down", () => {
    const run = quick("slow");
    expect(told(run)).toEqual([
      [0, RESTING],
      [3000, "The page opens, but it takes 1.5 seconds."],
      [4900, "It works, but slowly. iYup says “Yup… mostly.”"],
      [6800, "It stays slow for five minutes."],
      [10_600, "Now your phone gets a message, without ringing."],
    ]);
    expect(changes(run, ({ scene }) => scene.headline)).toEqual([headlineOf.up, headlineOf.slow]);
    expect(new Set([...last(run).scene.marks.a, ...last(run).scene.marks.b])).toEqual(new Set(["slow"]));
    expect(last(run).scene.a.took).toBe("1.5 s");
  });

  it("keeps the shop up while only place B fails, or only its checker is silent", () => {
    for (const [move, mark] of [["one", "bad"], ["silent", "none"]] as const) {
      const run = quick(move);
      expect(changes(run, ({ scene }) => scene.headline)).toEqual([headlineOf.up]);
      expect(new Set(last(run).scene.marks.a)).toEqual(new Set(["ok"]));
      expect(new Set(last(run).scene.marks.b)).toEqual(new Set([mark]));
    }
    expect(states(quick("silent"))).toEqual(["idle idle", "loading loading", "open silent"]);
  });

  it("tries three times in both places before it says the shop is down", () => {
    const run = quick("down");
    expect(states(run)).toEqual(["idle idle", "loading loading", "failed failed", "loading loading", "failed failed", "loading loading", "failed failed"]);
    // Nothing is marked, and iYup says nothing, until the third try has failed.
    const third = run.shots.findIndex(({ scene }) => scene.marks.a.length > 0);
    expect(run.shots.slice(0, third).filter(({ scene }, index, all) => scene.a.state === "failed" && all[index - 1].scene.a.state !== "failed")).toHaveLength(2);
    expect(run.shots.slice(0, third).every(({ scene }) => scene.headline === headlineOf.up)).toBe(true);
    expect(last(run).scene.marks).toEqual({ a: ["bad", "bad", "bad"], b: ["bad", "bad", "bad"] });
  });

  it.each(moves)("%s starts at rest, ends with its answer, and moves its clock with its checks", (move) => {
    const run = quick(move);
    expect(run.shots[0].scene).toEqual(restingScene);
    expect([last(run).at, last(run).say]).toEqual([run.end, run.closing]);
    expect(Object.values(answerDetails)).toContain(last(run).detail);
    expect(run.shots.slice(0, -1).every(({ detail }) => detail.phase !== "answered" && !detail.wrong)).toBe(true);
    expect(run.shots.every(({ at }, index, all) => index === 0 || at > all[index - 1].at)).toBe(true);
    for (const { scene } of run.shots) {
      const passed = Math.max(scene.marks.a.length - 1, 0);
      expect(scene.time).toBe(`10:${40 + Math.floor((passed * CHECK_INTERVAL_S) / 60)}`);
    }
  });

  it.each(moves)("%s keeps the same pictures with Technical details open, and only waits longer", (move) => {
    const slow = watchRunFor(move, { detailed: true });
    const without = ({ shots }: WatchRun) => shots.map(({ cue, detail, say, scene }) => ({ cue, detail, say, scene }));
    expect(without(slow)).toEqual(without(quick(move)));
    expect(slow.end).toBeGreaterThan(quick(move).end);
  });

  it("answers in iYup's own words", () => {
    expect(moves.map((move) => quick(move).answer.result)).toEqual([
      "up, no alert",
      "up, no alert",
      "up and slow, TargetSlow (warning)",
      "up, TargetRegionalFailure (warning)",
      "up, PingAgentDown (warning)",
      "down, TargetDown (critical)",
    ]);
  });
});

describe("the steps of iYup's Technical details", () => {
  const values = ({ left, right, sign }: WatchDetail) => `${left} ${sign} ${right}`;
  const lying = ({ code, line }: WatchDetail) => `${code} ${line ?? "-"}`;

  it.each<[WatchMove, string[], string[]]>([
    ["normal", ["1.0 s ? ?", "0.2 s < 1.0 s"], ["limit -", "limit 128"]],
    ["hiccup", ["1.0 s ? ?", "1 try < 3 tries"], ["limit -", "tries 108", "tries 121"]],
    ["slow", ["1.0 s ? ?", "1.0 s < 1.5 s"], ["limit -", "limit 128", "TargetSlow 79", "TargetSlow 77"]],
    ["one", ["1.0 s ? ?", "1 of 2 ≠ most"], ["limit -", "vote 240", "TargetRegionalFailure 66", "TargetRegionalFailure 64"]],
    ["silent", ["1.0 s ? ?", "no news ≠ down"], ["limit -", "vote 231", "PingAgentDown 199", "PingAgentDown 197"]],
    ["down", ["1.0 s ? ?", "1 try < 3 tries", "2 of 2 → down"], ["limit -", "tries 108", "vote 240", "TargetDown 52", "TargetDown 50"]],
  ])("compares, for %s, what the picture is at", (move, compared, marked) => {
    expect(changes(quick(move), ({ detail }) => values(detail))).toEqual(compared);
    expect(changes(quick(move), ({ detail }) => lying(detail))).toEqual(marked);
  });

  it("marks a line it shows, and keeps room for every sentence", () => {
    for (const move of moves) {
      for (const { detail: { code, line, sentence } } of quick(move).shots) {
        if (line !== null) expect(detailLines[code].lines.map(({ number }) => number)).toContain(line);
        expect(everySentence).toContain(sentence);
      }
    }
  });
});
