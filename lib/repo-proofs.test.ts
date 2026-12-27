// @vitest-environment node
import { describe, expect, it } from "vitest";
import { deviceProofFor, TRUSTGATE_REPO, trustgateCodeLink } from "./device-proof";
import { assessDevice } from "./device-risk";
import { createPhone, runMove, serverChecks, type MoveId } from "./lab";
import { checkSource, labProofFor } from "./lab-proof";
import { codeLink, REPO_AT } from "./pay-rounds";
import { answerDetails, detailLines, detailLink, payAnswers, type PayOutcome } from "./pay-tap-detail";
import { answerDetails as watchAnswers, answerNotes, detailLines as watchLines, detailLink as watchLink, type WatchOutcome } from "./shop-watch-detail";
import { runUptime } from "./uptime";
import { iyupCodeLink, IYUP_REPO, uptimeProofFor } from "./uptime-proof";

describe("repo proofs", () => {
  it("link every case repo at a fixed commit, so the cited lines cannot move", () => {
    for (const base of [REPO_AT, TRUSTGATE_REPO, IYUP_REPO]) expect(base).toMatch(/\/blob\/[0-9a-f]{40}$/);
    expect(codeLink("a.java", 3, 5)).toBe(`${REPO_AT}/a.java#L3-L5`);
    expect(trustgateCodeLink("a.kt", 7)).toBe(`${TRUSTGATE_REPO}/a.kt#L7`);
    expect(iyupCodeLink("a.go", 1, 2)).toBe(`${IYUP_REPO}/a.go#L1-L2`);
  });

  it("quote TrustGate's backend scorer and gate, and the phone's re-check only when a payment is confirmed", () => {
    const files = (proof: ReturnType<typeof deviceProofFor>) => proof.code.map((excerpt) => excerpt.file.split("/").pop());
    expect(files(deviceProofFor(assessDevice({})))).toEqual(["RiskScorer.kt", "SensitiveActionGate.kt"]);
    expect(files(deviceProofFor(assessDevice({ test_keys: "found" })))).toEqual(["RiskScorer.kt", "SensitiveActionGate.kt", "ReferenceBackend.kt", "TrustGateViewModel.kt"]);
  });

  it.each<[MoveId, string, string]>([
    ["replay", "ReferenceBackend.kt#L845-L846", "RejectionReason.CHALLENGE_REUSED"],
    ["changed", "ReferenceBackend.kt#L802-L818", "RejectionReason.SIGNATURE_MISMATCH"],
    ["late", "ReferenceBackend.kt#L797-L799", "RejectionReason.OUTSIDE_TIME_WINDOW"],
    ["rapid", "ReferenceBackend.kt#L755-L769", "limitBroken(deviceKey, payload.amountMinor, receivedAt)"],
    ["lie", "RiskPolicy.kt#L75-L82", "Play Integrity check invalid"],
  ])("quote the lines that decided Break it's %s answer", async (move, link, line) => {
    const proof = labProofFor(await runMove(move, crypto, await createPhone(crypto)));
    const [{ file, from, lines }] = proof.code;
    expect(trustgateCodeLink(file, from, from + lines.length - 1).endsWith(link)).toBe(true);
    expect(proof.code[0].lines.join("\n")).toContain(line);
    expect(proof.tests.length).toBeGreaterThan(0);
  });

  it("pin a source for each of Break it's six checks", () => {
    for (const { id } of serverChecks) for (const endpoint of ["check", "pay"] as const) expect(checkSource(id, endpoint).link.startsWith(TRUSTGATE_REPO)).toBe(true);
  });

  it.each<[PayOutcome, string, string]>([
    ["APPLIED", "ProviderWebhookService.java#L165", "ledgerService.capture("],
    ["IDEMPOTENCY_REPLAYED", "PaymentIntentService.java#L200", "replay(existing, request, idempotencyKey, caller)"],
    ["SENT_TO_REVIEW", "ProviderWebhookService.java#L116", "ReviewReason.AMOUNT_MISMATCH"],
    ["INVALID_SIGNATURE", "WebhookSignatureVerifier.java#L55", "reject(\"signature_mismatch\""],
    ["MISSING_CREDIT", "ThreeWayReconciliationService.java#L138", "BrokenReason.MISSING_CREDIT"],
  ])("quote the line that decided Payflow's %s answer, and a test for it", (outcome, link, text) => {
    const { code, line } = answerDetails[outcome];
    expect(detailLink(code, line).startsWith(REPO_AT)).toBe(true);
    expect(detailLink(code, line).endsWith(link)).toBe(true);
    expect(detailLines[code].lines.find(({ number }) => number === line)?.text).toContain(text);
    expect(payAnswers[outcome].test.file).toMatch(/^src\/test\/java\/.+Test\.java$/);
  });

  // Compared line by line with the repo at the pinned commit.
  it.each<[WatchOutcome, string, string, string]>([
    ["fast", "probe.go#L128", "res.Latency > c.t.DegradedAfter", "probe_test.go#L54"],
    ["recovered", "probe.go#L121", "if res.Up || !retryable[res.Reason] {", "probe_test.go#L66"],
    ["TargetSlow", "alert.rules.yml#L77", "- alert: TargetSlow", "alert.rules.test.yml#L179"],
    ["TargetRegionalFailure", "alert.rules.yml#L64", "- alert: TargetRegionalFailure", "alert.rules.test.yml#L59"],
    ["PingAgentDown", "alert.rules.yml#L197", "- alert: PingAgentDown", "alert.rules.test.yml#L252"],
    ["TargetDown", "alert.rules.yml#L50", "- alert: TargetDown", "alert.rules.test.yml#L10"],
  ])("quote the line that decided iYup's %s answer, and a test for it", (outcome, link, text, tested) => {
    const { code, line } = watchAnswers[outcome];
    expect(watchLink(code, line).startsWith(IYUP_REPO)).toBe(true);
    expect(watchLink(code, line).endsWith(link)).toBe(true);
    expect(watchLines[code].lines.find(({ number }) => number === line)?.text).toContain(text);
    const { test } = answerNotes[outcome];
    expect(iyupCodeLink(test.file, test.line).endsWith(tested)).toBe(true);
  });

  it("quote iYup's slow rule only for the slow page", () => {
    const slow = runUptime({ page: "slow", scope: "both", agent: "reporting" }, 12).at(-1)!;
    const quick = runUptime({ page: "quick", scope: "both", agent: "reporting" }, 12).at(-1)!;
    const lines = (proof: ReturnType<typeof uptimeProofFor>) => proof.code.flatMap((excerpt) => excerpt.lines).join("\n");
    expect(lines(uptimeProofFor({ page: "slow", scope: "both", agent: "reporting" }, slow))).toContain("res.Degraded =");
    expect(lines(uptimeProofFor({ page: "quick", scope: "both", agent: "reporting" }, quick))).not.toContain("res.Degraded =");
  });
});
