import { beforeAll, describe, expect, it } from "vitest";
import { half, solveSurf, surfColumns, surfLoop, surfRows, surfWaves, type SurfTables } from "./surf";

const gap = surfLoop / surfRows;
let surf: SurfTables;
beforeAll(async () => { surf = await solveSurf(); }, 60_000);

/** The number a 16-bit float stands for. */
function whole(bits: number) {
  const power = (bits >>> 10) & 0x1f;
  return (bits & 0x8000 ? -1 : 1) * (power ? 2 ** (power - 15) * (1 + (bits & 0x3ff) / 1024) : 2 ** -14 * ((bits & 0x3ff) / 1024));
}
const read = (table: Uint16Array, width: number, row: number, column: number, part: number) =>
  whole(table[(((row + surfRows) % surfRows) * width + column) * 4 + part]);

/** The largest change from one row to the next, for each row. */
const steps = (table: Uint16Array, width: number, parts: number[], value = (row: number, column: number, part: number) => read(table, width, row, column, part)) =>
  Array.from({ length: surfRows }, (_, row) => {
    let most = 0;
    for (let column = 0; column < width; column += 1) for (const part of parts) most = Math.max(most, Math.abs(value(row + 1, column, part) - value(row, column, part)));
    return most;
  });

describe("the numbers for the drawing", () => {
  it("are all real numbers", () => {
    for (const table of Object.values(surf)) expect(table.some((bits: number) => (bits & 0x7c00) === 0x7c00)).toBe(false);
  });

  it("survive being stored as 16-bit floats", () => {
    for (const value of [0, 1, -0.36, 0.0123, 47.5, -3.25]) expect(whole(half(value))).toBeCloseTo(value, 1.5);
    expect(whole(half(1e9))).toBe(65504);
  });

  it("never have less than no water", () => {
    let least = 1;
    for (let point = 0; point < surfColumns * surfRows; point += 1) least = Math.min(least, whole(surf.water[point * 4 + 2]));
    expect(least).toBeGreaterThanOrEqual(0);
  });

  it("lead from the last moment into the first no harder than between any other two", () => {
    for (const [table, parts] of [[surf.water, [1, 2, 3]], [surf.flow, [0, 2, 3]], [surf.carried, [1, 2]]] as const) {
      const all = steps(table, surfColumns, [...parts]);
      const seam = all.pop()!;
      expect(seam).toBeLessThanOrEqual(Math.max(...all));
    }
    const shift = steps(surf.carried, surfColumns, [0], (row, column) => read(surf.carried, surfColumns, row, column, 0) + read(surf.carried, surfColumns, row, column, 3));
    expect(shift.pop()!).toBeLessThanOrEqual(Math.max(...shift));
  });
});

describe("each wave's front", () => {
  const at = (wave: number, row: number) => read(surf.fronts, surfWaves, row, wave, 0) + read(surf.fronts, surfWaves, row, wave, 3);
  /** The first row in which the wave is on the sand. */
  const landing = (wave: number) => Array.from({ length: surfRows }, (_, row) => row).find((row) => read(surf.fronts, surfWaves, row, wave, 2) > 0 && read(surf.fronts, surfWaves, row - 1, wave, 2) === 0);

  it("is known for every wave of the loop, four to nine seconds apart", () => {
    const rows = Array.from({ length: surfWaves }, (_, wave) => landing(wave)!);
    const apart = rows.map((row, wave) => ((rows[(wave + 1) % surfWaves] - row + surfRows) % surfRows) * gap);
    expect(Math.min(...apart)).toBeGreaterThan(4);
    expect(Math.max(...apart)).toBeLessThan(9);
  });

  it("runs on up the sand without a stop or a second push", () => {
    const around = Math.round(1.5 / gap);
    for (let wave = 0; wave < surfWaves; wave += 1) {
      const path = Array.from({ length: around * 2 }, (_, i) => at(wave, landing(wave)! + i - around));
      const speed = path.slice(1).map((x, i) => (path[i] - x) / gap);
      expect(Math.min(...speed)).toBeGreaterThan(0.015);
      expect(Math.max(...speed.slice(around))).toBeLessThan(Math.max(...speed.slice(0, around)) * 1.2);
    }
  });
});

describe("a sea without swell", () => {
  it("stays still, but for the trickle that sinks into the sand", async () => {
    const calm = await solveSurf(undefined, () => 0);
    let quickest = 0;
    for (let point = 0; point < surfColumns * surfRows; point += 1) quickest = Math.max(quickest, Math.abs(whole(calm.flow[point * 4 + 2])));
    expect(quickest).toBeLessThan(0.05);
  }, 60_000);
});
