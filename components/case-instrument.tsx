"use client";

import { useEffect, useRef, useState } from "react";
import { PlayIcon, ResetIcon } from "./icons";
import { RepoProof } from "./world-stage";
import { ServiceDiagram } from "./sim-diagrams";
import { GateWorld } from "./gate-world";
import { PayWorld } from "./pay-world";
import { useSound } from "./sound-provider";
import { type CueId } from "../lib/sound/engine";
import { SCREEN_LOCK } from "../lib/device-risk";
import { comparisonName, type Conditions, type ProjectionMode, type Scenario } from "../lib/scenarios";
import { type FlowTone } from "../lib/payment-flow";
import { alertFor, alertSeverity, clockOf, DEGRADED_AFTER_MS, firing, naiveTally, naiveView, runUptime, STORY_CHECKS, toUptimeConditions, type Tick } from "../lib/uptime";
import { iyupCodeLink, uptimeProofFor } from "../lib/uptime-proof";


/** Runs `effect` when `value` changes after the first render, with the value it changed from. */
function useOnChange<T>(value: T, effect: (next: T, previous: T) => void) {
  const previous = useRef(value);
  const latest = useRef(effect);
  useEffect(() => {
    latest.current = effect;
  });
  useEffect(() => {
    if (Object.is(previous.current, value)) return;
    const before = previous.current;
    previous.current = value;
    latest.current(value, before);
  }, [value]);
}

/** Each simulator has a name, like a small piece of equipment. */
const simName: Record<Scenario["slug"], string> = {
  payflow: "Break the payment",
  iyup: "Website monitor",
  trustgate: "Payment gate",
};

/** The cases whose "Try it" is a toy rather than a simulator panel. */
const toys = new Set<Scenario["slug"]>(["payflow", "trustgate"]);

const howTo: Record<Scenario["slug"], string> = {
  payflow: "Here are four ways real payments go wrong. Pick one, guess what happens, and watch Payflow handle it next to a system that trusts every message, the comparison.",
  iyup: "iYup watches a page from two regions, one check every 30 seconds; here a second is one check. Slow the page, break it in one region, or silence an agent, and see what iYup says and when it alerts.",
  trustgate: "Here are four ways to try to get a risky payment past the door. Pick one, guess what the bouncer does, and watch TrustGate decide next to a gate that blocks on any signal, the comparison.",
};

/**
 * Plain names for every condition, so the controls read for anyone. The case's own technical
 * names stay in the model; engineers get them back with "Technical details".
 */
const plainControls: Record<string, { label: string; hint?: string; options: Record<string, string> }> = {
  page: { label: "The page", hint: "what every check finds", options: { quick: "Quick", slow: "Slow (1.2–1.8 s)", error: "Answers 503", "wrong-content": "Wrong content" } },
  scope: { label: "Where", hint: "which regions see it", options: { both: "Both regions", "lab-b": "Only lab-b" } },
  agent: { label: "lab-b's agent", hint: "the program that runs lab-b's checks", options: { reporting: "Reporting", stopped: "Stopped" } },
  [SCREEN_LOCK]: { label: "Screen lock", hint: "a confirmation needs it to sign", options: { set: "Set", none: "None" } },
};

/** The phone's checks in everyday words; "Technical details" shows the repo's own names. */
const plainCheck: Record<string, string> = {
  root_su_path: "Superuser file found",
  root_package: "Root app installed",
  test_keys: "Test build of Android",
  system_partition_writable: "System files writable",
  emulator_fingerprint: "Looks like an emulator",
  debugger_connected: "Debugger attached",
  app_debuggable: "App is a debug build",
  installer_source_unknown: "Installed from outside the store",
  call_active: "On a call",
  screen_reader_app: "App reading the screen",
  screen_recording: "Screen being recorded",
};

/** The name a condition's key shows right now, so a change is announced by the same words. */
export function controlLabel(scenario: Scenario, key: string, technical: boolean) {
  if (key in plainCheck) return technical ? key : plainCheck[key];
  return plainControls[key]?.label ?? scenario.controls.find((control) => control.key === key)?.label ?? "Condition";
}

/**
 * Which named values changed in the latest update, so the view can mark them once. Each mark is
 * the update's parity ("odd" / "even"): a value that changes again flips parity, which restarts
 * its animation without remounting anything. Uses React's adjust-state-while-rendering pattern.
 */
export function useChangeMarks(values: Record<string, string>) {
  const signature = JSON.stringify(values);
  const [memory, setMemory] = useState({ generation: 0, marks: {} as Record<string, "odd" | "even">, signature, values });
  if (memory.signature !== signature) {
    const generation = memory.generation + 1;
    const marks: Record<string, "odd" | "even"> = {};
    for (const [id, value] of Object.entries(values)) if (memory.values[id] !== value) marks[id] = generation % 2 ? "odd" : "even";
    setMemory({ generation, marks, signature, values });
    return marks;
  }
  return memory.marks;
}

/**
 * The "Try it" simulator shared by the three cases: a live, playable version of the case's own
 * system. Everything reads in everyday words; "Technical details" adds the engineering layer
 * (message IDs, raw states, milliseconds, rule names, and the mechanism behind each event).
 * Conditions and the approach live above this component, so resizing or changing device mode
 * never resets them.
 */
export function CaseInstrument({
  approach,
  conditions,
  foreground = true,
  isDefault = true,
  onApproachChange,
  onChange,
  onChanges,
  onReset,
  onTechnicalChange,
  scenario,
  selectedConditions,
  technical: controlledTechnical,
}: {
  approach: ProjectionMode;
  conditions: Conditions;
  /** False while the case is off screen (Home, Recents, another app, a hidden tab). */
  foreground?: boolean;
  isDefault?: boolean;
  onApproachChange: (mode: ProjectionMode) => void;
  onChange: (key: string, value: string) => void;
  /** Several changes made as one, such as a preset; falls back to one `onChange` each. */
  onChanges?: (changes: Conditions) => void;
  onReset?: () => void;
  onTechnicalChange?: (technical: boolean) => void;
  scenario: Scenario;
  selectedConditions: Conditions;
  technical?: boolean;
}) {
  const titleId = `${scenario.slug}-instrument-title`;
  const [localTechnical, setLocalTechnical] = useState(false);
  const technical = controlledTechnical ?? localTechnical;
  const setTechnical = (next: boolean) => {
    setLocalTechnical(next);
    onTechnicalChange?.(next);
  };
  const { play } = useSound();
  const changeMany = onChanges ?? ((changes: Conditions) => Object.entries(changes).forEach(([key, value]) => onChange(key, value)));
  const shared = { approach, conditions, isDefault, onApproachChange, onChange, onChanges: changeMany, onReset, scenario, selectedConditions, technical };
  const technicalKey = (
    <button aria-pressed={technical} className="instrument-technical" onClick={() => { play(technical ? "ui.key-off" : "ui.key-on"); setTechnical(!technical); }} type="button">
      <i aria-hidden="true" />Technical details
    </button>
  );
  return (
    <section aria-labelledby={titleId} className="instrument" data-approach={approach} data-instrument={scenario.slug} data-technical={technical || undefined} id="replay">
      <header className="instrument-plate">
        <h2 className="interaction-title" id={titleId}>Try it</h2>
        <p className="instrument-plate-name"><span>{simName[scenario.slug]}</span> <small>Simulated</small></p>
      </header>
      {/* A world says its goal once, inside its own frame, and keeps the key with its own actions. */}
      {toys.has(scenario.slug) ? null : (
        <div className="instrument-intro">
          <p className="instrument-instruction">{howTo[scenario.slug]}</p>
          {technicalKey}
        </div>
      )}
      {scenario.slug === "payflow" ? <PayWorld conditions={conditions} isDefault={isDefault} onChange={onChange} onReset={onReset} technical={technical} technicalKey={technicalKey} /> : null}
      {scenario.slug === "iyup" ? <ServiceSim {...shared} foreground={foreground} /> : null}
      {scenario.slug === "trustgate" ? <GateWorld conditions={conditions} isDefault={isDefault} onChange={onChange} onChanges={changeMany} onReset={onReset} technical={technical} technicalKey={technicalKey} /> : null}
    </section>
  );
}

type SimProps = {
  approach: ProjectionMode;
  conditions: Conditions;
  isDefault: boolean;
  onApproachChange: (mode: ProjectionMode) => void;
  onChange: (key: string, value: string) => void;
  onChanges: (changes: Conditions) => void;
  onReset?: () => void;
  scenario: Scenario;
  selectedConditions: Conditions;
  technical: boolean;
};

/** Puts every condition back where the case's example starts. */
function StoryReset({ isDefault, onReset }: Pick<SimProps, "isDefault" | "onReset">) {
  return !isDefault && onReset ? <button className="sim-secondary" onClick={onReset} type="button"><ResetIcon />Reset</button> : null;
}

/** A labelled group of joined selector keys: two read as a switch, three as a short column. */
function Keys({ hint, label, onSelect, options, selected }: {
  hint?: string;
  label: string;
  onSelect: (value: string) => void;
  options: Array<{ label: string; value: string }>;
  selected: string;
}) {
  return (
    <fieldset className="instrument-control">
      <legend>{label}{hint ? <small>{hint}</small> : null}</legend>
      <div className="instrument-keys" data-count={options.length}>
        {options.map((option) => (
          <button aria-pressed={selected === option.value} className="instrument-option" key={option.value} onClick={() => onSelect(option.value)} type="button">
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function ConditionKeys({ control, onChange, scenario, selectedConditions, onSelect }: { control: string; onSelect?: (value: string) => void } & Pick<SimProps, "onChange" | "scenario" | "selectedConditions">) {
  const definition = scenario.controls.find((item) => item.key === control)!;
  const plain = plainControls[control];
  return (
    <Keys
      hint={plain?.hint}
      label={plain?.label ?? definition.label}
      onSelect={onSelect ?? ((value) => onChange(control, value))}
      options={definition.options.map((option) => ({ value: option.value, label: plain?.options[option.value] ?? option.label }))}
      selected={selectedConditions[control]}
    />
  );
}

/** The engineering layer, shown only with "Technical details": one line of raw values. */
function Wire({ children, technical }: { children: string; technical: boolean }) {
  return technical ? <code className="sim-wire">{children}</code> : null;
}

type JournalEntry = { key: string; badge: string; tone: FlowTone; plain: string; contrast?: string; hood: string };

/** What just happened, newest first: plain words, and the mechanism with "Technical details". */
function Journal({ entries, empty, technical }: { entries: JournalEntry[]; empty: string; technical: boolean }) {
  return (
    <section aria-label="What happened" className="sim-journal">
      <h3>What happened <small>newest first</small></h3>
      {entries.length ? (
        <ol>
          {entries.map((entry) => (
            <li data-tone={entry.tone} key={entry.key}>
              <span className="sim-journal-badge"><i aria-hidden="true" />{entry.badge}</span>
              <p>{entry.plain}</p>
              {entry.contrast ? <p className="sim-journal-contrast"><span>For comparison</span>{entry.contrast}</p> : null}
              {technical ? <code>{entry.hood}</code> : null}
            </li>
          ))}
        </ol>
      ) : <p className="sim-journal-empty">{empty}</p>}
    </section>
  );
}

/**
 * The comparison beside every simulator: the same inputs through a simpler system, labelled as a
 * comparison and never as a mode of the repo. It keeps a running tally of what the repo's rules
 * prevented; a visitor only ever operates the repo's system.
 */
function ShadowLane({ last, name, says, tally }: { last: string; name: string; says: string; tally: Array<{ label: string; value: number }> }) {
  return (
    <section aria-label={`For comparison: ${name}`} className="sim-shadow">
      <p className="sim-shadow-label"><span>For comparison, not in the repo</span><strong>{name}</strong></p>
      <p className="sim-shadow-now"><b>{says}</b>{last ? ` ${last}` : ""}</p>
      <dl className="sim-shadow-tally">
        {tally.map((item) => (
          <div data-bad={item.value > 0 || undefined} key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>
        ))}
      </dl>
    </section>
  );
}


/* ------------------------------------------------------------------ Service */

const checkMs = 1000;
const liveWindow = 12;

const serviceSituations = [
  { label: "Slow in both", value: "slow", conditions: { page: "slow", scope: "both", agent: "reporting" } },
  { label: "One region down", value: "regional", conditions: { page: "error", scope: "lab-b", agent: "reporting" } },
  { label: "Silent agent", value: "silent", conditions: { page: "quick", scope: "both", agent: "stopped" } },
  { label: "Outage in both", value: "outage", conditions: { page: "error", scope: "both", agent: "reporting" } },
] as const;

/** Milliseconds as everyday seconds. */
export const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
const limit = seconds(DEGRADED_AFTER_MS);

/**
 * What the status page says, with the reason under it, in everyday words. Untimed, it leaves out the
 * check times, which change every second, so a screen reader hears it only when the verdict changes.
 */
function plainVerdict(tick: Tick, timed = true) {
  const down = tick.views.filter((view) => view.state === "down");
  const unknown = tick.views.filter((view) => view.state === "unknown");
  const slowest = Math.max(...tick.views.map((view) => view.latencyMs ?? 0));
  if (tick.verdict === "unknown") return "No region has a fresh result, so iYup reports the page as unknown rather than down.";
  if (tick.verdict === "down") return `Down in ${down.length === tick.views.length ? "both regions" : "most regions"}: ${down[0].reason === "http_5xx" ? "the page answers with error 503" : "the page answers, but not with the expected text"}.`;
  if (tick.verdict === "slow") return timed ? `Up, but slow: checks take ${seconds(slowest)}, over the page's ${limit} limit, in most regions.` : `Up, but slow: checks take over the page's ${limit} limit in most regions.`;
  if (down.length) return `Up: only ${down[0].region} fails (1 of 2 regions), so it's a warning, not an outage.`;
  if (unknown.length) return `Up: ${unknown[0].region} has gone quiet, so the verdict comes from the region that still reports.`;
  const slow = tick.views.filter((view) => view.slow);
  if (slow.length) return `Up: only ${slow[0].region} is slow (1 of 2 regions), so the page isn't marked slow.`;
  return timed ? `Up: checks take ${seconds(slowest)}, under the ${limit} limit.` : `Up: checks are under the ${limit} limit.`;
}

const verdictTone = { up: "confirmed", slow: "uncertain", down: "adverse", unknown: "uncertain" } as const;

/**
 * What the monitor sounds like as it changes: the buzz when the page goes down, the alarm bell when
 * iYup pages, a softer ask when it sends a warning, a relay when a region goes quiet, and two soft
 * bells only when the page is really up and quick again.
 */
function tickCue(tick: Tick, before: Tick | undefined): CueId | null {
  if (!before) return null;
  const now = firing(tick).map((alert) => alert.name);
  const was = firing(before).map((alert) => alert.name);
  const fresh = now.filter((name) => !was.includes(name));
  if (fresh.some((name) => alertSeverity[name] === "critical")) return "svc.alarm";
  if (tick.verdict === "down" && before.verdict !== "down") return "svc.down";
  if (fresh.length) return "pay.report-differs";
  if (tick.views.some((view) => view.state === "unknown") && !before.views.some((view) => view.state === "unknown")) return "svc.blind";
  if (tick.verdict === "up" && before.verdict !== "up" && !tick.views.some((view) => view.state !== "up" || view.slow)) return "svc.recovered";
  return null;
}

/** A stepped check lands as a block pitched to its time, rising D, F♯, A, and sour past the limit. */
function checkCue(tick: Tick): CueId | null {
  const times = tick.results.filter((result) => result.up).map((result) => result.latencyMs);
  if (!times.length) return null;
  const ms = Math.max(...times);
  if (ms <= 300) return "svc.minute-quick";
  if (ms <= 600) return "svc.minute-slower";
  if (ms <= DEGRADED_AFTER_MS) return "svc.minute-slow";
  return "svc.minute-too-slow";
}

function ServiceSim({ conditions, foreground, isDefault, onChange, onChanges, onReset, scenario, selectedConditions, technical }: SimProps & { foreground: boolean }) {
  // The chart opens on the case's own first checks, then keeps running.
  const [ticks, setTicks] = useState<Tick[]>(() => runUptime(toUptimeConditions(conditions), 4));
  const [running, setRunning] = useState(true);
  const [pageVisible, setPageVisible] = useState(true);
  const [proofOpen, setProofOpen] = useState<boolean | null>(null);
  const latestConditions = useRef(conditions);
  useEffect(() => { latestConditions.current = conditions; });

  useEffect(() => {
    const update = () => setPageVisible(document.visibilityState !== "hidden");
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  const advance = () => setTicks((current) => runUptime(toUptimeConditions(latestConditions.current), 1, current).slice(-(STORY_CHECKS * 4)));
  const live = running && foreground && pageVisible;
  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(advance, checkMs);
    return () => window.clearInterval(timer);
  }, [live]);

  const now = ticks.at(-1)!;
  const before = ticks.at(-2);
  const active = firing(now);
  const statusMark = useChangeMarks({ verdict: now.verdict, alerts: active.map((alert) => alert.name).join() }).verdict;
  const { play } = useSound();
  const lever = (key: string, value: string) => {
    play("ui.key-on");
    onChange(key, value);
  };
  useOnChange(now.n, () => {
    const cue = tickCue(now, before) ?? (running ? null : checkCue(now));
    if (cue) play(cue);
  });

  const naive = naiveView(now);
  const tally = naiveTally(ticks);
  const pending = now.alerts.filter((alert) => alert.pendingFor > 0 && !alert.firing);
  const showProof = proofOpen ?? technical;
  const proof = showProof ? uptimeProofFor(toUptimeConditions(conditions), now) : null;

  const activeSituation = serviceSituations.find((situation) =>
    Object.entries(situation.conditions).every(([key, value]) => selectedConditions[key] === value),
  )?.value ?? "";

  const applySituation = (value: string) => {
    const found = serviceSituations.find((item) => item.value === value);
    if (!found) return;
    play("ui.key-on");
    onChanges(found.conditions);
  };

  const skipToAlert = () => {
    if (!pending.length) return;
    const needed = Math.max(1, alertFor[pending[0].name] - pending[0].pendingFor);
    setTicks((current) => runUptime(toUptimeConditions(latestConditions.current), needed, current).slice(-(STORY_CHECKS * 4)));
  };

  const journal: JournalEntry[] = [];
  ticks.forEach((tick, index) => {
    const previous = ticks[index - 1];
    const fired = firing(tick).map((alert) => alert.name).filter((name) => !previous || !firing(previous).some((alert) => alert.name === name));
    if (previous && previous.verdict === tick.verdict && !fired.length) return;
    const comparison = naiveView(tick);
    const plain = fired.length
      ? `${fired.map((name) => (alertSeverity[name] === "critical" ? "Engineers paged" : "Warning sent")).join(", ")}: ${plainVerdict(tick)}`
      : `${tick.headline} ${plainVerdict(tick)}`;
    journal.unshift({
      key: String(tick.n),
      badge: clockOf(tick.n).slice(0, 5),
      tone: verdictTone[tick.verdict],
      plain,
      contrast: comparison.says === (tick.verdict === "down" ? "down" : "up") && tick.verdict !== "slow" ? undefined : comparison.why,
      hood: `${tick.views.map((view) => `${view.region} ${view.state}${view.slow ? "/slow" : ""} ${view.reason}${view.latencyMs !== null ? ` ${view.latencyMs}ms` : ""}`).join(" · ")} → ${tick.verdict}${fired.length ? ` · ${fired.join(", ")} firing` : ""}`,
    });
  });

  return (
    <div className="sim" data-sim="iyup">
      <div className="svc-screen">
        <div className="svc-status" data-changed={statusMark} data-jolt={now.verdict === "down" ? statusMark : undefined} data-tone={verdictTone[now.verdict]}>
          <span><i aria-hidden="true" />{technical ? `verdict: ${now.verdict}` : "the status page says"}</span>
          <strong>{now.headline}</strong>
          <p>{plainVerdict(now)}</p>
        </div>
        <div className="svc-users" data-over={active.length > 0 || undefined}>
          <span>Alerts</span>
          <strong>{active.length ? active.map((alert) => (technical ? alert.name : alertSeverity[alert.name] === "critical" ? "Paged" : "Warning")).join(", ") : pending.length ? (technical ? `${pending[0].name} pending` : "Waiting") : "None"}</strong>
          <small>{active.length
            ? active.map((alert) => `${alert.name}, ${alertSeverity[alert.name] === "critical" ? "pages on-call" : "notifies"}`).join("; ")
            : pending.length ? `${pending[0].name} fires after ${alertFor[pending[0].name] / 2 >= 1 ? `${alertFor[pending[0].name] / 2} min` : "30 s"}; ${pending[0].pendingFor} of ${alertFor[pending[0].name]} checks so far` : "every alert waits for its condition to hold"}</small>
        </div>
      </div>

      <ServiceDiagram technical={technical} ticks={ticks} window={liveWindow} />
      <p className="sr-only">{`Checks over the last ${Math.min(ticks.length, liveWindow)} intervals. Latest at ${clockOf(now.n)}: ${now.views.map((view) => `${view.region} ${view.state}${view.slow ? ", slow" : ""}`).join("; ")}. ${now.headline}`}</p>
      <Wire technical={technical}>{`${now.views.map((view) => `${view.region} ${view.state}${view.slow ? "/slow" : ""} ${view.reason}${view.latencyMs !== null ? ` ${view.latencyMs}ms` : ""}`).join(" · ")} · degraded_after ${DEGRADED_AFTER_MS}ms · verdict ${now.verdict} · ${now.alerts.map((alert) => `${alert.name} ${alert.firing ? (alert.muted ? "muted" : "firing") : `${alert.pendingFor}/${alertFor[alert.name]}`}`).join(" ")}`}</Wire>

      <div className="svc-lamps">
        <p className="svc-clock"><time>{clockOf(now.n)}</time><small>1 second here = one 30-second check</small></p>
        <div className="svc-transport">
          <button className="sim-secondary" onClick={() => { play(running ? "ui.key-off" : "ui.key-on"); setRunning((value) => !value); }} type="button"><PlayIcon paused={running} />{running ? "Pause" : "Run"}</button>
          <button className="sim-secondary" disabled={running} onClick={advance} type="button">Next check</button>
          {pending.length ? (
            <button className="sim-secondary" onClick={skipToAlert} type="button">
              Skip to {alertFor[pending[0].name] / 2 >= 1 ? `${alertFor[pending[0].name] / 2} min` : "30 s"}
            </button>
          ) : null}
          <button aria-expanded={showProof} className="sim-secondary" onClick={() => setProofOpen(!showProof)} type="button">How iYup decided</button>
          <StoryReset isDefault={isDefault} onReset={onReset} />
        </div>
      </div>

      <div className="sim-controls">
        <Keys
          hint="four situations the monitor is built for"
          label="Try a situation"
          onSelect={applySituation}
          options={serviceSituations.map(({ label, value }) => ({ label, value }))}
          selected={activeSituation}
        />
        <ConditionKeys control="page" onChange={lever} scenario={scenario} selectedConditions={selectedConditions} />
        <ConditionKeys control="scope" onChange={lever} scenario={scenario} selectedConditions={selectedConditions} />
        <ConditionKeys control="agent" onChange={lever} scenario={scenario} selectedConditions={selectedConditions} />
      </div>

      {proof ? (
        <RepoProof
          answerLabel="What iYup answered"
          codeUrl={iyupCodeLink}
          compareNote={`“${comparisonName(scenario)}” is the site’s comparison, not code from the repo: it checks only whether lab-b answered and pages on the first failure.`}
          inputLabel="What the agents and scrape saw"
          lead="How iYup decided, from the iYup repo:"
          proof={proof}
          title="How iYup decided"
        />
      ) : null}

      <ShadowLane
        last={naive.why}
        name={scenario.baselineLabel ?? ""}
        says={naive.says === "up" ? "Says up." : naive.pages ? "Pages: down." : "Says down."}
        tally={[
          { label: "Slow checks it reported as up", value: tally.unseenSlow },
          { label: "False pages", value: tally.falsePages },
          { label: "Missing data called down", value: tally.missingAsDown },
        ]}
      />

      <Journal empty="Waiting for the first check." entries={journal.slice(0, 6)} technical={technical} />
      <p aria-live="polite" className="sr-only">{`${now.headline} ${plainVerdict(now, false)}`}</p>
    </div>
  );
}

