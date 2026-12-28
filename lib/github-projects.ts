import { after } from "next/server";
import { cache } from "react";
import { canoeShowcase, type SiteShowcase } from "./canoe";
import { pageMetadata } from "./link-preview";
import { scenarios } from "./scenarios";

const githubOwner = "fattah247";
const githubApiVersion = "2022-11-28";
const portfolioTopic = "portfolio";
const maxLiveProjects = 8;
const refreshSeconds = 6 * 60 * 60;
const visitorWaitMs = 2_000;
const failureMemoryMs = 60_000;

export type GithubProject = {
  description: string;
  displayName: string;
  homepageUrl: string | null;
  id: string;
  /** A live product whose source is private: listed with its site, never with a repository. */
  kind?: "site";
  language: string | null;
  previewImageUrl: string;
  readmeExcerpt: string;
  repositoryUrl: string | null;
  /** For a site: its home page and the kinds of work it shows, in place of a single preview. */
  showcase?: SiteShowcase;
  /** For a site, the year it began, shown in place of a last update. */
  since?: string;
  topics: string[];
  updatedAt: string;
  updatedLabel: string;
};

export type GithubProjectsPayload = {
  projects: GithubProject[];
  source: "github" | "fallback";
};

type GithubRepositoryResponse = {
  archived: boolean;
  description: string | null;
  fork: boolean;
  full_name: string;
  homepage: string | null;
  html_url: string;
  language: string | null;
  name: string;
  private: boolean;
  pushed_at: string | null;
  topics?: string[];
  updated_at: string;
};

/** Live products with private source. They lead Side projects whatever GitHub returns, and
 * every statement here is one the product's own public site makes. */
const siteProjects: GithubProject[] = [
  {
    description: "Website for Canoe, the independent studio I founded in 2021: wedding invitations, company profiles, and campaign microsites.",
    displayName: "canoe.quest",
    homepageUrl: "https://canoe.quest",
    id: "canoe",
    kind: "site",
    language: null,
    previewImageUrl: canoeShowcase.cover.src,
    readmeExcerpt: "A bilingual site, in English and Indonesian, built with Astro. Briefs arrive through an inquiry form and map to four service tiers with published prices, and the work catalogue shows the studio's concept pieces: invitations, company profiles, microsites, and business software.",
    repositoryUrl: null,
    showcase: canoeShowcase,
    since: "2021",
    topics: ["astro", "bilingual", "microsites"],
    updatedAt: "",
    updatedLabel: "",
  },
];

const fallbackProjects: GithubProject[] = [
  {
    description: "Android security lab for device-risk checks, sensitive action gating, request signing, secure local storage, and audit-style security events.",
    displayName: "TrustGate Android",
    homepageUrl: null,
    id: "trustgate-android",
    language: "Kotlin",
    previewImageUrl: "https://opengraph.githubassets.com/portfolio/fattah247/trustgate-android",
    readmeExcerpt: "An Android security lab that combines device-risk checks, request signing, secure local storage, and audit-oriented security events.",
    repositoryUrl: "https://github.com/fattah247/trustgate-android",
    topics: [],
    updatedAt: "2026-10-13T09:43:57Z",
    updatedLabel: "Oct 2026",
  },
  {
    description: "IDX filing analysis automation system",
    displayName: "Stock Triage",
    homepageUrl: null,
    id: "Stock-Triage",
    language: "Python",
    previewImageUrl: "https://opengraph.githubassets.com/portfolio/fattah247/Stock-Triage",
    readmeExcerpt: "A free, local-first system that discovers official IDX filings, stores them with strong provenance, extracts normalized metrics and events, and produces evidence-backed summaries using a local model.",
    repositoryUrl: "https://github.com/fattah247/Stock-Triage",
    topics: [],
    updatedAt: "2026-10-27T09:53:30Z",
    updatedLabel: "Oct 2026",
  },
  {
    description: "An iOS app to review, organize, and clean up your photo library with swipe actions, smart analysis, and stats widgets.",
    displayName: "SnapSort iOS",
    homepageUrl: null,
    id: "SnapSort-iOS",
    language: "Swift",
    previewImageUrl: "https://opengraph.githubassets.com/portfolio/fattah247/SnapSort-iOS",
    readmeExcerpt: "Swipe through your camera roll, keep what matters, and clear out the rest. A friendly photo cleaner for iPhone that does all of its work on your device.",
    repositoryUrl: "https://github.com/fattah247/SnapSort-iOS",
    topics: ["coredata", "ios", "photo-management", "photos-framework"],
    updatedAt: "2026-10-13T10:23:31Z",
    updatedLabel: "Oct 2026",
  },
  {
    description: "Local-first debate workbench with persistent sessions, explicit role routing, moderation, and resumable browser-driven runs.",
    displayName: "ai debate arena",
    homepageUrl: null,
    id: "ai-debate-arena",
    language: "Python",
    previewImageUrl: "https://opengraph.githubassets.com/portfolio/fattah247/ai-debate-arena",
    readmeExcerpt: "I built this project to run a structured multi room debate across fixed role tabs while keeping the working state on disk between runs.",
    repositoryUrl: "https://github.com/fattah247/ai-debate-arena",
    topics: [],
    updatedAt: "2026-06-30T14:36:58Z",
    updatedLabel: "Jun 2026",
  },
  {
    description: "Track item expiration dates and get reminders before they expire.",
    displayName: "Xpire",
    homepageUrl: null,
    id: "Xpire",
    language: "JavaScript",
    previewImageUrl: "https://opengraph.githubassets.com/portfolio/fattah247/Xpire",
    readmeExcerpt: "Xpire helps households track perishable items, highlight what will expire soon, and remove stale inventory quickly.",
    repositoryUrl: "https://github.com/fattah247/Xpire",
    topics: ["javascript", "productivity", "reminders", "web-app"],
    updatedAt: "2026-02-16T21:41:27Z",
    updatedLabel: "Feb 2026",
  },
  {
    description: "Smart home control app for managing and automating connected IoT devices.",
    displayName: "IoTifyHome",
    homepageUrl: null,
    id: "IoTifyHome",
    language: "JavaScript",
    previewImageUrl: "https://opengraph.githubassets.com/portfolio/fattah247/IoTifyHome",
    readmeExcerpt: "IoTifyHome is a smart-home dashboard with a real backend for authentication, cloud state sync, and command routing to a device bridge.",
    repositoryUrl: "https://github.com/fattah247/IoTifyHome",
    topics: ["automation", "iot", "mobile-app", "smart-home"],
    updatedAt: "2026-02-16T21:37:35Z",
    updatedLabel: "Feb 2026",
  },
];

function githubHeaders(accept = "application/vnd.github+json") {
  const headers: Record<string, string> = {
    Accept: accept,
    "User-Agent": "fattah-portfolio",
    "X-GitHub-Api-Version": githubApiVersion,
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return headers;
}

function displayName(name: string) {
  const knownNames: Record<string, string> = {
    "SnapSort-iOS": "SnapSort iOS",
    "Stock-Triage": "Stock Triage",
    "trustgate-android": "TrustGate Android",
  };
  return knownNames[name] ?? name.replaceAll("-", " ");
}

function updatedLabel(updatedAt: string) {
  const date = new Date(updatedAt);
  if (Number.isNaN(date.getTime())) return "Recently updated";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    timeZone: "UTC",
    year: "numeric",
  }).format(date);
}

function cleanReadme(markdown: string, fallback: string) {
  const prose = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/<[^>]+>/g, " ")
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph
      .replace(/^#{1,6}\s+.*$/gm, "")
      .replace(/^[-*+]\s+/gm, "")
      .replace(/^>\s?/gm, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/[`*_~]/g, "")
      .replace(/\s+/g, " ")
      .trim())
    .find((paragraph) => paragraph.length >= 48 && !paragraph.startsWith("http"));
  const excerpt = prose || fallback;
  return excerpt.length > 280 ? `${excerpt.slice(0, 277).trimEnd()}…` : excerpt;
}

function safeHomepage(url: string | null) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

async function readmeExcerpt(repository: GithubRepositoryResponse, signal: AbortSignal) {
  try {
    const response = await fetch(`https://api.github.com/repos/${repository.full_name}/readme`, {
      headers: githubHeaders("application/vnd.github.raw+json"),
      next: { revalidate: refreshSeconds },
      signal,
    });
    if (!response.ok) return repository.description ?? "Public repository on GitHub.";
    return cleanReadme(await response.text(), repository.description ?? "Public repository on GitHub.");
  } catch {
    return repository.description ?? "Public repository on GitHub.";
  }
}

/** A repository that already has a complete case belongs in Projects, not in Side projects. */
const caseRepositories = new Set(scenarios.map((scenario) => scenario.repo.toLocaleLowerCase()));
const isSideProject = (project: GithubProject) => !project.repositoryUrl || !caseRepositories.has(project.repositoryUrl.toLocaleLowerCase());

const copyProject = (project: GithubProject): GithubProject => ({ ...project, topics: [...project.topics] });

function isPortfolioRepository(repository: GithubRepositoryResponse) {
  return !repository.private
    && !repository.fork
    && !repository.archived
    && repository.topics?.includes(portfolioTopic);
}

/** A project's tab title and description; an unknown id gets the not-found page's title. */
export function githubProjectMetadata(projects: readonly GithubProject[], repository: string) {
  const project = projects.find((item) => item.id.toLocaleLowerCase() === repository.toLocaleLowerCase());
  return project ? pageMetadata({ title: project.displayName, description: project.description, path: `/projects/${project.id}` }) : { title: "Not found" };
}

const savedProjects = (): GithubProjectsPayload => ({ projects: [...siteProjects, ...fallbackProjects.filter(isSideProject)].map(copyProject), source: "fallback" });

/** Per server instance: when GitHub last failed to answer, until it answers again. */
let failedAt = -Infinity;

/** Waits for GitHub's whole answer. For prerendered pages, which keep the list they get for hours. */
export const getGithubProjects = cache(async function getGithubProjects(): Promise<GithubProjectsPayload> {
  const budget = AbortSignal.timeout(8_000);
  try {
    const response = await fetch(`https://api.github.com/users/${githubOwner}/repos?type=owner&sort=updated&direction=desc&per_page=100`, {
      headers: githubHeaders(),
      next: { revalidate: refreshSeconds },
      signal: budget,
    });
    if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
    const repositories = (await response.json() as GithubRepositoryResponse[])
      .filter(isPortfolioRepository)
      .sort((left, right) => Date.parse(right.pushed_at ?? right.updated_at) - Date.parse(left.pushed_at ?? left.updated_at))
      .slice(0, maxLiveProjects);
    const projects: GithubProject[] = new Array(repositories.length);
    let cursor = 0;
    const worker = async () => {
      while (cursor < repositories.length) {
      const index = cursor++;
      const repository = repositories[index];
      const activityDate = repository.pushed_at ?? repository.updated_at;
      projects[index] = {
        description: repository.description ?? "Public repository on GitHub.",
        displayName: displayName(repository.name),
        homepageUrl: safeHomepage(repository.homepage),
        id: repository.name,
        language: repository.language,
        previewImageUrl: `https://opengraph.githubassets.com/portfolio/${repository.full_name}`,
        readmeExcerpt: await readmeExcerpt(repository, budget),
        repositoryUrl: repository.html_url,
        topics: (repository.topics ?? []).filter((topic) => topic !== portfolioTopic).slice(0, 4),
        updatedAt: activityDate,
        updatedLabel: updatedLabel(activityDate),
      };
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, repositories.length) }, worker));
    failedAt = -Infinity;
    return { projects: [...siteProjects.map(copyProject), ...projects.filter(isSideProject)], source: "github" };
  } catch {
    failedAt = Date.now();
    return savedProjects();
  }
});

let pending: Promise<GithubProjectsPayload> | undefined;

/**
 * Joins the request already running for another visit, and doesn't ask again within a minute of a failure.
 * Never for Home: its own requests set its refresh time.
 */
export async function joinGithubProjects(): Promise<GithubProjectsPayload> {
  if (!pending && Date.now() - failedAt < failureMemoryMs) return savedProjects();
  return pending ??= getGithubProjects().finally(() => { pending = undefined; });
}

/**
 * For pages built while a visitor waits: the saved list when GitHub takes too long. Only GitHub can say
 * whether a repository outside that list exists, so an unknown id waits for the whole answer.
 */
export const getGithubProjectsForVisit = cache(async function getGithubProjectsForVisit(repository?: string): Promise<GithubProjectsPayload> {
  const saved = savedProjects();
  if (repository && !saved.projects.some((project) => project.id.toLocaleLowerCase() === repository.toLocaleLowerCase())) return getGithubProjects();

  const request = joinGithubProjects();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const answer = await Promise.race([request, new Promise<null>((resolve) => { timer = setTimeout(resolve, visitorWaitMs, null); })]);
  clearTimeout(timer);
  if (answer) return answer;
  // As a function, so that Next also waits until the answer is in its cache.
  after(() => request);
  return saved;
});
