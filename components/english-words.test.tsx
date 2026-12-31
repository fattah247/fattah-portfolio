import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CounterfactualHome } from "./counterfactual-home";
import { PortfolioHeader } from "./portfolio-header";
import { WorkspaceManagerProvider } from "./workspace-manager";
import { payRunFor, payScenarios } from "../lib/pay-tap";
import { scenarios, storyResult } from "../lib/scenarios";
import type { GithubProject } from "../lib/github-projects";

// The saved words were taken from the site before its text moved into one file per language. A change
// here changes the English site: check it, then run `npx vitest run components/english-words.test.tsx -u`.

vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname, useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../lib/github-project-loader", () => ({ loadGithubProjects: vi.fn(async () => ({ projects: [], source: "fallback" })) }));

const project = (id: string, more: Partial<GithubProject> = {}): GithubProject => ({
  description: `About ${id}.`, displayName: id, homepageUrl: null, id, language: "Go", previewImageUrl: `https://example.com/${id}.png`,
  readmeExcerpt: `More about ${id}.`, repositoryUrl: `https://github.com/fattah247/${id}`, topics: ["one", "two"], updatedAt: "2026-10-13T09:43:57Z", updatedLabel: "Oct 2026", ...more,
});
const projects = [project("Alpha"), project("Beta", { homepageUrl: "https://example.com/", language: null }), project("Site", { kind: "site", language: null, repositoryUrl: null, since: "2021", updatedLabel: "" })];

const spoken = ["aria-label", "aria-valuetext", "alt", "title", "placeholder", "data-label"];
/** Every word on the page and every word a screen reader gets, one line each, in the page's order. */
function words(root: Element): string[] {
  if (root.matches("script, style, [data-language-control]")) return [];
  const lines = spoken.flatMap((name) => (root.getAttribute(name) ? [`${name}: ${root.getAttribute(name)}`] : []));
  let run = "";
  const endRun = () => { if (run.trim()) lines.push(run); run = ""; };
  for (const child of root.childNodes) {
    if (child instanceof Element) { endRun(); lines.push(...words(child)); }
    else run += child.nodeType === Node.TEXT_NODE ? child.textContent : "";
  }
  endRun();
  return lines;
}
const page = () => [`tab: ${document.title}`, ...words(document.body)].join("\n");
const saved = (name: string) => `./__words__/${name}.txt`;

const settle = () => { act(() => { vi.advanceTimersByTime(500); }); act(() => { vi.advanceTimersByTime(500); }); };
const press = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`Nothing on the page is ${selector}`);
  fireEvent.click(element);
  settle();
};

const sizes = { computer: [1440, 960], tablet: [820, 1180], phone: [390, 844] } as const;
function open(size: keyof typeof sizes, href: string, props: Parameters<typeof CounterfactualHome>[0] = {}) {
  [window.innerWidth, window.innerHeight] = sizes[size];
  window.history.replaceState(null, "", href);
  render(<WorkspaceManagerProvider><PortfolioHeader /><CounterfactualHome githubProjects={projects} githubProjectsSource="github" {...props} /></WorkspaceManagerProvider>);
  settle();
}

describe("the English site, word for word", () => {
  beforeEach(() => {
    vi.stubEnv("TZ", "Asia/Jakarta");
    vi.useFakeTimers({ now: new Date("2026-12-31T09:05:00Z") });
    vi.stubGlobal("matchMedia", (query: string) => ({ addEventListener: vi.fn(), matches: false, media: query, removeEventListener: vi.fn() }));
    HTMLElement.prototype.scrollTo = vi.fn() as never;
    window.scrollTo = vi.fn() as never;
    document.title = "";
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  for (const size of ["computer", "tablet", "phone"] as const) {
    it(`Home and Recents on a ${size}`, async () => {
      open(size, "/");
      const home = page();
      press(".taskbar-overview, .tablet-shelf-group:last-child button, .phone-system-navigation button:last-child");
      await expect(`${home}\n\n=== Recents\n${page()}`).toMatchFileSnapshot(saved(`home-${size}`));
    });
    it(`Projects on a ${size}, and Recents with it open`, async () => {
      open(size, "/#selected-work");
      const list = page();
      press(".taskbar-overview, .tablet-shelf-group:last-child button, .phone-system-navigation button:last-child");
      await expect(`${list}\n\n=== Recents\n${page()}`).toMatchFileSnapshot(saved(`projects-${size}`));
    });
    it(`Experience on a ${size}`, async () => {
      open(size, "/brief", { initialExperienceOpen: true });
      await expect(page()).toMatchFileSnapshot(saved(`experience-${size}`));
    });
  }

  it.each(["Alpha", "Beta", "Site"])("the side project %s", async (id) => {
    open("computer", `/projects/${id}`, { initialGithubProjectId: id });
    await expect(page()).toMatchFileSnapshot(saved(`project-${id.toLowerCase()}`));
  });

  it("a saved list, and an empty one", async () => {
    open("computer", "/#selected-work", { githubProjects: projects.slice(0, 1), githubProjectsSource: "fallback" });
    const one = page();
    cleanup();
    open("computer", "/#selected-work", { githubProjects: [], githubProjectsSource: "github" });
    await expect(`${one}\n\n=== Empty\n${page()}`).toMatchFileSnapshot(saved("projects-saved"));
  });

  it.each(["payflow", "iyup", "trustgate"] as const)("the case %s, with Technical details and its evidence", async (slug) => {
    open("computer", `/case/${slug}?technical=1`, { initialCaseSlug: slug, initialCaseTechnical: true });
    const closed = page();
    press(".lab-foot button");
    const answers = page();
    press(".evidence-card");
    await expect([closed, answers, page()].join("\n\n=== Next\n")).toMatchFileSnapshot(saved(`case-${slug}`));
  });

  it.each([["contact", "/#contact", {}], ["products", "/products", { initialProductsOpen: true }]] as const)("the app %s", async (name, href, props) => {
    open("computer", href, props);
    await expect(page()).toMatchFileSnapshot(saved(name));
  });

  it("every sentence of the payment game", async () => {
    const runs = payScenarios.flatMap(({ id, line, name }) => {
      const { answer, closing, picture, shots } = payRunFor(id, { detailed: false });
      return [`=== ${name}: ${line}`, ...shots.map(({ detail, say, scene }) => [scene.corner, say, detail.left, detail.sign, detail.right, ...detail.captions, detail.sentence].join(" | ")), closing, picture, answer.result, answer.test.name, ...answer.more];
    });
    const results = scenarios.flatMap((scenario) => [storyResult(scenario, "baseline"), storyResult(scenario, "designed")]);
    await expect([...runs, "=== Results", ...results].join("\n")).toMatchFileSnapshot(saved("payment-game"));
  });
});
