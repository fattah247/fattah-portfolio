import { describe, expect, it } from "vitest";
import { assessDevice, deviceChecks } from "./device-risk";

describe("device trust (TrustGate's RiskScorer and gate)", () => {
  /** A phone with these checks found. */
  const phone = (found: string[]) => Object.fromEntries(deviceChecks.map((check) => [check.id, found.includes(check.id) ? "found" : "clear"]));

  it("scores the repo's three test phones to their own levels (ScenarioRiskReports.kt)", () => {
    expect(assessDevice(phone([]))).toMatchObject({ score: 0, level: "LOW", reason: { kind: "below", score: 0 }, decision: "ALLOW" });
    expect(assessDevice(phone(["test_keys", "installer_source_unknown"]))).toMatchObject({ score: 3, level: "MEDIUM", reason: { kind: "score", score: 3, threshold: 2 }, decision: "REQUIRE CONFIRMATION" });
    expect(assessDevice(phone(["root_package", "debugger_connected"]))).toMatchObject({ score: 6, level: "HIGH", reason: { kind: "severe", checks: ["root_package", "debugger_connected"] }, decision: "BLOCK" });
  });

  it("makes one high-severity check high risk on its own, whatever the total", () => {
    const run = assessDevice(phone(["root_su_path"]));
    expect(run.score).toBe(3);
    expect(run).toMatchObject({ level: "HIGH", reason: { kind: "severe", checks: ["root_su_path"] }, decision: "BLOCK" });
  });

  it("reaches high risk on points alone (2 + 2 + 1)", () => {
    const run = assessDevice(phone(["emulator_fingerprint", "app_debuggable", "installer_source_unknown"]));
    expect(run).toMatchObject({ score: 5, level: "HIGH", reason: { kind: "score", score: 5, threshold: 5 }, decision: "BLOCK" });
  });

  it("lets a single weak check through, below the medium threshold", () => {
    expect(assessDevice(phone(["installer_source_unknown"]))).toMatchObject({ score: 1, level: "LOW", decision: "ALLOW" });
  });
});
