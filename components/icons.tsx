/*
 * The interface glyphs: pixel art on a 16-unit grid. Every glyph is a map of filled squares ("#"),
 * compiled to one path of whole-unit runs and drawn with crisp edges in the current text colour.
 * They are shown at 16 px, or 32 px on the tablet shelf, so each square lands on a screen pixel;
 * nothing is stroked, curved or smoothed. Each glyph shows what its control does: Start over goes
 * back to the start, Reset puts things back as they were. Only the system's Back, Home and Recents
 * (SystemIcon) are smooth shapes, like the app icons.
 */

type GlyphName = keyof typeof glyphMaps;
type IconProps = { className?: string };

export const glyphMaps = {
  "chevron-right": [
    "................",
    "................",
    "................",
    ".....##.........",
    "......##........",
    ".......##.......",
    "........##......",
    ".........##.....",
    ".........##.....",
    "........##......",
    ".......##.......",
    "......##........",
    ".....##.........",
    "................",
    "................",
    "................",
  ],
  "arrow-up-right": [
    "................",
    "................",
    "................",
    "......#######...",
    "......#######...",
    "..........###...",
    ".........####...",
    "........##.##...",
    ".......##..##...",
    "......##...##...",
    ".....##.........",
    "....##..........",
    "...##...........",
    "................",
    "................",
    "................",
  ],
  "download": [
    "................",
    ".......##.......",
    ".......##.......",
    ".......##.......",
    ".......##.......",
    "...##..##..##...",
    "....##.##.##....",
    ".....######.....",
    "......####......",
    ".......##.......",
    "................",
    "..##........##..",
    "..##........##..",
    "..############..",
    "..############..",
    "................",
  ],
  "play": [
    "................",
    "................",
    "................",
    ".....##.........",
    ".....####.......",
    ".....######.....",
    ".....########...",
    ".....#########..",
    ".....#########..",
    ".....########...",
    ".....######.....",
    ".....####.......",
    ".....##.........",
    "................",
    "................",
    "................",
  ],
  "pause": [
    "................",
    "................",
    "................",
    "....###..###....",
    "....###..###....",
    "....###..###....",
    "....###..###....",
    "....###..###....",
    "....###..###....",
    "....###..###....",
    "....###..###....",
    "....###..###....",
    "....###..###....",
    "................",
    "................",
    "................",
  ],
  "waves-pause": [
    "................",
    "..##......##....",
    ".####....####...",
    "##..##..##..##..",
    "#....####....##.",
    "......##......##",
    "................",
    "....###..###....",
    "....###..###....",
    "....###..###....",
    "....###..###....",
    "....###..###....",
    "....###..###....",
    "................",
    "................",
    "................",
  ],
  "waves-play": [
    "................",
    "..##......##....",
    ".####....####...",
    "##..##..##..##..",
    "#....####....##.",
    "......##......##",
    "................",
    ".....##.........",
    ".....####.......",
    ".....######.....",
    ".....######.....",
    ".....####.......",
    ".....##.........",
    "................",
    "................",
    "................",
  ],
  "start-over": [
    "................",
    "................",
    "................",
    "................",
    "..##....#...#...",
    "..##...##..##...",
    "..##..###.###...",
    "..##.########...",
    "..##.########...",
    "..##..###.###...",
    "..##...##..##...",
    "..##....#...#...",
    "................",
    "................",
    "................",
    "................",
  ],
  "reset": [
    "................",
    "......##........",
    ".....###........",
    "....#######.....",
    "....#########...",
    ".....###...###..",
    "......##....##..",
    "...##.......##..",
    "...##.......##..",
    "...##.......##..",
    "...###.....###..",
    "....#########...",
    "......#####.....",
    "................",
    "................",
    "................",
  ],
  "close": [
    "................",
    "................",
    "................",
    "...##......##...",
    "...###....###...",
    "....###..###....",
    ".....######.....",
    "......####......",
    "......####......",
    ".....######.....",
    "....###..###....",
    "...###....###...",
    "...##......##...",
    "................",
    "................",
    "................",
  ],
  "minimize": [
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "....########....",
    "....########....",
    "................",
    "................",
    "................",
  ],
  "maximize": [
    "................",
    "................",
    "................",
    "...##########...",
    "...##########...",
    "...#........#...",
    "...#........#...",
    "...#........#...",
    "...#........#...",
    "...#........#...",
    "...#........#...",
    "...##########...",
    "................",
    "................",
    "................",
    "................",
  ],
  "restore": [
    "................",
    "................",
    "................",
    ".....########...",
    ".....########...",
    ".....#......#...",
    "...########.#...",
    "...########.#...",
    "...#......###...",
    "...#......#.....",
    "...#......#.....",
    "...########.....",
    "................",
    "................",
    "................",
    "................",
  ],
  "more": [
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "..##...##...##..",
    "..##...##...##..",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  "pair": [
    "................",
    "................",
    "................",
    ".######.######..",
    ".######.######..",
    ".#....#.#....#..",
    ".#....#.#....#..",
    ".#....#.#....#..",
    ".#....#.#....#..",
    ".#....#.#....#..",
    ".#....#.#....#..",
    ".######.######..",
    "................",
    "................",
    "................",
    "................",
  ],
  "shopee": [
    "................",
    "......####......",
    ".....##..##.....",
    ".....#....#.....",
    "..############..",
    "..############..",
    "..####....####..",
    "..###..#######..",
    "..####....####..",
    "..#######..###..",
    "..####....####..",
    "..############..",
    "...##########...",
    "...##########...",
    "................",
    "................",
  ],
  "amazon": [
    "................",
    "................",
    "....######......",
    ".........##.....",
    ".....######.....",
    "....##...##.....",
    "....##...##.....",
    ".....#######....",
    "................",
    "................",
    "..##........##..",
    "...##......###..",
    "....########.#..",
    "................",
    "................",
    "................",
  ],
  "tokopedia": [
    "................",
    "...##......##...",
    "...###....###...",
    "..############..",
    "..############..",
    "..##..####..##..",
    "..#....##....#..",
    "..#....##....#..",
    "..##..####..##..",
    "..#####..#####..",
    "..#####..#####..",
    "...##########...",
    "....########....",
    "................",
    "................",
    "................",
  ],
  "tiktok": [
    "................",
    ".......##.......",
    ".......###......",
    ".......####.....",
    ".......##.###...",
    ".......##..##...",
    ".......##.......",
    ".......##.......",
    ".......##.......",
    "...######.......",
    "..#######.......",
    "..##...##.......",
    "..#######.......",
    "...#####........",
    "................",
    "................",
  ],
} satisfies Record<string, readonly string[]>;

const mirrored = (rows: readonly string[]) => rows.map((row) => [...row].reverse().join(""));
const transposed = (rows: readonly string[]) => rows.map((_, x) => rows.map((row) => row[x]).join(""));

/** The other three chevrons are the right one turned, so all four stay identical in weight. */
const chevronMaps = {
  right: glyphMaps["chevron-right"],
  left: mirrored(glyphMaps["chevron-right"]),
  down: transposed(glyphMaps["chevron-right"]),
  up: transposed(mirrored(glyphMaps["chevron-right"])),
} as const;

/** One path of horizontal runs, a unit tall each: every edge on the grid. */
export function glyphPath(rows: readonly string[]) {
  let d = "";
  rows.forEach((row, y) => {
    for (const run of row.matchAll(/#+/g)) d += `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`;
  });
  return d;
}

function Glyph({ className, rows }: { className: string; rows: readonly string[] }) {
  return (
    <svg aria-hidden="true" className={`pixel-glyph ${className}`.trim()} focusable="false" shapeRendering="crispEdges" viewBox="0 0 16 16">
      <path d={glyphPath(rows)} fill="currentColor" stroke="none" />
    </svg>
  );
}

const glyph = (name: GlyphName, className = "inline-icon") => <Glyph className={className} rows={glyphMaps[name]} />;

/** Up and to the right: only for links that open a new tab. */
export function ArrowIcon({ className = "inline-icon" }: IconProps) {
  return glyph("arrow-up-right", className);
}

/** Run: a solid play triangle; while running it becomes two pause bars. */
export function PlayIcon({ paused = false, className = "inline-icon" }: IconProps & { paused?: boolean }) {
  return glyph(paused ? "pause" : "play", className);
}

/** The wallpaper's waves over what a press does: pause bars while they move, a play triangle while still. */
export function WallpaperMotionIcon({ playing }: { playing: boolean }) {
  return glyph(playing ? "waves-pause" : "waves-play", "wallpaper-motion-glyph");
}

/** Start over: back to the start (a bar, and two triangles running to it). */
export function StartOverIcon({ className = "inline-icon" }: IconProps) {
  return glyph("start-over", className);
}

/** Reset: put things back as they were (a loop running anticlockwise into its arrowhead). */
export function ResetIcon({ className = "inline-icon" }: IconProps) {
  return glyph("reset", className);
}

export function CloseIcon({ className = "system-control-icon" }: IconProps) {
  return glyph("close", className);
}

export function MinimizeIcon({ className = "system-control-icon" }: IconProps) {
  return glyph("minimize", className);
}

/** Maximize is one window; restored, it shows the window it returns to behind the one it is. */
export function MaximizeIcon({ restored = false, className = "system-control-icon" }: IconProps & { restored?: boolean }) {
  return glyph(restored ? "restore" : "maximize", className);
}

export function ChevronIcon({ className = "inline-icon", direction = "left" }: IconProps & { direction?: keyof typeof chevronMaps }) {
  return <Glyph className={className} rows={chevronMaps[direction]} />;
}

/** Window management menu: three square cells, matching the square geometry. */
export function MoreIcon({ className = "inline-icon" }: IconProps) {
  return glyph("more", className);
}

/** Two panes on one stage: the tablet pairing control. */
export function PairIcon({ className = "inline-icon" }: IconProps) {
  return glyph("pair", className);
}

/** Down into a tray: the file comes to the visitor. */
export function DownloadIcon({ className = "inline-icon" }: IconProps) {
  return glyph("download", className);
}

/** A window with its title bar, four times: the board of open windows. */
const recentsBoard = [[4, 4], [4, 18], [18, 4], [18, 18]].map(([x, y]) => `M${x} ${y}h10v10h-10zM${x + 2} ${y + 4}v4h6v-4z`).join("");

/* The filled shapes say stroke="none", because the bars' styles stroke every SVG in them. */
const systemSigns = {
  back: <path d="M20 6 10 16l10 10" fill="none" stroke="currentColor" strokeWidth="4" />,
  home: (
    <>
      <path d="M3 17 16 5l13 12" fill="none" stroke="currentColor" strokeWidth="3.4" />
      <path d="M8 17.6 16 10.2l8 7.4V28h-6v-8h-4v8H8Z" fill="currentColor" stroke="none" />
    </>
  ),
  overview: <path d={recentsBoard} fill="currentColor" fillRule="evenodd" stroke="none" />,
};

/** The system's Back, Home and Recents, shared by the taskbar, the tablet shelf and the phone bar. Sized and coloured as the glyphs are. */
export function SystemIcon({ name, className = "system-glyph" }: IconProps & { name: keyof typeof systemSigns }) {
  return (
    <svg aria-hidden="true" className={`pixel-glyph ${className}`.trim()} focusable="false" viewBox="0 0 32 32">
      {systemSigns[name]}
    </svg>
  );
}

/** A marketplace's own mark, simplified to the grid. */
export function MarketplaceIcon({ marketplace, className = "marketplace-mark" }: IconProps & { marketplace: "shopee" | "amazon" | "tokopedia" | "tiktok" }) {
  return glyph(marketplace, className);
}
