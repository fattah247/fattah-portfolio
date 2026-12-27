import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GateObject, gateMaps, GateSprite, type GateObjectName } from "./gate-sprites";
import { pixelPalette } from "./pixel-objects";

describe("club door sprites", () => {
  it.each(Object.keys(gateMaps) as GateObjectName[])("draws %s on its own grid in the family's colours, outlined in ink", (name) => {
    const rows = gateMaps[name];
    const width = rows[0].length;
    expect(width % 8).toBe(0);
    expect(rows.length % 8).toBe(0);
    for (const row of rows) {
      expect(row).toHaveLength(width);
      for (const colour of row) if (colour !== ".") expect(pixelPalette).toHaveProperty(colour);
    }
    expect(rows.join("")).toContain("k");
  });

  it("draws decoratively, from its own set", () => {
    const { container } = render(<><GateObject name="phone" size={32} /><GateSprite name="bouncer" /></>);
    const [object, sprite] = Array.from(container.querySelectorAll("svg"));
    expect(object.getAttribute("aria-hidden")).toBe("true");
    expect(object.getAttribute("data-object")).toBe("phone");
    expect(sprite.getAttribute("viewBox")).toBe("0 0 16 24");
  });
});
