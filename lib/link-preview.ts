import type { Metadata } from "next";
import { portfolioTitle } from "./portfolio-identity";
import type { ScenarioSlug } from "./scenarios";

export const SITE_URL = "https://ma-fattah.vercel.app";

/** The pictures a shared link shows, all 1200 by 630. Every page without its own shows the site's. */
export const linkPictures: Record<"site" | ScenarioSlug, { url: string; alt: string }> = {
  site: { url: "/og/site.png", alt: "Muhammad A. Fattah, Software Engineer: a painted portrait in a window over a beach." },
  payflow: { url: "/og/payflow.png", alt: "Tap the card twice. Do you pay twice? Two bank cards beside a card machine that shows 750,000 and +750,000?" },
  iyup: { url: "/og/iyup.png", alt: "The shop opens slowly. Does anyone notice? A half-loaded shop page beside an hourglass." },
  trustgate: { url: "/og/trustgate.png", alt: "Change the total after signing. Does it still pass? A phone that signed 1,250 beside a paper that says 12,500 with the same signature." },
};
export const LINK_PICTURE_SIZE = { width: 1200, height: 630 } as const;

/**
 * A page's title and description, for the tab and for shared links alike. Next replaces `openGraph`
 * and `twitter` whole rather than merging them, so every page has to give all of it.
 * Without a title it is the site's own; without a path (a page that wasn't found) there's no address.
 */
export function pageMetadata({ title, description, path, picture = "site" }: { title?: string; description: string; path?: string; picture?: keyof typeof linkPictures }): Metadata {
  const shown = { title: portfolioTitle.for(title), description };
  const image = { ...linkPictures[picture], ...LINK_PICTURE_SIZE };
  return {
    ...(title ? { title } : {}),
    description,
    openGraph: { ...shown, type: "website", images: [image], ...(path ? { url: path } : {}) },
    twitter: { ...shown, card: "summary_large_image", images: [image] },
  };
}
