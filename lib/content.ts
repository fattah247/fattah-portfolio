import { canoeShowcase, type SiteShowcase } from "./canoe";

/** One line of a role. `link` names the words inside `text` that lead to a public site. */
export type RoleDetail = string | { text: string; link: { href: string; label: string } };

export type ExperienceRole = {
  company: string;
  details?: readonly RoleDetail[];
  /** Approved figures, copied character for character; exact volumes are under NDA. */
  figures?: readonly string[];
  period: string;
  role: string;
  scope: string;
  site?: SiteShowcase;
  stage: string;
};

export const experienceLead = "4+ years building software.";

export const experience: readonly ExperienceRole[] = [
  {
    company: "Bank Central Asia",
    role: "Software Engineer",
    period: "Nov 2023–Present",
    stage: "Card-payment platform",
    scope: "Indonesia's largest private bank. I build the card-payment platform behind tens of thousands of terminals and 100+ merchants: Java and Spring Boot services, the Kotlin Android terminal app, and Merchant BCA iOS features in Swift.",
    figures: [
      "15,000+ transactions per minute",
      "About 15 minutes of production downtime a year",
      "50+ critical production issues resolved",
      "Merchant integration cut from about a month to 1 to 1.5 weeks",
    ],
    details: [
      "Own the daily settlement job, which runs from 1 AM and completes by 3 AM, and the retry, reversal and recovery paths for timeouts, duplicate requests and unclear outcomes.",
      "Designed the ECR API that merchant cash registers use to start payments: server-initiated WebSocket notifications with an encrypted ISO 8583-based message, on the existing REST services, so every payment runs one path.",
      "Led the SDK that replaced document-driven integration. 100+ merchants use it, and integration went from about a month to 1 to 1.5 weeks including SIT.",
      "Built the target service for the PCF-to-OpenShift migration and ran it alongside the live system, moving every platform service and millions of transaction records with no interruption to payments.",
      "Build the Kotlin-first Android terminal app, more than 98% ANR-free with zero crashes in week-long stress runs, and integrated manufacturer services over AIDL/Binder.",
      "Build Merchant BCA iOS features in Swift since January 2026 and review code for its Android app.",
      "On call: 50+ critical production issues resolved, and recurring issues cut from several a day to about two a week.",
    ],
  },
  {
    company: "Canoe",
    role: "Founder & Product Engineer",
    period: "2021–Present",
    stage: "Independent studio",
    scope: "My independent company. I take client and in-house web products from requirements through deployment and maintenance in TypeScript, React and Next.js.",
    details: [
      {
        text: "Built the company website for Cita Indonesia, a livestock and aquaculture company: product catalog, feedmill and farm pages, news, careers, and the entry to its Cita Care portal. It runs on Wix.",
        link: { href: "https://cita-indonesia.com", label: "Cita Indonesia" },
      },
      "Make wedding invitations, company profiles and campaign microsites, and built canoe.quest, the studio's site, in Astro; it launched in 2025.",
      "Built this portfolio in TypeScript, React, Next.js and Tailwind CSS on Vercel.",
    ],
    site: canoeShowcase,
  },
  {
    company: "Telkom Indonesia",
    role: "Software Engineer",
    period: "Apr 2023–Sep 2023",
    stage: "Reusable systems",
    scope: "Created reusable SwiftUI components and SDK-style modules shared across about 10 government apps.",
  },
  {
    company: "Apple Developer Academy",
    role: "iOS Development Program",
    period: "Feb 2022–Dec 2022",
    stage: "Prototype delivery",
    scope: "Prototyped 4 iOS apps in Swift and led 2 multidisciplinary teams.",
    details: ["Four prototypes spanning health, reading support, reflection, and relationship products."],
  },
];

/** Each row says where the tools were used, so project work never reads as production work. */
export const systemScope = [
  { label: "Production (BCA)", value: "Java 17 · Spring Boot · Kafka · Kotlin · Jetpack Compose · AIDL/Binder · Swift · SwiftUI · MySQL · PostgreSQL · Oracle SQL · Redis · Elasticsearch · Jenkins · SonarQube · OpenShift (Kubernetes-based) · Dynatrace" },
  { label: "Canoe", value: "TypeScript · React · Next.js · Tailwind CSS · Astro · Vercel · Wix" },
  { label: "Projects", value: "Go · Python · FastAPI · Prometheus · Grafana · Docker · GitHub Actions · Helm" },
  { label: "AI tools", value: "Claude, Codex and ChatGPT every day, and I review every change myself." },
] as const;

export const credentials = [
  "B.Eng. Biomedical Engineering, Universitas Indonesia, 2023, Cum Laude",
  "AWS Certified Cloud Practitioner",
  "English: professional working proficiency, IELTS Academic 7.5. Bahasa Indonesia: native.",
] as const;

export const principles = [
  "Retries are part of the system, not an edge case.",
  "State transitions should remain readable after an incident.",
  "Missing telemetry is unknown, not zero.",
  "A security signal is evidence, not automatically a verdict.",
  "Operational interfaces should support the next decision.",
] as const;
