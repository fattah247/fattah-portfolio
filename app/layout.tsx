import type { Metadata } from "next";
import { WorkspaceManagerProvider } from "@/components/workspace-manager";
import { LimitedAnalytics } from "@/components/limited-analytics";
import { SoundProvider } from "@/components/sound-provider";
import { firstPaintScript } from "@/lib/first-paint";
import { portfolioTitle } from "@/lib/portfolio-identity";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/ibm-plex-sans/latin-700.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "@fontsource/m-plus-rounded-1c/latin-500.css";
import "@fontsource/m-plus-rounded-1c/latin-700.css";
import "@fontsource/m-plus-rounded-1c/latin-800.css";
import "./globals.css";
import "./design-tokens.css";
import "./window-system.css";
import "./environment.css";
import "./break-it.css";
import "./scenarios.css";
import "./pay-tap.css";
import "./shop-watch.css";
import "./language.css";

export const metadata: Metadata = {
  title: {
    default: portfolioTitle.default,
    template: portfolioTitle.template,
  },
  description:
    "Engineering cases about payment reliability, service observability, and Android device trust.",
  openGraph: {
    title: portfolioTitle.default,
    description:
      "Engineering cases about payment reliability, service observability, and Android device trust.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The script adds attributes to <html> that the server's markup doesn't have.
    <html data-scroll-behavior="smooth" lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: firstPaintScript }} />
      </head>
      <body>
        <SoundProvider>
          <WorkspaceManagerProvider>{children}</WorkspaceManagerProvider>
        </SoundProvider>
        <LimitedAnalytics production={process.env.VERCEL_ENV === "production"} />
      </body>
    </html>
  );
}
