import { describe, expect, it } from "vitest";
import { ALERT_LOOKBACK_CHECKS, alertFor, CHECK_INTERVAL_S, CHECK_RETRIES, DEGRADED_AFTER_MS, firing, naiveTally, naiveView, runUptime, verdictOf, type RegionView } from "./uptime";
import { projectScenario } from "./scenarios";

const view = (state: RegionView["state"], slow = false): RegionView => ({ region: "lab-a", state, slow, reason: "ok", latencyMs: 200, stale: false, reporting: true });

describe("uptime (iYup's agents, verdict and alert rules)", () => {
  it("decides the verdict by majority of fresh regions, with a tie counting as up (snapshot.py target_status)", () => {
    expect(verdictOf([view("down"), view("down")])).toBe("down");
    expect(verdictOf([view("up"), view("down")])).toBe("up");
    expect(verdictOf([view("up", true), view("up", true)])).toBe("slow");
    expect(verdictOf([view("up", true), view("up")])).toBe("up");
    expect(verdictOf([view("unknown"), view("unknown")])).toBe("unknown");
    expect(verdictOf([view("unknown"), view("down")])).toBe("down");
  });

  it("marks a check slow against the page's own limit and fires TargetSlow only after five minutes of it", () => {
    const ticks = runUptime({ page: "slow", scope: "both", agent: "reporting" }, 12);
    expect(ticks[0].views.every((item) => item.slow && (item.latencyMs ?? 0) > DEGRADED_AFTER_MS)).toBe(true);
    expect(ticks[0].headline).toBe("Yup… mostly.");
    expect(ticks.findIndex((tick) => firing(tick).some((alert) => alert.name === "TargetSlow"))).toBe(alertFor.TargetSlow);
  });

  it("pages TargetDown after a minute down in both regions, and mutes the slow and regional alerts while it fires", () => {
    const ticks = runUptime({ page: "error", scope: "both", agent: "reporting" }, 12);
    expect(ticks.at(-1)!).toMatchObject({ verdict: "down", headline: "Nope." });
    expect(ticks.findIndex((tick) => firing(tick).some((alert) => alert.name === "TargetDown"))).toBe(alertFor.TargetDown);
    expect(firing(ticks.at(-1)!).map((alert) => alert.name)).toEqual(["TargetDown"]);
  });

  it("keeps a failure seen from one region a warning, not an outage", () => {
    const last = runUptime({ page: "error", scope: "lab-b", agent: "reporting" }, 12).at(-1)!;
    expect(last.verdict).toBe("up");
    expect(firing(last).map((alert) => alert.name)).toEqual(["TargetRegionalFailure"]);
    expect(last.views.find((item) => item.region === "lab-b")).toMatchObject({ state: "down", reason: "http_5xx" });
  });

  it("treats a silent agent's region as unknown, never down, and decides from the region that reports", () => {
    const ticks = runUptime({ page: "quick", scope: "both", agent: "stopped" }, 6);
    const last = ticks.at(-1)!;
    expect(last.views.find((item) => item.region === "lab-b")!.state).toBe("unknown");
    expect(last.verdict).toBe("up");
    expect(ticks.findIndex((tick) => firing(tick).some((alert) => alert.name === "PingAgentDown"))).toBe(alertFor.PingAgentDown);
  });

  it("drops an agent the status page can't reach from the vote at once (fetch_snapshots), while the alerts keep its last result for 2 minutes", () => {
    // lab-b finds the page closed, then its agent stops.
    const closed = runUptime({ page: "error", scope: "lab-b", agent: "reporting" }, 2);
    const ticks = runUptime({ page: "error", scope: "lab-b", agent: "stopped" }, 6, closed).slice(2);
    expect(ticks[0].views.find((item) => item.region === "lab-b")).toMatchObject({ state: "unknown", reason: "unreachable", reporting: false, stale: false });
    expect(ticks.every((tick) => tick.verdict === "up")).toBe(true);
    const regional = ticks.map((tick) => tick.alerts.find((alert) => alert.name === "TargetRegionalFailure")!.pendingFor > 0);
    // last_over_time(ping_up[2m]): lab-b's last "down" counts while it is at most 2 minutes old.
    expect(regional).toEqual(ticks.map((tick) => tick.n - 1 <= ALERT_LOOKBACK_CHECKS));
    expect(regional.slice(0, 3)).toEqual([true, true, true]);
    expect(regional.at(-1)).toBe(false);
  });

  it("retries a closed page or wrong content twice before reporting it, and a working page not at all (probe.go retryable)", () => {
    const attempts = (page: "quick" | "slow" | "error" | "wrong-content") => runUptime({ page, scope: "both", agent: "reporting" }, 1)[0].results.map((result) => result.attempts);
    expect(attempts("error")).toEqual([1 + CHECK_RETRIES, 1 + CHECK_RETRIES]);
    expect(attempts("wrong-content")).toEqual([3, 3]);
    expect(attempts("quick")).toEqual([1, 1]);
    expect(attempts("slow")).toEqual([1, 1]);
  });

  it("fires TargetDown as iYup's own rule test has it: down from 0:30, no alert at 1:00, an alert at 2:00", () => {
    // config/alert.rules.test.yml: values '1 1 0x20' at 15 s, eval_time 1m and 2m.
    const up = runUptime({ page: "quick", scope: "both", agent: "reporting" }, 1);
    const ticks = runUptime({ page: "error", scope: "both", agent: "reporting" }, 4, up);
    expect(ticks.map((tick) => firing(tick).map((alert) => alert.name))).toEqual([[], [], [], ["TargetDown"], ["TargetDown"]]);
  });

  it.each([
    ["TargetDown", { page: "error", scope: "both", agent: "reporting" }, 60],
    ["TargetSlow", { page: "slow", scope: "both", agent: "reporting" }, 5 * 60],
    ["TargetRegionalFailure", { page: "error", scope: "lab-b", agent: "reporting" }, 5 * 60],
    ["PingAgentDown", { page: "quick", scope: "both", agent: "stopped" }, 2 * 60],
  ] as const)("fires %s once its condition has held for the whole `for:`, not a check sooner", (name, conditions, seconds) => {
    const first = runUptime(conditions, 14).findIndex((tick) => firing(tick).some((alert) => alert.name === name));
    expect(first * CHECK_INTERVAL_S).toBe(seconds);
  });

  it("counts a check as up when its second try works (probe_test.go TestCheckRecoversOnRetry)", () => {
    const [tick] = runUptime({ page: "hiccup", scope: "lab-b", agent: "reporting" }, 1);
    expect(tick.results.map(({ attempts, up }) => ({ attempts, up }))).toEqual([{ attempts: 1, up: true }, { attempts: 2, up: true }]);
    expect(tick).toMatchObject({ verdict: "up", headline: "Yup." });
    expect(tick.alerts.every((alert) => alert.pendingFor === 0)).toBe(true);
  });

  it("shows, beside it, what a health-only monitor in one region would have said", () => {
    expect(naiveView(runUptime({ page: "slow", scope: "both", agent: "reporting" }, 1)[0])).toMatchObject({ says: "up", pages: false });
    expect(naiveTally(runUptime({ page: "error", scope: "lab-b", agent: "reporting" }, 4)).falsePages).toBe(4);
    expect(naiveTally(runUptime({ page: "quick", scope: "both", agent: "stopped" }, 3)).missingAsDown).toBe(3);
    expect(projectScenario("iyup", {}, "designed").find((node) => node.id === "alert")?.value).toBe("TargetSlow · NOTIFY");
    expect(projectScenario("iyup", {}, "baseline").find((node) => node.id === "alert")?.value).toBe("SAYS UP WHILE SLOW");
    expect(projectScenario("iyup", { page: "error", scope: "lab-b" }, "baseline").find((node) => node.id === "alert")?.value).toBe("FALSE PAGE");
  });
});
