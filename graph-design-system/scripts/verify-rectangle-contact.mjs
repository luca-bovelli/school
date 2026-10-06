import assert from "node:assert/strict";
import { Geometry as G } from "../src/geometry/vector.js";
import { rectangleContact } from "../src/graph/runtime/rectangleContact.js";
let seed = 78439;
const random = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
for (let i = 0; i < 10000; i++) {
  const boxes = [0, 1].map(() => {
    const x = random() * 400 - 200,
      y = random() * 400 - 200;
    return { x, y, r: x + random() * 200 + 1, b: y + random() * 120 + 1 };
  });
  const polygons = boxes.map((b) => [
    [b.x, b.y],
    [b.r, b.y],
    [b.r, b.b],
    [b.x, b.b],
  ]);
  const reference = G.contact(...polygons),
    actual = rectangleContact(...boxes, () => reference);
  assert.ok(Math.abs(actual.gap - reference.gap) < 1e-7);
  assert.ok(
    Math.hypot(
      actual.normal[0] - reference.normal[0],
      actual.normal[1] - reference.normal[1],
    ) < 1e-7,
  );
}
console.log("PASS 10,000 analytic node contacts match the convex solver");
