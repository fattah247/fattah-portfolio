/*
 * The water behind the waves wallpaper: one line across the beach, solved once with the shallow-water
 * equations and read from tables. x runs out to sea in screen heights, 0 at the still waterline. The
 * scheme is finite-volume with hydrostatic reconstruction (Audusse and others, 2004).
 */

export const surfFrom = -0.36;
export const surfWidth = 1.6;
export const surfColumns = 256;
export const surfRows = 2048;
/** How many waves reach the sand in one loop: the first number in `lengths`. */
export const surfWaves = 16;
/** Seconds until the waves repeat. */
export const surfLoop = 100;

/** Metres in one screen height. */
const metres = 30;
const gravity = 9.81;
/** Below this depth, in metres, sand counts as dry. */
const film = 0.001;

/** Numbers for the graphics chip, four a point, as 16-bit floats. */
export type SurfTables = {
  /** By place: where this water rests when the sea is still (as a shift), foam, depth in metres, wet sand. */
  water: Uint16Array;
  /** By place: height of the surface in metres, its slope, speed out to sea in metres a second, drift along the beach. */
  flow: Uint16Array;
  /** By resting place: how far the water has been carried, its drift along the beach, how far an eddy has turned it, the rest of the first. */
  carried: Uint16Array;
  /** By wave: where its front is, how hard it breaks, whether it has landed, the rest of the first. */
  fronts: Uint16Array;
};

const ramp = (from: number, to: number, x: number) => {
  const share = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return share * share * (3 - 2 * share);
};

/** Height of the sand in metres: a berm, the beach, a trough, a bar, then deeper water. */
export function seabed(x: number) {
  const m = x * metres;
  const beach = m < 0 ? -m * 0.085 : -m * 0.075;
  const floor = Math.max(beach, -0.56 - 0.004 * Math.max(m - 7, 0));
  return floor + 0.24 * Math.exp(-(((m - 16) / 3.1) ** 2)) - 0.4 * ramp(19, 36, m) + 0.1 * Math.exp(-(((m + 7.6) / 1.3) ** 2));
}

/** Several wavelengths at once give sets of high waves with a lull between. Each: waves in the loop, strength, start. */
const lengths = [[16, 0.7, 0.4], [12, 0.24, 2.1], [19, 0.2, 4.4], [15, 0.12, 5.2], [21, 0.12, 1.3]];

/** Height of the sea at the outer edge, in metres. */
function swell(time: number) {
  const together = lengths.reduce((sum, [count, strength, start]) => sum + strength * Math.cos((2 * Math.PI * count * time) / surfLoop + start), 0);
  // Near the beach crests are sharp and high, troughs long and flat.
  return 0.34 * Math.exp(1.1 * (together - 1)) - 0.12;
}

const gentler = (a: number, b: number) => (a * b <= 0 ? 0 : Math.abs(a) < Math.abs(b) ? a : b);

const bits = new Float32Array(1);
const whole = new Uint32Array(bits.buffer);
/** A number as a 16-bit float. */
export function half(value: number) {
  bits[0] = value;
  const x = whole[0];
  const sign = (x >>> 16) & 0x8000;
  const power = ((x >>> 23) & 0xff) - 112;
  if (power <= 0) return sign;
  if (power >= 31) return sign | 0x7bff;
  return sign | (power << 10) | ((x >>> 13) & 0x3ff);
}

/** A 16-bit float would move dots in half pixels, so a position is kept as this coarse part and the small rest. */
const coarse = (value: number) => Math.round(value * 64) / 64;

/** Solves the beach. `rest` is awaited every millisecond or so, for a page that has other work to do. */
export async function solveSurf(rest: () => Promise<void> = async () => {}, sea = swell): Promise<SurfTables> {
  const cells = surfColumns * 2;
  const size = (surfWidth * metres) / cells;
  const place = Float64Array.from({ length: cells }, (_, i) => surfFrom + ((i + 0.5) * surfWidth) / cells);
  const sand = place.map(seabed);
  const deepest = -sand[cells - 1];
  const line = () => new Float64Array(cells);
  const padded = () => new Float64Array(cells + 2);

  const depth = sand.map((height) => Math.max(0, -height));
  const flux = line();
  const foam = line();
  const wet = line();
  const [h, u, e, hs, us, es] = [padded(), padded(), padded(), padded(), padded(), padded()];
  const [mass, push, left, right] = [padded(), padded(), padded(), padded()];
  const [dh1, dq1, dh2, dq2, h1, q1, foamNext] = [line(), line(), line(), line(), line(), line(), line()];

  function change(nowDepth: Float64Array, nowFlux: Float64Array, time: number, dh: Float64Array, dq: Float64Array) {
    for (let i = 0; i < cells; i += 1) {
      h[i + 1] = nowDepth[i];
      u[i + 1] = nowDepth[i] > film ? nowFlux[i] / nowDepth[i] : 0;
      e[i + 1] = nowDepth[i] + sand[i];
    }
    e[0] = sand[0];
    // Open sea: the swell comes in, and what the beach sends back leaves.
    const comes = -2 * sea(time) * Math.sqrt(gravity / deepest) - 2 * Math.sqrt(gravity * deepest);
    const leaves = u[cells] + 2 * Math.sqrt(gravity * h[cells]);
    u[cells + 1] = (leaves + comes) / 2;
    h[cells + 1] = ((leaves - comes) / 4) ** 2 / gravity;
    e[cells + 1] = h[cells + 1] + sand[cells - 1];
    for (let i = 1; i <= cells; i += 1) {
      const thin = h[i] < 0.01;
      hs[i] = thin ? 0 : gentler(h[i] - h[i - 1], h[i + 1] - h[i]) / 2;
      us[i] = thin ? 0 : gentler(u[i] - u[i - 1], u[i + 1] - u[i]) / 2;
      es[i] = thin ? 0 : gentler(e[i] - e[i - 1], e[i + 1] - e[i]) / 2;
    }
    for (let i = 0; i <= cells; i += 1) {
      const hl = Math.max(0, h[i] + hs[i]);
      const hr = Math.max(0, h[i + 1] - hs[i + 1]);
      const ul = u[i] + us[i];
      const ur = u[i + 1] - us[i + 1];
      const zl = e[i] + es[i] - hl;
      const zr = e[i + 1] - es[i + 1] - hr;
      const step = Math.max(zl, zr);
      const a = Math.max(0, hl + zl - step);
      const b = Math.max(0, hr + zr - step);
      const slow = Math.min(ul - Math.sqrt(gravity * a), ur - Math.sqrt(gravity * b), 0);
      const fast = Math.max(ul + Math.sqrt(gravity * a), ur + Math.sqrt(gravity * b), 0);
      const spread = fast - slow;
      const moves = spread > 1e-9;
      mass[i] = moves ? (fast * a * ul - slow * b * ur + fast * slow * (b - a)) / spread : 0;
      push[i] = moves
        ? (fast * (a * ul * ul + (gravity * a * a) / 2) - slow * (b * ur * ur + (gravity * b * b) / 2) + fast * slow * (b * ur - a * ul)) / spread
        : 0;
      left[i] = (gravity * (hl * hl - a * a)) / 2;
      right[i] = (gravity * (hr * hr - b * b)) / 2;
    }
    for (let i = 0; i < cells; i += 1) {
      const hl = Math.max(0, h[i + 1] - hs[i + 1]);
      const hr = Math.max(0, h[i + 1] + hs[i + 1]);
      const rise = e[i + 1] + es[i + 1] - hr - (e[i + 1] - es[i + 1] - hl);
      dh[i] = -(mass[i + 1] - mass[i]) / size;
      dq[i] = -(push[i + 1] + left[i + 1] - push[i] - right[i]) / size - (gravity * (hl + hr) * rise) / 2 / size;
    }
  }

  const frames = { depth: [] as Float32Array[], foam: [] as Float32Array[], speed: [] as Float32Array[], wet: [] as Float32Array[] };
  const gap = surfLoop / surfRows;
  let time = -surfLoop;
  let steps = 0;
  while (frames.depth.length < surfRows) {
    const due = frames.depth.length * gap;
    if (time >= due - 1e-9) {
      frames.depth.push(Float32Array.from(depth));
      frames.foam.push(Float32Array.from(foam));
      frames.wet.push(Float32Array.from(wet));
      frames.speed.push(Float32Array.from(flux, (q, i) => (depth[i] > film ? q / depth[i] : 0)));
      continue;
    }
    let quickest = 0.1;
    for (let i = 0; i < cells; i += 1) {
      if (depth[i] > film) quickest = Math.max(quickest, Math.abs(flux[i] / depth[i]) + Math.sqrt(gravity * depth[i]));
    }
    const dt = Math.min((0.45 * size) / quickest, (time < 0 ? 0 : due) - time + 1e-9);
    change(depth, flux, time, dh1, dq1);
    for (let i = 0; i < cells; i += 1) {
      h1[i] = Math.max(0, depth[i] + dt * dh1[i]);
      q1[i] = h1[i] > film ? flux[i] + dt * dq1[i] : 0;
    }
    change(h1, q1, time + dt, dh2, dq2);

    // Foam is made where the flow piles up on itself, rides with the water and is gone in seconds.
    for (let i = 0; i < cells; i += 1) {
      const under = depth[i] > film * 2;
      const speed = under ? flux[i] / depth[i] : 0;
      const before = Math.max(i - 1, 0);
      const after = Math.min(i + 1, cells - 1);
      const from = depth[before] > film ? flux[before] / depth[before] : speed;
      const to = depth[after] > film ? flux[after] / depth[after] : speed;
      const piled = Math.max(0, (from - to) / (2 * size) - 0.5);
      const slope = speed > 0 ? foam[i] - foam[before] : foam[after] - foam[i];
      const kept = under ? foam[i] - (dt * speed * slope) / size + dt * (1 - foam[i]) * piled * 9 : foam[i];
      foamNext[i] = Math.min(1, Math.max(0, kept * Math.exp(-dt / (under ? 4.6 : 2.2))));
    }
    foam.set(foamNext);

    for (let i = 0; i < cells; i += 1) {
      let deep = Math.max(0, (depth[i] + h1[i] + dt * dh2[i]) / 2);
      let flow = (flux[i] + q1[i] + dt * dq2[i]) / 2;
      if (deep > film) flow /= 1 + (dt * 0.012 * Math.abs(flow / deep)) / Math.max(deep, 0.02);
      // Sand drinks the water that runs over it, dry sand more.
      if (sand[i] > -0.02) deep = Math.max(0, deep - dt * 0.0012 * (1.6 - wet[i]));
      depth[i] = deep;
      flux[i] = deep > film ? flow : 0;
      wet[i] = deep > 0.004 ? Math.min(1, wet[i] + dt * 6) : wet[i] * Math.exp(-dt / 9);
    }
    time += dt;
    steps += 1;
    if (steps % 8 === 0) await rest();
  }
  return tabulate(frames, place, sand, rest);
}

type Frames = { depth: Float32Array[]; foam: Float32Array[]; speed: Float32Array[]; wet: Float32Array[] };

async function tabulate(frames: Frames, place: Float64Array, sand: Float64Array, rest: () => Promise<void>): Promise<SurfTables> {
  const cells = place.length;
  const size = surfWidth / cells;
  const made = (width: number) => new Uint16Array(width * surfRows * 4);
  const [water, flow, carried, fronts] = [made(surfColumns), made(surfColumns), made(surfColumns), made(surfWaves)];
  const column = (c: number) => surfFrom + ((c + 0.5) * surfWidth) / surfColumns;
  const sample = (line: ArrayLike<number>, x: number) => {
    const at = Math.min(cells - 1.001, Math.max(0, (x - surfFrom) / size - 0.5));
    const i = Math.floor(at);
    return line[i] + (line[i + 1] - line[i]) * (at - i);
  };

  // Water keeps its order across the beach, so the amount between it and the edge tells which water it is.
  const total = (depth: ArrayLike<number>) => {
    const sum = new Float64Array(cells + 1);
    for (let i = 0; i < cells; i += 1) sum[i + 1] = sum[i] + depth[i];
    return sum;
  };
  const find = (sum: Float64Array, amount: number) => {
    let low = 0;
    let high = cells;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (sum[middle] <= amount) low = middle;
      else high = middle;
    }
    const inside = sum[high] - sum[low];
    return surfFrom + (low + (inside > 0 ? Math.min(1.5, (amount - sum[low]) / inside) : 0)) * size;
  };
  const still = total(sand.map((height) => Math.max(0, -height)));
  const amountAt = (sum: Float64Array, x: number) => {
    const at = Math.min(cells, Math.max(0, (x - surfFrom) / size));
    const i = Math.min(cells - 1, Math.floor(at));
    return sum[i] + (sum[i + 1] - sum[i]) * (at - i);
  };

  const shift = new Float32Array(surfColumns * surfRows);
  const drift = new Float32Array(surfColumns * surfRows);
  const twist = new Float32Array(surfColumns * surfRows);
  const gap = surfLoop / surfRows;
  for (let row = 0; row < surfRows; row += 1) {
    const sum = total(frames.depth[row]);
    for (let c = 0; c < surfColumns; c += 1) {
      const x = column(c);
      shift[row * surfColumns + c] = x > 0 ? find(sum, amountAt(still, x)) - x : 0;
    }
    if (row % 4 === 3) await rest();
  }
  // Slanted waves push the water along the beach only while it runs in; the long-term drift is taken out.
  for (let c = 0; c < surfColumns; c += 1) {
    let gone = 0;
    let turned = 0;
    for (let row = 1; row <= surfRows * 2; row += 1) {
      const now = (row % surfRows) * surfColumns + c;
      const before = ((row - 1) % surfRows) * surfColumns + c;
      if (row <= surfRows) gone += Math.max(0, shift[before] - shift[now]);
      const white = sample(frames.foam[row % surfRows], column(c) + shift[now]);
      turned += gap * (1.5 * white - turned / 9);
      twist[now] = turned;
    }
    let along = 0;
    let middle = 0;
    for (let row = 0; row < surfRows; row += 1) {
      const now = row * surfColumns + c;
      drift[now] = along - (gone * row) / surfRows;
      middle += drift[now] / surfRows;
      along += Math.max(0, shift[now] - shift[((row + 1) % surfRows) * surfColumns + c]);
    }
    for (let row = 0; row < surfRows; row += 1) drift[row * surfColumns + c] -= middle;
    if (c % 8 === 7) await rest();
  }

  const put = (table: Uint16Array, at: number, values: number[]) => values.forEach((value, i) => { table[at * 4 + i] = half(value); });
  for (let row = 0; row < surfRows; row += 1) {
    const { [row]: depth } = frames.depth;
    const sum = total(depth);
    for (let c = 0; c < surfColumns; c += 1) {
      const at = row * surfColumns + c;
      const x = column(c);
      const deep = sample(depth, x);
      const resting = deep > film ? find(still, amountAt(sum, x)) : 0;
      const surface = (offset: number) => sample(depth, x + offset) + sample(sand, x + offset);
      const near = Math.min(surfColumns - 1, Math.max(0, (resting - surfFrom) / surfWidth * surfColumns - 0.5));
      const cell = Math.floor(near);
      const next = Math.min(cell + 1, surfColumns - 1);
      const along = drift[row * surfColumns + cell] * (1 - near + cell) + drift[row * surfColumns + next] * (near - cell);
      put(water, at, [resting - x, sample(frames.foam[row], x), deep, sample(frames.wet[row], x)]);
      put(flow, at, [deep > 0.004 ? surface(0) : 0, deep > 0.004 ? (surface(size) - surface(-size)) / (2 * size) : 0, sample(frames.speed[row], x), along]);
      put(carried, at, [coarse(shift[at]), drift[at], twist[at], shift[at] - coarse(shift[at])]);
    }
    if (row % 4 === 3) await rest();
  }

  // A wave is clearest where it turns around on the sand, so its front is followed from there: back out
  // to sea, and on as the water's edge.
  const edge = (row: number) => {
    const depth = frames.depth[row];
    const i = depth.findIndex((deep) => deep > 0.006);
    return place[i] - (size * (depth[i] - 0.006)) / Math.max(depth[i] - (depth[i - 1] ?? 0), 1e-6);
  };
  const smooth = (values: number[], width: number) => values.map((_, i) => {
    let sum = 0;
    let weight = 0;
    for (let k = -width * 3; k <= width * 3; k += 1) {
      const share = Math.exp(-((k / width) ** 2) / 2);
      sum += share * values[Math.min(values.length - 1, Math.max(0, i + k))];
      weight += share;
    }
    return sum / weight;
  });
  const tips = frames.depth.map((_, row) => edge(row));
  const around = Math.round(1.5 / gap);
  const landings = tips.flatMap((tip, row) => {
    for (let k = -around; k <= around; k += 1) {
      const other = tips[(row + k + surfRows) % surfRows];
      if (other > tip || (other === tip && k < 0)) return [];
    }
    return [row];
  }).slice(0, surfWaves);
  await rest();
  for (const [wave, landing] of landings.entries()) {
    const where: number[] = [];
    let x = tips[landing] + 0.01;
    for (let row = landing; x < surfFrom + surfWidth - 0.02 && where.length < 20 / gap; row -= 1) {
      where.unshift(x);
      const depth = frames.depth[(row - 1 + surfRows) % surfRows];
      // It ran as fast as the depth allows, so it was about there; look for the steepest water around.
      const guess = x + (gap * Math.sqrt(gravity * Math.max(sample(depth, x + 0.01), 0.08))) / metres;
      let sum = 0;
      let weight = 0;
      for (let i = Math.max(1, Math.floor((guess - 0.015 - surfFrom) / size)); place[i] < guess + 0.015 && i < cells - 1; i += 1) {
        const near = 1 - ((place[i] - guess) / 0.016) ** 2;
        const steep = depth[i] > 0.01 && near > 0 ? Math.max(0, depth[i + 1] + sand[i + 1] - depth[i - 1] - sand[i - 1]) ** 3 * near : 0;
        sum += steep * place[i];
        weight += steep;
      }
      x = Math.max(x, weight > 1e-12 ? guess + (sum / weight - guess) * 0.5 : guess);
    }
    const landed = where.length - 1;
    const first = landing - landed + surfRows;
    const life = landed + Math.round(6 / gap);
    const short = where[landed] - tips[landing];
    const force: number[] = [];
    const ashore: number[] = [];
    for (let age = 0; age < life; age += 1) {
      const row = (first + age) % surfRows;
      const old = Math.max(0, age - landed) * gap;
      // On the sand the last gap to the edge closes slowly, or the foam would lurch.
      if (age > landed) where.push(tips[row] + short * Math.exp(-old / 1.5));
      force.push(sample(frames.foam[row], where[age] + 0.012) * Math.exp(-old / 1.6) * (1 - ramp(3.2, 5, old)) * ramp(0, 30, age));
      ashore.push(ramp(0, 0.9, old));
    }
    const path = smooth(where, 2);
    const strength = smooth(force, 5);
    for (let row = 0; row < surfRows; row += 1) {
      const age = (row - first + surfRows * 2) % surfRows;
      const known = Math.min(age, life - 1);
      put(fronts, row * surfWaves + wave, [coarse(path[known]), age < life ? strength[known] : 0, ashore[known], path[known] - coarse(path[known])]);
    }
    await rest();
  }
  return { carried, flow, fronts, water };
}
