import { PortfolioHeader } from "@/components/portfolio-header";
import { PortfolioWorkspace } from "@/components/portfolio-workspace";
import { getGithubProjects } from "@/lib/github-projects";
import { pageMetadata } from "@/lib/link-preview";
import { siteDescription } from "@/lib/portfolio-identity";

export const metadata = pageMetadata({ description: siteDescription, path: "/" });

export default async function Home() {
  const github = await getGithubProjects();

  return (
    <>
      <PortfolioHeader />
      <PortfolioWorkspace github={github} />
    </>
  );
}
