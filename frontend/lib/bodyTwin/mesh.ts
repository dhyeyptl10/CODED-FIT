/**
 * 3D body twin, the meshes: turns the specs from spec.ts into three.js objects.
 * Only `import type` from spec.ts (Node's test runner loads both files directly).
 */
import * as THREE from 'three';
import type { BodySpec, GarmentSpec, Limb, LimbPoint, Section, ShellLimb, Verdict } from './spec';

export type GarmentLook = { mode: 'product'; color: string; texture?: THREE.Texture } | { mode: 'fit' };

/** Indices of a grid of `rows` rings with `cols + 1` vertices each (the seam is duplicated for uvs). */
function gridIndex(rows: number, cols: number): number[] {
  const index: number[] = [];
  const at = (i: number, j: number) => i * (cols + 1) + j;
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols; j++) {
      const [a, b, c, d] = [at(i, j), at(i, j + 1), at(i + 1, j), at(i + 1, j + 1)];
      index.push(a, c, b, b, c, d); // outward-facing for rings going up with θ from +x towards +z
    }
  }
  return index;
}

/** Averages the normals of the duplicated seam vertices so the seam does not show. */
function weldSeamNormals(geometry: THREE.BufferGeometry, rows: number, cols: number) {
  const n = geometry.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < rows; i++) {
    const [a, b] = [i * (cols + 1), i * (cols + 1) + cols];
    const x = (n.getX(a) + n.getX(b)) / 2, y = (n.getY(a) + n.getY(b)) / 2, z = (n.getZ(a) + n.getZ(b)) / 2;
    const len = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / len, y / len, z / len);
    n.setXYZ(b, x / len, y / len, z / len);
  }
}

function addCap(positions: number[], uvs: number[], index: number[], ring: number, cols: number, centre: [number, number, number], up: boolean) {
  const c = positions.length / 3;
  positions.push(...centre);
  uvs.push(0.5, up ? 1 : 0);
  for (let j = 0; j < cols; j++) {
    const [a, b] = [ring * (cols + 1) + j, ring * (cols + 1) + j + 1];
    if (up) index.push(a, b, c);
    else index.push(a, c, b);
  }
}

/** A smooth surface through horizontal elliptical sections (ordered by y). */
export function loftGeometry(sections: Section[], segments = 48, caps: { bottom?: boolean; top?: boolean } = {}): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  sections.forEach((s, i) => {
    for (let j = 0; j <= segments; j++) {
      const t = (j / segments) * Math.PI * 2;
      positions.push(s.cx + s.rx * Math.cos(t), s.y, s.cz + s.rz * Math.sin(t));
      uvs.push(j / segments, i / Math.max(1, sections.length - 1));
    }
  });
  const index = gridIndex(sections.length, segments);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  weldSeamNormals(geometry, sections.length, segments);
  if (caps.bottom || caps.top) {
    const first = sections[0], last = sections[sections.length - 1];
    if (caps.bottom) addCap(positions, uvs, index, 0, segments, [first.cx, first.y, first.cz], false);
    if (caps.top) addCap(positions, uvs, index, sections.length - 1, segments, [last.cx, last.y, last.cz], true);
    const normals = Array.from(geometry.attributes.normal.array as Float32Array);
    if (caps.bottom) normals.push(0, -1, 0);
    if (caps.top) normals.push(0, 1, 0);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setIndex(index);
  }
  return geometry;
}

/** Rings around a limb's centre line; rounded ends unless `open` (a sleeve or trouser leg). */
export function limbGeometry(limb: Limb, segments = 24, open = false): THREE.BufferGeometry {
  const rings: { c: THREE.Vector3; r: number; n: THREE.Vector3; b: THREE.Vector3 }[] = [];
  const dirAt = (i: number) => {
    const a = limb[Math.max(0, i - 1)], b = limb[Math.min(limb.length - 1, i + 1)];
    return new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
  };
  const frame = (t: THREE.Vector3) => {
    const ref = Math.abs(t.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const n = new THREE.Vector3().crossVectors(ref, t).normalize();
    return { n, b: new THREE.Vector3().crossVectors(t, n).normalize() };
  };
  const ring = (p: LimbPoint, t: THREE.Vector3, offset: number, scale: number) => {
    const { n, b } = frame(t);
    rings.push({ c: new THREE.Vector3(p.x, p.y, p.z).addScaledVector(t, offset), r: Math.max(1e-4, p.r * scale), n, b });
  };
  const caps = open ? [] : [0.98, 0.87, 0.64, 0.3];
  const start = dirAt(0), end = dirAt(limb.length - 1);
  // Root cap (going backwards), the limb itself, then the end cap.
  for (const k of [...caps].reverse()) ring(limb[0], start, -limb[0].r * Math.sqrt(1 - k * k), k);
  limb.forEach((p, i) => ring(p, dirAt(i), 0, 1));
  for (const k of caps) ring(limb[limb.length - 1], end, limb[limb.length - 1].r * Math.sqrt(1 - k * k), k);

  const positions: number[] = [];
  const uvs: number[] = [];
  rings.forEach((rg, i) => {
    for (let j = 0; j <= segments; j++) {
      const a = (j / segments) * Math.PI * 2;
      const v = rg.c.clone().addScaledVector(rg.n, Math.cos(a) * rg.r).addScaledVector(rg.b, Math.sin(a) * rg.r);
      positions.push(v.x, v.y, v.z);
      uvs.push(j / segments, i / Math.max(1, rings.length - 1));
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  // Limbs run root → tip (usually downwards), so the triangle order is the loft's, flipped.
  const index = gridIndex(rings.length, segments);
  for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  weldSeamNormals(geometry, rings.length, segments);
  return geometry;
}

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], name: string): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** The mannequin: torso, neck, head, arms, hands, legs, feet, in one matte skin material. */
export function buildBody(spec: BodySpec, skin: string): THREE.Group {
  const group = new THREE.Group();
  group.name = 'body';
  const material = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.8, metalness: 0 });
  group.add(mesh(loftGeometry(spec.torso, 48, { bottom: true }), material, 'torso'));
  group.add(mesh(loftGeometry(spec.neck, 32), material, 'neck'));

  const head = mesh(new THREE.SphereGeometry(1, 40, 28), material, 'head');
  head.scale.set(spec.head.rx, spec.head.ry, spec.head.rz);
  head.position.set(0, spec.head.cy, 0.006 * spec.stature);
  group.add(head);

  spec.arms.forEach((arm, i) => {
    group.add(mesh(limbGeometry(arm), material, `arm-${i}`));
    const [a, b] = [arm[arm.length - 2], arm[arm.length - 1]];
    const dir = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
    const length = 0.1 * spec.stature;
    const hand = mesh(new THREE.SphereGeometry(1, 24, 16), material, `hand-${i}`);
    hand.scale.set(b.r * 1.25, length / 2, b.r * 0.75);
    hand.position.set(b.x + dir.x * length * 0.45, b.y + dir.y * length * 0.45, b.z);
    hand.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    group.add(hand);
  });

  spec.legs.forEach((leg, i) => {
    group.add(mesh(limbGeometry(leg), material, `leg-${i}`));
    const ankle = leg[leg.length - 1];
    const footLength = 0.145 * spec.stature;
    const footHeight = Math.max(0.03, ankle.y * 0.55);
    const foot = mesh(new THREE.SphereGeometry(1, 24, 16), material, `foot-${i}`);
    foot.scale.set(ankle.r * 1.25, footHeight, footLength / 2);
    foot.position.set(ankle.x, footHeight, ankle.z + footLength * 0.28);
    group.add(foot);
  });
  return group;
}

/** Colours per ring from each ring's verdict (or `unrated` where it is clamped), softened over neighbours. */
function ringColors(tags: { verdict: Verdict; area: string; clamped?: boolean }[], colors: Record<Verdict, string>, unrated?: string): THREE.Color[] {
  const raw = tags.map(t => new THREE.Color(t.clamped && unrated ? unrated : colors[t.verdict]));
  return raw.map((c, i) => {
    const a = raw[Math.max(0, i - 1)], b = raw[Math.min(raw.length - 1, i + 1)];
    // Keep a ring's own colour where its neighbours agree; blend only across area changes.
    return c.clone().multiplyScalar(0.5).add(a.clone().multiplyScalar(0.25)).add(b.clone().multiplyScalar(0.25));
  });
}

function paint(geometry: THREE.BufferGeometry, perRing: THREE.Color[], segments: number) {
  const count = geometry.attributes.position.count;
  const data = new Float32Array(count * 3);
  for (let v = 0; v < count; v++) {
    const ring = Math.min(perRing.length - 1, Math.floor(v / (segments + 1)));
    const c = perRing[ring];
    data.set([c.r, c.g, c.b], v * 3);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(data, 3));
}

/** Splits an indexed geometry into two groups: faces facing the viewer (+z) first, then the rest. */
function frontBackGroups(geometry: THREE.BufferGeometry) {
  const index = geometry.index!.array;
  const pos = geometry.attributes.position;
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const front: number[] = [], back: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    a.fromBufferAttribute(pos, index[i]);
    b.fromBufferAttribute(pos, index[i + 1]);
    c.fromBufferAttribute(pos, index[i + 2]);
    const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
    (n.z >= 0 ? front : back).push(index[i], index[i + 1], index[i + 2]);
  }
  geometry.setIndex([...front, ...back]);
  geometry.clearGroups();
  geometry.addGroup(0, front.length, 0);
  geometry.addGroup(front.length, back.length, 1);
}

/** Planar uvs over the given box, as seen from the front. */
function planarUvs(geometry: THREE.BufferGeometry, box: { x0: number; x1: number; y0: number; y1: number }, u: [number, number], v: [number, number]) {
  const pos = geometry.attributes.position;
  const data = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const tx = (pos.getX(i) - box.x0) / (box.x1 - box.x0 || 1);
    const ty = (pos.getY(i) - box.y0) / (box.y1 - box.y0 || 1);
    data[i * 2] = u[0] + (u[1] - u[0]) * tx;
    data[i * 2 + 1] = v[0] + (v[1] - v[0]) * ty;
  }
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(data, 2));
}

/**
 * The garment shell. Fit mode: coloured by verdict. Product mode: the product's colour, and its
 * photo (if any) on the front of the body of the garment. Sleeves and legs stay plain colour:
 * a flat-lay's sleeves lie sideways, so they cannot be mapped onto hanging arms.
 */
export function buildGarment(g: GarmentSpec, look: GarmentLook, colors: Record<Verdict, string>, unrated?: string): THREE.Group {
  const group = new THREE.Group();
  group.name = 'garment';
  const segments = 56;
  const torsoGeometry = loftGeometry(g.torso, segments);
  const limbs: ShellLimb[] = [...(g.sleeves ?? []), ...(g.legs ?? [])];
  const limbGeometries = limbs.map(l => limbGeometry(l, 28, true));

  if (look.mode === 'fit') {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
    paint(torsoGeometry, ringColors(g.torso, colors, unrated), segments);
    group.add(mesh(torsoGeometry, material, 'garment-torso'));
    limbGeometries.forEach((geometry, i) => {
      paint(geometry, ringColors(limbs[i], colors), 28);
      group.add(mesh(geometry, material, `garment-limb-${i}`));
    });
    return group;
  }

  const plain = new THREE.MeshStandardMaterial({ color: look.color, roughness: 0.92, side: THREE.DoubleSide });
  if (look.texture) {
    torsoGeometry.computeBoundingBox();
    const box = torsoGeometry.boundingBox!;
    const frame = { x0: box.min.x, x1: box.max.x, y0: box.min.y, y1: box.max.y };
    // A top's photo includes its sleeves at the sides: the body of the garment is the middle.
    planarUvs(torsoGeometry, frame, g.kind === 'top' ? [0.2, 0.8] : [0.05, 0.95], g.kind === 'top' ? [0, 0.9] : [0.55, 1]);
    frontBackGroups(torsoGeometry);
    const printed = new THREE.MeshStandardMaterial({ map: look.texture, roughness: 0.92, side: THREE.DoubleSide });
    group.add(mesh(torsoGeometry, [printed, plain], 'garment-torso'));
  } else {
    group.add(mesh(torsoGeometry, plain, 'garment-torso'));
  }
  limbGeometries.forEach((geometry, i) => group.add(mesh(geometry, plain, `garment-limb-${i}`)));
  return group;
}

/**
 * Frees the GPU memory of everything under root: geometries, materials and their textures.
 * keepTextures: leave textures alone (one product photo shared by figures that are rebuilt).
 */
export function disposeTree(root: THREE.Object3D, options: { keepTextures?: boolean } = {}): void {
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!options.keepTextures) for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
      material.dispose();
    }
  });
}

