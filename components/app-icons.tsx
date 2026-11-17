import type { PortfolioAppId } from "./workspace-manager";

/**
 * The four application icons are one authored pixel family, drawn as pixel maps rather than
 * vector shapes so every edge lands on the grid:
 * - Objects, not tiles: an open project folder with a sea-green tab and a state diagram on its
 *   front sheet, a clipboard carrying a CV, an envelope with a perforated stamp (its picture is
 *   the wallpaper's terraces), and a card file with tabbed index cards. No background square.
 * - Every object has a one-pixel ink outline and flat fills, lit from the top left: one light
 *   row and column, one shade row and column. No gradients, no gloss, no anti-aliased lines.
 * - The large drawing is 32 x 32 (shown at 32, 48, 64, 96 px). Below 32 px the icon switches
 *   to a separate 16 x 16 drawing with fewer parts, so a taskbar icon is redrawn, not shrunk.
 * The same identity is used by the desktop, taskbar, tablet shelf, phone launcher, and Recents.
 *
 * Map key: . clear, k ink, w white, p paper, g/G sky shades, s/S border blue and slate,
 * b/B/D cobalt light, face, deep, A accent, N navy, t/T/Y mint pale, face, deep.
 * The owner's portrait adds l/f/F/E skin light, face, shade, deep, m mouth, h/H hair and its sheen.
 */
export const appIconPalette: Record<string, string> = {
  k: "#2a2433", w: "#ffffff", p: "#ffffff", g: "#d9ecfa", G: "#b9d6ec",
  s: "#8fb3d1", S: "#4a5a6e",
  b: "#cfe0ff", B: "#8fb0f5", D: "#5c84ec", A: "#2f5bd3", N: "#2446a6",
  t: "#c6efe5", T: "#2fb39c", Y: "#17866f",
  l: "#f9e4c4", f: "#f1d0a0", F: "#d9ac78", E: "#c0915f", m: "#e07a6a",
  h: "#2b2523", H: "#5a4a40",
};

export type PixelMap = readonly string[];

export const appIconDrawings: Record<PortfolioAppId, { large: PixelMap; small: PixelMap }> = {
  work: {
    large: [
      "................................",
      "................................",
      "................................",
      "...............kkkkkkkkkkkk.....",
      "..kkkkkkkkkkk..kggggggggggk.....",
      "..ktttkkkkkkkkkkkkkkkkkkkgk.....",
      "..kTTTkwwwwwwwwwwwwwwwwwkgk.....",
      "..kTTTkpppppppppppkkkkkpkgkkkk..",
      "..kTTTkppkkkkkppppktttkpkgkBBk..",
      "..kDDDkppkpppkpppAkTTTkpkgkDDk..",
      "..kDDDkppkpSpkAAAAkTTTkpkgkDDk..",
      "..kDDDkppkpppkpppAkTTTkpkgkDDk..",
      "..kDDDkppkkkkkppppkkkkkpkgkDDk..",
      "..kDDDkpppppppppppppppppkgkDDk..",
      "..kDDDkpppppppppppppppppkkkDDk..",
      ".kkkkkkkkkkkkppppppkkkkkkkkkkkk.",
      ".kbbbbbbbbbbkppppppkbbbbbbbbbbk.",
      ".kbBBBBBBBBBBkkkkkkBBBBBBBBBBDk.",
      ".kbBBBBBBBBBBBBBBBBBBBBBBBBBBDk.",
      ".kbBBBBBBBBBBBBBBBBBBBBBBBBBBDk.",
      ".kbBBBBBBBBBBBBBBBBBBBBBBBBBBDk.",
      ".kbBBBBBBBBBBBBBBBBBBBBBBBBBBDk.",
      ".kbBBBBBBBBBBBBBBBBBBBBBBBBBBDk.",
      ".kbBBBBBBBBBBBBBBBBBBBBBBBBBBDk.",
      ".kbBBBBBBBBBBBBBBBBBBBBBBBBBBDk.",
      ".kbBBBBBBBBBBBBBBBBBBBBBBBBBBDk.",
      ".kDDDDDDDDDDDDDDDDDDDDDDDDDDDDk.",
      ".kkkkkkkkkkkkkkkkkkkkkkkkkkkkkk.",
      "................................",
      "................................",
      "................................",
      "................................",
    ],
    small: [
      "................",
      ".kkkkkk.........",
      ".kttkkkkkkkkk...",
      ".kkkkpppkkkpkkk.",
      ".kBBkpppkTkpkBk.",
      ".kDDkpppkkkpkDk.",
      ".kDDkpppppppkDk.",
      "kkkkkkppppkkkkkk",
      "kbbbbbkkkkbbbbbk",
      "kBBBBBBBBBBBBBBk",
      "kBBBBBBBBBBBBBBk",
      "kBBBBBBBBBBBBBBk",
      "kBBBBBBBBBBBBBBk",
      "kDDDDDDDDDDDDDDk",
      "kkkkkkkkkkkkkkkk",
      "................",
    ],
  },
  experience: {
    large: [
      "................................",
      "................................",
      ".............kkkkkk.............",
      ".............kGkkGk.............",
      ".....kkkkkkkkkGGGGkkkkkkkkk.....",
      ".....ksssskkkkkkkkkkkkssssk.....",
      ".....ksSSSkwwwwwwwwwwkSSSSk.....",
      ".....ksSSSkGGGGGGGGGGkSSSSk.....",
      ".....kskkkksssssssssskkkkSk.....",
      ".....kskwwkkkkkkkkkkkkwwkSk.....",
      ".....kskppppppppppppppppkSk.....",
      ".....kskppppppppppppppppkSk.....",
      ".....kskpkkkkkkkppppppppkSk.....",
      ".....kskpktTTTtkpYYYYYYpkSk.....",
      ".....kskpktTTTtkppppppppkSk.....",
      ".....kskpktTTTtkpGGGGGppkSk.....",
      ".....kskpktttttkppppppppkSk.....",
      ".....kskpkTTTTTkpGGGGGGpkSk.....",
      ".....kskpkTTTTTkppppppppkSk.....",
      ".....kskpkkkkkkkppppppppkSk.....",
      ".....kskppppppppppppppppkSk.....",
      ".....kskppppppppppppppppkSk.....",
      ".....kskpTTTTTTTTpppppppkSk.....",
      ".....kskppppppppppppppppkSk.....",
      ".....kskpGGGGGGGGGGGGGGpkSk.....",
      ".....kskppppppppppppppppkSk.....",
      ".....kskpGGGGGGGGGGGppppkSk.....",
      ".....kskkkkkkkkkkkkkkkkkkSk.....",
      ".....ksSSSSSSSSSSSSSSSSSSSk.....",
      ".....kkkkkkkkkkkkkkkkkkkkkk.....",
      "................................",
      "................................",
    ],
    small: [
      "................",
      ".....kkkkkk.....",
      "..kkkkGkkGkkkk..",
      "..kSSkGGGGkSSk..",
      "..kkkkkkkkkkkk..",
      "..kkppppppppkk..",
      "..kkTTTpYYYYkk..",
      "..kkTTTpppppkk..",
      "..kkTTTpGGGpkk..",
      "..kkTTTpppppkk..",
      "..kkppppppppkk..",
      "..kkGGGGGGGpkk..",
      "..kkppppppppkk..",
      "..kkGGGGGGppkk..",
      "..kkkkkkkkkkkk..",
      "..kkkkkkkkkkkk..",
    ],
  },
  contact: {
    large: [
      "................................",
      "................................",
      "...................wkwkwkwkwk...",
      "...................wwwwwwwwww...",
      "...................kwbbbbbbwk...",
      "...................wwbbbwbbww...",
      "...................kwbbbbbbwk...",
      "...................wwTTbbbbww...",
      "..kkkkkkkkkkkkkkkkkkwTTTTAAwkk..",
      "..kkkbbbbbbbbbbbbbbwwTTTAAAwwk..",
      "..kppkkbbbbbbbbbbbbkwTTTAAAwkk..",
      "..kppppkkbbbbbbbbbbwwwwwwwwwwk..",
      "..kppppppkkbbbbbbbbwkwkwkwkwkk..",
      "..kppppppppkkbbbbbbkkppppppppk..",
      "..kppppppppppkkbbkkppppppppppk..",
      "..kppppppppppppkkppppppppppppk..",
      "..kppppppppppppppppppppppppppk..",
      "..kppppppppppppppppppppppppppk..",
      "..kppppppppppppppppppppppppppk..",
      "..kppppppppppppppppppppppppppk..",
      "..kppppppppppppppppppppppppppk..",
      "..kppppppppppppppppppppppppppk..",
      "..kppppppppGGppppppGGppppppppk..",
      "..kppppppGGppppppppppGGppppppk..",
      "..kppppGGppppppppppppppGGppppk..",
      "..kppGGppppppppppppppppppGGppk..",
      "..kggggggggggggggggggggggggggk..",
      "..kkkkkkkkkkkkkkkkkkkkkkkkkkkk..",
      "................................",
      "................................",
      "................................",
      "................................",
    ],
    small: [
      "................",
      "..........kkkkkk",
      "..........kbbbbk",
      "..........kbbbbk",
      "..........kTTTTk",
      "kkkkkkkkkkkTTTTk",
      "kkkbbbbbbbkkkkkk",
      "kppkkbbbbbbkkppk",
      "kppppkkbbkkppppk",
      "kppppppkkppppppk",
      "kppppppppppppppk",
      "kppppppppppppppk",
      "kppppppppppppppk",
      "kppppppppppppppk",
      "kkkkkkkkkkkkkkkk",
      "................",
    ],
  },
  products: {
    large: [
      "................................",
      "................................",
      "................................",
      "................................",
      "...................kkkkkk.......",
      ".......kkkkkk......kAAAAk.......",
      ".......kTTTTk......kAAAAk.......",
      "......kkTTTTkkkkkkkkkkkkkk......",
      "......kkTTTTkkkkkkpppppppk......",
      ".....kkkkkkkkkGGGkkkkkkkkkk.....",
      ".....kpppppppkGGGkppppppppk.....",
      "....kkkkkkkkkkkkkkkkkkkkkkkk....",
      "....kwwwwwwwwwwwwwwwwwwwwwwk....",
      "....kppppppppppppppppppppppk....",
      "..kkkkkkkkkkkkkkkkkkkkkkkkkkkk..",
      "..kggggggggggggggggggggggggggk..",
      "..kgssssssssssssssssssssssssSk..",
      "..kgssssssskkkkkkkkkksssssssSk..",
      "..kgssssssskppppppppksssssssSk..",
      "..kgssssssskpSSSSSSpksssssssSk..",
      "..kgssssssskppppppppksssssssSk..",
      "..kgssssssskkkkkkkkkksssssssSk..",
      "..kgssssssssssssssssssssssssSk..",
      "..kgsssssssskSSSSSSkssssssssSk..",
      "..kgssssssssskkkkkksssssssssSk..",
      "..kgssssssssssssssssssssssssSk..",
      "..kgssssssssssssssssssssssssSk..",
      "..kSSSSSSSSSSSSSSSSSSSSSSSSSSk..",
      "..kkkkkkkkkkkkkkkkkkkkkkkkkkkk..",
      "................................",
      "................................",
      "................................",
    ],
    small: [
      "................",
      ".........kkkk...",
      "...kkk...kAAk...",
      "...kTkkkkkkkk...",
      "...kTkppppppk...",
      "..kkkkkkkkkkkk..",
      "..kppppppppppk..",
      ".kkkkkkkkkkkkkk.",
      ".kggggggggggggk.",
      ".kssskkkkkksssk.",
      ".kssskppppksssk.",
      ".kssskkkkkksssk.",
      ".kssssssssssssk.",
      ".kssssSSSSssssk.",
      ".kkkkkkkkkkkkkk.",
      "................",
    ],
  },
};

/** One path per colour: each horizontal run of a colour becomes a one-pixel-high rectangle. */
export function compilePixels(rows: PixelMap, palette: Record<string, string> = appIconPalette) {
  const runs = new Map<string, string>();
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      const colour = row[x];
      let end = x + 1;
      while (end < row.length && row[end] === colour) end += 1;
      if (colour !== ".") runs.set(colour, `${runs.get(colour) ?? ""}M${x} ${y}h${end - x}v1h${x - end}z`);
      x = end;
    }
  });
  return Array.from(runs, ([colour, d]) => ({ colour, d, fill: palette[colour] }));
}

const compiled = Object.fromEntries(Object.entries(appIconDrawings).map(([app, { large, small }]) => [app, { large: compilePixels(large), small: compilePixels(small) }])) as Record<PortfolioAppId, { large: ReturnType<typeof compilePixels>; small: ReturnType<typeof compilePixels> }>;

export function AppIcon({ app, className = "", size, variant = "large" }: { app: PortfolioAppId; className?: string; size?: number; variant?: "large" | "small" }) {
  const grid = variant === "large" ? 32 : 16;
  return (
    <svg aria-hidden="true" className={`app-icon ${className}`.trim()} data-app={app} data-variant={variant} focusable="false" height={size} shapeRendering="crispEdges" viewBox={`0 0 ${grid} ${grid}`} width={size}>
      {compiled[app][variant].map(({ colour, d, fill }) => <path d={d} fill={fill} key={colour} />)}
    </svg>
  );
}

/**
 * The owner's picture, drawn like an account photo printed with a white border (light top-left,
 * shade bottom-right). It is a portrait from the owner's own description, not a photograph:
 * short wavy dark hair swept to one side, slate glasses, a light warm (kuning langsat) skin tone,
 * a squared jaw and broad shoulders in a navy collared shirt. It keeps the icon rules: an ink
 * outline, flat fills, light from the top left. The backdrop is the wallpaper (block cloud,
 * stepped terraces), so the photo was taken inside this environment.
 */
export const ownerPortrait: PixelMap = [
  "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk",
  "kwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwk",
  "kwbbbbbbbbbbkkkkbkkkkbbbbbbbbbGk",
  "kwbbwwbbbbkkHHHhkhhhhkkbbbbbbbGk",
  "kwbwwwwbkhhhhHHHhhhhHHhkbbbbbbGk",
  "kwbbbbbkhhhhhhhHHHhhhHHhkbbbbbGk",
  "kwbbbbbkhhHHHhhhhhHHhhhhkbbbbbGk",
  "kwbbbbbkhhhhHHHhhhhhhhhhkbbbbbGk",
  "kwbbbbbkhllffhhHhhhhhhhhkbbbbbGk",
  "kwbbbbbkhlffffhhffffhhhhkbbbbbGk",
  "kwbbbbbkhlfhhhffffhhhffhkbbbbbGk",
  "kwbbbbbkSSSSSSSffSSSSSSSkbbbbbGk",
  "kwbbbbklfSfkkfSSSSfkkfSfFkbbbbGk",
  "kwbbbbkEfSffffSffSffffSfEkbbbbGk",
  "kwbbbbkffSSSSSSfFSSSSSSFFkbbbbGk",
  "kwbbbbbkffffffffFfffffFFkbbbbbGk",
  "kwbbbbbkfffffffFFfffffFFkwwwwwGk",
  "kwbbbbbbkffffmffffmfffFkggggggGk",
  "kwbbbbbbkfffffmmmmffffFkggggggGk",
  "kwbbbbbbbkfffffffffffFkgggggggGk",
  "kwbbbbbbbbkffffffffFFkggggggggGk",
  "kwbbbbbbbbbkkkkkkkkkkgggggggggGk",
  "kwwwwwwkkkkkFFFFFFFFkkkkkgggggGk",
  "kwggkkkAAAAppffffffppAAAAkkkggGk",
  "kwkkAAANNNNNppffffppNNNNNAAAkkGk",
  "kwkANNNNNNNNNppffppNNNNNNNNNNkGk",
  "kwkANNNNNNNNNNpNNpNNNNNNNNNNNkGk",
  "kwkANNNNNNNNNNNNNNNNNNNNNNNNNkGk",
  "kwkANNNNNNNNNNNNNNNNNNNNNNNNNkGk",
  "kwkANNNNNNNNNNNNNNNNNNNNNNNNNkGk",
  "kwGGGGGGGGGGGGGGGGGGGGGGGGGGGGGk",
  "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk",
];

const compiledPortrait = compilePixels(ownerPortrait);

export function OwnerMark({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={`owner-mark ${className}`.trim()} focusable="false" shapeRendering="crispEdges" viewBox="0 0 32 32">
      {compiledPortrait.map(({ colour, d, fill }) => <path d={d} fill={fill} key={colour} />)}
    </svg>
  );
}
