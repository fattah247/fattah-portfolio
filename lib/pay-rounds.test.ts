import { describe, expect, it } from "vitest";
import { codeLink, REPO_AT } from "./pay-rounds";

describe("Payflow's code links", () => {
  it("point at the repo at one commit", () => {
    expect(REPO_AT).toMatch(/^https:\/\/github\.com\/fattah247\/Payflow-reliability\/blob\/[0-9a-f]{40}$/);
    expect(codeLink("a/B.java", 93, 98)).toBe(`${REPO_AT}/a/B.java#L93-L98`);
  });
});
