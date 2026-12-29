// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Metadata } from "next";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { metadata as experience } from "@/app/brief/page";
import { generateMetadata as caseMetadata } from "@/app/case/[slug]/page";
import { metadata as evidence } from "@/app/evidence/page";
import { metadata as site } from "@/app/layout";
import { metadata as notFound } from "@/app/not-found";
import { metadata as home } from "@/app/page";
import { metadata as products } from "@/app/products/page";
import { generateMetadata as projectMetadata } from "@/app/projects/[repository]/page";
import { LINK_PICTURE_SIZE, linkPictures } from "./link-preview";
import { scenarios } from "./scenarios";

const siteText = "Engineering cases about payment reliability, service observability, and Android device trust.";
const owner = "Muhammad A. Fattah";

/** A PNG's or a JPEG's own size, read from its header. */
function pictureSize(file: string) {
  const bytes = readFileSync(resolve("public", `.${file}`));
  if (bytes.readUInt32BE(0) === 0x89504e47) return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  expect(bytes.readUInt16BE(0), `${file} is a PNG or a JPEG`).toBe(0xffd8);
  for (let at = 2; at < bytes.length; at += 2 + bytes.readUInt16BE(at + 2)) {
    const marker = bytes[at + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: bytes.readUInt16BE(at + 7), height: bytes.readUInt16BE(at + 5) };
  }
  return null;
}

describe("what a shared link shows", () => {
  const pages: Record<string, Metadata> = {};
  beforeAll(async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    Object.assign(pages, { "/": home, "/brief": experience, "/products": products, "/evidence": evidence });
    for (const { slug } of scenarios) pages[`/case/${slug}`] = await caseMetadata({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) });
    pages["/projects/SnapSort-iOS"] = await projectMetadata({ params: Promise.resolve({ repository: "SnapSort-iOS" }) });
    vi.unstubAllGlobals();
  });

  it.each([
    ["/", `${owner}, Software Engineer`, siteText, "site"],
    ["/brief", `Experience and CV · ${owner}`, "Muhammad A. Fattah’s role history, engineering scope, and downloadable CV.", "site"],
    ["/products", `Product Links · ${owner}`, "Products Muhammad A. Fattah uses.", "site"],
    ["/evidence", `Evidence ledger · ${owner}`, "Public evidence and limits for payment reliability, service observability, and Android device trust cases.", "site"],
    ...scenarios.map(({ category, consequence, slug }) => [`/case/${slug}`, `${category} · ${owner}`, consequence, slug] as const),
    ["/projects/SnapSort-iOS", `SnapSort iOS · ${owner}`, "An iOS app to review, organize, and clean up your photo library with swipe actions, smart analysis, and stats widgets.", "site"],
  ] as const)("%s has its own title, description and address, and the right picture", (path, title, description, picture) => {
    const image = { ...linkPictures[picture], ...LINK_PICTURE_SIZE };
    expect(pages[path]).toMatchObject({
      description,
      openGraph: { type: "website", title, description, url: path, images: [image] },
      twitter: { card: "summary_large_image", title, description, images: [image] },
    });
  });

  it("makes every address absolute, and shows the site for a page that wasn't found", () => {
    expect(String(site.metadataBase)).toBe("https://ma-fattah.vercel.app/");
    expect(notFound.openGraph).toMatchObject({ title: `Not found · ${owner}`, images: [linkPictures.site] });
    expect(notFound.openGraph).not.toHaveProperty("url");
  });

  it.each(Object.entries(linkPictures))("has the %s picture at the size it says", (_, { url }) => {
    expect(pictureSize(url)).toEqual(LINK_PICTURE_SIZE);
  });
});
