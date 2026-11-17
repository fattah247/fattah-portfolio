"use client";

import { useState } from "react";
import { GateWorld } from "./gate-world";
import { MonitorWorld } from "./monitor-world";
import { PayWorld } from "./pay-world";
import { useSound } from "./sound-provider";
import { SCREEN_LOCK } from "../lib/device-risk";
import { type Conditions, type ProjectionMode, type Scenario } from "../lib/scenarios";

/** Each world has a name, like a small piece of equipment. */
const simName: Record<Scenario["slug"], string> = {
  payflow: "Break the payment",
  iyup: "Website monitor",
  trustgate: "Payment gate",
};

/** Everyday names for conditions whose case label is technical; the rest use the case's own label. */
const plainLabel: Record<string, string> = {
  page: "The page",
  scope: "Where",
  agent: "lab-b's agent",
  [SCREEN_LOCK]: "Screen lock",
};

/** The name a condition goes by, so a change is announced in the words the visitor sees. */
export function controlLabel(scenario: Scenario, key: string) {
  return plainLabel[key] ?? scenario.controls.find((control) => control.key === key)?.label ?? "Condition";
}

/**
 * The "Try it" of every case: its world, played in rounds, with "Technical details" kept among the
 * world's own actions. Conditions live above this component, so resizing never resets them.
 */
export function CaseInstrument({
  approach,
  conditions,
  isDefault = true,
  onChange,
  onChanges,
  onReset,
  onTechnicalChange,
  scenario,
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
      {/* Each world says its goal once, inside its own frame (no lead above it). */}
      {scenario.slug === "payflow" ? <PayWorld conditions={conditions} isDefault={isDefault} onChange={onChange} onChanges={changeMany} onReset={onReset} technical={technical} technicalKey={technicalKey} /> : null}
      {scenario.slug === "iyup" ? <MonitorWorld conditions={conditions} isDefault={isDefault} onChange={onChange} onChanges={changeMany} onReset={onReset} technical={technical} technicalKey={technicalKey} /> : null}
      {scenario.slug === "trustgate" ? <GateWorld conditions={conditions} isDefault={isDefault} onChange={onChange} onChanges={changeMany} onReset={onReset} technical={technical} technicalKey={technicalKey} /> : null}
    </section>
  );
}
