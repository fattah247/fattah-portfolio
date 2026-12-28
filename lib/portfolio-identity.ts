/** Shared professional identity. Shells and documents must not maintain copies. */
export const portfolioIdentity = {
  name: "Muhammad A. Fattah",
  role: "Software Engineer",
  location: "Tangerang, Indonesia",
  availability: "Based in Tangerang, Indonesia. Open to remote work and relocation.",
  focus: "Payment systems across Java backend, Android and iOS",
  github: "https://github.com/fattah247",
  cv: "/cv/muhammad-abdul-fattah-general-software-engineer-cv.pdf",
  email: "fattahmuhammad17@gmail.com",
  linkedin: "https://www.linkedin.com/in/muhammad24fattah",
  /** The WhatsApp Business short link, so the site never carries the phone number. */
  whatsapp: "https://wa.me/message/EA335LJUAVRSN1",
} as const;

/** A link's host and path without the protocol, for showing a profile handle once. */
export function displayHandle(url: string) {
  return url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

export const siteDescription = "Engineering cases about payment reliability, service observability, and Android device trust.";

/** Document titles follow the route metadata template so in-app URL changes keep the tab honest. */
export const portfolioTitle = {
  default: `${portfolioIdentity.name}, ${portfolioIdentity.role}`,
  template: `%s · ${portfolioIdentity.name}`,
  for: (label?: string | null) => label ? portfolioTitle.template.replace("%s", label) : portfolioTitle.default,
};
