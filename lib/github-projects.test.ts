import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getGithubProjects, githubProjectMetadata, type GithubProject } from "./github-projects";

type NextRequestInit = RequestInit & { next?: { revalidate?: number } };

function repository(overrides: Record<string, unknown> = {}) {
  return {
    archived: false,
    description: "A public project.",
    fork: false,
    full_name: "fattah247/example-project",
    homepage: "https://example.com",
    html_url: "https://github.com/fattah247/example-project",
    language: "TypeScript",
    name: "example-project",
    private: false,
    pushed_at: "2026-07-10T12:00:00Z",
    topics: ["portfolio", "typescript", "tooling"],
    updated_at: "2026-08-20T12:00:00Z",
    ...overrides,
  };
}

const repositoriesOnly = (projects: GithubProject[]) => projects.filter((project) => project.kind !== "site");

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("getGithubProjects", () => {
  it("loads only public portfolio repositories and reduces README content to an excerpt", async () => {
    vi.stubEnv("GITHUB_TOKEN", "");
    const fetchMock = vi.fn<(input: string | URL | Request, init?: NextRequestInit) => Promise<Response>>(async (input) => {
      const url = String(input);
      if (url.includes("/users/fattah247/repos")) {
        return new Response(JSON.stringify([
          repository(),
          repository({ name: "untagged", full_name: "fattah247/untagged", topics: ["typescript"] }),
          repository({ name: "forked", full_name: "fattah247/forked", fork: true }),
          repository({ name: "archived", full_name: "fattah247/archived", archived: true }),
        ]));
      }
      return new Response("# Example Project\n\nA repository README paragraph with enough detail to become the on-site project preview.\n\n## Setup\n\nRun the project locally.");
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await getGithubProjects();

    expect(result.source).toBe("github");
    const repositories = repositoriesOnly(result.projects);
    expect(repositories).toHaveLength(1);
    expect(repositories[0]).toMatchObject({
      displayName: "example project",
      homepageUrl: "https://example.com/",
      id: "example-project",
      topics: ["typescript", "tooling"],
      updatedLabel: "Jul 2026",
    });
    expect(repositories[0].readmeExcerpt).toContain("repository README paragraph");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const requestOptions = fetchMock.mock.calls[0][1];
    expect((requestOptions?.headers as Record<string, string>).Authorization).toBeUndefined();
    expect(requestOptions?.next?.revalidate).toBe(21_600);
  });

  it("bounds a refresh to eight projects and nine public API requests", async () => {
    vi.stubEnv("GITHUB_TOKEN", "");
    const repositories = Array.from({ length: 12 }, (_, index) => repository({
      full_name: `fattah247/project-${index}`,
      name: `project-${index}`,
      pushed_at: `2026-07-${String(index + 1).padStart(2, "0")}T12:00:00Z`,
    }));
    const fetchMock = vi.fn<(input: string | URL | Request, init?: NextRequestInit) => Promise<Response>>(async (input) => {
      if (String(input).includes("/users/fattah247/repos")) return new Response(JSON.stringify(repositories));
      return new Response("# Project\n\nA public repository README paragraph with enough detail for the portfolio preview.");
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await getGithubProjects();

    expect(repositoriesOnly(result.projects)).toHaveLength(8);
    expect(fetchMock).toHaveBeenCalledTimes(9);
    for (const call of fetchMock.mock.calls) {
      const requestOptions = call[1];
      expect((requestOptions?.headers as Record<string, string>).Authorization).toBeUndefined();
    }
  });

  it("lists only the live site when GitHub selects no repositories", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([]))));

    const result = await getGithubProjects();

    expect(result.source).toBe("github");
    expect(result.projects.map((project) => project.id)).toEqual(["canoe"]);
  });

  it("returns the cached project index when GitHub is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));

    const result = await getGithubProjects();

    expect(result.source).toBe("fallback");
    // TrustGate Android is case 03, so it stays out of Side projects.
    expect(result.projects.map((project) => project.id)).toEqual([
      "canoe",
      "Stock-Triage",
      "SnapSort-iOS",
      "ai-debate-arena",
      "Xpire",
      "IoTifyHome",
    ]);
  });

  it("leads Side projects with canoe.quest as a live site whose source stays private", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([repository()]))));
    const live = await getGithubProjects();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    const fallback = await getGithubProjects();

    for (const result of [live, fallback]) {
      expect(result.projects[0]).toMatchObject({ id: "canoe", kind: "site", homepageUrl: "https://canoe.quest", repositoryUrl: null, since: "2021" });
    }
    const site = live.projects[0];
    const images = [site.previewImageUrl, ...(site.showcase?.samples.map((sample) => sample.src) ?? [])];
    expect(images).toHaveLength(5);
    for (const image of images) expect(existsSync(resolve(process.cwd(), "public", image.slice(1))), image).toBe(true);
    for (const sample of site.showcase?.samples ?? []) expect(sample.href.startsWith("https://canoe.quest/")).toBe(true);
  });
});

describe("getGithubProjectsForVisit", () => {
  const later: (() => unknown)[] = [];
  const repositories = () => new Response(JSON.stringify([repository({ name: "new-project", full_name: "fattah247/new-project" })]));
  /** GitHub answers its list after the given time, or never; either way it stops when the budget runs out. */
  const githubAfter = (ms: number) => vi.fn((input: string | URL | Request, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
    if (!String(input).includes("/users/")) { resolve(new Response("# New\n\nA public repository README paragraph with enough detail for the preview.")); return; }
    if (Number.isFinite(ms)) setTimeout(() => resolve(repositories()), ms);
    init?.signal?.addEventListener("abort", () => reject(new Error("budget spent")));
  }));
  const settledWithin = async <T,>(request: Promise<T>, ms: number) => {
    let answer: T | undefined;
    void request.then((value) => { answer = value; });
    await vi.advanceTimersByTimeAsync(ms);
    return answer;
  };
  /** A fresh server instance: what the last one remembered is gone. */
  const load = async () => { vi.resetModules(); return import("./github-projects"); };

  beforeEach(() => {
    later.length = 0;
    vi.useFakeTimers();
    vi.doMock("next/server", () => ({ after: (task: () => unknown) => { later.push(task); } }));
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), ms);
      return controller.signal;
    });
  });
  afterEach(() => { vi.doUnmock("next/server"); vi.restoreAllMocks(); vi.useRealTimers(); });

  it("shows GitHub's list when it answers within two seconds", async () => {
    vi.stubGlobal("fetch", githubAfter(1_900));
    const { getGithubProjectsForVisit } = await load();
    const answer = await settledWithin(getGithubProjectsForVisit(), 1_950);
    expect(answer?.source).toBe("github");
    expect(later).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(1); // only the request's own eight-second budget
  });

  it("shows the saved list after two seconds and lets the request finish after the response", async () => {
    vi.stubGlobal("fetch", githubAfter(4_000));
    const { getGithubProjectsForVisit } = await load();
    const request = getGithubProjectsForVisit();
    expect(await settledWithin(request, 1_990)).toBeUndefined();
    expect((await settledWithin(request, 20))?.source).toBe("fallback");
    expect(later).toHaveLength(1);
    expect(await settledWithin(Promise.resolve(later[0]()), 2_100)).toMatchObject({ source: "github" });
  });

  it("asks GitHub once for visits that overlap", async () => {
    const github = githubAfter(4_000);
    vi.stubGlobal("fetch", github);
    const { getGithubProjectsForVisit, joinGithubProjects } = await load();
    await settledWithin(getGithubProjectsForVisit(), 2_010);
    void getGithubProjectsForVisit("Xpire");
    expect((await settledWithin(joinGithubProjects(), 2_000))?.source).toBe("github");
    expect(github).toHaveBeenCalledTimes(2); // the list and its one README
  });

  it("keeps Home waiting past two seconds, up to the whole budget", async () => {
    vi.stubGlobal("fetch", githubAfter(7_000));
    const { getGithubProjects } = await load();
    const slow = getGithubProjects();
    expect(await settledWithin(slow, 6_900)).toBeUndefined();
    expect((await settledWithin(slow, 200))?.source).toBe("github");
    vi.stubGlobal("fetch", githubAfter(Infinity));
    const silent = getGithubProjects();
    expect(await settledWithin(silent, 7_900)).toBeUndefined();
    expect((await settledWithin(silent, 200))?.source).toBe("fallback");
  });

  it("remembers a failure for a minute, for visits but not for Home", async () => {
    const down = vi.fn(async () => new Response("", { status: 503 }));
    vi.stubGlobal("fetch", down);
    const { getGithubProjects, getGithubProjectsForVisit, joinGithubProjects } = await load();
    expect((await getGithubProjectsForVisit()).source).toBe("fallback");
    const up = githubAfter(0);
    vi.stubGlobal("fetch", up);
    await vi.advanceTimersByTimeAsync(59_000);
    expect((await getGithubProjectsForVisit("Xpire")).source).toBe("fallback");
    expect((await joinGithubProjects()).source).toBe("fallback");
    expect(up).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect((await settledWithin(getGithubProjectsForVisit(), 10))?.source).toBe("github");

    vi.stubGlobal("fetch", down);
    await getGithubProjects();
    vi.stubGlobal("fetch", up);
    expect((await settledWithin(getGithubProjects(), 10))?.source).toBe("github");
    // Home's good answer cleared the memory.
    expect((await settledWithin(getGithubProjectsForVisit(), 10))?.source).toBe("github");
  });

  it("waits for the whole answer when only GitHub can know the repository", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    const { getGithubProjectsForVisit } = await load();
    await getGithubProjectsForVisit();
    vi.stubGlobal("fetch", githubAfter(4_000));
    expect((await settledWithin(getGithubProjectsForVisit("xpire"), 10))?.source).toBe("fallback");
    const unknown = getGithubProjectsForVisit("new-project");
    expect(await settledWithin(unknown, 3_900)).toBeUndefined();
    expect((await settledWithin(unknown, 200))?.projects.map((project) => project.id)).toContain("new-project");
  });
});

describe("githubProjectMetadata", () => {
  it("titles a known project by its name and an unknown one as not found", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    const { projects } = await getGithubProjects();
    const known = projects[0];
    expect(githubProjectMetadata(projects, known.id.toUpperCase())).toMatchObject({ title: known.displayName, description: known.description, openGraph: { url: `/projects/${known.id}` } });
    expect(githubProjectMetadata(projects, "no-such-project")).toEqual({ title: "Not found" });
  });
});
