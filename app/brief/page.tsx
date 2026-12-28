import { portfolioApp } from "@/components/app-registry";
import { PortfolioHeader } from "@/components/portfolio-header";
import { PortfolioWorkspace } from "@/components/portfolio-workspace";
import { pageMetadata } from "@/lib/link-preview";

export default function BriefPage() {
  return (
    <>
      <PortfolioHeader />
      <PortfolioWorkspace initialExperienceOpen />
    </>
  );
}

export const metadata = pageMetadata({
  title: portfolioApp("experience").documentTitle,
  description: "Muhammad A. Fattah’s role history, engineering scope, and downloadable CV.",
  path: "/brief",
});
