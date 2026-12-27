/**
 * canoe.quest, the site of Canoe, the studio founded in 2021. Every image is a page on canoe.quest
 * captured as it is published. The samples are the studio's own concept pieces (canoe.quest labels
 * them as such); client work is never shown here.
 */
export type ShowcaseSample = {
  alt: string;
  caption: string;
  href: string;
  /** "tall" pages are captured at phone size, the way guests open them; "wide" at desktop size. */
  shape: "tall" | "wide";
  src: string;
};

export type SiteShowcase = {
  cover: { alt: string; src: string };
  href: string;
  label: string;
  samples: ShowcaseSample[];
};

export const canoeShowcase: SiteShowcase = {
  cover: { alt: "The canoe.quest home page: “What you can not, we can. Do it with Canoe.”", src: "/projects/canoe/home.webp" },
  href: "https://canoe.quest",
  label: "canoe.quest",
  samples: [
    {
      alt: "A wedding invitation for Reza and Putri: a green letter with a wax seal and a sleeping cat",
      caption: "Wedding invitation · concept",
      href: "https://canoe.quest/w/e/porto-001-reza-putri/",
      shape: "tall",
      src: "/projects/canoe/invitation-reza-putri.webp",
    },
    {
      alt: "A wedding invitation for Farhan and Cinta: a red and gold songket box on deep purple",
      caption: "Wedding invitation · concept",
      href: "https://canoe.quest/w/p/porto-001-farhan-cinta/",
      shape: "tall",
      src: "/projects/canoe/invitation-farhan-cinta.webp",
    },
    {
      alt: "Business software for Sangrai Lima, a coffee roaster: a roast log, green bean stock and today's orders",
      caption: "Business software · concept",
      href: "https://canoe.quest/s/e/porto-001-sangrai-lima/",
      shape: "wide",
      src: "/projects/canoe/software-sangrai-lima.webp",
    },
    {
      alt: "A campaign microsite for the Arkana night run: “Every light is green.”",
      caption: "Campaign microsite · concept",
      href: "https://canoe.quest/m/e/porto-001-arkana/",
      shape: "wide",
      src: "/projects/canoe/microsite-arkana.webp",
    },
  ],
};
