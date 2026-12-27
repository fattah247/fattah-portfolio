import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { payDrawings, PayTapScene } from "./pay-tap-scene";
import { everyLine, payRunFor, restingScene, type PayMove, type PayScene } from "../lib/pay-tap";

afterEach(cleanup);

const moves: PayMove[] = ["once", "twice", "amount", "fake", "lost"];
const scene = (more: Partial<PayScene> = {}) => <PayTapScene picture="A picture." say="A sentence." scene={{ ...restingScene, ...more }} />;
const stage = () => screen.getByRole("img", { name: "A picture." });
const find = (selector: string) => stage().querySelector<HTMLElement>(selector)!;
const said = (container: HTMLElement) => container.querySelector(".tap-say .lab-new")?.textContent;

describe("The card machine's picture", () => {
  it("is one picture with one description, and nothing in it is read out or takes the focus", () => {
    render(scene({ place: "payflow", message: { amount: 750_000, forged: false }, check: "amount", count: 3 }));
    expect(screen.getAllByRole("img")).toHaveLength(1);
    expect(stage().querySelector("a, button, input, [tabindex], [role], [aria-live]")).toBeNull();
  });

  it("says its sentence after the picture, as a subtitle, for eyes and screen readers alike", () => {
    render(scene());
    expect(stage().compareDocumentPosition(screen.getByRole("status")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("announces a sentence once, and shows it as text that isn't read again", () => {
    const { container } = render(scene());
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toBe("A sentence.");
    expect(container.querySelector(".tap-say > div")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("empties the announcement for a sentence that comes again, while its words stay on screen", () => {
    const { container, rerender } = render(scene());
    rerender(<PayTapScene picture="A picture." say="" scene={restingScene} />);
    expect(screen.getByRole("status").textContent).toBe("");
    expect(said(container)).toBe("A sentence.");
    rerender(scene());
    expect(container.querySelector(".tap-say .lab-old")).toBeNull();
  });

  it("says nothing and hides its picture while it is covered, and speaks once it is not", () => {
    const { rerender } = render(<PayTapScene covered picture="A picture." say="A sentence." scene={restingScene} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("");
    rerender(scene());
    expect(stage()).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("A sentence.");
  });

  it("draws the wrong amount in the list with only its wrong digit in red", () => {
    const { container } = render(<svg>{payDrawings.amount}</svg>);
    expect(container.textContent).toBe("740");
    expect(Array.from(container.querySelectorAll("tspan[fill]"), (digit) => digit.textContent)).toEqual(["4"]);
  });

  it("turns only the digits red that differ from the order", () => {
    const { rerender } = render(scene({ message: { amount: 740_000, forged: false } }));
    const wrong = () => Array.from(stage().querySelectorAll("[data-differs]"), (digit) => digit.textContent);
    expect(wrong()).toEqual(["4"]);
    expect(find(".tap-message [data-amount]").textContent).toBe("740,000");
    rerender(scene({ message: { amount: 750_000, forged: false } }));
    expect(wrong()).toEqual([]);
  });

  it("names the sender of a real message, and not of a forged one, whose signature is another", () => {
    const { rerender } = render(scene({ message: { amount: 750_000, forged: false } }));
    const signature = () => find(".tap-message .tap-sign path").getAttribute("d");
    const onFile = find(".tap-file .tap-sign path").getAttribute("d");
    expect(find(".tap-message > small").textContent).toBe("Card company says");
    expect(signature()).toBe(onFile);
    rerender(scene({ message: { amount: 750_000, forged: true } }));
    expect(find(".tap-message > small").textContent).toBe("A message says");
    expect(signature()).not.toBe(onFile);
  });

  it("counts the checks, and shows no count where there is none", () => {
    const { rerender } = render(scene({ check: "signature", count: null }));
    const count = () => find(".tap-count");
    expect(count().textContent).toBe("");
    expect(count().hasAttribute("data-on")).toBe(false);
    rerender(scene({ check: "amount", count: 3 }));
    expect(count().textContent).toBe("Check 3 of 4");
    expect(count().hasAttribute("data-on")).toBe(true);
  });

  it("keeps the words of a part that goes away, so they don't change while it fades", () => {
    const { rerender } = render(scene({ place: "payflow", message: { amount: 740_000, forged: true }, check: "amount", count: 3, verdict: "refused", day: 3 }));
    rerender(scene());
    expect(find(".tap-message > small").textContent).toBe("A message says");
    expect(find(".tap-message [data-amount]").textContent).toBe("740,000");
    expect(find(".tap-count").textContent).toBe("Check 3 of 4");
    expect(find(".tap-tag").textContent).toBe("refused");
    expect(find(".road-day b").textContent).toBe("3");
    expect(stage().hasAttribute("data-message")).toBe(false);
  });

  it("lights one dot a day, and says the bank got nothing only once the money is lost", () => {
    const { rerender } = render(scene({ place: "later", transfer: "moving", day: 2 }));
    expect(stage().querySelectorAll(".road-dots [data-on]")).toHaveLength(2);
    expect(find(".road-state").textContent).toBe("nothing yet");
    rerender(scene({ place: "later", transfer: "lost", day: 3 }));
    expect(stage().querySelectorAll(".road-dots [data-on]")).toHaveLength(3);
    expect(find(".road-state").textContent).toBe("nothing");
  });

  it("draws every shot of every move from the same parts, so a new press goes on from what is on screen", () => {
    const { container, rerender } = render(scene());
    const parts = [".tap-world", ".tap-plastic", ".tap-message", ".tap-badge", ".tap-list", ".road-money", ".road-notice"].map((part) => [part, find(part)] as const);
    for (const move of moves) {
      for (const shot of payRunFor(move, { detailed: false }).shots) {
        rerender(<PayTapScene picture="A picture." say={shot.say} scene={shot.scene} />);
        expect(said(container)).toBe(shot.say);
        for (const [part, element] of parts) expect(find(part), `${move} at ${shot.at}: ${part}`).toBe(element);
      }
    }
  }, 30_000);

  it("never says Approved or Not paid yet", () => {
    const { container } = render(scene());
    expect(`${container.textContent} ${everyLine.join(" ")}`).not.toMatch(/approved|not paid yet/i);
  });
});

describe("pay-tap.css", () => {
  const css = readFileSync("app/pay-tap.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const moving = css.indexOf("@media (prefers-reduced-motion: no-preference)");

  it("moves nothing for a visitor who asked for less motion", () => {
    expect(moving).toBeGreaterThan(0);
    expect(css.slice(0, moving)).not.toMatch(/\btransition\b|\banimation\b/);
    expect(css).not.toMatch(/@keyframes|infinite/);
  });

  it("keeps translate and transform in separate rules, since the build folds them into one that can't move in a curve", () => {
    for (const [rule] of css.matchAll(/\{[^{}]*\}/g)) expect(/[{;]\s*translate:/.test(rule) && /[{;]\s*transform:/.test(rule), rule).toBe(false);
  });

  it("keeps every text in the picture at 12px or more", () => {
    const picture = css.slice(css.indexOf(".tap-stage {"), css.indexOf(".tap-slip"));
    const sizes = Array.from(picture.matchAll(/(?:font-size:|font:[^;]*?)\s*max\((\d+)px/g), ([, size]) => Number(size));
    expect(sizes.length).toBeGreaterThan(15);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
    expect((picture.match(/font(?:-size)?:[^;]*\d(?:px|cqi)/g) ?? []).filter((rule) => !rule.includes("max("))).toEqual([]);
  });

  it("has no blur, no glow and no gradient", () => {
    expect(css).not.toMatch(/blur\(|gradient|backdrop-filter/);
    for (const [, shadow] of css.matchAll(/box-shadow:([^;}]*)/g)) expect(shadow).toMatch(/var\(--bevel|0 (?:-1px )?(?:var|#)/);
  });
});
