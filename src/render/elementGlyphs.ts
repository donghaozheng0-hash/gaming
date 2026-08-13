import type { ElementId } from "../config/schema/common";
import { Scene, StandardMaterial, TransformNode, Vector3 } from "../app/babylon";
import { createBrushStroke } from "./inkGeometry";

export const ELEMENT_GLYPH_SHAPES = {
  metal: "blade",
  wood: "branch",
  water: "wave",
  fire: "flame",
  earth: "mountain-seal",
} as const satisfies Record<ElementId, string>;

export type ElementGlyphShape = (typeof ELEMENT_GLYPH_SHAPES)[ElementId];

interface ElementGlyphOptions {
  radius: number;
  strokeRadius: number;
  material: StandardMaterial;
  parent?: TransformNode;
}

export function elementGlyphShape(element: string): ElementGlyphShape {
  if (!isElementId(element)) throw new Error(`unknown element glyph "${element}"`);
  return ELEMENT_GLYPH_SHAPES[element];
}

export function createElementGlyph(
  scene: Scene,
  name: string,
  element: string,
  options: ElementGlyphOptions,
): TransformNode {
  if (!isElementId(element)) throw new Error(`unknown element glyph "${element}"`);
  const root = new TransformNode(name, scene);
  if (options.parent !== undefined) root.parent = options.parent;
  root.metadata = { element, elementGlyphShape: ELEMENT_GLYPH_SHAPES[element] };
  const paths = glyphPaths(element, options.radius);
  paths.forEach((path, index) => {
    createBrushStroke(
      scene,
      `${name}-stroke-${index}`,
      path,
      options.strokeRadius,
      options.material,
      root,
    );
  });
  return root;
}

function glyphPaths(element: ElementId, radius: number): Vector3[][] {
  const p = (x: number, z: number): Vector3 => new Vector3(x * radius, 0, z * radius);
  switch (element) {
    case "metal":
      return [[p(-0.7, 0.45), p(0.72, -0.45)], [p(0.18, 0.14), p(0.62, 0.52)]];
    case "wood":
      return [
        [p(0, -0.75), p(0, 0.72)],
        [p(0, 0.2), p(-0.58, 0.55)],
        [p(0, -0.05), p(0.58, 0.3)],
      ];
    case "water":
      return [
        [p(-0.76, 0.22), p(-0.38, -0.06), p(0, 0.22), p(0.38, -0.06), p(0.76, 0.22)],
        [p(-0.58, -0.38), p(-0.22, -0.58), p(0.16, -0.38), p(0.52, -0.58)],
      ];
    case "fire":
      return [
        [p(0, 0.78), p(-0.38, 0.08), p(-0.12, -0.62), p(0.42, -0.18), p(0, 0.78)],
        [p(0.02, 0.18), p(0.2, -0.28)],
      ];
    case "earth":
      return [
        [p(-0.76, -0.48), p(-0.28, 0.34), p(0, -0.04), p(0.34, 0.6), p(0.76, -0.48)],
        [p(-0.76, -0.48), p(0.76, -0.48)],
      ];
  }
}

function isElementId(value: string): value is ElementId {
  return value === "metal" || value === "wood" || value === "water" || value === "fire" || value === "earth";
}
