import { notFound } from "next/navigation";
import { PortfolioHeader } from "@/components/portfolio-header";
import { PortfolioWorkspace } from "@/components/portfolio-workspace";
import { getGithubProjectsForVisit } from "@/lib/github-projects";
import { pageMetadata } from "@/lib/link-preview";
import { getScenario, scenarios } from "@/lib/scenarios";
import type { Metadata } from "next";

export function generateStaticParams() {
  return scenarios.map((scenario) => ({ slug: scenario.slug }));
}

type CasePageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: CasePageProps): Promise<Metadata> {
  const scenario = getScenario((await params).slug);
  return scenario ? pageMetadata({ title: scenario.category, description: scenario.consequence, path: `/case/${scenario.slug}`, picture: scenario.slug }) : { title: "Case not found" };
}

export default async function CasePage({ params, searchParams }: CasePageProps) {
  const { slug } = await params;
  const query = await searchParams;
  const scenario = getScenario(slug);
  if (!scenario) notFound();

  return (
    <>
      <PortfolioHeader />
      <PortfolioWorkspace
        github={await getGithubProjectsForVisit()}
        initialCaseSlug={scenario.slug}
        initialCaseTechnical={query.technical === "1"}
        key={scenario.slug}
      />
    </>
  );
}
