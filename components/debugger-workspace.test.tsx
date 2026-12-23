import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REPO_AT, roundEnd, rounds } from "../lib/pay-rounds";
import { roundEnd as monitorEnd, rounds as monitorRounds } from "../lib/monitor-rounds";
import { IYUP_REPO } from "../lib/uptime-proof";
import { scenarios } from "../lib/scenarios";
import { caseSections, DebuggerWorkspace } from "./debugger-workspace";
import { WorkspaceManagerProvider } from "./workspace-manager";

function installBrowserStubs() {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 960 });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn((query: string) => ({
      addEventListener: vi.fn(),
      matches: query.includes("prefers-reduced-motion") ? false : false,
      media: query,
      removeEventListener: vi.fn(),
    })),
  });
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: vi.fn() });
}


/** Lets the pay world play until it reaches a phase: the question ("ask") or the "result". */
function untilPhase(phase: string) {
  for (let turn = 0; turn < 160 && document.querySelector(".pay-world")?.getAttribute("data-phase") !== phase; turn += 1) act(() => vi.advanceTimersByTime(500));
  // One act holds every render until it ends, so the last beat's render needs one more.
  act(() => vi.advanceTimersByTime(0));
}

/** Picks a trick in the pay world, answers its question, and plays on to the result. */
function playTrick(trick: string, answer: string) {
  fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: new RegExp(`^${trick}`) }));
  untilPhase("ask");
  fireEvent.click(screen.getByRole("button", { name: answer }));
  untilPhase("result");
}

/** The one line the pay world says now: who says it, the stamp on Payflow's answer, and the words. */
function lineNow() {
  const bubble = document.querySelector(".pw-bubble");
  if (!bubble) return document.querySelector(".pw-narration")?.textContent ?? "";
  const stamp = bubble.querySelector(".pw-bubble-stamp")?.textContent;
  return `${bubble.querySelector(".pw-bubble-head b")?.textContent}${stamp ? ` [${stamp}]` : ""}: ${bubble.querySelector(".pw-bubble-text")?.textContent}`;
}

const text = (selector: string) => document.querySelector(selector)?.textContent;
const suggestedTrick = () => text(".pw-trick[data-suggested] b");

function ScenarioRoundTripHost() {
  const [slug, setSlug] = useState(scenarios[0].slug);
  const scenario = scenarios.find((item) => item.slug === slug) ?? scenarios[0];
  return (
    <WorkspaceManagerProvider>
      <DebuggerWorkspace
        scenario={scenario}
        initialConditions={scenario.defaults}
        onClose={vi.fn()}
        onSelectScenario={setSlug}
      />
    </WorkspaceManagerProvider>
  );
}

describe("DebuggerWorkspace", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installBrowserStubs();
    window.history.replaceState(null, "", "/case/payflow");
  });

  afterEach(() => {
    cleanup();
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it("exposes the complete chapter sequence and preserves smooth in-window navigation", () => {
    render(
      <WorkspaceManagerProvider>
        <DebuggerWorkspace scenario={scenarios[0]} initialConditions={scenarios[0].defaults} onClose={vi.fn()} />
      </WorkspaceManagerProvider>,
    );

    const chapterNav = screen.getByRole("navigation", { name: "Case chapters" });
    for (const section of caseSections) {
      expect(chapterNav.querySelector(`a[href="#${section.id}"]`)).toBeTruthy();
    }

    fireEvent.click(chapterNav.querySelector('a[href="#replay"]')!);
    expect(window.location.hash).toBe("#replay");
  });

  it("starts Try it right under the tabs on a phone, where its picture and keys need the whole screen", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    try {
      render(
        <WorkspaceManagerProvider>
          <DebuggerWorkspace scenario={scenarios[2]} initialConditions={scenarios[2].defaults} onClose={vi.fn()} />
        </WorkspaceManagerProvider>,
      );
      const page = document.querySelector<HTMLElement>("#case-workspace")!;
      const landsAt = (id: string, mode: string) => {
        document.documentElement.dataset.systemMode = mode;
        page.scrollTop = 0;
        vi.spyOn(document.getElementById(id)!, "getBoundingClientRect").mockReturnValue({ top: 500 } as DOMRect);
        fireEvent.click(screen.getByRole("navigation", { name: "Case chapters" }).querySelector(`a[href="#${id}"]`)!);
        return page.scrollTop;
      };
      expect([landsAt("replay", "phone"), landsAt("replay", "computer"), landsAt("evidence", "phone")]).toEqual([500, 476, 476]);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      delete document.documentElement.dataset.systemMode;
    }
  });

  it("brings the machine up once when Technical details is pressed on a short phone, and only then", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 664 });
    const edges: Record<string, Partial<DOMRect>> = { "#case-workspace": { bottom: 614, top: 30 }, ".case-progress": { bottom: 127, height: 45 }, ".paper-machine": { top: 210 }, ".lab-captions": { bottom: 672 } };
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function rect(this: Element) {
      const known = Object.keys(edges).find((selector) => this.matches(selector));
      return { bottom: 0, height: 0, left: 0, right: 0, top: 0, width: 0, ...(known && edges[known]) } as DOMRect;
    });
    try {
      render(
        <WorkspaceManagerProvider>
          <DebuggerWorkspace initialConditions={scenarios[2].defaults} initialTechnical onClose={vi.fn()} scenario={scenarios[2]} />
        </WorkspaceManagerProvider>,
      );
      document.documentElement.dataset.systemMode = "phone";
      const page = document.querySelector<HTMLElement>("#case-workspace")!;
      const press = () => { fireEvent.click(screen.getByRole("button", { name: "Technical details" })); act(() => { vi.advanceTimersByTime(700); }); return page.scrollTop; };
      page.scrollTop = 1000;
      act(() => { vi.advanceTimersByTime(700); });
      expect(page.scrollTop).toBe(1000);
      expect(press()).toBe(1000);
      expect(press()).toBe(1075);
      edges[".lab-captions"] = { bottom: 597 };
      expect([press(), press()]).toEqual([1075, 1075]);
    } finally {
      vi.restoreAllMocks();
      delete document.documentElement.dataset.systemMode;
    }
  });

  it("preserves a direct chapter URL while the project workspace settles", () => {
    window.history.replaceState(null, "", "/case/payflow#evidence");

    render(
      <WorkspaceManagerProvider>
        <DebuggerWorkspace scenario={scenarios[0]} initialConditions={scenarios[0].defaults} onClose={vi.fn()} />
      </WorkspaceManagerProvider>,
    );

    act(() => vi.advanceTimersByTime(1_200));

    expect(window.location.hash).toBe("#evidence");
    expect(screen.getByRole("navigation", { name: "Case chapters" }).querySelector('a[href="#evidence"]')?.getAttribute("aria-current")).toBe("step");
  });

  /** The pay world: pick a trick, answer its question, and read the result back. */
  const notebookLines = () => Array.from(document.querySelectorAll(".pw-note"), (note) => note.textContent);
  const textOnScreen = () => document.querySelectorAll(".pw-bubble, .pw-narration").length;
  const result = () => ({ verdict: text(".pw-verdict"), basic: text('.pw-compare-side[data-side="basic"] b'), payflow: text('.pw-compare-side[data-side="payflow"] b') });
  const renderPayflow = (initialConditions: Record<string, string> = scenarios[0].defaults) => render(
    <WorkspaceManagerProvider>
      <DebuggerWorkspace scenario={scenarios[0]} initialConditions={initialConditions} onClose={vi.fn()} />
    </WorkspaceManagerProvider>,
  );

  it("offers four tricks, sets the scene one line at a time, asks, then shows Payflow next to a basic system", () => {
    renderPayflow();
    expect(Array.from(document.querySelectorAll(".pw-trick b"), (name) => name.textContent)).toEqual(["Sent twice", "Old message", "Wrong amount", "Lost money"]);
    expect(suggestedTrick()).toBe("Sent twice");
    expect(document.querySelector(".pw-trick[data-suggested] .pw-option-hand")).toBeTruthy();
    expect(text(".pw-goal")).toBe("Try to break the payment. Get Payflow’s books wrong, or lose the shop’s money.");
    expect(notebookLines()).toEqual(["empty"]);

    // The scene plays one line at a time, each held long enough to read: the card company charges the card and tells Payflow, which writes #1 down.
    fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: /^Sent twice/ }));
    const heard: string[] = [];
    for (let turn = 0; turn < 120 && document.querySelector(".pay-world")?.getAttribute("data-phase") !== "ask"; turn += 1) {
      act(() => vi.advanceTimersByTime(250));
      expect(textOnScreen()).toBeLessThanOrEqual(1);
      const now = lineNow();
      if (now && heard.at(-1) !== now) heard.push(now);
    }
    act(() => vi.advanceTimersByTime(0));
    expect(heard).toEqual([
      "Customer: Here's my card: 750,000.",
      "Card company: Card charged: 750,000. Telling Payflow.",
      "Payflow [New]: New message #1. I note it and record the 750,000.",
      "Payflow's “got it” gets lost on the way back to the card company.",
      "Card company: No reply… I'll send #1 again. And again.",
    ]);
    expect(notebookLines()).toEqual(["#1 paid"]);
    expect(textOnScreen()).toBe(0);
    expect(text(".pw-question")).toBe("The card company sends #1 two more times. How much will Payflow's books say the shop got?");
    expect(Array.from(document.querySelectorAll(".pw-choice"), (choice) => choice.textContent)).toEqual(["750,000", "1,500,000", "2,250,000"]);

    fireEvent.click(screen.getByRole("button", { name: "1,500,000" }));
    untilPhase("result");
    expect(lineNow()).toBe("Payflow [Already noted]: #1 is already in my notebook. Nothing changes.");
    expect(result()).toEqual({ verdict: "Not quite: it's “750,000”.", basic: "2,250,000", payflow: "750,000" });
    expect(text('.pw-chip[data-chip="books"] b')).toBe("750,000");
    expect(screen.getByRole("button", { name: /^Next trick: old message/ })).toBeTruthy();

    // How Payflow decided: the repo's lines that decided it, its answer, and the test that holds it, linked at one commit.
    expect(screen.queryByRole("region", { name: "How Payflow decided" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "How Payflow decided" }));
    const proof = within(screen.getByRole("region", { name: "How Payflow decided" }));
    expect(proof.getByRole("link", { name: /^ProviderWebhookService\.java:93–98/ }).getAttribute("href")).toBe(`${REPO_AT}/src/main/java/id/fatarc/portfolio/payflowreliability/payment/ProviderWebhookService.java#L93-L98`);
    expect(proof.getByText("shouldIgnoreAnExactRedeliveryWithoutOpeningAReviewCaseOrPostingTwice")).toBeTruthy();
    expect(proof.getByText(/^evt1: 200 APPLIED/)).toBeTruthy();

    // The next trick doesn't make the visitor sit through the same opening: the sale is recalled in one line.
    fireEvent.click(screen.getByRole("button", { name: /^Next trick: old message/ }));
    const next: string[] = [];
    for (let turn = 0; turn < 120 && document.querySelector(".pay-world")?.getAttribute("data-phase") !== "ask"; turn += 1) {
      act(() => vi.advanceTimersByTime(250));
      const now = lineNow();
      if (now && next.at(-1) !== now) next.push(now);
    }
    expect(next).toEqual([
      "Same sale again: the card company charged 750,000, and #1 is in Payflow's notebook.",
      "The card company's earlier message, “card approved”, got stuck on a slow line.",
    ]);
    expect(notebookLines()).toEqual(["#1 paid"]);
  });

  it("hides the answer while asking, keeps the guess pressed, and names the comparison when the guess is its answer", () => {
    renderPayflow();
    fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: /^Sent twice/ }));
    untilPhase("ask");
    // The books would give the answer away, so they read "?" while the question is open.
    expect(text('.pay-world [data-chip="books"] b')).toBe("?");
    // Three times the sale is what the comparison's books say, not Payflow's.
    fireEvent.click(screen.getByRole("button", { name: "2,250,000" }));
    act(() => vi.advanceTimersByTime(100));
    expect(screen.getByRole("button", { name: "2,250,000" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "750,000" }).hasAttribute("disabled")).toBe(true);
    expect(text(".pw-band-note")).toBe("Your guess: “2,250,000”. Watch.");
    untilPhase("result");
    expect(text(".pw-verdict")).toBe("Not quite: it's “750,000”.");
    expect(text(".pw-echo")).toBe("That's what the comparison, trusting every message, would do.");
  });

  it("plays on after a guess made while paused, and ignores a tap that lands on Skip ahead as it appears", () => {
    renderPayflow();
    fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: /^Sent twice/ }));
    act(() => vi.advanceTimersByTime(100));
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    // Paused, Skip ahead steps a beat at a time up to the question.
    for (let turn = 0; turn < 60 && document.querySelector(".pay-world")?.getAttribute("data-phase") !== "ask"; turn += 1) {
      fireEvent.click(screen.getByRole("button", { name: "Skip ahead" }));
      act(() => vi.advanceTimersByTime(10));
    }
    expect(document.querySelector(".pw-view")?.hasAttribute("data-paused")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "750,000" }));
    expect(document.querySelector(".pw-view")?.hasAttribute("data-paused")).toBe(false);
    const beat = () => document.querySelector(".pw-view")?.getAttribute("data-beat");
    const before = beat();
    // A second tap of the same finger, a moment later, on what's now under it.
    fireEvent.click(screen.getByRole("button", { name: "Skip ahead" }), { detail: 1 });
    expect(beat()).toBe(before);
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  });

  it("finishes a moving message with Skip ahead, while a tap on the scene does nothing", () => {
    renderPayflow();
    fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: /^Sent twice/ }));
    // Wait for message #1 to set off from the card company.
    for (let turn = 0; turn < 200 && !document.querySelector('.pw-move [class="pw-move-tag"]'); turn += 1) act(() => vi.advanceTimersByTime(50));
    expect(notebookLines()).toEqual(["empty"]);
    fireEvent.click(document.querySelector(".pw-view")!);
    expect(document.querySelector(".pw-move")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Skip ahead" }));
    expect(document.querySelector(".pw-move")).toBeNull();
    expect(notebookLines()).toEqual(["#1 paid"]);
    expect(lineNow()).toBe("Payflow [New]: New message #1. I note it and record the 750,000.");
  });

  it("steps exactly one beat with Skip ahead while paused, and stays paused", () => {
    renderPayflow();
    fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: /^Sent twice/ }));
    for (let turn = 0; turn < 200 && !document.querySelector(".pw-bubble, .pw-narration"); turn += 1) act(() => vi.advanceTimersByTime(50));
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    const beat = () => Number(document.querySelector(".pw-view")?.getAttribute("data-beat"));
    const before = beat();
    const said = lineNow();
    act(() => vi.advanceTimersByTime(5000));
    expect(beat()).toBe(before);
    fireEvent.click(screen.getByRole("button", { name: "Skip ahead" }));
    expect(beat()).toBe(before + 1);
    expect(lineNow()).not.toBe(said);
    // Still held: time passes and nothing moves on until Resume.
    act(() => vi.advanceTimersByTime(5000));
    expect(beat()).toBe(before + 1);
    expect(screen.getByRole("button", { name: "Resume" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    act(() => vi.advanceTimersByTime(5000));
    expect(beat()).toBeGreaterThan(before + 1);
  });

  it.each(rounds.map((round) => [round.trick, round] as const))("says Right when the guess for “%s” matches what Payflow does", (trick, round) => {
    renderPayflow();
    const end = roundEnd(round);
    playTrick(trick, round.choices.find((choice) => choice.id === round.answer(end))!.label);
    const { basic, payflow } = round.compare(end);
    expect(result()).toEqual({ verdict: "Right.", basic, payflow });
    // The trick's conditions become the case's, so the address follows it.
    expect(Object.entries(round.conditions).every(([key, value]) => new URLSearchParams(window.location.search).get(key) === value || scenarios[0].defaults[key as keyof typeof scenarios[0]["defaults"]] === value)).toBe(true);
  });

  it("speaks in everyday words until the visitor asks for technical details", () => {
    renderPayflow();
    const toggle = screen.getByRole("button", { name: "Technical details" });
    playTrick("Sent twice", "750,000");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(text(".pw-frame")).not.toMatch(/evt\d|SUCCESS|APPLIED|DUPLICATE|\b200\b|inbox/);

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect([text(".pw-notebook-title"), ...notebookLines()]).toEqual(["provider_events", "evt1 SUCCESS 750000"]);
    expect(text(".pw-bubble-stamp")).toBe("200 DUPLICATE_IGNORED");
    // With technical details, the proof is open from the start.
    expect(screen.getByRole("region", { name: "How Payflow decided" })).toBeTruthy();
  });

  it("replays a condition, opens and closes evidence, and switches projects", () => {
    const onSelectScenario = vi.fn();
    render(
      <WorkspaceManagerProvider>
        <DebuggerWorkspace
          scenario={scenarios[0]}
          initialConditions={scenarios[0].defaults}
          onClose={vi.fn()}
          onSelectScenario={onSelectScenario}
        />
      </WorkspaceManagerProvider>,
    );

    // Picking a trick sets its conditions; the world tells what happens, so the workspace stays quiet.
    fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: /^Old message/ }));
    act(() => vi.advanceTimersByTime(900));
    expect(screen.getByRole("status").textContent).not.toMatch(/Result:/);

    const evidenceButton = screen.getAllByText("Open evidence")[0].closest("button");
    expect(evidenceButton).toBeTruthy();
    fireEvent.click(evidenceButton!);
    const evidenceDialog = screen.getByRole("dialog", { name: /Exhibit 01\.1/i });
    expect(evidenceDialog.getAttribute("data-window-state")).toBe("active");
    expect(screen.queryByRole("button", { name: "Close evidence" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close attached evidence" }));
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByRole("dialog", { name: /Exhibit 01\.1/i })).toBeNull();
    expect(document.activeElement).toBe(evidenceButton);
    expect(document.querySelector(".selected-work-window")?.getAttribute("data-window-state")).toBe("active");

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onSelectScenario).toHaveBeenCalledWith("iyup");
  });

  it("plays the iYup world: the address follows the trick, the answer comes from the model, and the repo proof opens", () => {
    render(
      <WorkspaceManagerProvider>
        <DebuggerWorkspace scenario={scenarios[1]} initialConditions={scenarios[1].defaults} onClose={vi.fn()} />
      </WorkspaceManagerProvider>,
    );
    window.history.replaceState(null, "", "/case/iyup");
    const monitor = () => document.querySelector('[data-world="monitor"]')?.getAttribute("data-phase");
    const until = (phase: string) => {
      for (let turn = 0; turn < 600 && monitor() !== phase; turn += 1) act(() => vi.advanceTimersByTime(100));
      act(() => vi.advanceTimersByTime(0));
    };
    // The story's page is slow, so the slow trick is the one suggested.
    expect(document.querySelector('[data-world="monitor"] .pw-trick[data-suggested] b')?.textContent).toBe("Slow the page");
    const outage = monitorRounds[3];
    fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: new RegExp(`^${outage.trick}`) }));
    act(() => vi.advanceTimersByTime(0));
    expect(new URLSearchParams(window.location.search).get("page")).toBe(outage.conditions.page);
    until("ask");
    const right = outage.choices.find((choice) => choice.id === outage.answer(monitorEnd(outage)))!.label;
    fireEvent.click(screen.getByRole("button", { name: right }));
    until("result");
    expect(document.querySelector('[data-world="monitor"] .pw-verdict')?.textContent).toBe("Right.");
    fireEvent.click(screen.getByRole("button", { name: "How iYup decided" }));
    const proof = within(screen.getByRole("region", { name: "How iYup decided" }));
    expect(proof.getAllByRole("link")[0].getAttribute("href")).toContain(IYUP_REPO);
  });

  it("draws TrustGate's payment, not a pixel world, whatever phone the address names", () => {
    window.history.replaceState(null, "", "/case/trustgate");
    render(
      <WorkspaceManagerProvider>
        <DebuggerWorkspace scenario={scenarios[2]} initialConditions={{ ...scenarios[2].defaults, root_package: "found" }} onClose={vi.fn()} />
      </WorkspaceManagerProvider>,
    );
    expect(document.querySelector('[data-instrument="trustgate"] [data-world]')).toBeNull();
    expect(screen.getByText("Slide the payment in, or try to cheat.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Fake a safe phone" })).toBeTruthy();
    expect(new URLSearchParams(window.location.search).get("root_package")).toBe("found");
  });

  it("keeps the case's own announcer quiet while a world sets a round's conditions", () => {
    render(
      <WorkspaceManagerProvider>
        <DebuggerWorkspace scenario={scenarios[1]} initialConditions={scenarios[1].defaults} onClose={vi.fn()} />
      </WorkspaceManagerProvider>,
    );
    const status = () => document.querySelector('.sr-only[role="status"]')?.textContent;
    const before = status();
    // Its conditions change, but the outcome is the world's to tell, after the question.
    fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: new RegExp(`^${monitorRounds[3].trick}`) }));
    act(() => vi.advanceTimersByTime(0));
    expect(status()).toBe(before);
    expect(status()).not.toMatch(/Result:/);
  });

  it("says so in the picture's place when a screenshot doesn't load, and asks for it again", () => {
    render(
      <WorkspaceManagerProvider>
        <DebuggerWorkspace scenario={scenarios[0]} initialConditions={scenarios[0].defaults} onClose={vi.fn()} />
      </WorkspaceManagerProvider>,
    );

    fireEvent.click(screen.getAllByText("Open evidence")[0].closest("button")!);
    fireEvent.error(document.querySelector<HTMLImageElement>(".evidence-image")!);

    const wrap = document.querySelector<HTMLElement>(".evidence-image-wrap")!;
    expect(within(wrap).getByRole("status").textContent).toBe("This screenshot didn't load.");
    expect(wrap.querySelector(".evidence-image")).toBeNull();
    expect((screen.getByRole("button", { name: "Actual size" }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(within(wrap).getByRole("button", { name: "Try again" }));
    expect(within(wrap).queryByRole("status")).toBeNull();
    expect(wrap.querySelector<HTMLImageElement>(".evidence-image")?.getAttribute("src")?.endsWith(`${scenarios[0].evidence[0].src}?retry=1`)).toBe(true);
    expect(document.activeElement?.classList.contains("evidence-sheet")).toBe(true);
  });

  it("lets evidence switch between fit and actual pixels once the image has loaded", async () => {
    render(
      <WorkspaceManagerProvider>
        <DebuggerWorkspace scenario={scenarios[0]} initialConditions={scenarios[0].defaults} onClose={vi.fn()} />
      </WorkspaceManagerProvider>,
    );

    fireEvent.click(screen.getAllByText("Open evidence")[0].closest("button")!);
    const zoom = screen.getByRole("button", { name: "Actual size" }) as HTMLButtonElement;
    expect(zoom.disabled).toBe(true);

    const image = document.querySelector<HTMLImageElement>(".evidence-image")!;
    Object.defineProperty(image, "naturalWidth", { configurable: true, value: 1600 });
    Object.defineProperty(image, "naturalHeight", { configurable: true, value: 900 });
    // next/image reports load after its decode promise settles.
    await act(async () => {
      fireEvent.load(image);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(zoom.disabled).toBe(false);
    fireEvent.click(zoom);
    expect(zoom.getAttribute("aria-pressed")).toBe("true");
    expect(zoom.textContent).toBe("Fit to screen");
    expect(document.querySelector(".evidence-stage")?.hasAttribute("data-zoomed")).toBe(true);
    expect(document.querySelector<HTMLElement>(".evidence-image-wrap")?.style.inlineSize).toBe("1600px");

    fireEvent.click(zoom);
    expect(zoom.getAttribute("aria-pressed")).toBe("false");
    expect(document.querySelector(".evidence-stage")?.hasAttribute("data-zoomed")).toBe(false);
  });

  it("round-trips non-default controls with their owning scenario only", () => {
    render(<ScenarioRoundTripHost />);

    playTrick("Old message", "Paid");
    // The late “authorized” trick is now the case's setting, so the next one on offer is the wrong amount.
    expect(screen.getByRole("button", { name: /^Next trick: wrong amount/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Next: Service observability" }));
    act(() => vi.advanceTimersByTime(0));
    expect(screen.getByRole("heading", { name: scenarios[1].title })).toBeTruthy();
    expect(document.querySelector('[data-world="monitor"] .pw-trick[data-suggested] b')?.textContent).toBe("Slow the page");

    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    act(() => vi.advanceTimersByTime(0));
    expect(screen.getByRole("heading", { name: scenarios[0].title })).toBeTruthy();
    expect(suggestedTrick()).toBe("Old message");
  });

  it("keeps Technical details to the case it was turned on in", () => {
    render(<ScenarioRoundTripHost />);
    const technicalKey = () => screen.getByRole("button", { name: "Technical details" });

    fireEvent.click(technicalKey());
    act(() => vi.advanceTimersByTime(0));
    expect(technicalKey().getAttribute("aria-pressed")).toBe("true");
    expect(window.location.search).toBe("?technical=1");

    fireEvent.click(screen.getByRole("button", { name: "Next: Service observability" }));
    act(() => vi.advanceTimersByTime(0));
    window.history.replaceState(null, "", "/case/iyup");
    act(() => vi.advanceTimersByTime(0));
    expect(screen.getByRole("heading", { name: scenarios[1].title })).toBeTruthy();
    expect(technicalKey().getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    act(() => vi.advanceTimersByTime(0));
    expect(technicalKey().getAttribute("aria-pressed")).toBe("true");
  });

  it("persists reset controls when a case is reopened after switching scenarios", () => {
    render(<ScenarioRoundTripHost />);

    playTrick("Old message", "Paid");
    expect(screen.getByRole("button", { name: "Reset" })).toBeTruthy();

    // Reset returns the case to its story, and the tricks are offered again from the first.
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    act(() => vi.advanceTimersByTime(900));
    expect(suggestedTrick()).toBe("Sent twice");
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Next: Service observability" }));
    act(() => vi.advanceTimersByTime(0));
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    act(() => vi.advanceTimersByTime(0));

    expect(suggestedTrick()).toBe("Sent twice");
  });

  it.each(scenarios)("renders the complete $slug chapter and evidence journey", (scenario) => {
    window.history.replaceState(null, "", `/case/${scenario.slug}`);
    render(
      <WorkspaceManagerProvider>
        <DebuggerWorkspace scenario={scenario} initialConditions={scenario.defaults} onClose={vi.fn()} />
      </WorkspaceManagerProvider>,
    );

    const chapterNav = screen.getByRole("navigation", { name: "Case chapters" });
    for (const section of caseSections) {
      expect(chapterNav.querySelector(`a[href="#${section.id}"]`)).toBeTruthy();
      expect(document.getElementById(section.id)).toBeTruthy();
    }
    expect(caseSections.map((section) => section.label)).toEqual(["Story", "Result", "Try it", "Evidence"]);
    // The document follows the chapter order: a complete account first, then the simulator.
    const placed = caseSections.map((section) => document.getElementById(section.id)!);
    for (let index = 1; index < placed.length; index += 1) {
      expect(placed[index - 1].compareDocumentPosition(placed[index]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(document.querySelector(".case-position")?.textContent).toBe(`Case ${scenarios.indexOf(scenario) + 1} of ${scenarios.length}`);
    // The story reads in order without eyebrow labels: failure, constraint, situation, decision.
    expect(screen.queryByText("Failure")).toBeNull();
    expect(screen.queryByText("Constraint")).toBeNull();
    expect(screen.getByRole("heading", { name: "Try it" })).toBeTruthy();
    const intro = document.querySelector<HTMLElement>(".case-intro")!;
    expect(intro.querySelector("h1")?.textContent).toBe(scenario.title);
    expect(intro.querySelector(".case-consequence")?.textContent).toBe(scenario.consequence);
    expect(intro.querySelector(".case-situation")?.textContent).toBe(scenario.premise);
    expect(intro.querySelector(".case-decision-line")?.textContent).toBe(`Decision${scenario.decision}`);
    // Limits close the result, after the outcome they qualify.
    const result = screen.getByRole("group", { name: "Result" });
    expect(result.querySelector(".case-limits")?.textContent).toBe(`Limits${scenario.limitation}`);
    expect(result.querySelector(".case-result-note")?.textContent).toBe(scenario.outcome);
    expect(document.querySelector(".case-index-block")).toBeNull();
    expect(document.querySelector(".case-workspace-chrome")?.textContent).not.toContain(scenario.shortTitle);
    expect(screen.getAllByText(scenario.outcome)).toHaveLength(1);
    expect(screen.getAllByText(scenario.limitation)).toHaveLength(1);
    expect(screen.getAllByText(scenario.technology)).toHaveLength(1);
    expect(document.querySelectorAll(`a[href="${scenario.repo}"]`)).toHaveLength(1);
    expect(screen.getAllByText("Open evidence")).toHaveLength(scenario.evidence.length);
  });

  it.each(scenarios)("opens every $slug exhibit at its original public asset", (scenario) => {
    render(
      <WorkspaceManagerProvider>
        <DebuggerWorkspace scenario={scenario} initialConditions={scenario.defaults} onClose={vi.fn()} />
      </WorkspaceManagerProvider>,
    );

    for (const [index, exhibit] of scenario.evidence.entries()) {
      fireEvent.click(screen.getAllByText("Open evidence")[index].closest("button")!);
      expect(screen.getByRole("dialog", { name: new RegExp(`Exhibit ${scenario.number}\\.${index + 1}`) })).toBeTruthy();
      expect(screen.getByRole("link", { name: /Open original image/i }).getAttribute("href")).toBe(exhibit.src);
      fireEvent.click(screen.getByRole("button", { name: "Close attached evidence" }));
      act(() => vi.advanceTimersByTime(500));
    }
  });
});
