import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { projectScenario, resolveScenarioConditions, scenarios, smallPicture, storyResult } from "./scenarios";

/** A WebP's own size, from its lossless, extended or lossy header. */
function webpSize(src: string) {
  const bytes = readFileSync(resolve("public", `.${src}`));
  const kind = bytes.toString("latin1", 12, 16);
  if (kind === "VP8L") {
    const bits = bytes.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (kind === "VP8X") return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
  return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
}

describe("selected work scenario contracts", () => {
  it("keeps every project and its exhibits available, two or four so they fill the evidence grid", () => {
    expect(scenarios.map((scenario) => scenario.slug)).toEqual(["payflow", "iyup", "trustgate"]);
    for (const scenario of scenarios) {
      expect([2, 4]).toContain(scenario.evidence.length);
      expect(new Set(scenario.evidence.map((item) => item.src)).size).toBe(scenario.evidence.length);
      expect(scenario.evidence.every((item) => item.src.startsWith(`/projects/${scenario.slug}/`))).toBe(true);
    }
  });

  it("has every exhibit's picture, and a small one of the same shape for lists", () => {
    for (const { shape, src } of scenarios.flatMap((scenario) => scenario.evidence)) {
      const full = webpSize(src);
      const small = webpSize(smallPicture(src));
      expect(Math.max(small.width, small.height), src).toBe(800);
      expect(small.width / small.height, src).toBeCloseTo(full.width / full.height, 2);
      expect(shape, src).toBe(`${small.width} / ${small.height}`);
    }
  });

  it("never calls missing data down: a silent region leaves the verdict to the one that reports", () => {
    const projection = projectScenario("iyup", { page: "quick", scope: "both", agent: "stopped" }, "designed");
    expect(projection.find((node) => node.id === "verdict")?.value).toBe("UP");
    expect(projection.find((node) => node.id === "alert")?.value).toBe("PingAgentDown · NOTIFY");
    // The comparison counts the silence as an outage and pages.
    expect(projectScenario("iyup", { page: "quick", scope: "both", agent: "stopped" }, "baseline").find((node) => node.id === "alert")?.value).toBe("FALSE PAGE");
  });

  it("names the repo's system and a labelled comparison for every case, never an old mode of the repo", () => {
    for (const scenario of scenarios) {
      expect(scenario.designedLabel, scenario.slug).toBeTruthy();
      expect(scenario.baselineLabel, scenario.slug).toMatch(/comparison/);
    }
  });

  it.each(scenarios.filter((scenario) => scenario.controls.length))("falls back to $slug defaults for missing or invalid condition values", (scenario) => {
    const incomplete = Object.fromEntries(
      scenario.controls.map((control) => [control.key, undefined]),
    ) as unknown as Record<string, string>;
    const invalid = Object.fromEntries(
      scenario.controls.map((control) => [control.key, "stale-session-value"]),
    );

    expect(resolveScenarioConditions(scenario, incomplete)).toEqual(scenario.defaults);
    expect(resolveScenarioConditions(scenario, invalid)).toEqual(scenario.defaults);
  });

  it("ends each story in the repo's system and in the comparison", () => {
    expect(scenarios.map((scenario) => [storyResult(scenario, "baseline"), storyResult(scenario, "designed")])).toMatchInlineSnapshot(`
      [
        [
          "Charged twice",
          "Charged once",
        ],
        [
          "Says up while visitors wait",
          "Slow warning after 5 minutes",
        ],
        [
          "Charges 12,500",
          "Refused, nothing charged",
        ],
      ]
    `);
  });
});
