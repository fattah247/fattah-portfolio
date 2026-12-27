/*
 * Case 02's model, taken from the iYup repo (fattah247/iYup) so the site says what the code does:
 *
 * - two agents, `lab-a` and `lab-b`, check the same page every 30 s (`config.go`: interval 30s,
 *   timeout 10s, 2 retries); a check is up or down with a reason from the agent's closed set
 *   (`probe.go`: ok, http_5xx, body_mismatch, …), and up-but-slow when its own time passes the
 *   target's `degraded_after` (the demo's slow page: 1 s; it answers in 1.2–1.8 s);
 * - a check that fails with a reason a retry might change (`retryable`: http_5xx, body_mismatch) is
 *   tried again up to twice, 0.5 s then 1 s later, before the agent records it (`checkTarget`);
 * - the status page asks every agent for its metrics each time (`fetch_snapshots`): an agent it can't
 *   reach drops out of the vote at once, so its region is unknown, never down (a reachable agent's
 *   result older than its stale budget, 91.5 s, is unknown too: a stuck agent, not simulated here);
 * - the alerts vote from Prometheus instead, where `last_over_time(ping_up[2m])` keeps a silent
 *   agent's last result for 2 minutes, and PingAgentDown fires once an agent can't be scraped for 2m;
 * - the verdict is a majority of the fresh regions (`snapshot.py` `target_status`): down when more
 *   than half are down, slow when more than half of the up regions are slow, a tie counts as up,
 *   and with no fresh region the target is unknown;
 * - the status page's headline follows (`status.js` `heroCopy`): "Yup." operational, "Yup…
 *   mostly." degraded, "Nope." outage, "Hold on…" unknown;
 * - the alerts (`config/alert.rules.yml`) fire after their `for:` time: TargetDown 1 m (critical,
 *   pages), TargetSlow 5 m, TargetRegionalFailure 5 m, PingAgentDown 2 m (warnings, notify); a
 *   TargetDown mutes the slow and regional alerts for the target (Alertmanager inhibition), and
 *   Alertmanager waits `group_wait` (30 s) before the first notification of a firing alert.
 *
 * Alongside it, `naive` reads the same page the way a health-only monitor in one region does. It is
 * a comparison for the site, not code from the repo.
 */

export const CHECK_INTERVAL_S = 30;
export const CHECK_TIMEOUT_S = 10;
/** The demo slow page's threshold (`degraded_after: 1s`). */
export const DEGRADED_AFTER_MS = 1000;
export const STALE_AFTER_S = 91.5;
/** The agent's retries after a failed attempt (`PING_RETRY_COUNT`, default 2) and the pause before each. */
export const CHECK_RETRIES = 2;
export const RETRY_BACKOFF_MS = [500, 1000];
/** How long the alert rules keep an agent's last result (`last_over_time(...[2m])`), in checks. */
export const ALERT_LOOKBACK_CHECKS = (2 * 60) / CHECK_INTERVAL_S;
/** Alertmanager's pause before the first notification of a firing alert (`group_wait: 30s`). */
export const GROUP_WAIT_S = 30;
export const regions = ["lab-a", "lab-b"] as const;
export type Region = (typeof regions)[number];

/** "hiccup": the first try fails and the second works. */
export type PageBehaviour = "quick" | "slow" | "error" | "wrong-content" | "hiccup";
export type UptimeConditions = { page: PageBehaviour; scope: "both" | "lab-b"; agent: "reporting" | "stopped" };

export type Reason = "ok" | "http_5xx" | "body_mismatch";
export type RegionState = "up" | "down" | "unknown";
export type Verdict = "up" | "slow" | "down" | "unknown";
export type AlertName = "TargetDown" | "TargetSlow" | "TargetRegionalFailure" | "PingAgentDown";

/** One region's check: `attempts` counts the tries, the first plus any retries. */
export type CheckResult = { region: Region; up: boolean; latencyMs: number; reason: Reason; slow: boolean; at: number; attempts: number };
export type RegionView = { region: Region; state: RegionState; slow: boolean; reason: Reason | "pending" | "unreachable"; latencyMs: number | null; stale: boolean; reporting: boolean };

/**
 * Each rule's `for:`, in checks of 30 s. The check that first sees the condition starts the clock at zero, so
 * the rule fires at the check this many later: `for: 1m` at the third one.
 */
export const alertFor: Record<AlertName, number> = { TargetDown: 2, TargetSlow: 10, TargetRegionalFailure: 10, PingAgentDown: 4 };
export const alertSeverity: Record<AlertName, "critical" | "warning"> = { TargetDown: "critical", TargetSlow: "warning", TargetRegionalFailure: "warning", PingAgentDown: "warning" };

/** `pendingFor`: how many checks in a row have seen the condition, the first included. */
export type AlertState = { name: AlertName; pendingFor: number; firing: boolean; muted: boolean };

export type Tick = {
  /** Checks since the run began; each is 30 s. */
  n: number;
  results: CheckResult[];
  views: RegionView[];
  verdict: Verdict;
  headline: string;
  alerts: AlertState[];
};

/** The page's usual times: quick pages wobble around 0.2 s, the slow page sits at 1.2–1.8 s. */
export const QUICK_MS = 210;
export const SLOW_MS = 1500;
function pageTime(behaviour: PageBehaviour, region: Region, n: number) {
  const wobble = [0, 34, -22, 51, -9, 18, -40, 27][(n + (region === "lab-b" ? 3 : 0)) % 8];
  if (behaviour === "slow") return SLOW_MS + wobble * 6;
  if (behaviour === "error") return 12 + Math.abs(wobble) / 4;
  return QUICK_MS + wobble;
}

function check(conditions: UptimeConditions, region: Region, n: number): CheckResult | null {
  if (region === "lab-b" && conditions.agent === "stopped") return null;
  const affected = conditions.scope === "both" || region === "lab-b";
  const behaviour: PageBehaviour = affected ? conditions.page : "quick";
  const latencyMs = Math.round(pageTime(behaviour, region, n));
  // Both failures are retryable, so the agent tries twice more before it records one.
  const attempts = 1 + CHECK_RETRIES;
  if (behaviour === "error") return { region, up: false, latencyMs, reason: "http_5xx", slow: false, at: n, attempts };
  if (behaviour === "wrong-content") return { region, up: false, latencyMs, reason: "body_mismatch", slow: false, at: n, attempts };
  return { region, up: true, latencyMs, reason: "ok", slow: latencyMs > DEGRADED_AFTER_MS, at: n, attempts: behaviour === "hiccup" ? 2 : 1 };
}

/** The status page's view of a region: this check's result, or unknown when its agent can't be reached. */
function regionView(region: Region, now: CheckResult | null): RegionView {
  if (!now) return { region, state: "unknown", slow: false, reason: "unreachable", latencyMs: null, stale: false, reporting: false };
  return { region, state: now.up ? "up" : "down", slow: now.slow, reason: now.reason, latencyMs: now.latencyMs, stale: false, reporting: true };
}

/** The majority verdict over fresh regions, as `target_status` computes it. */
export function verdictOf(views: RegionView[]): Verdict {
  const fresh = views.filter((view) => view.state !== "unknown");
  if (!fresh.length) return "unknown";
  const down = fresh.filter((view) => view.state === "down").length;
  if (down * 2 > fresh.length) return "down";
  const up = fresh.filter((view) => view.state === "up");
  return up.filter((view) => view.slow).length * 2 > up.length ? "slow" : "up";
}

/** The status page's headline for one target. */
export const headlineOf: Record<Verdict, string> = { up: "Yup.", slow: "Yup… mostly.", down: "Nope.", unknown: "Hold on…" };

/** Runs the page for `count` checks under the conditions, each check after the last. */
export function runUptime(conditions: UptimeConditions, count: number, from: Tick[] = []): Tick[] {
  const ticks = [...from];
  for (let i = 0; i < count; i++) {
    const n = (ticks.at(-1)?.n ?? -1) + 1;
    const previous = ticks.at(-1);
    const now = regions.map((region) => check(conditions, region, n));
    const results = now.filter((result): result is CheckResult => result !== null);
    const views = regions.map((region, index) => regionView(region, now[index]));
    const verdict = verdictOf(views);
    // The alert rules vote from each region's last result within the lookback, so a silent agent's
    // last word still counts there for 2 minutes after the status page has dropped it.
    const votes = regions.flatMap((region, index) => {
      if (now[index]) return [now[index]!];
      for (let t = ticks.length - 1; t >= 0 && n - ticks[t].n <= ALERT_LOOKBACK_CHECKS; t--) {
        const hit = ticks[t].results.find((result) => result.region === region);
        if (hit) return [hit];
      }
      return [];
    });
    const regionsUp = votes.filter((vote) => vote.up).length;
    const quorumUp = regionsUp * 2 >= votes.length;
    const reporting = views.filter((view) => view.reporting).length;
    const holds: Record<AlertName, boolean> = {
      TargetDown: votes.length > 0 && !quorumUp,
      TargetSlow: votes.filter((vote) => vote.slow).length * 2 > regionsUp,
      TargetRegionalFailure: votes.length > 0 && quorumUp && regionsUp < votes.length,
      PingAgentDown: reporting < views.length && reporting > 0,
    };
    const pending = (Object.keys(alertFor) as AlertName[]).map((name) => ({ name, pendingFor: holds[name] ? (previous?.alerts.find((alert) => alert.name === name)?.pendingFor ?? 0) + 1 : 0 }));
    const fires = (name: AlertName) => (pending.find((alert) => alert.name === name)!.pendingFor > alertFor[name]);
    // A target that is down mutes its slow and regional alerts.
    const alerts = pending.map(({ name, pendingFor }) => ({ name, pendingFor, firing: fires(name), muted: fires(name) && fires("TargetDown") && (name === "TargetSlow" || name === "TargetRegionalFailure") }));
    ticks.push({ n, results, views, verdict, headline: headlineOf[verdict], alerts });
  }
  return ticks;
}

/** The alerts that are firing and not muted, most serious first. */
export const firing = (tick: Tick) => tick.alerts.filter((alert) => alert.firing && !alert.muted).sort((a, b) => (alertSeverity[a.name] === "critical" ? -1 : 0) - (alertSeverity[b.name] === "critical" ? -1 : 0));

/** Clock time for a check, 30 s apart from 10:40:00. */
export function clockOf(n: number) {
  const seconds = 10 * 3600 + 40 * 60 + n * CHECK_INTERVAL_S;
  const hh = Math.floor(seconds / 3600);
  const mm = Math.floor((seconds % 3600) / 60);
  const ss = seconds % 60;
  return `${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

/* ------------------------------------------------------------- Comparison */

/**
 * A health-only monitor watching from one region (lab-b): it sees only whether that one check
 * answered, counts missing data as down, and pages on the first failure.
 */
export type NaiveView = { says: "up" | "down"; pages: boolean; why: string };

export function naiveView(tick: Tick): NaiveView {
  const lab = tick.views.find((view) => view.region === "lab-b")!;
  if (lab.state === "unknown") return { says: "down", pages: true, why: "No data from its one region, so it reports the page down and pages." };
  if (lab.state === "down") return { says: "down", pages: true, why: tick.verdict === "down" ? "Its one check failed, so it pages." : "Its one region failed, so it pages, though the page works elsewhere." };
  return { says: "up", pages: false, why: lab.slow || tick.verdict === "slow" ? "The page answered, so it says up, while visitors wait." : "The page answered, so it says up." };
}

export type NaiveTally = { unseenSlow: number; falsePages: number; missingAsDown: number };

/** What the comparison got wrong over a run, check by check. */
export function naiveTally(ticks: Tick[]): NaiveTally {
  let unseenSlow = 0;
  let falsePages = 0;
  let missingAsDown = 0;
  for (const tick of ticks) {
    const view = naiveView(tick);
    const lab = tick.views.find((item) => item.region === "lab-b")!;
    if (view.says === "up" && tick.verdict === "slow") unseenSlow++;
    if (view.pages && tick.verdict !== "down") {
      if (lab.state === "unknown") missingAsDown++;
      else falsePages++;
    }
  }
  return { unseenSlow, falsePages, missingAsDown };
}

/* ------------------------------------------------------------------ Story */

export const toUptimeConditions = (conditions: Record<string, string>): UptimeConditions => ({
  page: (["quick", "slow", "error", "wrong-content"].includes(conditions.page) ? conditions.page : "slow") as PageBehaviour,
  scope: conditions.scope === "lab-b" ? "lab-b" : "both",
  agent: conditions.agent === "stopped" ? "stopped" : "reporting",
});

/** The case's story: twelve checks (six minutes), long enough for every alert's `for:` to pass. */
export const STORY_CHECKS = 12;
