'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import type { BodyProfile, StoreProduct } from '@/services/api';
import { familyOf, garmentFit, VERDICT_LABEL } from '@/lib/fitPreview';
import { UNRATED_COLOR, VERDICT_COLOR, baseLayer, bodySpec, compareSizes, garmentSpec, type Verdict } from '@/lib/bodyTwin/spec';
import { buildBody, buildGarment, disposeTree } from '@/lib/bodyTwin/mesh';
import { garmentColor, loadGarmentLook } from '@/lib/bodyTwin/look';
import { frameCamera } from '@/lib/bodyTwin/frame';

const BASE_TROUSERS = '#2b2d33';
const BASE_TEE = '#ecebe6';
const GAP = 0.9; // metres between two figures side by side
const FIGURE_WIDTH = 0.8; // one figure, arms out, in metres
const VERDICTS: Verdict[] = ['tight', 'close', 'regular', 'loose', 'roomy'];

interface Label { key: string; text: string; color?: string; world: THREE.Vector3; normal: THREE.Vector3 | null }

const easeText = (ease: number) => `${ease >= 0 ? '+' : '−'}${Math.abs(ease).toFixed(1)}″`;

/** Your body from your measurements, wearing the piece in the chosen size: turn it, colour it by fit, compare sizes. */
export default function BodyTwin3D({ profile, product, size }: { profile: BodyProfile; product: StoreProduct | null; size: string }) {
  const mount = useRef<HTMLDivElement>(null);
  const three = useRef<{ scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls } | null>(null);
  const figures = useRef<THREE.Group | null>(null);
  const labelsRef = useRef<Label[]>([]);
  const labelEls = useRef(new Map<string, HTMLDivElement>());
  const rotating = useRef(true);
  const framed = useRef('');

  const [ready, setReady] = useState(false);
  const [noGl, setNoGl] = useState(false);
  const [look, setLook] = useState<'product' | 'fit'>('product');
  const [compare, setCompare] = useState('');
  const [skin, setSkin] = useState('#c08a68');
  const [autoRotate, setAutoRotate] = useState(true);
  const [labels, setLabels] = useState<Label[]>([]);
  const [unrated, setUnrated] = useState(false);
  const [photo, setPhoto] = useState<{ url: string; texture: THREE.Texture | null; color: string } | null>(null);

  useEffect(() => { rotating.current = autoRotate; }, [autoRotate]);
  useEffect(() => { setCompare(''); }, [product?.id]);

  /* ───────── Scene (once) ───────── */
  useEffect(() => {
    const host = mount.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setNoGl(true);
      return;
    }
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#e9e6e0');
    scene.fog = new THREE.Fog('#e9e6e0', 7, 16);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 40);
    camera.position.set(1.2, 1.35, 4.3);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.95, 0);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 1.4;
    controls.maxDistance = 7;
    controls.maxPolarAngle = Math.PI * 0.55;
    controls.autoRotateSpeed = 0.9;
    controls.update();
    controls.saveState();
    controls.addEventListener('start', () => setAutoRotate(false));

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    // The wheel scrolls the page; Ctrl + wheel (and a trackpad pinch, which sends it) zooms.
    const passWheel = (e: WheelEvent) => { if (!e.ctrlKey) e.stopPropagation(); };
    host.addEventListener('wheel', passWheel, { capture: true });
    host.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight('#ffffff', '#5f5b52', 1.6));
    const key = new THREE.DirectionalLight('#fff3df', 2.6);
    key.position.set(2.5, 4.5, 3.5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -2; key.shadow.camera.right = 2; key.shadow.camera.top = 2.5; key.shadow.camera.bottom = -0.5;
    scene.add(key);
    const rim = new THREE.DirectionalLight('#c9dcff', 1.4);
    rim.position.set(-3, 2.5, -2.5);
    scene.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(2.2, 72), new THREE.MeshStandardMaterial({ color: '#d4d0c7', roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const resize = () => {
      const w = host.clientWidth || 1, h = host.clientHeight || 1;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    const v = new THREE.Vector3();
    const toCam = new THREE.Vector3();
    renderer.setAnimationLoop(() => {
      controls.autoRotate = rotating.current;
      controls.update();
      renderer.render(scene, camera);
      // Pin the HTML labels to their points; hide those on the far side of the body.
      const w = host.clientWidth, h = host.clientHeight;
      for (const label of labelsRef.current) {
        const el = labelEls.current.get(label.key);
        if (!el) continue;
        v.copy(label.world).project(camera);
        const facing = !label.normal || label.normal.dot(toCam.copy(camera.position).sub(label.world)) > 0;
        el.style.opacity = facing && v.z < 1 ? '1' : '0';
        el.style.transform = `translate(-50%, -50%) translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px)`;
      }
    });
    three.current = { scene, camera, controls };
    setReady(true);

    return () => {
      renderer.setAnimationLoop(null);
      host.removeEventListener('wheel', passWheel, { capture: true });
      observer.disconnect();
      controls.dispose();
      if (figures.current) disposeTree(figures.current, { keepTextures: true });
      figures.current = null;
      disposeTree(scene);
      key.dispose(); // frees its shadow map, which renderer.dispose() leaves on the GPU
      renderer.dispose();
      renderer.forceContextLoss(); // release the WebGL context now, not at garbage collection
      renderer.domElement.remove();
      three.current = null;
    };
  }, []);

  /* ───────── The product photo (a late answer never lands on another product) ───────── */
  const photoUrl = product?.images[0] ?? '';
  const family = product ? familyOf(product) : null;
  const photoKind = family === 'trousers' || family === 'shorts' ? 'bottom' : 'top';
  useEffect(() => {
    let live = true;
    setPhoto(null);
    if (!photoUrl) return;
    let mine: THREE.Texture | null = null;
    loadGarmentLook(photoUrl, photoKind).then(result => {
      if (!result) return;
      if (!live) return result.texture?.dispose();
      mine = result.texture;
      setPhoto({ url: photoUrl, ...result });
    });
    return () => {
      live = false;
      mine?.dispose();
    };
  }, [photoUrl, photoKind]);

  /* ───────── Figures ───────── */
  const others = useMemo(() => (product ? compareSizes(product.sizes, size) : []), [product, size]);
  const second = others.includes(compare) ? compare : '';
  const fits = useMemo(() => {
    if (!product || !size) return [];
    return [size, second].filter(Boolean).map(s => ({ size: s, fit: garmentFit(product, s, profile) }));
  }, [product, size, second, profile]);

  useEffect(() => {
    const t = three.current;
    if (!t || !ready) return;
    if (figures.current) {
      t.scene.remove(figures.current);
      disposeTree(figures.current, { keepTextures: true });
    }
    const spec = bodySpec(profile);
    const L = spec.levels;
    const all = new THREE.Group();
    const next: Label[] = [];
    let anyUnrated = false;
    const sizes = fits.length ? fits : [{ size: '', fit: null }];
    const productPhoto = photo && photo.url === photoUrl ? photo : null;

    sizes.forEach(({ size: s, fit }, i) => {
      const x = sizes.length > 1 ? (i - 0.5) * GAP : 0;
      const figure = new THREE.Group();
      figure.position.x = x;
      figure.add(buildBody(spec, skin));
      if (!fit) {
        figure.add(buildGarment(baseLayer('bottom', spec), { mode: 'product', color: BASE_TROUSERS }, VERDICT_COLOR));
        figure.add(buildGarment(baseLayer('top', spec), { mode: 'product', color: BASE_TEE }, VERDICT_COLOR));
      } else {
        const g = garmentSpec(fit, spec);
        // The plain layer under the piece: trousers that stop under a top's hem, or a tee tucked into trousers.
        const base = baseLayer(g.kind === 'top' ? 'bottom' : 'top', spec);
        const keep = g.kind === 'top' ? (y: number) => y <= g.hemY + 0.03 : (y: number) => y >= L.waist - 0.03;
        const torso = base.torso.filter(sec => keep(sec.y));
        figure.add(buildGarment({ ...base, torso: torso.length >= 2 ? torso : [] }, { mode: 'product', color: g.kind === 'top' ? BASE_TROUSERS : BASE_TEE }, VERDICT_COLOR));
        anyUnrated ||= g.torso.some(sec => sec.clamped);
        figure.add(buildGarment(g, look === 'fit'
          ? { mode: 'fit' }
          : { mode: 'product', color: garmentColor(product?.colors[0]?.hex, productPhoto?.color), texture: productPhoto?.texture ?? undefined },
        VERDICT_COLOR, UNRATED_COLOR));
        if (look === 'fit') {
          for (const a of g.anchors) {
            const normal = Math.abs(a.x) > Math.abs(a.z) ? new THREE.Vector3(Math.sign(a.x), 0, 0) : new THREE.Vector3(0, 0, 1);
            next.push({ key: `${i}-${a.area}`, text: `${a.area} ${easeText(a.ease)}`, color: VERDICT_COLOR[a.verdict], world: new THREE.Vector3(a.x + x, a.y, a.z), normal });
          }
        }
      }
      // Beside the head, not above it: the fit-map legend covers the top of the stage.
      if (sizes.length > 1) next.push({ key: `${i}-size`, text: s, world: new THREE.Vector3(x + 0.2, L.crown - 0.1, 0), normal: null });
      all.add(figure);
    });
    t.scene.add(all);
    figures.current = all;
    // Frame the figure(s) when their number or height changes; other changes keep the person's view.
    const frameKey = `${sizes.length}-${L.crown.toFixed(3)}`;
    if (framed.current !== frameKey) {
      framed.current = frameKey;
      const { distance, targetY } = frameCamera({
        stature: L.crown, width: sizes.length > 1 ? GAP + FIGURE_WIDTH : FIGURE_WIDTH, aspect: t.camera.aspect, fovDeg: t.camera.fov
      });
      const dir = t.camera.position.clone().sub(t.controls.target).normalize();
      t.controls.target.set(0, targetY, 0);
      t.camera.position.copy(t.controls.target).addScaledVector(dir, distance);
      t.controls.maxDistance = Math.max(7, distance * 1.6);
      t.controls.update();
      t.controls.saveState();
    }
    labelsRef.current = next;
    setLabels(next);
    setUnrated(anyUnrated);
  }, [ready, profile, fits, look, skin, photo, photoUrl, product]);

  const turn = (deg: number) => {
    const t = three.current;
    if (!t) return;
    setAutoRotate(false);
    const offset = t.camera.position.clone().sub(t.controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), (deg * Math.PI) / 180);
    t.camera.position.copy(t.controls.target).add(offset);
    t.controls.update();
  };

  const main = fits[0]?.fit;
  const summary = product
    ? main
      ? `${product.name}, size ${size}: ${main.areas.map(a => `${a.area} ${VERDICT_LABEL[a.verdict].toLowerCase()}`).join(', ')}.`
      : `${product.name}: 3D fit isn't available for this piece yet.`
    : 'Your body from your measurements.';

  if (noGl) {
    return (
      <div className="cf-body-stage grid h-[60vh] place-items-center rounded p-8 text-center text-sm text-white/80 lg:h-[min(78vh,680px)]">
        3D isn&apos;t available on this device. The outline view still works.
      </div>
    );
  }

  return (
    <div>
    <div className="relative h-[60vh] overflow-hidden rounded border border-gray-200 bg-[#e9e6e0] lg:h-[min(78vh,680px)]">
      <div ref={mount} className="absolute inset-0" role="img" aria-label={summary} />

      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        {labels.map(l => (
          <div
            key={l.key}
            ref={el => { if (el) labelEls.current.set(l.key, el); else labelEls.current.delete(l.key); }}
            className="absolute left-0 top-0 whitespace-nowrap rounded-sm bg-surface/90 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums shadow-sm transition-opacity"
            style={{ borderLeft: l.color ? `3px solid ${l.color}` : undefined, opacity: 0 }}
          >
            {l.text}
          </div>
        ))}
      </div>

      <div className="absolute left-3 right-3 top-3 flex flex-wrap items-start justify-between gap-2">
        <div className="flex overflow-hidden rounded border border-gray-300 bg-surface/90 text-[12px]" role="radiogroup" aria-label="What the garment shows">
          {(['product', 'fit'] as const).map(m => (
            <button key={m} type="button" role="radio" aria-checked={look === m} onClick={() => setLook(m)} className={`px-3 py-1.5 font-semibold ${look === m ? 'bg-gray-900 text-surface' : 'text-gray-700 hover:bg-gray-100'}`}>
              {m === 'product' ? 'Product look' : 'Fit map'}
            </button>
          ))}
        </div>
        {look === 'fit' && main && (
          <ul className="flex flex-wrap gap-x-3 gap-y-1 rounded bg-surface/90 px-2 py-1 text-[11px]" aria-label="Fit colours">
            {VERDICTS.map(v => (
              <li key={v} className="flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: VERDICT_COLOR[v] }} />
                {VERDICT_LABEL[v]}
              </li>
            ))}
            {unrated && (
              <li className="flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: UNRATED_COLOR }} />
                Hugs (not in size chart)
              </li>
            )}
          </ul>
        )}
      </div>

      {product && !main && (
        <p className="absolute left-3 right-3 top-14 rounded bg-surface/90 px-3 py-2 text-[13px] text-gray-700">3D fit isn&apos;t available for this piece yet.</p>
      )}

      <div className="absolute bottom-3 left-3 right-3 rounded bg-surface/90 p-2 text-[12px] backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => turn(-45)} aria-label="Turn left" className="rounded border border-gray-300 p-1.5 hover:bg-gray-100"><ChevronLeft size={14} /></button>
          <button type="button" onClick={() => turn(45)} aria-label="Turn right" className="rounded border border-gray-300 p-1.5 hover:bg-gray-100"><ChevronRight size={14} /></button>
          <button type="button" onClick={() => setAutoRotate(r => !r)} aria-label={autoRotate ? 'Stop turning' : 'Turn slowly'} className="rounded border border-gray-300 p-1.5 hover:bg-gray-100">
            {autoRotate ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button type="button" onClick={() => three.current?.controls.reset()} aria-label="Reset view" className="rounded border border-gray-300 p-1.5 hover:bg-gray-100"><RotateCcw size={14} /></button>
          {others.length > 0 && main && (
            <label className="ml-auto flex items-center gap-1.5">
              Compare with
              <select value={second} onChange={e => setCompare(e.target.value)} className="rounded border border-gray-300 bg-surface px-1.5 py-1">
                <option value="">None</option>
                {others.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          )}
          <label className="flex items-center gap-1.5">
            Skin
            <input type="color" value={skin} onChange={e => setSkin(e.target.value)} aria-label="Skin tone" className="h-6 w-7 cursor-pointer border-0 bg-transparent p-0" />
          </label>
        </div>
      </div>
    </div>
    <p className="mt-2 text-center text-[12px] text-gray-500">Estimate from your measurements and our size chart. Drag to turn; pinch or Ctrl + scroll to zoom.</p>
    </div>
  );
}
