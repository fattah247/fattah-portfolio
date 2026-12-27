import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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


const suggestedTrick = () => document.querySelector('[data-world="monitor"] .pw-trick[data-suggested] b')?.textContent;
const pickTrick = (trick: string) => {
  fireEvent.click(within(screen.getByRole("group", { name: "Pick a trick" })).getByRole("button", { name: new RegExp(`^${trick}`) }));
  act(() => vi.advanceTimersByTime(0));
};

function ScenarioRoundTripHost({ first = 0 }: { first?: number }) {
  const [slug, setSlug] = useState(scenarios[first].slug);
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

  it.each([["Payflow", 0], ["TrustGate", 2]] as const)("brings %s's picture up once when Technical details is pressed on a short phone, and only then", (_, index) => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 664 });
    const edges: Record<string, Partial<DOMRect>> = { "#case-workspace": { bottom: 614, top: 30 }, ".case-progress": { bottom: 127, height: 45 }, ".scenario-frame": { top: 210 }, ".lab-captions": { bottom: 672 } };
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function rect(this: Element) {
      const known = Object.keys(edges).find((selector) => this.matches(selector));
      return { bottom: 0, height: 0, left: 0, right: 0, top: 0, width: 0, ...(known && edges[known]) } as DOMRect;
    });
    try {
      render(
        <WorkspaceManagerProvider>
          <DebuggerWorkspace initialConditions={scenarios[index].defaults} initialTechnical onClose={vi.fn()} scenario={scenarios[index]} />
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

  it.each([["Payflow", 0], ["TrustGate", 2]] as const)("brings %s's picture up on a tablet and a computer only when that shows the comparison", (_, index) => {
    const edges: Record<string, Partial<DOMRect>> = { "#case-workspace": { bottom: 700, top: 30 }, ".case-progress": { bottom: 129, height: 51 }, ".scenario-frame": { bottom: 658, top: 269 }, ".lab-captions": {} };
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function rect(this: Element) {
      const known = Object.keys(edges).find((selector) => this.matches(selector));
      return { bottom: 0, height: 0, left: 0, right: 0, top: 0, width: 0, ...(known && edges[known]) } as DOMRect;
    });
    try {
      render(
        <WorkspaceManagerProvider>
          <DebuggerWorkspace initialConditions={scenarios[index].defaults} onClose={vi.fn()} scenario={scenarios[index]} />
        </WorkspaceManagerProvider>,
      );
      const page = document.querySelector<HTMLElement>("#case-workspace")!;
      Object.defineProperty(page, "scrollHeight", { configurable: true, value: 4000 });
      const key = () => screen.getByRole("button", { name: "Technical details" });
      const press = () => { fireEvent.click(key()); act(() => { vi.advanceTimersByTime(700); }); return page.scrollTop; };
      /** Where the page ends with the details on, then off again. */
      const ends = (mode: string, captions: number) => {
        document.documentElement.dataset.systemMode = mode;
        edges[".lab-captions"] = { bottom: captions };
        page.scrollTop = 1000;
        return [press(), press()];
      };
      expect([ends("tablet", 824), ends("computer", 824)]).toEqual([[1132, 1132], [1132, 1132]]);
      expect(ends("tablet", 690)).toEqual([1000, 1000]);
      expect(ends("tablet", 900)).toEqual([1000, 1000]);
      // The test's window is wider than high: a phone on its side.
      expect(ends("phone", 824)).toEqual([1000, 1000]);
    } finally {
      vi.restoreAllMocks();
      delete document.documentElement.dataset.systemMode;
    }
  });

  it("brings the scenario player into sight after a choice made with a key, before the story moves, and only then", () => {
    const edges: Record<string, Partial<DOMRect>> = { "#case-workspace": { bottom: 760, top: 30 }, ".case-progress": { bottom: 129, height: 51 }, ".scenario-screen": { bottom: 805, top: 380 }, ".scenario-controls": { bottom: 884, top: 805 }, ".scenario-controls button": { bottom: 868, top: 821 } };
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function rect(this: Element) {
      const known = Object.keys(edges).find((selector) => this.matches(selector));
      return { bottom: 0, height: 0, left: 0, right: 0, top: 0, width: 0, ...(known && edges[known]) } as DOMRect;
    });
    try {
      render(
        <WorkspaceManagerProvider>
          <DebuggerWorkspace initialConditions={scenarios[0].defaults} onClose={vi.fn()} scenario={scenarios[0]} />
        </WorkspaceManagerProvider>,
      );
      const page = document.querySelector<HTMLElement>("#case-workspace")!;
      const choose = (name: string | RegExp, detail: number) => {
        page.scrollTop = 1000;
        const key = screen.getByRole("button", { name });
        key.focus();
        fireEvent.click(key, { detail });
        act(() => { vi.advanceTimersByTime(900); });
        const { scrollTop } = page;
        fireEvent.click(screen.getByRole("button", { name: "All scenarios" }), { detail: 1 });
        return scrollTop;
      };
      expect([choose(/^Paying twice/, 0), choose("Play all five", 0)]).toEqual([1136, 1136]);
      expect([choose(/^Paying twice/, 1), choose("Play all five", 1)]).toEqual([1000, 1000]);
      edges[".scenario-controls button"] = { bottom: 760, top: 713 };
      expect(choose(/^Paying twice/, 0)).toBe(1000);
      // A phone on its side: no tabs, and the controls beside the picture.
      Object.assign(edges, { "#case-workspace": { bottom: 345, top: 0 }, ".case-progress": {}, ".scenario-screen": { bottom: 400, top: 60 }, ".scenario-controls": { bottom: 400, top: 250 }, ".scenario-controls button": { bottom: 400, top: 356 } });
      expect(choose(/^Paying twice/, 0)).toBe(1067);
      // Back to a row behind the tabs, in a list too high for the window.
      Object.assign(edges, { "#case-workspace": { bottom: 345, top: 0 }, ".case-progress": { bottom: 127, height: 45 }, ".scenario-list button": { bottom: 94, top: 26 } });
      fireEvent.click(screen.getByRole("button", { name: /^Paying twice/ }), { detail: 1 });
      page.scrollTop = 1000;
      screen.getByRole("button", { name: "All scenarios" }).focus();
      fireEvent.click(screen.getByRole("button", { name: "All scenarios" }), { detail: 0 });
      act(() => { vi.advanceTimersByTime(900); });
      expect(page.scrollTop).toBe(887);
      // On its side again, where only the title bar stays over the top.
      Object.assign(edges, { ".case-progress": {}, ".window-chrome": { bottom: 52, top: 0 } });
      fireEvent.click(screen.getByRole("button", { name: /^Paying twice/ }), { detail: 1 });
      page.scrollTop = 1000;
      screen.getByRole("button", { name: "All scenarios" }).focus();
      fireEvent.click(screen.getByRole("button", { name: "All scenarios" }), { detail: 0 });
      act(() => { vi.advanceTimersByTime(900); });
      expect(page.scrollTop).toBe(962);
    } finally {
      vi.restoreAllMocks();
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

  it("lights Story at the top of a case, however short the story is", () => {
    render(
      <WorkspaceManagerProvider>
        <DebuggerWorkspace scenario={scenarios[0]} initialConditions={scenarios[0].defaults} onClose={vi.fn()} />
      </WorkspaceManagerProvider>,
    );
    // Without a layout every section starts at 0, above the reading line: the last one would win.
    act(() => vi.advanceTimersByTime(400));
    const current = screen.getByRole("navigation", { name: "Case chapters" }).querySelectorAll("[aria-current]");
    expect(Array.from(current, (link) => link.getAttribute("href"))).toEqual(["#context"]);
  });

  it("plays a move, opens and closes evidence, and switches projects", () => {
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

    // The picture tells what happens, so the workspace stays quiet.
    fireEvent.click(screen.getByRole("button", { name: /^Paying twice/ }));
    act(() => vi.advanceTimersByTime(900));
    expect(document.querySelector('.sr-only[role="status"]')?.textContent).not.toMatch(/Result:/);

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

  it("draws Payflow's card machine, not a pixel world, and leaves the address's conditions alone", () => {
    window.history.replaceState(null, "", "/case/payflow");
    render(
      <WorkspaceManagerProvider>
        <DebuggerWorkspace scenario={scenarios[0]} initialConditions={{ ...scenarios[0].defaults, amount: "differs" }} onClose={vi.fn()} />
      </WorkspaceManagerProvider>,
    );
    const replay = within(document.querySelector<HTMLElement>('[data-instrument="payflow"]')!);
    expect(document.querySelector('[data-instrument="payflow"] [data-world]')).toBeNull();
    expect(replay.getByText("5 scenarios")).toBeTruthy();
    fireEvent.click(replay.getByRole("button", { name: /^Paying twice/ }));
    act(() => vi.advanceTimersByTime(30_000));
    expect(replay.getByRole("status").textContent).toBe("Order 12 is already paid, so the card is not charged again.");
    expect(window.location.search).toContain("amount=differs");
  });

  it("draws TrustGate's payment, not a pixel world, whatever phone the address names", () => {
    window.history.replaceState(null, "", "/case/trustgate");
    render(
      <WorkspaceManagerProvider>
        <DebuggerWorkspace scenario={scenarios[2]} initialConditions={{ ...scenarios[2].defaults, root_package: "found" }} onClose={vi.fn()} />
      </WorkspaceManagerProvider>,
    );
    expect(document.querySelector('[data-instrument="trustgate"] [data-world]')).toBeNull();
    expect(screen.getByText("6 scenarios")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Hacked phone/ })).toBeTruthy();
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
    render(<ScenarioRoundTripHost first={1} />);
    const trick = monitorRounds[3].trick;
    expect(suggestedTrick()).not.toBe(trick);
    pickTrick(trick);

    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    act(() => vi.advanceTimersByTime(0));
    expect(screen.getByRole("heading", { name: scenarios[0].title })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Next: Service observability" }));
    act(() => vi.advanceTimersByTime(0));
    expect(screen.getByRole("heading", { name: scenarios[1].title })).toBeTruthy();
    expect(suggestedTrick()).toBe(trick);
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
    render(<ScenarioRoundTripHost first={1} />);
    const story = suggestedTrick();
    pickTrick(monitorRounds[3].trick);

    // Reset returns the case to its story, and the tricks are offered again from the first.
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    act(() => vi.advanceTimersByTime(900));
    expect(suggestedTrick()).toBe(story);
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    act(() => vi.advanceTimersByTime(0));
    fireEvent.click(screen.getByRole("button", { name: "Next: Service observability" }));
    act(() => vi.advanceTimersByTime(0));

    expect(suggestedTrick()).toBe(story);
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
    expect(screen.getByRole("heading", { name: "Try it" })).toBeTruthy();
    const intro = document.querySelector<HTMLElement>(".case-intro")!;
    expect(intro.querySelector("h1")?.textContent).toBe(scenario.title);
    expect(Array.from(intro.querySelectorAll("p"), (line) => line.textContent)).toEqual([scenario.lead, scenario.rules]);
    // Above the game there is no picture and no key: the visitor is already here.
    expect(intro.querySelector("svg, img, a, button")).toBeNull();
    // Limits close the result, after the outcome they qualify.
    const result = screen.getByRole("group", { name: "Result" });
    expect(result.querySelector(".case-limits")?.textContent).toBe(`Limits${scenario.limitation}`);
    expect(document.querySelector(".case-index-block")).toBeNull();
    expect(document.querySelector(".case-workspace-chrome")?.textContent).not.toContain(scenario.shortTitle);
    expect(screen.queryByText(scenario.outcome)).toBeNull();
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
