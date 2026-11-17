import { describe, expect, it } from "vitest";
import { scenarios } from "./scenarios";
import { alertFor, alertSeverity, CHECK_INTERVAL_S, firing, headlineOf, runUptime, STORY_CHECKS, type AlertName, type Tick } from "./uptime";
import { uptimeProofFor } from "./uptime-proof";
import { boardSays, checkBeats, OPENING_CHECKS, openingFor, pagerSays, play, roundEnd, roundFor, rounds, step, trickOf, type Moment, type Round } from "./monitor-rounds";

/** Words the plain voice never uses: alert and rule names, the agent's reasons, raw states and HTTP codes. */
const raw = /Target(Down|Slow|RegionalFailure)|PingAgentDown|body_mismatch|http_5xx|\b5xx\b|\b503\b|stale|degraded|quorum|verdict|target_status|\bagents?\b|\bregions?\b/i;
/** The owner's copy rules: no em or en dashes, and no exclamation marks. */
const banned = /[—–!]/;

const byId = (id: Round["id"]) => rounds.find((round) => round.id === id)!;
const said = (moments: Moment[]) => moments.flatMap((moment) => (moment.kind === "say" || moment.kind === "recap" ? [moment.text] : []));
/** Every check the round makes, one at a time, as the scene plays them. */
const worlds = (round: Round) => {
  const all: Tick[][] = [];
  let world: Tick[] = [];
  for (const moment of [...round.before, ...round.after]) {
    if (moment.kind !== "checks" && moment.kind !== "recap") continue;
    for (let index = 0; index < moment.count; index++) all.push((world = step(world, moment.conditions)));
  }
  return all;
};
/** The first check, counted from 1, on which `name` fires and isn't muted. */
const firesAt = (ticks: Tick[], name: AlertName) => ticks.findIndex((tick) => firing(tick).some((alert) => alert.name === name)) + 1;

describe("monitor rounds (try to fool the monitor)", () => {
  it("reads each answer from runUptime under the round's own conditions", () => {
    expect(rounds.map((round) => round.answer(roundEnd(round)))).toEqual(["after-10", "up", "warn", "after-2"]);
    const fresh = (id: Round["id"]) => runUptime(byId(id).conditions, STORY_CHECKS);
    const firstRing = (ticks: Tick[]) => ticks.findIndex((tick) => firing(tick).length > 0) + 1;
    expect(byId("slow").answer(roundEnd(byId("slow")))).toBe(`after-${firstRing(fresh("slow"))}`);
    expect(byId("outage").answer(roundEnd(byId("outage")))).toBe(`after-${firstRing(fresh("outage"))}`);
    expect(byId("region").answer(roundEnd(byId("region")))).toBe(fresh("region").at(-1)!.verdict);
    const pages = fresh("silent").some((tick) => tick.verdict === "down" || firing(tick).some((alert) => alertSeverity[alert.name] === "critical"));
    expect(byId("silent").answer(roundEnd(byId("silent")))).toBe(pages ? "page" : "warn");
  });

  it("slow: the board says “Yup… mostly.” and TargetSlow rings at 10 checks, 5 minutes", () => {
    const trick = trickOf(roundEnd(byId("slow")));
    expect(trick.every((tick) => tick.headline === "Yup… mostly.")).toBe(true);
    expect(trick[0].views.every((view) => view.slow)).toBe(true);
    expect(firesAt(trick, "TargetSlow")).toBe(10);
    expect(firesAt(runUptime(byId("slow").conditions, STORY_CHECKS), "TargetSlow")).toBe(10);
    expect(10 * CHECK_INTERVAL_S).toBe(5 * 60);
  });

  it("region: the board says “Yup.” with no TargetDown, and only a regional warning rings", () => {
    const trick = trickOf(roundEnd(byId("region")));
    expect(trick.every((tick) => tick.headline === "Yup.")).toBe(true);
    expect(trick.every((tick) => tick.alerts.find((alert) => alert.name === "TargetDown")!.pendingFor === 0)).toBe(true);
    expect(firesAt(trick, "TargetRegionalFailure")).toBe(10);
    expect(firing(trick.at(-1)!).map((alert) => alert.name)).toEqual(["TargetRegionalFailure"]);
  });

  it("silent: lab-b is no word from its first silent check, the page is never called down, and PingAgentDown warns at 4 checks", () => {
    const trick = trickOf(roundEnd(byId("silent")));
    expect(trick.some((tick) => tick.verdict === "down")).toBe(false);
    expect(trick.every((tick) => tick.alerts.find((alert) => alert.name === "TargetDown")!.pendingFor === 0)).toBe(true);
    expect(firesAt(trick, "PingAgentDown")).toBe(4);
    expect(firesAt(runUptime(byId("silent").conditions, STORY_CHECKS), "PingAgentDown")).toBe(4);
    expect(trick.every((tick) => tick.views.find((view) => view.region === "lab-b")!.state === "unknown")).toBe(true);
    expect(boardSays(trick[0])).toBe("No word from lab-b, lab-a found it quick: Yup.");
  });

  it("outage: both find it closed, the board says “Nope.”, and TargetDown pages at 2 checks, 1 minute", () => {
    const trick = trickOf(roundEnd(byId("outage")));
    expect(trick[0].headline).toBe("Nope.");
    expect(firesAt(trick, "TargetDown")).toBe(2);
    expect(alertSeverity.TargetDown).toBe("critical");
    expect(2 * CHECK_INTERVAL_S).toBe(60);
  });

  it("ends every round on the check where the pager rings, and asks before it", () => {
    for (const round of rounds) {
      expect(pagerSays(roundEnd(round))).not.toBeNull();
      expect(round.after.some((moment) => moment.kind === "checks")).toBe(true);
      const asked = play(round.before);
      expect(asked.some((tick) => firing(tick).length > 0)).toBe(false);
      expect(trickOf(asked)).toHaveLength(1);
    }
    expect(rounds.map((round) => trickOf(roundEnd(round)).length)).toEqual([alertFor.TargetSlow, alertFor.TargetRegionalFailure, alertFor.PingAgentDown, alertFor.TargetDown]);
  });

  it("offers distinct choices that include the right answer and the comparison's, which always differs", () => {
    for (const round of rounds) {
      const ids = round.choices.map((choice) => choice.id);
      const end = roundEnd(round);
      expect(new Set(ids).size).toBe(ids.length);
      expect(new Set(round.choices.map((choice) => choice.label)).size).toBe(ids.length);
      expect(ids).toContain(round.answer(end));
      expect(ids).toContain(round.basicAnswer(end));
      expect(round.basicAnswer(end)).not.toBe(round.answer(end));
    }
    expect(byId("region").choices.map((choice) => choice.label)).toEqual([headlineOf.up, headlineOf.down, headlineOf.unknown]);
    expect(rounds.map((round) => round.basicAnswer(roundEnd(round)))).toEqual(["never", "down", "page", "at-once"]);
  });

  it("compares with a health-only monitor in one region from the same checks", () => {
    expect(rounds.map((round) => round.compare(roundEnd(round)))).toEqual([
      { measure: "The pager", basic: "Never rings", iyup: "Warns after 5 minutes" },
      { measure: "The page is called", basic: "Down: it pages someone at once", iyup: "Up: it warns after 5 minutes" },
      { measure: "The page is called", basic: "Down: it pages someone at once", iyup: "Up: it warns after 2 minutes" },
      { measure: "The pager", basic: "Pages someone at once", iyup: "Pages someone after 1 minute" },
    ]);
  });

  it("plays the case's own conditions, so the Result chapter and the address follow the trick", () => {
    const iyup = scenarios.find((scenario) => scenario.slug === "iyup")!;
    for (const [index, round] of rounds.entries()) {
      expect(roundFor(round.conditions)).toBe(index);
      expect(Object.keys(round.conditions).sort()).toEqual(iyup.controls.map((control) => control.key).sort());
      for (const [key, value] of Object.entries(round.conditions)) expect(iyup.controls.find((control) => control.key === key)?.options.map((option) => option.value)).toContain(value);
    }
    expect(roundFor(iyup.defaults)).toBe(0);
    expect(roundFor({ page: "wrong-content", scope: "both", agent: "reporting" })).toBe(-1);
  });

  it("opens with a normal run the first time, and recalls it in one line after that", () => {
    for (const round of rounds) {
      expect(openingFor(round, true)).toBe(round.before);
      const later = openingFor(round, false);
      expect(later[0]).toMatchObject({ kind: "recap", count: OPENING_CHECKS, conditions: { page: "quick", scope: "both", agent: "reporting" } });
      expect(later.length).toBeLessThan(round.before.length);
      expect(play([...later, ...round.after])).toEqual(roundEnd(round));
      const normal = play(round.before).slice(0, OPENING_CHECKS);
      expect(normal.every((tick) => tick.headline === "Yup." && firing(tick).length === 0)).toBe(true);
    }
    expect(boardSays(play(rounds[0].before)[0])).toBe("Both found it quick: Yup.");
  });

  it("plays each check left to right: knocks, answers, radios, the board, then the pager", () => {
    const order = ["knock", "answer", "radio", "board", "pager"];
    for (const round of rounds) {
      for (const world of worlds(round)) {
        const kinds = checkBeats(world).map((beat) => beat.kind);
        expect([...kinds].sort((a, b) => order.indexOf(a) - order.indexOf(b))).toEqual(kinds);
      }
    }
    const beat = (id: Round["id"], at: number) => checkBeats(worlds(byId(id))[OPENING_CHECKS + at]);
    expect(beat("region", 0).filter((item) => item.kind === "answer").map((item) => item.kind === "answer" && `${item.region} ${item.answer}`)).toEqual(["lab-a quick", "lab-b closed"]);
    const silent = beat("silent", 0);
    expect(silent.filter((item) => item.kind === "knock").map((item) => item.kind === "knock" && item.region)).toEqual(["lab-a"]);
    expect(silent.find((item) => item.kind === "radio" && item.region === "lab-b")).toMatchObject({ heard: false });
    expect(beat("slow", 0).filter((item) => item.kind === "answer").every((item) => item.kind === "answer" && item.slow && item.ms > 1000)).toBe(true);
    expect(beat("outage", 1).find((item) => item.kind === "pager")).toMatchObject({
      alert: "TargetDown",
      filled: 2,
      of: 2,
      rings: true,
      severity: "critical",
      line: "Down for 1 minute, so I page someone.",
      technicalLine: "TargetDown fires after for: 1m (critical); Alertmanager waits group_wait: 30s before the first notification.",
      technical: "TargetDown firing (critical)",
    });
    // A closed page is retried twice before it's reported; a quick one is knocked on once.
    expect(beat("outage", 0).filter((item) => item.kind === "knock")).toEqual([
      { kind: "knock", region: "lab-a", knocks: 3, technical: "attempts=3/3 (retries: 2)" },
      { kind: "knock", region: "lab-b", knocks: 3, technical: "attempts=3/3 (retries: 2)" },
    ]);
    expect(beat("slow", 0).filter((item) => item.kind === "knock").map((item) => item.kind === "knock" && item.knocks)).toEqual([1, 1]);
    expect(beat("slow", 0).find((item) => item.kind === "board")).toMatchObject({ headline: "Yup… mostly.", technical: "target_status: up, slow" });
  });

  it("says everything in short, everyday words, keeping the repo's names for Technical details", () => {
    const lines: string[] = [];
    for (const round of rounds) {
      for (const text of [round.trick, round.hint, round.question, round.why, ...round.choices.map((choice) => choice.label), ...Object.values(round.compare(roundEnd(round)))]) {
        expect(text).not.toMatch(raw);
        expect(text).not.toMatch(banned);
      }
      lines.push(...said([...round.before, ...openingFor(round, false), ...round.after]));
      for (const world of worlds(round)) {
        lines.push(boardSays(world.at(-1)!));
        const ring = pagerSays(world);
        if (ring) lines.push(ring);
        for (const beat of checkBeats(world)) if (beat.kind === "pager") expect(beat.word).not.toMatch(raw);
      }
    }
    for (const line of lines) {
      expect(line).not.toMatch(raw);
      expect(line).not.toMatch(banned);
      expect(line.length).toBeLessThanOrEqual(60);
    }
    expect(said(rounds.flatMap((round) => [...round.before, ...round.after])).length).toBeGreaterThan(0);
  });

  it("proves each round with uptimeProofFor's checked excerpts at the round's last check", () => {
    for (const round of rounds) {
      expect(round.proof).toEqual(uptimeProofFor(round.conditions, roundEnd(round).at(-1)!));
      expect(round.proof.code.length).toBeGreaterThan(0);
    }
    expect(rounds.map((round) => round.proof.tests.at(-1)!.name)).toEqual([
      "test_slow_target",
      "test_one_of_two_regions_failing_is_still_up",
      "one of two agents down is a warning only",
      "test_majority_down_is_down_with_the_common_reason",
    ]);
  });
});
