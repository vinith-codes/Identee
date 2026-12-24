// studio/decalNear.js — a print or the neck label pressed onto the tee, the same shape as three's DecalGeometry makes,
// but quicker (14 Dec 2026, phone smoothness).
// DecalGeometry looks at every one of the tee's ~60,000 triangles and cuts each one against the print's box: about
// 70–110 ms on a laptop for one print (several times that on a phone), and it is done again for the label and every
// print on each size tap. Only the triangles near the print's box can end up in it, so they are picked out first
// (a quick look at each triangle's corners) and only they are handed to DecalGeometry. A triangle left out lies wholly
// outside the box and would have been cut away to nothing, so the shape that comes out is the same, triangle for
// triangle, in the same order (tests/decalNear.test.mjs checks this on the real tee models).
import * as THREE from "three";
import { DecalGeometry } from "three/examples/jsm/geometries/DecalGeometry.js";

const IDENTITY = new THREE.Matrix4();
const MARGIN = 0.01; // metres around the box, so a triangle that only touches its edge is still handed over

// The print's box (its middle, turn and size, as DecalGeometry takes them), in the mesh's own space, as an
// axis-aligned box a little bigger all round.
function boxAround(mesh, position, orientation, size) {
  const toMesh = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
  const projector = new THREE.Matrix4().makeRotationFromEuler(orientation).setPosition(position);
  const box = new THREE.Box3();
  const corner = new THREE.Vector3();
  for (const sx of [-0.5, 0.5])
    for (const sy of [-0.5, 0.5])
      for (const sz of [-0.5, 0.5]) box.expandByPoint(corner.set(sx * size.x, sy * size.y, sz * size.z).applyMatrix4(projector).applyMatrix4(toMesh));
  return box.expandByScalar(MARGIN);
}

// The triangles whose corners' box meets `box`, sharing the mesh's own lists — positions, normals, uvs — (nothing
// copied but the list of corners). null when the mesh is not the plain kind this works on (the caller then uses the
// whole mesh).
export function trianglesNear(geometry, box) {
  const pos = geometry.getAttribute("position");
  const index = geometry.index;
  if (!pos || !index || pos.isInterleavedBufferAttribute || pos.itemSize !== 3 || pos.normalized) return null;
  const P = pos.array;
  const I = index.array;
  const { min, max } = box;
  const keep = [];
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t] * 3;
    const b = I[t + 1] * 3;
    const c = I[t + 2] * 3;
    if (Math.max(P[a], P[b], P[c]) < min.x || Math.min(P[a], P[b], P[c]) > max.x) continue;
    if (Math.max(P[a + 1], P[b + 1], P[c + 1]) < min.y || Math.min(P[a + 1], P[b + 1], P[c + 1]) > max.y) continue;
    if (Math.max(P[a + 2], P[b + 2], P[c + 2]) < min.z || Math.min(P[a + 2], P[b + 2], P[c + 2]) > max.z) continue;
    keep.push(I[t], I[t + 1], I[t + 2]);
  }
  const part = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) part.setAttribute(name, attribute);
  part.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1));
  return part;
}

// For rays along one axis: the mesh's triangles sorted once into a grid of cells across the other two axes (each
// triangle in every cell its corners' box touches, a hair bigger), so a ray only has to test the few in its own cell.
// Made once per mesh shape and axis (a few ms) and kept with the shape.
const CELLS = 64;
const EDGE = 1e-5; // metres: a triangle whose box just touches a cell's edge goes in both cells
const grids = new WeakMap(); // geometry → { x | y | z: grid }
function lineGrid(geometry, along) {
  let byAxis = grids.get(geometry);
  if (!byAxis) grids.set(geometry, (byAxis = {}));
  if (byAxis[along]) return byAxis[along];
  const pos = geometry.getAttribute("position");
  const index = geometry.index;
  if (!pos || !index || pos.isInterleavedBufferAttribute || pos.itemSize !== 3 || pos.normalized) return (byAxis[along] = null);
  const [u, v] = along === "x" ? [1, 2] : along === "y" ? [0, 2] : [0, 1];
  const P = pos.array;
  const I = index.array;
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (let i = 0; i < P.length; i += 3) {
    if (P[i + u] < u0) u0 = P[i + u];
    if (P[i + u] > u1) u1 = P[i + u];
    if (P[i + v] < v0) v0 = P[i + v];
    if (P[i + v] > v1) v1 = P[i + v];
  }
  const su = (u1 - u0) / CELLS || 1;
  const sv = (v1 - v0) / CELLS || 1;
  const cellOf = (val, lo, step) => Math.min(CELLS - 1, Math.max(0, Math.floor((val - lo) / step)));
  const cells = Array.from({ length: CELLS * CELLS }, () => []);
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t] * 3;
    const b = I[t + 1] * 3;
    const c = I[t + 2] * 3;
    const ua = cellOf(Math.min(P[a + u], P[b + u], P[c + u]) - EDGE, u0, su);
    const ub = cellOf(Math.max(P[a + u], P[b + u], P[c + u]) + EDGE, u0, su);
    const va = cellOf(Math.min(P[a + v], P[b + v], P[c + v]) - EDGE, v0, sv);
    const vb = cellOf(Math.max(P[a + v], P[b + v], P[c + v]) + EDGE, v0, sv);
    for (let i = ua; i <= ub; i++) for (let j = va; j <= vb; j++) cells[i * CELLS + j].push(t);
  }
  return (byAxis[along] = { u, v, u0, u1, v0, v1, su, sv, cellOf, cells });
}

// The first place a ray along one of the axes (dir: one of ±x, ±y, ±z) meets the mesh, as mesh.raycast finds it from
// the whole mesh — only the triangles across the ray's line are tested (the others can't be hit), in their own order.
// The mesh is at its own place (an identity transform), as the room's tee probe is; anything else is tested whole.
export function hitAlong(mesh, origin, dir) {
  const along = ["x", "y", "z"].filter((ax) => dir[ax] !== 0);
  const geometry = mesh.geometry;
  const grid = along.length === 1 && mesh.matrixWorld.equals(IDENTITY) ? lineGrid(geometry, along[0]) : null;
  if (!grid) return new THREE.Raycaster(origin, dir).intersectObject(mesh, false)[0];
  const o = origin.toArray();
  // past the tee's edge (a hair kept): no triangle lies across this line
  if (o[grid.u] < grid.u0 - EDGE || o[grid.u] > grid.u1 + EDGE || o[grid.v] < grid.v0 - EDGE || o[grid.v] > grid.v1 + EDGE) return undefined;
  const list = grid.cells[grid.cellOf(o[grid.u], grid.u0, grid.su) * CELLS + grid.cellOf(o[grid.v], grid.v0, grid.sv)];
  const I = geometry.index.array;
  const keep = new Uint32Array(list.length * 3);
  list.forEach((t, k) => keep.set([I[t], I[t + 1], I[t + 2]], k * 3));
  const part = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) part.setAttribute(name, attribute);
  part.setIndex(new THREE.BufferAttribute(keep, 1));
  // the whole mesh's bounds (bigger than the part's, so no ray is turned away that wasn't before), worked out once
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  part.boundingSphere = geometry.boundingSphere;
  part.boundingBox = geometry.boundingBox;
  return new THREE.Raycaster(origin, dir).intersectObject(new THREE.Mesh(part, mesh.material), false)[0];
}

// new DecalGeometry(mesh, position, orientation, size), the same result, only the triangles near the box looked at.
export function decalNear(mesh, position, orientation, size) {
  const part = trianglesNear(mesh.geometry, boxAround(mesh, position, orientation, size));
  if (!part) return new DecalGeometry(mesh, position, orientation, size);
  const near = new THREE.Mesh(part);
  near.matrixWorld.copy(mesh.matrixWorld); // DecalGeometry reads the mesh's place in the scene from here
  return new DecalGeometry(near, position, orientation, size);
}
