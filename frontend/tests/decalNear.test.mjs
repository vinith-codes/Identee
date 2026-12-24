// decalNear (14 Dec 2026, phone smoothness): a print / the neck label pressed onto the tee looking only at the
// triangles near it must give exactly the shape three's DecalGeometry gives from the whole tee — on the real models.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { DecalGeometry } from "three/examples/jsm/geometries/DecalGeometry.js";
import { decalNear, hitAlong, trianglesNear } from "../src/studio/decalNear.js";
import { dipFrontNeck } from "../src/studio/neckDip.js";
import { TEE_MODELS } from "../src/studio/teeModel.js";
import { labelSpot, pressLabel } from "../src/studio/neckLabel.js";

// The first mesh of a .glb (positions, normals, corners), the way the room has it (Room3D useTeeGeometry): floats,
// indexed, placed as in the file, the collar dip, centred; toModel = raw z-up → tee space.
function loadMesh(file, model = {}) {
  const b = readFileSync(new URL(`../public/models/${file}`, import.meta.url));
  const jsonLen = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + jsonLen).toString("utf8"));
  const bin = 20 + jsonLen + 8;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const read = (accIndex) => {
    const a = j.accessors[accIndex];
    const bv = j.bufferViews[a.bufferView];
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const [size, get, max] = {
      5120: [1, "getInt8", 127], 5121: [1, "getUint8", 255], 5122: [2, "getInt16", 32767],
      5123: [2, "getUint16", 65535], 5125: [4, "getUint32", 1], 5126: [4, "getFloat32", 1],
    }[a.componentType];
    const stride = bv.byteStride || size * n;
    const start = bin + (bv.byteOffset || 0) + (a.byteOffset || 0);
    const out = new Float64Array(a.count * n);
    for (let i = 0; i < a.count; i++) {
      for (let k = 0; k < n; k++) {
        const v = view[get](start + i * stride + k * size, true);
        out[i * n + k] = a.normalized ? Math.max(v / max, -1) : v;
      }
    }
    return out;
  };
  const scene = j.scenes[j.scene || 0];
  let node = null;
  const parents = [];
  const find = (ids, chain) => ids.some((id) => {
    const nd = j.nodes[id];
    if (nd.mesh != null) return (node = nd), parents.push(...chain), true;
    return find(nd.children || [], [...chain, nd]);
  });
  find(scene.nodes, []);
  const matrixOf = (nd) => nd.matrix
    ? new THREE.Matrix4().fromArray(nd.matrix)
    : new THREE.Matrix4().compose(new THREE.Vector3(...(nd.translation || [0, 0, 0])), new THREE.Quaternion(...(nd.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(nd.scale || [1, 1, 1])));
  const world = [...parents, node].reduce((m, nd) => m.multiply(matrixOf(nd)), new THREE.Matrix4());
  const prim = j.meshes[node.mesh].primitives[0];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(read(prim.attributes.POSITION)), 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(Float32Array.from(read(prim.attributes.NORMAL)), 3));
  geo.setIndex(Array.from(read(prim.indices)));
  geo.applyMatrix4(world);
  if (model.neckDip) dipFrontNeck(geo, model.neckDip);
  geo.computeBoundingBox();
  const c = new THREE.Vector3();
  geo.boundingBox.getCenter(c);
  if (model.hangHalfHeight) c.y = geo.boundingBox.max.y - model.hangHalfHeight;
  const offset = new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z);
  geo.applyMatrix4(offset);
  const mesh = new THREE.Mesh(geo);
  mesh.userData.toModel = offset.clone().multiply(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0)));
  return mesh;
}

// a small repeatable random series
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const same = (a, b, what) => {
  const A = a.getAttribute(what).array;
  const B = b.getAttribute(what).array;
  assert.equal(A.length, B.length, `${what}: ${A.length / 3} vs ${B.length / 3} corners`);
  for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) assert.fail(`${what}[${i}] ${A[i]} vs ${B[i]}`);
};

for (const file of ["oversized-tee.glb", "regular-tee.glb", "collar-crop-top.glb"]) {
  test(`${file}: prints and labels pressed on with decalNear are exactly DecalGeometry's shape`, (t) => {
    const mesh = loadMesh(file);
    const pos = mesh.geometry.getAttribute("position");
    const idx = mesh.geometry.index.array;
    const rand = rng(file.length * 7919);
    let full = 0;
    let near = 0;
    let pieces = 0;
    for (let n = 0; n < 40; n++) {
      // a point on the tee (a random triangle's middle), a random turn, a print 1–35 cm across, 1–18 cm deep
      const tri = Math.floor(rand() * (idx.length / 3)) * 3;
      const p = new THREE.Vector3();
      for (let k = 0; k < 3; k++) p.add(new THREE.Vector3().fromBufferAttribute(pos, idx[tri + k]));
      p.divideScalar(3);
      const turn = new THREE.Euler(rand() * Math.PI * 2, rand() * Math.PI * 2, rand() * Math.PI * 2);
      const size = new THREE.Vector3(0.01 + rand() * 0.34, 0.01 + rand() * 0.34, 0.01 + rand() * 0.17);
      let t0 = performance.now();
      const a = new DecalGeometry(mesh, p, turn, size);
      full += performance.now() - t0;
      t0 = performance.now();
      const b = decalNear(mesh, p, turn, size);
      near += performance.now() - t0;
      same(a, b, "position");
      same(a, b, "normal");
      same(a, b, "uv");
      pieces += a.getAttribute("position").count / 3;
    }
    assert.ok(pieces > 0);
    t.diagnostic(`${file}: 40 prints, ${pieces} pieces in all, identical; DecalGeometry ${full.toFixed(0)} ms, decalNear ${near.toFixed(0)} ms`);
  });
}

test("the neck label lands on exactly the point the full-tee rays find (the rays now only test the triangles in line)", () => {
  for (const [name, file] of [["oversized", "oversized-tee.glb"], ["regular", "regular-tee.glb"], ["collarCrop", "collar-crop-top.glb"]]) {
    const model = TEE_MODELS[name];
    const probe = loadMesh(file, model);
    for (const len of [model.lengthCm * 0.9, model.lengthCm, model.lengthCm * 1.15]) {
      const spot = labelSpot(model, len);
      const built = pressLabel(probe, spot);
      assert.ok(built, `${name}: the label lands`);
      // the original way: both rays against every triangle of the tee
      const p = new THREE.Vector3(0, 0, spot.mid).applyMatrix4(probe.userData.toModel);
      const both = new THREE.Mesh(probe.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      const ray = new THREE.Raycaster(new THREE.Vector3(p.x, p.y, 5), new THREE.Vector3(0, 0, -1));
      const through = ray.intersectObject(both, false);
      ray.set(new THREE.Vector3(p.x, p.y, through[through.length - 1].point.z + 0.02), new THREE.Vector3(0, 0, -1));
      const inside = ray.intersectObject(both, false)[0];
      assert.deepEqual(built.point.toArray(), inside.point.toArray(), `${name} ${len.toFixed(1)} cm`);
    }
  }
});

test("rays along the axes (print areas, sleeve directions): the same first hit as testing the whole tee", (t) => {
  const DIRS = [[0, 0, -1, (p) => [p.x, p.y, 2]], [0, 0, 1, (p) => [p.x, p.y, -2]], [-1, 0, 0, (p) => [2, p.y, p.z]], [1, 0, 0, (p) => [-2, p.y, p.z]]];
  for (const file of ["oversized-tee.glb", "regular-tee.glb", "coord-shorts.glb"]) {
    const mesh = loadMesh(file);
    const box = new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute("position"));
    const rand = rng(file.length * 31);
    let hits = 0;
    let full = 0;
    let near = 0;
    for (let n = 0; n < 400; n++) {
      const [dx, dy, dz, from] = DIRS[n % 4];
      const p = new THREE.Vector3(box.min.x + rand() * (box.max.x - box.min.x), box.min.y + rand() * (box.max.y - box.min.y), box.min.z + rand() * (box.max.z - box.min.z));
      const origin = new THREE.Vector3(...from(p));
      const dir = new THREE.Vector3(dx, dy, dz);
      let t0 = performance.now();
      const a = new THREE.Raycaster(origin, dir).intersectObject(mesh, false)[0];
      full += performance.now() - t0;
      t0 = performance.now();
      const b = hitAlong(mesh, origin, dir);
      near += performance.now() - t0;
      assert.equal(!!b, !!a, `ray ${n}: hit or miss`);
      if (!a) continue;
      hits++;
      assert.deepEqual(b.point.toArray(), a.point.toArray());
      assert.equal(b.distance, a.distance);
      assert.deepEqual([b.face.a, b.face.b, b.face.c], [a.face.a, a.face.b, a.face.c]);
      assert.deepEqual(b.face.normal.toArray(), a.face.normal.toArray());
    }
    assert.ok(hits > 100, `${file}: ${hits} hits`);
    t.diagnostic(`${file}: 400 rays, ${hits} hits, the same; whole tee ${full.toFixed(0)} ms, in line only ${near.toFixed(0)} ms`);
  }
});

test("a mesh moved in the scene: the box is worked out in the mesh's own space", () => {
  const mesh = loadMesh("oversized-tee.glb");
  mesh.position.set(0.3, -0.2, 0.1);
  mesh.rotation.set(0.2, 0.9, -0.1);
  mesh.scale.setScalar(2.2);
  mesh.updateMatrixWorld(true);
  const p = new THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute("position"), mesh.geometry.index.array[300]).applyMatrix4(mesh.matrixWorld);
  const turn = new THREE.Euler(0.1, 0.4, 0);
  const size = new THREE.Vector3(0.3, 0.4, 0.3);
  const a = new DecalGeometry(mesh, p, turn, size);
  const b = decalNear(mesh, p, turn, size);
  assert.ok(a.getAttribute("position").count > 0);
  same(a, b, "position");
  same(a, b, "uv");
});

test("a mesh it can't pick from (no corner list) is left to DecalGeometry as it is", () => {
  const geo = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  assert.equal(trianglesNear(geo, new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(1, 1, 1))), null);
  const mesh = new THREE.Mesh(geo);
  const a = new DecalGeometry(mesh, new THREE.Vector3(0, 0, 0.5), new THREE.Euler(), new THREE.Vector3(0.4, 0.4, 0.2));
  const b = decalNear(mesh, new THREE.Vector3(0, 0, 0.5), new THREE.Euler(), new THREE.Vector3(0.4, 0.4, 0.2));
  same(a, b, "position");
});

// The neck label's woven look (neckLabelArt.js weave), made quicker the same day: every pixel must come out the same as
// the old way. (neckLabelArt.js loads font files Node can't, so its weave is read from the file.)
test("the label's weave: the quicker way gives exactly the old picture", (t) => {
  const text = readFileSync(new URL("../src/studio/neckLabelArt.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const PX = Number(/const PX = (\d+)/.exec(text)[1]);
  const start = text.indexOf("export function weave(");
  const body = text.slice(start, text.indexOf("\n}\n", start) + 2).replace("export ", "");
  const weave = new Function("PX", `${body}; return weave;`)(PX);
  const before = (img, W, H, rnd) => {
    const d = img.data;
    const WEFT = 0.22 * PX;
    const WARP = 0.16 * PX;
    for (let y = 0; y < H; y++) {
      const weft = 0.5 + 0.5 * Math.cos(2 * Math.PI * ((y / WEFT) % 1));
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        if (d[i + 3] === 0) continue;
        const warp = 0.5 + 0.5 * Math.cos(2 * Math.PI * ((x / WARP) % 1));
        const k = 0.92 + 0.06 * weft + 0.02 * warp + (rnd() - 0.5) * 0.05;
        const add = (weft - 0.5) * 9 + (warp - 0.5) * 3 + (rnd() - 0.5) * 8;
        for (let ch = 0; ch < 3; ch++) d[i + ch] = Math.max(0, Math.min(255, d[i + ch] * k + add));
      }
    }
  };
  const randoms = (seed) => () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  // the label's own size; black cloth, cream and white words, pure black and white, see-through gaps
  const W = 60 * PX;
  const H = Math.round(27.5 * PX);
  const make = () => {
    const r = randoms(5);
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < data.length; i += 4) {
      const v = r();
      const c = v < 0.2 ? [0, 0, 0] : v < 0.4 ? [255, 255, 255] : v < 0.7 ? [17, 17, 17] : [Math.floor(r() * 256), Math.floor(r() * 256), Math.floor(r() * 256)];
      data.set([...c, v < 0.1 ? 0 : 255], i);
    }
    return { data };
  };
  const a = make();
  const b = make();
  let t0 = performance.now();
  before(a, W, H, randoms(11));
  const old = performance.now() - t0;
  t0 = performance.now();
  weave(b, W, H, randoms(11));
  const now = performance.now() - t0;
  assert.ok(a.data.some((v, i) => v !== make().data[i]), "the weave changed the picture");
  for (let i = 0; i < a.data.length; i++) if (a.data[i] !== b.data[i]) assert.fail(`pixel byte ${i}: ${a.data[i]} vs ${b.data[i]}`);
  t.diagnostic(`weave ${W}×${H}: before ${old.toFixed(0)} ms, now ${now.toFixed(0)} ms, identical`);
});
