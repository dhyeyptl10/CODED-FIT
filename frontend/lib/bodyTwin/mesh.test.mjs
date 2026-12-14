import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { VERDICT_COLOR, bodySpec, garmentSpec } from './spec.ts';
import { buildBody, buildGarment, disposeTree } from './mesh.ts';

const tee = (chest, verdict = 'regular', ease = chest - 40) => ({
  family: 'tee', size: 'M', length: 28, sleeve: 8, chest, waist: chest - 2,
  areas: [
    { area: 'Chest', garment: chest, ease, verdict },
    { area: 'Waist', garment: chest - 2, ease: chest - 2 - 32, verdict: 'regular' },
    { area: 'Shoulders', garment: 18.5, ease: 0.5, verdict: 'regular' }
  ]
});

const meshes = root => {
  const out = [];
  root.traverse(o => { if (o.isMesh) out.push(o); });
  return out;
};

/** Half-width (x) of the mesh's vertices within 1 cm of height y. */
function halfWidthAt(root, y) {
  let w = 0;
  root.updateMatrixWorld(true);
  for (const mesh of meshes(root)) {
    const pos = mesh.geometry.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (Math.abs(v.y - y) < 0.01) w = Math.max(w, Math.abs(v.x));
    }
  }
  return w;
}

test('body stands at its height', () => {
  const box = new THREE.Box3().setFromObject(buildBody(bodySpec({ heightCm: 178 }), '#b97c59'));
  assert.ok(Math.abs(box.min.y) <= 0.02, `feet at ${box.min.y}`);
  assert.ok(Math.abs(box.max.y - 1.78) <= 0.02, `crown at ${box.max.y}`);
});

test('no NaN anywhere', () => {
  const spec = bodySpec({ heightCm: 150, chestIn: 52, waistIn: 46, hipIn: 50, sleeveIn: 0, inseamIn: -3 });
  const groups = [buildBody(spec, '#b97c59'), buildGarment(garmentSpec(tee(54), spec), { mode: 'fit' }, VERDICT_COLOR)];
  for (const group of groups) {
    for (const mesh of meshes(group)) {
      for (const value of mesh.geometry.attributes.position.array) assert.ok(Number.isFinite(value), `${mesh.name} has ${value}`);
    }
  }
});

test('garment sits outside the body', () => {
  const spec = bodySpec({});
  const body = buildBody(spec, '#b97c59');
  const garment = buildGarment(garmentSpec(tee(44.5), spec), { mode: 'product', color: '#222222' }, VERDICT_COLOR);
  const torso = body.getObjectByName('torso');
  const shell = garment.getObjectByName('garment-torso');
  assert.ok(halfWidthAt(shell, spec.levels.chest) >= halfWidthAt(torso, spec.levels.chest));
});

test('fit map is red where tight', () => {
  const spec = bodySpec({ chestIn: 40 });
  const garment = buildGarment(garmentSpec(tee(38, 'tight', -2), spec), { mode: 'fit' }, VERDICT_COLOR);
  const shell = garment.getObjectByName('garment-torso');
  const color = shell.geometry.attributes.color;
  assert.ok(color, 'fit mode has vertex colours');
  const red = new THREE.Color(VERDICT_COLOR.tight);
  const pos = shell.geometry.attributes.position;
  let found = false;
  for (let i = 0; i < pos.count && !found; i++) {
    if (Math.abs(pos.getY(i) - spec.levels.chest) > 0.02) continue;
    found = Math.abs(color.getX(i) - red.r) < 0.05 && Math.abs(color.getY(i) - red.g) < 0.05 && Math.abs(color.getZ(i) - red.b) < 0.05;
  }
  assert.ok(found, 'a vertex at chest height is tight-red');
});

test('disposeTree disposes', () => {
  const group = buildBody(bodySpec({}), '#b97c59');
  const geometry = group.getObjectByName('torso').geometry;
  let disposed = false;
  geometry.addEventListener('dispose', () => { disposed = true; });
  disposeTree(group);
  assert.ok(disposed);
});

test('disposeTree can keep a shared texture', () => {
  const texture = new THREE.Texture();
  let disposed = false;
  texture.addEventListener('dispose', () => { disposed = true; });
  const spec = bodySpec({});
  const garment = buildGarment(garmentSpec(tee(44.5), spec), { mode: 'product', color: '#222222', texture }, VERDICT_COLOR);
  disposeTree(garment, { keepTextures: true });
  assert.equal(disposed, false);
  disposeTree(garment);
  assert.equal(disposed, true);
});

test('the fit map paints a hugging, unrated ring neutral', async () => {
  const { UNRATED_COLOR } = await import('./spec.ts');
  const spec = bodySpec({ heightCm: 165, chestIn: 36, waistIn: 30, hipIn: 42 });
  const fit = {
    family: 'tee', size: 'S', length: 27.5, sleeve: 8, chest: 38, waist: 39.5,
    areas: [{ area: 'Chest', garment: 38, ease: 2, verdict: 'regular' }, { area: 'Waist', garment: 39.5, ease: 9.5, verdict: 'loose' }]
  };
  const shell = buildGarment(garmentSpec(fit, spec), { mode: 'fit' }, VERDICT_COLOR, UNRATED_COLOR).getObjectByName('garment-torso');
  const want = new THREE.Color(UNRATED_COLOR);
  const pos = shell.geometry.attributes.position, color = shell.geometry.attributes.color;
  let checked = 0;
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(pos.getY(i) - spec.levels.hip) > 0.01) continue;
    checked++;
    assert.ok(Math.abs(color.getX(i) - want.r) < 0.05 && Math.abs(color.getZ(i) - want.b) < 0.05, `vertex at the hip is (${color.getX(i)}, ${color.getY(i)}, ${color.getZ(i)})`);
  }
  assert.ok(checked > 0);
});
