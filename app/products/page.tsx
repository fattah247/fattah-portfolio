import { portfolioApp } from "@/components/app-registry";
import { PortfolioWorkspace } from "@/components/portfolio-workspace";
import { PortfolioHeader } from "@/components/portfolio-header";
import { pageMetadata } from "@/lib/link-preview";

export const metadata = pageMetadata({
  title: portfolioApp("products").documentTitle,
  description: "Products Muhammad A. Fattah uses.",
  path: "/products",
});

export default function ProductLinksPage() {
  return <><PortfolioHeader /><PortfolioWorkspace initialProductsOpen /></>;
}
