import { existsSync } from "node:fs";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { canoeShowcase } from "../lib/canoe";
import type { GithubProject } from "../lib/github-projects";
import { GithubProjectPreview, GithubProjectsIndex } from "./github-projects";

const site: GithubProject = {
  description: "Website for Canoe, the independent studio I founded in 2021.",
  displayName: "canoe.quest",
  homepageUrl: "https://canoe.quest",
  id: "canoe",
  kind: "site",
  language: null,
  previewImageUrl: "/projects/canoe/home.webp",
  readmeExcerpt: "A bilingual site, in English and Indonesian, built with Astro.",
  repositoryUrl: null,
  since: "2021",
  topics: ["astro"],
  updatedAt: "",
  updatedLabel: "",
};

const repository: GithubProject = {
  description: "IDX filing analysis automation system.",
  displayName: "Stock Triage",
  homepageUrl: null,
  id: "Stock-Triage",
  language: "Python",
  previewImageUrl: "https://opengraph.githubassets.com/portfolio/fattah247/Stock-Triage",
  readmeExcerpt: "A local workflow for collecting public IDX filings.",
  repositoryUrl: "https://github.com/fattah247/Stock-Triage",
  topics: [],
  updatedAt: "2026-05-20T07:12:21Z",
  updatedLabel: "May 2026",
};

afterEach(cleanup);

describe("side projects", () => {
  it("lists a live site as such and counts only repositories toward GitHub", () => {
    render(<GithubProjectsIndex onOpenProject={vi.fn()} projects={[site, repository]} source="github" />);

    const siteRow = screen.getByRole("link", { name: "Open canoe.quest project preview" });
    expect(siteRow.getAttribute("data-language")).toBe("Live site");
    expect(within(siteRow).getByText("Since 2021")).toBeTruthy();
    expect(within(screen.getByRole("link", { name: "Open Stock Triage project preview" })).getByText("Updated May 2026")).toBeTruthy();
    const link = screen.getByRole("link", { name: "1 public repo on GitHub, opens in a new tab" });
    expect(link.querySelector(".github-project-count")?.textContent).toBe("1 public repo on GitHub");
  });

  it("opens a live site with a visit link instead of a source link", () => {
    render(<GithubProjectPreview onSelectProject={vi.fn()} project={site} projects={[site, repository]} />);

    const visit = screen.getByRole("link", { name: "Visit canoe.quest, opens in a new tab" });
    expect(visit.getAttribute("href")).toBe("https://canoe.quest");
    expect(visit.getAttribute("target")).toBe("_blank");
    expect(screen.queryByRole("link", { name: /View source/ })).toBeNull();
    expect(screen.getByRole("heading", { name: "About the site" })).toBeTruthy();
    expect(screen.getByText("Private")).toBeTruthy();
  });

  it.each([site, repository])("steps its headings down one level at a time: $displayName", (project) => {
    render(<GithubProjectPreview onSelectProject={vi.fn()} project={project} projects={[site, repository]} />);
    expect(screen.getAllByRole("heading").map((heading) => heading.tagName)).toEqual(["H1", "H2"]);
  });

  it("shows a site's home page and its work, each linking to the page it was captured from", () => {
    render(<GithubProjectPreview onSelectProject={vi.fn()} project={{ ...site, showcase: canoeShowcase }} projects={[site, repository]} />);

    const work = screen.getByRole("list", { name: "Work on canoe.quest" });
    const samples = within(work).getAllByRole("link");
    expect(samples.map((link) => link.getAttribute("href"))).toEqual(canoeShowcase.samples.map((sample) => sample.href));
    expect(samples.every((link) => link.getAttribute("target") === "_blank")).toBe(true);
    expect(within(work).getAllByText(/concept$/)).toHaveLength(4);
    for (const { src } of [canoeShowcase.cover, ...canoeShowcase.samples]) expect(existsSync(`public${src}`), src).toBe(true);
    expect(screen.getByText(/The samples are the studio’s own concept pieces/)).toBeTruthy();
  });

  it("keeps the source link first for a public repository", () => {
    render(<GithubProjectPreview onSelectProject={vi.fn()} project={repository} projects={[site, repository]} />);

    expect(screen.getByRole("link", { name: "View source, opens in a new tab" }).getAttribute("href")).toBe("https://github.com/fattah247/Stock-Triage");
    expect(screen.getByRole("navigation", { name: "Move between side project previews" })).toBeTruthy();
  });
});

describe("GithubProjectsIndex when GitHub isn't answering", () => {
  afterEach(cleanup);

  it("says the list beside it is a saved copy, and says nothing when it is live", () => {
    const note = "GitHub isn't answering right now, so this is a saved copy of the list.";
    const { rerender } = render(<GithubProjectsIndex onOpenProject={vi.fn()} projects={[site, repository]} source="fallback" />);
    expect(screen.getByText(note)).toBeTruthy();
    rerender(<GithubProjectsIndex onOpenProject={vi.fn()} projects={[site, repository]} source="github" />);
    expect(screen.queryByText(note)).toBeNull();
  });
});
