import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { experience, systemScope } from "../lib/content";
import { getGithubProjects } from "../lib/github-projects";
import { ExperienceBriefContent } from "./experience-brief-content";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Experience role history", () => {
  it("describes the founder role and links out to canoe.quest with a glimpse of its work", () => {
    render(<ExperienceBriefContent onOpenContact={vi.fn()} onOpenWork={vi.fn()} />);

    const founder = screen.getByRole("heading", { name: "Founder & Product Engineer" }).closest("article")!;
    expect(founder.getAttribute("data-current")).toBe("true");
    expect(within(founder).getByRole("link", { name: "Visit canoe.quest , opens in a new tab" }).getAttribute("href")).toBe("https://canoe.quest");
    expect(within(within(founder).getByRole("list", { name: "Work on canoe.quest" })).getAllByRole("link")).toHaveLength(4);
  });

  it("names one client, Cita Indonesia, linked to its site from the Canoe role only", async () => {
    render(<ExperienceBriefContent onOpenContact={vi.fn()} onOpenWork={vi.fn()} />);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    const site = (await getGithubProjects()).projects.find((project) => project.id === "canoe")!;

    const client = screen.getByRole("link", { name: /^Cita Indonesia/ });
    expect(client.getAttribute("href")).toBe("https://cita-indonesia.com");
    expect(client.closest("article")!.querySelector(".experience-company")!.textContent).toBe("Canoe");
    expect(client.closest("li")!.textContent).toMatch(/^Built the company website for Cita Indonesia, opens in a new tab, a livestock .* It runs on Wix\.$/);
    for (const text of [site.description, site.readmeExcerpt]) expect(text).not.toMatch(/CITA|client/i);
  });

  it("shows the four figures under Bank Central Asia, and no empty list for a role without details", () => {
    render(<ExperienceBriefContent onOpenContact={vi.fn()} onOpenWork={vi.fn()} />);
    const figures = screen.getByRole("list", { name: "Bank Central Asia in numbers" });
    expect(within(figures).getAllByRole("listitem").map((item) => item.textContent)).toEqual(experience[0].figures);
    const telkom = screen.getByText("Telkom Indonesia").closest("article")!;
    expect(within(telkom).queryByRole("list")).toBeNull();
  });

  it("keeps project tools out of the production row", () => {
    const production = systemScope.find((row) => row.label === "Production (BCA)")!.value;
    expect(production).not.toMatch(/Prometheus|Grafana|Docker|GitHub Actions|\bGo\b|AWS|Alibaba/);
    expect(production.split(" · ")).not.toContain("Kubernetes");
  });
});
