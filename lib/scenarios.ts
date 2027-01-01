import { readableOutcome } from "./instruments";
import { PAYOUT_NET, paymentStory, playBoth } from "./payment-flow";
import { alertSeverity, DEGRADED_AFTER_MS, firing, naiveTally, naiveView, runUptime, STORY_CHECKS, toUptimeConditions } from "./uptime";

export type ScenarioSlug = "payflow" | "iyup" | "trustgate";
export type ProjectionMode = "baseline" | "designed";
export type NodeTone = "neutral" | "designed" | "confirmed" | "uncertain" | "adverse";

export type Conditions = Record<string, string>;

export type ProjectionNode = {
  id: string;
  label: string;
  value: string;
  detail: string;
  tone: NodeTone;
};

export type ScenarioControl = {
  key: string;
  label: string;
  options: Array<{ label: string; value: string }>;
};

export type Evidence = {
  src: string;
  alt: string;
  caption: string;
  focus: string;
  /** The small picture's width by its height, so its frame has this shape before it loads. */
  shape: string;
};

/** The picture at 800 pixels on its longest side, for lists. The full one opens when it is chosen. */
export const smallPicture = (src: string) => src.replace(/\.webp$/, "-small.webp");

export type Scenario = {
  category: string;
  shortcutLabel: string;
  slug: ScenarioSlug;
  number: string;
  shortTitle: string;
  title: string;
  consequence: string;
  /** The question the case answers, asked the way a visitor would ask it, and the key that opens it. */
  question: string;
  play: string;
  /** What the project does about it, then the rest of its rules: each fact once. */
  lead: string;
  rules: string;
  repo: string;
  technology: string;
  /**
   * The repo's system (`designedLabel`) and the comparison it is set against (`baselineLabel`). The
   * comparison is a naive system the site models to show what the repo's rules prevent; it is never
   * a mode of the repo, so the simulators run only the repo's rules and show the comparison beside them.
   */
  baselineLabel?: string;
  designedLabel?: string;
  outcome: string;
  /** iYup's Result comes from its model; Payflow's and TrustGate's are written out (`writtenResults`). */
  outcomeNodeId?: string;
  dependencies?: Record<string, string[]>;
  controls: ScenarioControl[];
  defaults: Conditions;
  evidence: Evidence[];
  limitation: string;
};

export const scenarios: Scenario[] = [
  {
    slug: "payflow",
    category: "Payment reliability",
    shortcutLabel: "Payment case",
    number: "01",
    shortTitle: "The card was tapped twice",
    title: "The card was tapped twice for the same order",
    consequence: "The first tap had already worked. The second must not charge the customer again.",
    question: "Tap the card twice. Do you pay twice?",
    play: "Break the payment",
    lead: "Payflow finds the first payment and gives it back, so the customer pays once.",
    rules: "A wrong amount waits for a person. A payout counts only when the bank statement shows it.",
    repo: "https://github.com/fattah247/payflow-reliability",
    technology: "Java 21 · Spring Boot · PostgreSQL · Flyway · Prometheus · Docker",
    designedLabel: "Payflow",
    baselineLabel: "A checkout without payment keys (comparison)",
    outcome: "A second tap for the same order gets the first payment back, so the customer is charged once.",
    outcomeNodeId: "money",
    dependencies: {
      delivery: ["event", "inbox", "payment", "money"],
      amount: ["event", "inbox", "payment", "money"],
      bank: ["payout", "money"],
    },
    defaults: {
      delivery: "duplicate",
      amount: "matches",
      bank: "landed",
    },
    controls: [
      {
        key: "delivery",
        label: "Provider delivery",
        options: [
          { label: "One delivery", value: "once" },
          { label: "Same event twice", value: "duplicate" },
          { label: "Late AUTHORIZED", value: "out-of-order" },
        ],
      },
      {
        key: "amount",
        label: "Amount",
        options: [
          { label: "Matches", value: "matches" },
          { label: "Disagrees", value: "differs" },
        ],
      },
      {
        key: "bank",
        label: "Bank statement",
        options: [
          { label: "Credit arrives", value: "landed" },
          { label: "No credit", value: "missing" },
        ],
      },
    ],
    evidence: [
      {
        src: "/projects/payflow/04-idempotency-replay.webp",
        shape: "800 / 440",
        alt: "Payflow idempotency scenario output: a first request creates a payment, the same key and payload returns the same payment ID marked as replayed, the same key with a different payload is rejected, and eight identical requests in parallel end in one payment ID",
        caption: "The same request sent again gets the first payment back. Eight sent at once still make one payment, and a reused key with a different request is refused.",
        focus: "One payment, however many tries",
      },
      {
        src: "/projects/payflow/05-duplicate-webhook-ignored.webp",
        shape: "800 / 524",
        alt: "Payflow duplicate-webhook scenario output: a redelivery, a restated status and a late authorization all absorbed, and ten parallel deliveries applied once with one transaction, one ledger journal and no review cases",
        caption: "Ten parallel deliveries apply once: one provider transaction, one ledger journal, no review cases. A restated status under a new ID and a late authorization are absorbed too.",
        focus: "Applied once; repeats acknowledged",
      },
      {
        src: "/projects/payflow/16-three-way-reconciliation.webp",
        shape: "800 / 519",
        alt: "Payflow bank-reconciliation scenario output: the provider's report alone reconciles nothing, the payout stays in transit until a bank credit matches its reference, amount and value date, and only then are the payments reconciled",
        caption: "The provider's report alone reconciles nothing. The payout lands only when a bank credit matches its reference, amount and value date, gross minus the fee equals what arrived (750,000 − 2,250 = 747,750 IDR), and only then are the payments reconciled.",
        focus: "Landed only on a matching bank credit",
      },
      {
        src: "/projects/payflow/23-chaos-money-rules.webp",
        shape: "800 / 752",
        alt: "Payflow chaos scenario output: a seeded run of 150 steps with lost and doubled webhooks, provider timeouts, racing payouts, bank faults, slowness and risky devices, after which all twelve money rules hold",
        caption: "A seeded run of 150 steps throws lost and doubled webhooks, provider timeouts, racing payouts, bank faults, slowness and risky devices at the running app. Afterwards all twelve money rules hold, including balanced books and payouts sent once.",
        focus: "Twelve money rules hold under chaos",
      },
    ],
    limitation:
      "This public case is built from common payment engineering practice; it does not represent the systems, code, or business rules of any employer, past or present. The provider, the bank and the customers are simulated, with one currency per payout, and payouts stop at the settlement account.",
  },
  {
    slug: "iyup",
    category: "Service observability",
    shortcutLabel: "Service case",
    number: "02",
    shortTitle: "The service was up, but getting slower",
    title: "The service was up, but getting slower",
    consequence: "A page that still answers but makes visitors wait needs a warning, and a page failing in one place is not an outage.",
    question: "The shop opens slowly. Does anyone notice?",
    play: "Break the shop",
    lead: "iYup warns about the slow page before anyone calls it an outage.",
    rules: "Two places vote on every check. Slow has to last five minutes before it warns, and down one minute.",
    repo: "https://github.com/fattah247/iYup",
    technology: "Go · Prometheus · Alertmanager · Grafana · Python · Helm",
    designedLabel: "iYup",
    baselineLabel: "A health-only monitor in one place (comparison)",
    outcome: "A slow page raises a warning before anyone calls it an outage, and one place failing stays a warning.",
    outcomeNodeId: "alert",
    dependencies: {
      page: ["checks", "verdict", "headline", "alert"],
      scope: ["checks", "verdict", "alert"],
      agent: ["checks", "verdict", "alert"],
    },
    defaults: {
      page: "slow",
      scope: "both",
      agent: "reporting",
    },
    controls: [
      {
        key: "page",
        label: "The page",
        options: [
          { label: "Quick", value: "quick" },
          { label: "Slow", value: "slow" },
          { label: "Answers 503", value: "error" },
          { label: "Wrong content", value: "wrong-content" },
        ],
      },
      {
        key: "scope",
        label: "Where",
        options: [
          { label: "Both regions", value: "both" },
          { label: "Only lab-b", value: "lab-b" },
        ],
      },
      {
        key: "agent",
        label: "lab-b's agent",
        options: [
          { label: "Reporting", value: "reporting" },
          { label: "Stopped", value: "stopped" },
        ],
      },
    ],
    evidence: [
      {
        src: "/projects/iyup/grafana-dashboard.webp",
        shape: "800 / 382",
        alt: "iYup Grafana dashboard, Right now: 8 targets up, 3 down, 1 slow, none stale, 6 alerts firing, and a table of targets with their state, last result, failing regions, latency and error budget left",
        caption: "The dashboard opens on right now: 8 up, 3 down, 1 slow, nothing stale. Each target shows its state, the reason for its last result, and how many places see it failing.",
        focus: "What is down or slow, and why",
      },
      {
        src: "/projects/iyup/status-page.webp",
        shape: "800 / 292",
        alt: "iYup status page: a regional outage target still up while failing from one of two regions, and a slow page still up but marked slow at 1.57 seconds against a 1.00 second threshold",
        caption: "A slow page stays up but is marked slow: 1.57 s against its 1.00 s threshold. A failure seen from one of two places, which iYup calls regions, is a warning, not an outage.",
        focus: "Slow is not down; one place is not an outage",
      },
      {
        src: "/projects/iyup/status-api.webp",
        shape: "798 / 800",
        alt: "iYup status API output: overall status degraded with 7 up, 3 down, 0 unknown, 1 slow and 1 in maintenance, then each target's state, reason, and what each region saw",
        caption: "The status API reports one verdict (degraded: 7 up, 3 down, 1 slow, 1 in maintenance) and, for each target, its state, its reason, and what each place saw.",
        focus: "Each target's verdict, place by place",
      },
      {
        src: "/projects/iyup/prometheus-targets.webp",
        shape: "800 / 514",
        alt: "Prometheus targets page: the API gateway and both regions' ping agents being scraped, all up",
        caption: "Prometheus scrapes both places' agents and the API, so missing data reads as unknown, never as down or as zero.",
        focus: "Collection state at the scrape boundary",
      },
    ],
    limitation:
      "The demo's two places run on one machine, and useful production thresholds still require real traffic history and service objectives.",
  },
  {
    slug: "trustgate",
    category: "Android device trust",
    shortcutLabel: "Device case",
    number: "03",
    shortTitle: "The total changed after signing",
    title: "Someone changed the total after the payment was signed",
    consequence: "The phone signed 1,250, but 12,500 arrived. The server noticed and refused it.",
    question: "Change the total after signing. Does it still pass?",
    play: "Fool the server",
    lead: "TrustGate's server checks the signature and refuses the payment.",
    rules: "The phone signs every payment with a key that never leaves it. If anything changes after that, the signature no longer fits.",
    repo: "https://github.com/fattah247/trustgate-android",
    technology: "Kotlin · Android Keystore · BiometricPrompt · Jetpack Compose",
    designedLabel: "TrustGate",
    baselineLabel: "A server that doesn't check the signature (comparison)",
    outcome: "A changed or late payment is refused, and a copied one is charged only once.",
    controls: [],
    defaults: {},
    evidence: [
      {
        src: "/projects/trustgate/07-what-was-sent.webp",
        shape: "360 / 800",
        alt: "TrustGate Android, What was sent: who signed the request and when, its one-time code and charge-once key, and the payment's body with the amount",
        caption: "What the phone signed, field by field. Change any of it and the server refuses the payment.",
        focus: "What the phone signs",
      },
      {
        src: "/projects/trustgate/11-device-keys.webp",
        shape: "360 / 800",
        alt: "TrustGate Android Request signing screen: the device key and the step-up key, each with its attestation verified, where it lives, the boot state and the bootloader state",
        caption: "Every request is signed by a P-256 key in Android Keystore. The step-up key signs only after biometrics or the screen lock, and the backend reads each key's attestation: where it lives and the device's boot state.",
        focus: "Keys that never leave the device",
      },
      {
        src: "/projects/trustgate/06-lab-attacks-stopped.webp",
        shape: "360 / 800",
        alt: "TrustGate Android Lab tab after four attacks, each marked Stopped: a replayed request refused as already used, a changed amount refused as changed after signing, a late request refused as too late, and six payments at once with three paid and the rest refused as too many",
        caption: "The app attacks its own reference backend with the same four moves as the case above, and shows the reason each one was refused.",
        focus: "Four attacks, all stopped",
      },
      {
        src: "/projects/trustgate/07-security-event-log.webp",
        shape: "360 / 800",
        alt: "TrustGate Android Activity log: the reference verifier rejecting a late, an edited, and a replayed request, and the signals found",
        caption: "Device checks, gate decisions, and the verifier's reasons for accepting or rejecting each request leave a readable local trail.",
        focus: "Why each request was accepted or rejected",
      },
    ],
    limitation:
      "Client-side checks raise the cost of abuse but cannot prove device integrity. The development server accepts made-up Play Integrity answers so it can run on an emulator; the strict one requires Google's.",
  },
];

export function getScenario(slug: string) {
  return scenarios.find((scenario) => scenario.slug === slug);
}

export function resolveScenarioConditions(
  scenario: Scenario | ScenarioSlug,
  conditions?: Conditions,
): Conditions {
  const definition = typeof scenario === "string" ? getScenario(scenario) : scenario;
  if (!definition) return {};

  const resolved = { ...definition.defaults };
  for (const control of definition.controls) {
    const candidate = conditions?.[control.key];
    if (typeof candidate === "string" && control.options.some((option) => option.value === candidate)) {
      resolved[control.key] = candidate;
    }
  }
  return resolved;
}

const node = (
  id: string,
  label: string,
  value: string,
  detail: string,
  tone: NodeTone = "neutral",
): ProjectionNode => ({ id, label, value, detail, tone });

export function projectScenario(
  scenario: Exclude<ScenarioSlug, "trustgate">,
  conditions: Conditions,
  mode: ProjectionMode,
): ProjectionNode[] {
  const resolvedConditions = resolveScenarioConditions(scenario, conditions);

  if (scenario === "payflow") {
    // The case's story through Payflow's rules (designed) and through the comparison (baseline).
    const { flow, naive } = playBoth(paymentStory(resolvedConditions));
    const repo = mode === "designed";
    const captures = flow.journals.filter((journal) => journal === "CAPTURE").length;
    const deliveries = flow.entries.filter((entry) => entry.event).length;
    const held = flow.entries.some((entry) => entry.outcome === "SENT_TO_REVIEW");
    const money = repo
      ? (flow.status === "RECONCILED" ? "RECONCILED" : flow.payout === "BROKEN" ? "BREAK OPEN" : flow.status)
      : naive.wrongAmount ? "WRONG AMOUNT ACCEPTED" : naive.captures > 1 ? "CAPTURED TWICE" : naive.overwritten ? "STATUS OVERWRITTEN" : naive.reconciledWithoutBank && resolvedConditions.bank === "missing" ? "RECONCILED WITHOUT THE BANK" : "RECONCILED";
    return [
      node("event", "Provider events", `${deliveries} ${deliveries === 1 ? "DELIVERY" : "DELIVERIES"}`, resolvedConditions.delivery === "duplicate" ? "The same event arrives again, then the same status under a new id." : resolvedConditions.delivery === "out-of-order" ? "An AUTHORIZED arrives after the capture." : "One delivery of the payment's success.", resolvedConditions.delivery === "once" ? "neutral" : "uncertain"),
      node("inbox", "Event inbox", repo ? "EVERY EVENT RECORDED" : "NONE", repo ? "Each event id gets one outcome; a repeat is answered, not run again." : "Every delivery runs the payment path.", repo ? "designed" : resolvedConditions.delivery === "once" ? "neutral" : "adverse"),
      node("payment", "Payment", repo ? (held ? "HELD, THEN RELEASED" : `${captures} CAPTURE`) : `${naive.captures} ${naive.captures === 1 ? "CAPTURE" : "CAPTURES"}`, repo ? (held ? "A wrong amount waited for a person before anything was captured." : "The money is captured once.") : naive.captures > 1 ? "Each repeat captures the money again." : "The money is captured.", repo ? "confirmed" : naive.captures > 1 || naive.wrongAmount ? "adverse" : "neutral"),
      node("payout", "Payout", repo ? flow.payout.replace("_", " ") : "SENT", repo ? (flow.payout === "LANDED" ? `${PAYOUT_NET.toLocaleString("en-US")} IDR credited with the payout's reference.` : "Every statement through the value date window is in, and no credit came.") : "Counted as paid once the provider reports it.", repo ? (flow.payout === "LANDED" ? "confirmed" : "adverse") : "neutral"),
      node("money", "Reconciled", money, repo ? (flow.status === "RECONCILED" ? "The provider's report and the bank both agree." : "The payment stays paid out, with a break for treasury.") : "The provider's word is taken as the money.", money === "RECONCILED" ? "confirmed" : repo ? "uncertain" : "adverse"),
    ];
  }

  // The story's twelve checks (six minutes) through iYup's rules, and the comparison's view of them.
  const uptime = toUptimeConditions(resolvedConditions);
  const ticks = runUptime(uptime, STORY_CHECKS);
  const last = ticks.at(-1)!;
  const repo = mode === "designed";
  const fired = firing(last);
  const naive = naiveView(last);
  const tally = naiveTally(ticks);
  const top = fired[0];
  const alert = repo
    ? (top ? `${top.name} · ${alertSeverity[top.name] === "critical" ? "PAGE" : "NOTIFY"}` : "QUIET")
    : naive.pages ? (last.verdict === "down" ? "PAGE" : "FALSE PAGE") : last.verdict === "slow" ? "SAYS UP WHILE SLOW" : "QUIET";
  return [
    node("checks", "Checks", last.views.map((view) => `${view.region} ${view.state === "unknown" ? "unknown" : view.slow ? "slow" : view.state}`).join(" · ").toUpperCase(), last.views.map((view) => `${view.region}: ${view.latencyMs === null ? "no fresh result" : `${(view.latencyMs / 1000).toFixed(2)} s, ${view.reason}`}`).join("; "), last.views.some((view) => view.state !== "up" || view.slow) ? "uncertain" : "neutral"),
    node("verdict", "Verdict", repo ? last.verdict.toUpperCase() : naive.says.toUpperCase(), repo ? "The majority of fresh regions; a tie counts as up." : "One region's answer, with speed not looked at.", repo ? (last.verdict === "up" ? "confirmed" : last.verdict === "down" ? "adverse" : "uncertain") : naive.says !== (last.verdict === "down" ? "down" : "up") || last.verdict === "slow" ? "adverse" : "neutral"),
    node("headline", "Status page", repo ? last.headline : naive.says === "up" ? "Up" : "Down", repo ? "The status page's own words." : "What a health-only page would say.", "neutral"),
    node("alert", "Alert", alert, repo ? (top ? `After its condition held for ${top.name === "TargetDown" ? "1 minute" : top.name === "PingAgentDown" ? "2 minutes" : "5 minutes"}.` : `No check passed the ${DEGRADED_AFTER_MS / 1000} s limit for long enough.`) : naive.why, repo ? (top && alertSeverity[top.name] === "critical" ? "adverse" : top ? "uncertain" : "confirmed") : tally.falsePages || tally.missingAsDown || tally.unseenSlow ? "adverse" : "neutral"),
  ];
}

/**
 * TrustGate's Result. The server's check is asynchronous and the Result shows at once, so these are
 * written out; `lab.test.ts` sends the changed total to the paying address and holds them true.
 */
export const trustgateResult: Record<ProjectionMode, string> = {
  baseline: "Charges 12,500",
  designed: "Refused, nothing charged",
};

/**
 * Payflow's Result: the game's "Paying twice" through the repo's rules, and the same two taps sent
 * without a key, so each is a new request. `pay-tap.test.ts` holds both true.
 */
export const payflowResult: Record<ProjectionMode, string> = {
  baseline: "Charged twice",
  designed: "Charged once",
};

const writtenResults: Partial<Record<ScenarioSlug, Record<ProjectionMode, string>>> = { payflow: payflowResult, trustgate: trustgateResult };

/** How the case's story ends in the comparison (baseline) or in the repo's system (designed). */
export function storyResult({ defaults, outcomeNodeId, slug }: Scenario, mode: ProjectionMode) {
  if (slug !== "iyup") return writtenResults[slug]![mode];
  return readableOutcome(slug, projectScenario(slug, defaults, mode).find((item) => item.id === outcomeNodeId)?.value ?? "Unknown");
}

/** Whether a case compares an old handling with the designed one. */
export const hasComparison = (scenario: Scenario) => Boolean(scenario.baselineLabel && scenario.designedLabel);

export function explainScenario(
  scenario: Scenario,
  conditions: Conditions,
  baseline: ProjectionNode[],
  designed: ProjectionNode[],
) {
  const divergence = designed.find((item, index) => item.value !== baseline[index]?.value);
  const finalBaseline = baseline.find((item) => item.id === scenario.outcomeNodeId);
  const finalDesigned = designed.find((item) => item.id === scenario.outcomeNodeId);

  return [
    {
      label: "Condition",
      text: scenario.controls
        .map((control) => `${control.label}: ${control.options.find((option) => option.value === conditions[control.key])?.label ?? conditions[control.key]}`)
        .join(" · "),
    },
    {
      label: "Difference",
      text: divergence
        ? `${divergence.label} changes from ${baseline.find((item) => item.id === divergence.id)?.value.toLowerCase()} to ${divergence.value.toLowerCase()}.`
        : "Both projections currently reach the same visible state.",
    },
    {
      label: "Outcome",
      text: hasComparison(scenario)
        ? `${scenario.baselineLabel}: ${finalBaseline?.value.toLowerCase()}. ${scenario.designedLabel}: ${finalDesigned?.value.toLowerCase()}.`
        : `${finalDesigned?.label}: ${finalDesigned?.value.toLowerCase()}.`,
    },
  ];
}
