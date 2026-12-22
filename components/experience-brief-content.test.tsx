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

  it("describes the bank role without figures, and shows no empty list for a role without details", () => {
    render(<ExperienceBriefContent onOpenContact={vi.fn()} onOpenWork={vi.fn()} />);
    const bank = screen.getByText("Bank Central Asia").closest("article")!;
    expect(within(bank).getAllByRole("list")).toHaveLength(1);
    expect(within(bank).getAllByRole("listitem").map((item) => item.textContent)).toEqual(experience[0].details);
    expect(bank.textContent).not.toMatch(/8583|15,000|15 minutes|50\+|100\+|98%|1\.5 weeks|a month|tens of thousands|millions|[13] AM|a day|a week\b/);
    const telkom = screen.getByText("Telkom Indonesia").closest("article")!;
    expect(within(telkom).queryByRole("list")).toBeNull();
  });

  it("keeps project tools out of the production row", () => {
    const production = systemScope.find((row) => row.label === "Production (BCA)")!.value;
    expect(production).not.toMatch(/Prometheus|Grafana|Docker|GitHub Actions|\bGo\b|AWS|Alibaba/);
    expect(production.split(" · ")).not.toContain("Kubernetes");
  });
});
