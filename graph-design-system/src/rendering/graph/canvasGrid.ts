import type { Camera } from "../../graph/types";
export const GRID = Object.freeze({
  spacing: 24,
  radius: 0.7,
  colour: "#29292c",
});
export function gridMetrics(camera: Camera) {
  const spacing =
    GRID.spacing *
    camera.z *
    Math.pow(2, Math.max(0, Math.ceil(Math.log2(0.5 / camera.z))));
  return {
    spacing,
    x: ((camera.x % spacing) + spacing) % spacing,
    y: ((camera.y % spacing) + spacing) % spacing,
  };
}
export function paintCanvasGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: Camera,
) {
  const grid = gridMetrics(camera);
  ctx.fillStyle = GRID.colour;
  for (let x = grid.x + GRID.radius; x < width; x += grid.spacing)
    for (let y = grid.y + GRID.radius; y < height; y += grid.spacing) {
      ctx.beginPath();
      ctx.arc(x, y, GRID.radius, 0, Math.PI * 2);
      ctx.fill();
    }
}
