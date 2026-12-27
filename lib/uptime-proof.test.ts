import { describe, expect, it } from "vitest";
import { runUptime, type UptimeConditions } from "./uptime";
import { uptimeProofFor } from "./uptime-proof";

const proofAt = (conditions: UptimeConditions, checks = 12) => uptimeProofFor(conditions, runUptime(conditions, checks).at(-1)!);
const where = (proof: ReturnType<typeof uptimeProofFor>) => proof.code.map((excerpt) => `${excerpt.file.split("/").pop()}:${excerpt.from}`);
const words = (proof: ReturnType<typeof uptimeProofFor>) => [...proof.request, ...proof.notes, proof.result, ...proof.tests.map((test) => test.name)].join("\n");

describe("uptime proof", () => {
  it("explains a stopped agent with the gateway dropping it and the alerts' 2-minute window, never the stale budget", () => {
    const proof = proofAt({ page: "quick", scope: "both", agent: "stopped" });
    expect(where(proof)).toEqual(["probe.go:174", "main.py:175", "snapshot.py:231", "alert.rules.yml:13", "alert.rules.yml:197"]);
    expect(proof.request[1]).toBe("lab-b: agent unreachable → left out of the vote; the alert rules keep its last ping_up for 2m");
    expect(proof.tests.map((test) => test.name)).toEqual(["TestCheckUp", "test_one_agent_down_still_answers", "one of two agents down is a warning only"]);
    expect(words(proof)).not.toMatch(/stale/);
  });

  it("keeps the other cases as they were: no gateway or lookback lines when every agent reports", () => {
    for (const page of ["quick", "slow", "error", "wrong-content"] as const) {
      for (const scope of ["both", "lab-b"] as const) {
        const files = where(proofAt({ page, scope, agent: "reporting" }));
        expect(files.some((file) => file.startsWith("main.py") || file === "alert.rules.yml:13")).toBe(false);
      }
    }
  });
});
