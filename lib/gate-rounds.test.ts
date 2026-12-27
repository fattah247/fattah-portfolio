import { describe, expect, it } from "vitest";
import { assessDevice, blockOnAnySignal, confirmPayment, deviceChecks } from "./device-risk";
import { gateRoundFor, gateRounds, openingPhone, phoneWith } from "./gate-rounds";
import { scenarios } from "./scenarios";

describe("TrustGate club door rounds", () => {
  it("teaches one rule a round, in order, with the model's own answers", () => {
    expect(gateRounds.map((round) => [round.id, round.run.score, round.run.level, round.answer])).toEqual([
      ["weak", 3, "MEDIUM", "REQUIRE CONFIRMATION"],
      ["serious", 3, "HIGH", "BLOCK"],
      ["pile", 5, "HIGH", "BLOCK"],
      ["wait", 3, "MEDIUM", "STOPPED"],
    ]);
    // The pile is made only of small checks, so it is turned away on the total alone.
    const pile = gateRounds[2];
    expect(pile.run.found.every((check) => check.severity !== "HIGH")).toBe(true);
    expect(pile.run.reason).toMatchObject({ kind: "score", threshold: 5 });
  });

  it("takes every answer from the model, never from the script", () => {
    for (const round of gateRounds) {
      const run = assessDevice(round.conditions);
      expect(round.run).toEqual(run);
      if (round.meanwhile) {
        const now = assessDevice(phoneWith([...run.found.map((check) => check.id), ...round.meanwhile.found]));
        expect(round.answer).toBe(confirmPayment(run, now).outcome === "SENT" ? "SENT" : "STOPPED");
      } else {
        expect(round.answer).toBe(run.decision);
      }
      expect(round.choices.map((choice) => choice.id)).toContain(round.answer);
    }
  });

  it("re-checks the waiting phone before signing, and nothing is signed when it turns serious", () => {
    const wait = gateRounds[3];
    expect(wait.meanwhile?.now.level).toBe("HIGH");
    expect(wait.meanwhile?.confirmation).toMatchObject({ outcome: "BLOCKED", signing: "NOTHING SIGNED", decidedBy: "app" });
  });

  it("sets the comparison beside every round: it turns away even the honest phone", () => {
    for (const round of gateRounds) expect(blockOnAnySignal(round.conditions)).toBe("BLOCK");
    expect(gateRounds[0].comparison).toBe("It turns away an honest phone that only needed the screen lock.");
    expect(gateRounds[1].comparison).toBe("It turns this phone away too.");
  });

  it("opens on a clean phone that walks in, signed by the device key", () => {
    expect(openingPhone).toMatchObject({ score: 0, level: "LOW", decision: "ALLOW", signing: "DEVICE KEY" });
  });

  it("finds the round a case's conditions name, and the story's phone is the first round", () => {
    expect(gateRoundFor(scenarios[2].defaults)).toBe(0);
    expect(gateRoundFor(gateRounds[2].conditions)).toBe(2);
    // The waiting phone has its own address: the story's phone, with a debugger attaching while it waits.
    expect(gateRoundFor({ ...scenarios[2].defaults, while_waiting: "debugger" })).toBe(3);
    expect(gateRounds[3].conditions.while_waiting).toBe("debugger");
    expect(gateRoundFor(phoneWith(deviceChecks.map((check) => check.id)))).toBe(-1);
  });
});
