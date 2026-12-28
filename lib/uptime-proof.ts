import { type CodeExcerpt } from "./pay-rounds";

/** The repo at the commit these excerpts were read from, so every link shows the same lines. */
export const IYUP_REPO = "https://github.com/fattah247/iYup/blob/a4b5b6a6745e348d2974efd87a08bf209a887d66";
export const iyupCodeLink = (file: string, from: number, to = from) => `${IYUP_REPO}/${file}#L${from}${to > from ? `-L${to}` : ""}`;

const PROBE = "services/ping-agent/probe.go";
const SNAPSHOT = "services/api-gateway/snapshot.py";
const RULES = "config/alert.rules.yml";

/** How many tries a check gets. */
export const triesExcerpt: CodeExcerpt = {
  file: PROBE,
  from: 107,
  lines: ["attempts := 1 + c.t.Retries", "for attempt := 1; attempt <= attempts; attempt++ {"],
};

/** The check: retry what a retry might change, then mark an up but slow answer. */
export const retryExcerpt: CodeExcerpt = {
  file: PROBE,
  from: 121,
  lines: [
    "    if res.Up || !retryable[res.Reason] {",
    "        break",
    "    }",
    "    if attempt < attempts {",
    "        log.Printf(\"[RETRY] %s attempt=%d/%d reason=%s %s\", c.t.ID, attempt, attempts, res.Reason, describeFailure(res))",
    "    }",
    "}",
    "res.Degraded = res.Up && c.t.DegradedAfter > 0 && res.Latency > c.t.DegradedAfter",
  ],
};

/** The target's verdict: a majority of the regions with fresh data. */
export const verdictExcerpt: CodeExcerpt = {
  file: SNAPSHOT,
  from: 231,
  lines: [
    "fresh = [r for r in regions if r[\"state\"] != STATE_UNKNOWN]",
    "down = [r for r in fresh if r[\"state\"] == STATE_DOWN]",
    "up = [r for r in fresh if r[\"state\"] == STATE_UP]",
    "",
    "if not regions:",
    "    state, reason, rep = STATE_UNKNOWN, \"not_monitored\", None",
    "elif not fresh:",
    "    rep = regions[0]",
    "    state, reason = STATE_UNKNOWN, rep[\"reason\"]",
    "elif len(down) * 2 > len(fresh):",
  ],
};

/** No majority is down, so the target is up. */
export const upExcerpt: CodeExcerpt = { file: SNAPSHOT, from: 249, lines: ["    state, reason = STATE_UP, rep[\"reason\"]"] };

const rule = (from: number, name: string, expr: string, holdFor: string, severity: string): CodeExcerpt => ({
  file: RULES,
  from,
  lines: [`- alert: ${name}`, `  expr: ${expr}`, `  for: ${holdFor}`, "  labels:", `    severity: ${severity}`],
});

export const rules = {
  TargetDown: rule(50, "TargetDown", "iyup:target_up:quorum == 0", "1m", "critical"),
  TargetRegionalFailure: rule(64, "TargetRegionalFailure", "iyup:target_up:quorum == 1 and iyup:target_regions_up:count < iyup:target_regions:count", "5m", "warning"),
  TargetSlow: rule(77, "TargetSlow", "iyup:target_degraded:quorum == 1", "5m", "warning"),
  PingAgentDown: rule(197, "PingAgentDown", "up{job=\"ping-agent\"} == 0 and on () sum(up{job=\"ping-agent\"}) > 0", "2m", "warning"),
};
