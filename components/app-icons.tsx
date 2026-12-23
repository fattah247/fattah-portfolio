import type { ReactNode } from "react";
import type { PortfolioAppId } from "./workspace-manager";

/**
 * The app icons, made of the windows' own material. `large` is drawn on 32 units, for 32 and 48 px;
 * `small` is a simpler drawing on 16. Upright edges sit on whole units, so they stay crisp.
 */
const ink = "#2a2433";
const light = "#9db5c1";
const paper = "#f8fbfb";
const paperShade = "#d8e6eb";
const cobalt = "#34559f";
const sand = "#e6d9bb";
const sandShade = "#d3c09a";
const sandInk = "#b39d72";

type Box = readonly [x: number, y: number, width: number, height: number];

function Block({ at: [x, y, width, height], fill }: { at: Box; fill: string }) {
  return <path d={`M${x} ${y}h${width}v${height}h-${width}z`} fill={fill} />;
}

/** Smooth, because a slanted edge drawn crisp turns into uneven steps. */
function Slant({ d, fill = "none", line, width }: { d: string; fill?: string; line?: string; width?: number }) {
  return <path d={d} fill={fill} shapeRendering="geometricPrecision" stroke={line} strokeWidth={width} />;
}

/** A piece of paper with a window's edges: light at the top left, ink at the bottom right. */
function Sheet({ at: [x, y, width, height], fill = paper, shade = paperShade }: { at: Box; fill?: string; shade?: string }) {
  return (
    <>
      <Block at={[x, y, width, height]} fill={ink} />
      <Block at={[x, y, width - 1, height - 1]} fill={light} />
      <Block at={[x + 1, y + 1, width - 2, height - 2]} fill={fill} />
      <Block at={[x + 1, y + height - 2, width - 2, 1]} fill={shade} />
      <Block at={[x + width - 2, y + 1, 1, height - 2]} fill={shade} />
    </>
  );
}

const drawings: Record<PortfolioAppId, { large: ReactNode; small: ReactNode }> = {
  // A system diagram on the front sheet, another sheet behind it.
  work: {
    large: (
      <>
        <Sheet at={[9, 2, 21, 18]} fill="#7f9bb8" shade="#55748f" />
        <Sheet at={[2, 8, 23, 20]} />
        <Block at={[10, 17, 2, 1]} fill={ink} />
        <Block at={[12, 14, 1, 7]} fill={ink} />
        <Block at={[13, 14, 2, 1]} fill={ink} />
        <Block at={[13, 20, 2, 1]} fill={ink} />
        <Block at={[6, 15, 5, 5]} fill={ink} />
        <Block at={[15, 12, 5, 5]} fill={cobalt} />
        <Block at={[15, 18, 5, 5]} fill={ink} />
      </>
    ),
    small: (
      <>
        <Sheet at={[5, 1, 10, 9]} fill="#7f9bb8" shade="#55748f" />
        <Sheet at={[1, 4, 12, 11]} />
        <Block at={[3, 8, 3, 3]} fill={ink} />
        <Block at={[6, 9, 1, 1]} fill={ink} />
        <Block at={[7, 7, 1, 5]} fill={ink} />
        <Block at={[8, 6, 3, 3]} fill={cobalt} />
        <Block at={[8, 11, 3, 2]} fill={ink} />
      </>
    ),
  },
  // A CV: a line of dates, the newest in cobalt.
  experience: {
    large: (
      <>
        <Sheet at={[5, 1, 22, 30]} />
        <Block at={[10, 7, 1, 19]} fill={light} />
        <Block at={[8, 5, 5, 5]} fill={cobalt} />
        <Block at={[9, 14, 3, 3]} fill={ink} />
        <Block at={[9, 23, 3, 3]} fill={ink} />
        <Block at={[15, 6, 8, 2]} fill={ink} />
        <Block at={[15, 9, 5, 1]} fill={light} />
        <Block at={[15, 14, 8, 2]} fill={ink} />
        <Block at={[15, 17, 6, 1]} fill={light} />
        <Block at={[15, 23, 8, 2]} fill={ink} />
        <Block at={[15, 26, 4, 1]} fill={light} />
      </>
    ),
    small: (
      <>
        <Sheet at={[2, 1, 12, 14]} />
        <Block at={[4, 3, 2, 2]} fill={cobalt} />
        <Block at={[4, 7, 2, 2]} fill={ink} />
        <Block at={[4, 11, 2, 2]} fill={ink} />
        <Block at={[7, 3, 5, 1]} fill={ink} />
        <Block at={[7, 7, 5, 1]} fill={ink} />
        <Block at={[7, 11, 4, 1]} fill={ink} />
      </>
    ),
  },
  contact: {
    large: (
      <>
        <Sheet at={[1, 6, 30, 21]} />
        <Slant d="M2 7H29L15.5 19Z" fill={cobalt} />
        <Slant d="M2 7.4L15.5 19.4L29 7.4" line={ink} width={1} />
      </>
    ),
    small: (
      <>
        <Sheet at={[1, 3, 14, 10]} />
        <path d="M2 4H14L8 9Z" fill={cobalt} />
        <path d="M2 4h1v1h1v1h1v1h1v1h1v1h2v-1h1v-1h1v-1h1v-1h1v-1h1v1h-1v1h-1v1h-1v1h-1v1h-1v1h-2v-1h-1v-1h-1v-1h-1v-1h-1v-1h-1z" fill={ink} />
      </>
    ),
  },
  // A price tag. No ring on the string: with one, the tag reads as a padlock.
  products: {
    large: (
      <>
        <Slant d="M10.81 7.97H16.47L30.26 21.76L20.36 31.66L6.57 17.87V12.21Z" fill={ink} />
        <Slant d="M10.81 5.47H16.47L30.26 19.26L20.36 29.16L6.57 15.37V9.71Z" fill={light} />
        <Slant d="M10.81 6.57H16.47L30.26 20.36L20.36 30.26L6.57 16.47V10.81Z" fill={sand} />
        <Slant d="M29.41 19.51L30.26 20.36L20.36 30.26L19.51 29.41Z" fill={sandShade} />
        <Slant d="M11.87 9.05L14.7 11.87L11.87 14.7L9.05 11.87Z" fill={ink} />
        <Slant d="M11.87 10.46L13.29 11.87L11.87 13.29L10.46 11.87Z" fill={paper} />
        <Slant d="M17.99 13.18L24.64 19.83L23.08 21.38L16.43 14.74Z" fill={ink} />
        <Slant d="M14.6 16.58L19.12 21.1L18.13 22.09L13.61 17.57Z" fill={sandInk} />
        <Slant d="M11.87 11.87C8.87 10.87 7 3.5 2 5.5" line={cobalt} width={1.4} />
      </>
    ),
    // The string takes the colour of the text beside it, so it shows on a cobalt title bar too.
    small: (
      <>
        <Slant d="M5.59 4.37H8.7L15.49 11.16L10.26 16.39L3.47 9.6V6.49Z" fill={ink} />
        <Slant d="M5.59 3.37H8.7L15.49 10.16L10.26 15.39L3.47 8.6V5.49Z" fill={sand} />
        <Slant d="M5.94 4.43L7.36 5.84L5.94 7.26L4.53 5.84Z" fill={ink} />
        <Slant d="M8.7 7.47L12.09 10.86L10.96 11.99L7.57 8.6Z" fill={ink} />
        <Slant d="M4.9 4.9L.8 1.3" line="currentColor" width={1} />
      </>
    ),
  },
};

export function AppIcon({ app, className = "", size, variant = "large" }: { app: PortfolioAppId; className?: string; size?: number; variant?: "large" | "small" }) {
  const grid = variant === "large" ? 32 : 16;
  return (
    <svg aria-hidden="true" className={`app-icon ${className}`.trim()} data-app={app} data-variant={variant} focusable="false" height={size} shapeRendering="crispEdges" viewBox={`0 0 ${grid} ${grid}`} width={size}>
      {drawings[app][variant]}
    </svg>
  );
}

/**
 * The colours of the pixel maps: the owner's portrait here, and the sprites in pixel-objects.tsx.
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

/**
 * The owner's picture, drawn like an account photo printed with a white border (light top-left,
 * shade bottom-right). It is a portrait from the owner's own description, not a photograph:
 * short wavy dark hair swept to one side, slate glasses, a light warm (kuning langsat) skin tone,
 * a squared jaw and broad shoulders in a navy collared shirt. It has an ink
 * outline, flat fills, and light from the top left. The backdrop is a block cloud over
 * stepped rice terraces.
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
