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
    render(<ExperienceBriefContent onOpenContact={vi.fn()} />);

    const founder = screen.getByRole("heading", { name: "Canoe" }).closest("article")!;
    expect(within(founder).getByText("Founder & Product Engineer")).toBeTruthy();
    expect(within(founder).getByRole("link", { name: "Visit canoe.quest , opens in a new tab" }).getAttribute("href")).toBe("https://canoe.quest");
    expect(within(within(founder).getByRole("list", { name: "Work on canoe.quest" })).getAllByRole("link")).toHaveLength(4);
  });

  it("names one client, Cita Indonesia, linked to its site from the Canoe role only", async () => {
    render(<ExperienceBriefContent onOpenContact={vi.fn()} />);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    const site = (await getGithubProjects()).projects.find((project) => project.id === "canoe")!;

    const client = screen.getByRole("link", { name: /^Cita Indonesia/ });
    expect(client.getAttribute("href")).toBe("https://cita-indonesia.com");
    expect(client.closest("article")!.querySelector("h3")!.textContent).toBe("Canoe");
    expect(client.closest("li")!.textContent).toMatch(/^Built the company website for Cita Indonesia, opens in a new tab, a livestock .* It runs on Wix\.$/);
    for (const text of [site.description, site.readmeExcerpt]) expect(text).not.toMatch(/CITA|client/i);
  });

  it("describes the bank role without figures, and shows no empty list for a role without details", () => {
    render(<ExperienceBriefContent onOpenContact={vi.fn()} />);
    const bank = screen.getByText("Bank Central Asia").closest("article")!;
    // Three points in sight, the rest behind a line that counts them.
    const [first, rest] = Array.from(bank.querySelectorAll("ul"), (list) => Array.from(list.children, (item) => item.textContent));
    expect(first).toEqual(experience[0].details!.slice(0, 3));
    expect(rest).toEqual(experience[0].details!.slice(3));
    expect(bank.querySelector("details")!.open).toBe(false);
    expect(bank.querySelector("summary")!.textContent).toBe(`${rest.length} more`);
    expect(bank.textContent).not.toMatch(/8583|15,000|15 minutes|50\+|100\+|98%|1\.5 weeks|a month|tens of thousands|millions|[13] AM|a day|a week\b/);
    const telkom = screen.getByText("Telkom Indonesia").closest("article")!;
    expect(within(telkom).queryByRole("list")).toBeNull();
  });

  it("leads with who and the things to take, without the sentences that said it twice", () => {
    render(<ExperienceBriefContent onOpenContact={vi.fn()} />);
    const side = within(screen.getByRole("complementary", { name: "Experience actions" }));
    expect(side.getByRole("link", { name: "Download CV" })).toBeTruthy();
    expect(side.getByRole("button", { name: "Contact" })).toBeTruthy();
    // Only the bank has more than three points, so there is one line to open.
    expect(document.querySelectorAll("details")).toHaveLength(1);
    expect(document.body.textContent).not.toMatch(/Operating principles|years building software|public cases/);
  });

  it("keeps project tools out of the production row", () => {
    const production = systemScope.find((row) => row.label === "Production (BCA)")!.value;
    expect(production).not.toMatch(/Prometheus|Grafana|Docker|GitHub Actions|\bGo\b|AWS|Alibaba/);
    expect(production.split(" · ")).not.toContain("Kubernetes");
  });
});
