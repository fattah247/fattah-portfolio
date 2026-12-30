import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CounterfactualHome } from "./counterfactual-home";
import { PortfolioHeader } from "./portfolio-header";
import { WorkspaceManagerProvider } from "./workspace-manager";
import { displayHandle, portfolioIdentity } from "../lib/portfolio-identity";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn() }),
}));

describe("PortfolioHeader", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn((query: string) => ({ addEventListener: vi.fn(), matches: query.includes("hover: hover") || query.includes("pointer: fine"), media: query, removeEventListener: vi.fn() })),
    });
    Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: vi.fn() });
    window.history.replaceState(null, "", "/");
  });

  afterEach(() => {
    cleanup();
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it("names Contact in the address and title when the taskbar brings it forward, as every other app is named", () => {
    render(<WorkspaceManagerProvider><PortfolioHeader /><CounterfactualHome /></WorkspaceManagerProvider>);
    act(() => vi.advanceTimersByTime(20));
    const taskbar = within(screen.getByRole("navigation", { name: "System taskbar" }));

    fireEvent.click(taskbar.getByRole("button", { name: /Open Projects\. Not running/i }));
    expect(`${window.location.pathname}${window.location.hash}`).toBe("/#selected-work");

    fireEvent.click(taskbar.getByRole("button", { name: /Open Contact\. Not running/i }));
    // Frames pass: the focus Projects asked for must not pull it back in front of Contact.
    act(() => vi.advanceTimersByTime(100));
    expect(`${window.location.pathname}${window.location.hash}`).toBe("/#contact");
    expect(document.title).toMatch(/^Contact · /);
    expect(document.querySelector(".contact-window")?.getAttribute("data-active-window")).toBe("true");

    fireEvent.click(taskbar.getByRole("button", { name: /Switch to Projects/i }));
    expect(`${window.location.pathname}${window.location.hash}`).toBe("/#selected-work");

    fireEvent.click(taskbar.getByRole("button", { name: /Switch to Contact/i }));
    act(() => vi.advanceTimersByTime(0));
    expect(`${window.location.pathname}${window.location.hash}`).toBe("/#contact");
  });

  it("lets the LinkedIn address break only before the name, and keeps its text whole", () => {
    render(<WorkspaceManagerProvider><PortfolioHeader /><CounterfactualHome /></WorkspaceManagerProvider>);
    act(() => vi.advanceTimersByTime(20));
    fireEvent.click(within(screen.getByRole("navigation", { name: "System taskbar" })).getByRole("button", { name: /Open Contact\. Not running/i }));
    const row = document.querySelector<HTMLElement>('.contact-window [data-channel="linkedin"]')!;
    const address = row.querySelector("wbr")!.parentElement!;
    expect(address.textContent).toBe(displayHandle(portfolioIdentity.linkedin));
    expect(address.firstChild!.textContent).toBe("linkedin.com/in/");
    expect(row.querySelector("a")!.getAttribute("href")).toBe(portfolioIdentity.linkedin);
  });

  it("opens WhatsApp through the short link and shows no phone number", () => {
    render(<WorkspaceManagerProvider><PortfolioHeader /><CounterfactualHome /></WorkspaceManagerProvider>);
    act(() => vi.advanceTimersByTime(20));
    fireEvent.click(within(screen.getByRole("navigation", { name: "System taskbar" })).getByRole("button", { name: /Open Contact\. Not running/i }));
    const contact = document.querySelector<HTMLElement>(".contact-window")!;
    const row = contact.querySelector<HTMLElement>('[data-channel="whatsapp"]')!;
    expect(within(row).getByText("Send a message")).toBeTruthy();
    expect(row.querySelector("a")!.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/message\/\w+$/);
    expect(contact.innerHTML).not.toMatch(/\+?62\d{6,}/);
    expect(within(contact).getByText("Based in Tangerang, Indonesia. Open to remote work and relocation.")).toBeTruthy();
  });

  it("adds history for Contact exactly as it does for Experience, so Back lands in the same place", async () => {
    const dance = async (app: "Contact" | "Experience") => {
      // A known entry behind the dance, so Back's landing can be compared across runs.
      window.history.replaceState(null, "", "/before");
      window.history.pushState(null, "", "/");
      const start = window.history.length;
      render(<WorkspaceManagerProvider><PortfolioHeader /><CounterfactualHome /></WorkspaceManagerProvider>);
      act(() => vi.advanceTimersByTime(20));
      const taskbar = within(screen.getByRole("navigation", { name: "System taskbar" }));
      fireEvent.click(taskbar.getByRole("button", { name: /Open Projects\. Not running/i }));
      fireEvent.click(taskbar.getByRole("button", { name: new RegExp(`Open ${app}\\. Not running`, "i") }));
      act(() => vi.advanceTimersByTime(0));
      const opened = window.history.length - start;
      fireEvent.click(taskbar.getByRole("button", { name: /Switch to Projects/i }));
      fireEvent.click(taskbar.getByRole("button", { name: new RegExp(`Switch to ${app}`, "i") }));
      act(() => vi.advanceTimersByTime(0));
      const switched = window.history.length - start - opened;
      window.history.back();
      await act(async () => { await vi.advanceTimersByTimeAsync(20); });
      const afterBack = `${window.location.pathname}${window.location.hash}`;
      cleanup();
      return { afterBack, opened, switched };
    };

    const experience = await dance("Experience");
    const contact = await dance("Contact");
    expect(contact).toEqual(experience);
    // Opening an app adds one entry; switching between open apps rewrites the current one.
    expect(contact).toEqual({ afterBack: "/#selected-work", opened: 2, switched: 0 });
  });
});
