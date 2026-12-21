// The bundled Lucide data only uses these drawing primitives. Reject a new
// element, attribute or reference before it can become an SVG in the console.
// This is a check on the pinned catalog format, not an SVG upload sanitizer.
const geometry =
  /^(?:<\/g>|<(?:g|path|circle|rect|ellipse)(?: (?:fill|stroke|stroke-linecap|stroke-linejoin|stroke-width|[drxy]|cx|cy|width|height|rx|ry|clip-rule|fill-rule)="[ A-Za-z0-9.,+-]+")*\/?>)+$/;

export function isLucideGeometry(value: unknown) {
  return typeof value === 'string' && geometry.test(value);
}
