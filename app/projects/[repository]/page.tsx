import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PortfolioHeader } from "@/components/portfolio-header";
import { PortfolioWorkspace } from "@/components/portfolio-workspace";
import { getGithubProjectsForVisit, githubProjectMetadata } from "@/lib/github-projects";

type GithubProjectPageProps = {
  params: Promise<{ repository: string }>;
};

export async function generateMetadata({ params }: GithubProjectPageProps): Promise<Metadata> {
  const { repository } = await params;
  const github = await getGithubProjectsForVisit(repository);
  return githubProjectMetadata(github.projects, repository);
}

export default async function GithubProjectPage({ params }: GithubProjectPageProps) {
  const { repository } = await params;
  const github = await getGithubProjectsForVisit(repository);
  const project = github.projects.find((item) => item.id.toLocaleLowerCase() === repository.toLocaleLowerCase());
  if (!project) notFound();

  return (
    <>
      <PortfolioHeader />
      <PortfolioWorkspace github={github} initialGithubProjectId={project.id} />
    </>
  );
}
