'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { detailsFor } from '@/lib/tailoring';
import { useCustomizerStore } from '@/store/customizerStore';
import { useFitStore } from '@/store/fitStore';

const BUTTON: Record<string, string> = { 'matte-obsidian': '#22242a', 'mother-of-pearl': '#f4efea', horn: '#5c4033', 'antique-brass': '#b0893a' };
const ROOM: Record<string, number> = { slim: 0.96, regular: 1.03, relaxed: 1.1, oversized: 1.2 };

function dispose(root: THREE.Object3D) {
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    for (const material of [object.material].flat()) {
      material.map?.dispose();
      material.dispose();
    }
  });
}

/** A plain figure of your build wearing the piece you are putting together. */
export function WardrobeScene() {
  const mount = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const turning = useRef(true);
  const [rotating, setRotating] = useState(true);
  const [failed, setFailed] = useState(false);
  const garment = useCustomizerStore();
  const body = useFitStore();

  useEffect(() => { turning.current = rotating; }, [rotating]);

  useEffect(() => {
    const host = mount.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true }); } catch { setFailed(true); return; }
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#e3e4e8');
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 40);
    camera.position.set(0.7, 1.2, 4.2);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.92, 0);
    controls.enableDamping = true;
    controls.minDistance = 1.6;
    controls.maxDistance = 6;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.enablePan = false;
    controls.autoRotateSpeed = 0.8;
    controls.update();
    controls.saveState(); // what "back to the front" returns to
    // The wheel scrolls the page; hold Ctrl (or pinch) to zoom.
    const wheel = (e: WheelEvent) => { controls.enableZoom = e.ctrlKey; };
    renderer.domElement.addEventListener('wheel', wheel, { capture: true, passive: true });
    controlsRef.current = controls;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    host.appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight('#ffffff', '#8a8c94', 2));
    const key = new THREE.DirectionalLight('#fff6ea', 2.8);
    key.position.set(3, 5, 3);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = 6;
    key.shadow.normalBias = 0.03; // no stripes on pale cloth
    scene.add(key);
    const rim = new THREE.DirectionalLight('#dfe8ff', 1.5);
    rim.position.set(-3, 2, -2);
    scene.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 64), new THREE.ShadowMaterial({ opacity: 0.16 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const resize = () => {
      const w = host.clientWidth, h = host.clientHeight || 560;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    renderer.setAnimationLoop(() => {
      controls.autoRotate = turning.current;
      controls.update();
      renderer.render(scene, camera);
    });
    return () => {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      renderer.domElement.removeEventListener('wheel', wheel, { capture: true });
      controls.dispose();
      dispose(scene);
      renderer.dispose();
      renderer.domElement.remove();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const root = new THREE.Group();
    scene.add(root);
    const type = garment.garmentType;
    const details = detailsFor(type);
    const has = (d: 'collar' | 'cuff' | 'button') => details.includes(d);
    const matte = (color: string, roughness = 0.9) => new THREE.MeshStandardMaterial({ color, roughness });
    const skin = matte('#cbb7a6', 0.75), cloth = matte(garment.colorHex, 0.94), dark = matte('#33363d'), shoe = matte('#f1efe9', 0.8), metal = matte(BUTTON[garment.button] || '#22242a', 0.4);
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, parent: THREE.Object3D = root) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const ball = (mat: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number) => add(new THREE.SphereGeometry(1, 40, 28), mat, x, y, z, sx, sy, sz);
    const bound = (n: number) => Math.max(0.75, Math.min(1.5, n));
    const chest = bound(body.chestIn / 40), waist = bound(body.waistIn / 32), hip = bound(body.hipIn / 38);
    const pants = type === 'pants';
    const room = ROOM[garment.fit] ?? 1.03;
    const ease = pants ? 1.03 : room, legRoom = pants ? room : 1;
    const top = pants ? matte('#d9dade') : cloth, legs = pants ? cloth : dark;
    top.side = THREE.DoubleSide;

    // The body of the garment: one smooth outline from the hem to the neck, turned and flattened.
    const half = (x: number) => 0.2 * x * ease;
    const outline: [number, number][] = [
      [half(waist) * 1.02, 0.86], [half(waist) * 1.03, 0.94], [half(waist) * 1.01, 1.06], [half(chest) * 1.06, 1.2],
      [half(chest) * 1.12, 1.31], [half(chest) * 1.06, 1.385], [half(chest) * 0.82, 1.43], [0.1, 1.465], [0.07, 1.475]
    ];
    const curve = new THREE.CatmullRomCurve3(outline.map(([x, y]) => new THREE.Vector3(x, y, 0)));
    const shell = new THREE.LatheGeometry(curve.getPoints(48).map(p => new THREE.Vector2(p.x, p.y)), 72);
    const v = shell.attributes.position;
    for (let i = 0; i < v.count; i++) {
      const x = v.getX(i), y = v.getY(i), z = v.getZ(i);
      const fold = 0.005 * Math.sin(Math.atan2(z, x) * 11 + y * 16) * Math.max(0, Math.min(1, (1.35 - y) / 0.3));
      v.setXYZ(i, x * (1 + fold * 3), y, z * 0.66 + fold);
    }
    shell.computeVertexNormals();
    add(shell, top, 0, 0, 0);

    ball(skin, 0, 1.665, 0.005, 0.098, 0.135, 0.108);
    add(new THREE.CylinderGeometry(0.052, 0.062, 0.14, 32), skin, 0, 1.5, 0);
    ball(legs, 0, 0.87, 0, 0.19 * hip, 0.12, 0.13 * hip);
    for (const side of [-1, 1]) {
      const leg = add(new THREE.CylinderGeometry(0.105 * hip * legRoom, 0.068 * legRoom, 0.8, 40, 1), legs, side * 0.105, 0.48, 0, 1, 1, 0.92);
      leg.rotation.z = side * 0.03;
      ball(shoe, side * 0.1, 0.045, 0.05, 0.055, 0.05, 0.13);

      const arm = new THREE.Group();
      arm.position.set(side * half(chest) * 0.9, 1.362, 0);
      arm.rotation.z = side * 0.16;
      root.add(arm);
      const short = type === 'tshirt' || type === 'oversized-tee' || pants;
      const long = short ? 0.25 : 0.55;
      add(new THREE.SphereGeometry(0.07 * ease, 32, 24), top, 0, 0, 0, 1, 0.9, 1, arm);
      add(new THREE.CylinderGeometry(0.07 * ease, (short ? 0.068 : 0.048) * ease, long, 36, 1, true), top, 0, -long / 2, 0, 1, 1, 1, arm);
      if (short) add(new THREE.CapsuleGeometry(0.042, 0.32, 8, 24), skin, 0, -0.36, 0, 1, 1, 1, arm);
      if (has('cuff')) {
        const cuff = add(new THREE.CylinderGeometry(0.053 * ease, 0.054 * ease, garment.cuff === 'french' ? 0.1 : 0.055, 32), top, 0, -long + 0.02, 0, 1, 1, 1, arm);
        cuff.rotation.z = garment.cuff === 'mitered' ? side * 0.16 : 0;
        add(new THREE.SphereGeometry(0.007, 12, 8), metal, side * 0.054 * ease, -long + 0.02, 0, 1, 1, 1, arm);
      } else if (type === 'hoodie') {
        add(new THREE.CylinderGeometry(0.048 * ease, 0.044 * ease, 0.06, 32), top, 0, -long, 0, 1, 1, 1, arm);
      }
      add(new THREE.CapsuleGeometry(0.036, 0.08, 8, 20), skin, 0, -0.6, 0, 1, 1, 0.8, arm);
    }

    // Everything on the front sits just above the cloth.
    const front = (y: number) => 0.66 * (curve.getPoints(48).reduce((a, p) => (Math.abs(p.y - y) < Math.abs(a.y - y) ? p : a)).x) + 0.004;
    if (!pants && !has('collar')) {
      const neck = add(new THREE.TorusGeometry(0.072, 0.012, 14, 56), top, 0, 1.472, 0, 1, 0.9, 1);
      neck.rotation.x = Math.PI / 2;
    }
    if (has('button')) {
      for (let i = 0; i < 7; i++) ball(metal, 0, 1.385 - i * 0.078, front(1.385 - i * 0.078), 0.008, 0.008, 0.004);
    }
    if (has('collar')) {
      const band = add(new THREE.CylinderGeometry(0.066, 0.074, 0.045, 40, 1, true), top, 0, 1.49, 0);
      band.rotation.x = 0.08;
      if (garment.collar !== 'band') for (const side of [-1, 1]) {
        const wide = garment.collar === 'cutaway', open = garment.collar === 'cuban';
        const flap = add(new THREE.BoxGeometry(wide ? 0.1 : 0.07, open ? 0.12 : 0.09, 0.012), top, side * (wide ? 0.062 : 0.05), open ? 1.43 : 1.45, 0.078);
        flap.rotation.set(-0.5, side * 0.35, side * (wide ? -0.85 : open ? -0.55 : -0.35));
      }
    }
    if (type === 'hoodie') {
      const hood = add(new THREE.TorusGeometry(0.098, 0.042, 20, 56), cloth, 0, 1.485, -0.035, 1, 0.95, 1);
      hood.rotation.x = Math.PI / 2 - 0.32;
      ball(cloth, 0, 1.44, -0.095, 0.11, 0.085, 0.06);
      const pocket = add(new THREE.BoxGeometry(0.2, 0.11, 0.02), cloth, 0, 1.0, front(1.0) - 0.004);
      pocket.rotation.x = -0.02;
      for (const side of [-1, 1]) add(new THREE.CylinderGeometry(0.0035, 0.0035, 0.15, 8), shoe, side * 0.035, 1.36, front(1.36) + 0.004).rotation.x = -0.18;
    }
    if (!pants && garment.monogram.trim()) {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 96;
      const ctx = canvas.getContext('2d')!;
      const pale = new THREE.Color(garment.colorHex).getHSL({ h: 0, s: 0, l: 0 }).l > 0.6;
      ctx.fillStyle = pale ? '#17181b' : '#ffffff';
      ctx.font = '600 60px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(garment.monogram.trim(), 128, 68);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      add(new THREE.PlaneGeometry(0.075, 0.028), new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false }), 0.075, 1.29, front(1.29) - 0.002).castShadow = false;
    }
    root.scale.y = body.heightCm / 178;
    return () => { scene.remove(root); dispose(root); };
  }, [garment.garmentType, garment.colorHex, garment.fit, garment.button, garment.collar, garment.cuff, garment.monogram, body.heightCm, body.chestIn, body.waistIn, body.hipIn]);

  const tool = 'grid h-9 w-9 place-items-center bg-surface text-gray-900 hover:bg-gray-100';
  return (
    <figure>
      <div className="relative h-[52vh] min-h-[360px] overflow-hidden bg-[#e3e4e8] lg:h-[66vh] lg:max-h-[680px]">
        <div ref={mount} className="absolute inset-0" role="img" aria-label={`A figure of your build in a ${garment.colorName.toLowerCase()} ${garment.garmentType}`} />
        {failed ? (
          <p role="alert" className="absolute inset-0 grid place-items-center p-8 text-center text-sm">This device can’t show 3D. You can still choose and order.</p>
        ) : (
          <div className="absolute bottom-4 left-4 flex gap-2">
            <button type="button" className={tool} aria-label={rotating ? 'Stop turning' : 'Turn around'} onClick={() => setRotating(!rotating)}>{rotating ? <Pause size={16} /> : <Play size={16} />}</button>
            <button type="button" className={tool} aria-label="Back to the front" onClick={() => { setRotating(false); controlsRef.current?.reset(); }}><RotateCcw size={16} /></button>
          </div>
        )}
      </div>
      <figcaption className="mt-2 text-[13px] text-gray-500">A drawing on a figure of your build, to show the colour and the cut. Drag to turn.</figcaption>
    </figure>
  );
}
