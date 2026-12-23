/**
 * One 3D garment of the Design studio, sewn and dropped on a body in Blender. It glides between sizes, takes any
 * colour, and carries your print on its front and back. The numbers are in garment.ts.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { PrintLayer, PrintSide, StudioGarment } from '@/components/design-studio/types';
import { CUTS, drawLayers, garmentShape, printCanvas, printWindow, type Fit } from './garment';

const MIDDLE = new THREE.Vector3(0, 1.12, 0);
/** The neck point: sizes and fits grow down from here. */
const NECK = 1.5;
const FAR = 2.9;
const SIDES = ['front', 'back'] as const;

export class GarmentStage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(24, 1, 0.1, 20);
  private controls: OrbitControls;
  private worn = new THREE.Group();
  private form: THREE.Object3D | null = null;
  private cloth: THREE.MeshPhysicalMaterial[] = [];
  private lining = new THREE.MeshStandardMaterial({ side: THREE.BackSide, vertexColors: true, roughness: 1 });
  private meshes: THREE.Mesh[] = [];
  /** Which change in the file belongs to which size. */
  private sizes: Record<string, number> = {};
  private prints: Partial<Record<PrintSide, { canvas: HTMLCanvasElement; material: THREE.MeshStandardMaterial; drawn: string }>> = {};
  private pictures = new Map<string, HTMLImageElement>();
  private layers: PrintLayer[] = [];
  private shape = { now: {} as Record<string, number>, to: {} as Record<string, number>, tall: 1, tallTo: 1 };
  private aim: number | null = 0;
  private dirty = true;
  private last = 0;
  private gone = false;
  private observer: ResizeObserver;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private host: HTMLElement, private garment: StudioGarment, private onSide: (side: PrintSide) => void) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    host.appendChild(canvas);
    this.scene.background = new THREE.Color('#e3e4e8');
    const room = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = room.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.46;
    room.dispose();
    // The lights turn with the camera, so the folds stay readable from every side.
    const key = new THREE.DirectionalLight('#ffffff', 1.7), rim = new THREE.DirectionalLight('#e6edff', 0.5);
    key.position.set(-2.4, 1.5, 1.4);
    rim.position.set(2.6, 0.6, -0.4);
    this.camera.add(key, rim, key.target, rim.target);
    key.target.position.set(0, 0, -FAR);
    rim.target.position.set(0, 0, -FAR);
    this.scene.add(this.camera, this.worn);
    this.camera.position.set(-1.5, MIDDLE.y + 0.12, 2.3).setLength(FAR);
    if (this.calm) this.camera.position.set(0, MIDDLE.y + 0.12, FAR);
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, enablePan: false, minPolarAngle: Math.PI * 0.22, maxPolarAngle: Math.PI * 0.62, minDistance: 1.1, maxDistance: 3.8 });
    this.controls.target.copy(MIDDLE);
    canvas.style.touchAction = 'pan-y'; // a finger moving up or down scrolls the page; sideways turns the garment
    this.controls.addEventListener('start', () => { this.aim = null; });
    this.controls.addEventListener('change', () => { this.dirty = true; });
    this.controls.addEventListener('end', () => this.onSide(Math.abs(this.controls.getAzimuthalAngle()) > Math.PI / 2 ? 'back' : 'front'));
    // The wheel scrolls the page; Ctrl + wheel (and a trackpad pinch, which sends it) zooms.
    host.addEventListener('wheel', this.passWheel, { capture: true });
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
  }

  async load() {
    const model = `/models/blank-${CUTS[this.garment].file}`;
    const texture = async (name: string) => {
      const t = await new THREE.TextureLoader().loadAsync(`${model}-${name}.webp`);
      t.flipY = false;
      t.anisotropy = 8;
      return t;
    };
    const [{ scene }, shade, bumps] = await Promise.all([new GLTFLoader().loadAsync(`${model}.glb`), texture('shade'), texture('bumps')]);
    if (this.gone) return;
    const found: THREE.Mesh[] = [];
    scene.traverse(o => { if (o instanceof THREE.Mesh) found.push(o); });
    for (const mesh of found) {
      const part = (mesh.material as THREE.Material).name;
      if (part === 'form') {
        mesh.material = new THREE.MeshStandardMaterial({ color: '#8f9299', roughness: 0.55, vertexColors: true });
        this.form = mesh;
        this.scene.add(mesh);
        continue;
      }
      this.sizes = mesh.morphTargetDictionary ?? {};
      if (part === 'metal') {
        this.add(new THREE.Mesh(mesh.geometry, new THREE.MeshStandardMaterial({ color: '#c3c5ca', normalMap: bumps, metalness: 0.9, roughness: 0.34, vertexColors: true })));
        continue;
      }
      const cloth = new THREE.MeshPhysicalMaterial({ map: shade, normalMap: bumps, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.92, vertexColors: true, sheen: 0.18, sheenRoughness: 0.6 });
      this.cloth.push(cloth);
      this.add(new THREE.Mesh(mesh.geometry, cloth));
      this.add(new THREE.Mesh(mesh.geometry, this.lining));
      // The pocket shares the front's place on the cloth pictures, so a big print runs on over it.
      if (part === 'front' || part === 'back' || part === 'pocket') this.print(part === 'back' ? 'back' : 'front', mesh.geometry, bumps);
    }
    this.apply(1);
    this.redraw();
    this.renderer.setAnimationLoop(this.frame);
  }

  /** The print is a second, see-through layer on the same cloth, so it folds with it. */
  private print(side: PrintSide, geometry: THREE.BufferGeometry, bumps: THREE.Texture) {
    const mesh = new THREE.Mesh(geometry, (this.prints[side] ??= this.ink(side, bumps)).material);
    mesh.renderOrder = 1;
    this.add(mesh);
  }

  private ink(side: PrintSide, bumps: THREE.Texture) {
    const { width, height } = printCanvas(this.garment, side, 1536), w = printWindow(this.garment, side);
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const texture = new THREE.CanvasTexture(canvas);
    Object.assign(texture, { flipY: false, colorSpace: THREE.SRGBColorSpace, anisotropy: 8 });
    texture.repeat.set(1 / w.w, 1 / w.h);
    texture.offset.set(-w.u / w.w, -w.v / w.h);
    const material = new THREE.MeshStandardMaterial({ map: texture, normalMap: bumps, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.78, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    // Nothing outside the piece: its turned-in edge would repeat the canvas's last pixels.
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', 'if (vMapUv.x < 0. || vMapUv.x > 1. || vMapUv.y < 0. || vMapUv.y > 1.) discard;\n#include <map_fragment>');
    };
    material.visible = false;
    return { canvas, material, drawn: '' };
  }

  private add(mesh: THREE.Mesh) {
    mesh.frustumCulled = false;
    this.meshes.push(mesh);
    this.worn.add(mesh);
  }

  setColour(hex: string) {
    // Dark cloth keeps a little of the light, as on the photos, or its folds would disappear.
    const base = new THREE.Color(hex), white = new THREE.Color('#ffffff');
    const dark = 1 - Math.min(1, (0.2126 * base.r + 0.7152 * base.g + 0.0722 * base.b) / 0.12);
    base.lerp(white, 0.016 * dark);
    for (const m of this.cloth) { m.color.copy(base); m.sheen = 0.18 + 0.5 * dark; m.sheenColor.copy(base).lerp(white, 0.25); }
    this.lining.color.copy(base).multiplyScalar(0.62);
    this.dirty = true;
  }

  setShape(size: string, fit: Fit) {
    const { weights, tall } = garmentShape(this.garment, size, fit);
    this.shape.to = weights;
    this.shape.tallTo = tall;
    this.dirty = true;
  }

  setLayers(layers: PrintLayer[]) {
    this.layers = layers;
    for (const layer of layers) {
      if (layer.kind !== 'image' || !layer.image || this.pictures.get(layer.id)?.src === layer.image) continue;
      const image = new Image();
      image.onload = () => { const print = this.prints[layer.side]; if (print) print.drawn = ''; this.redraw(); };
      image.src = layer.image;
      this.pictures.set(layer.id, image);
    }
    this.redraw();
  }

  private redraw() {
    for (const side of SIDES) {
      const print = this.prints[side];
      if (!print) continue;
      const mine = this.layers.filter(l => l.side === side);
      const drawn = JSON.stringify(mine.map(l => ({ ...l, image: l.image?.length })));
      if (print.drawn === drawn) continue;
      print.drawn = drawn;
      const ctx = print.canvas.getContext('2d');
      if (!ctx) continue;
      ctx.clearRect(0, 0, print.canvas.width, print.canvas.height);
      drawLayers(ctx, mine, printCanvas(this.garment, side, print.canvas.width).box, l => this.pictures.get(l.id));
      print.material.map!.needsUpdate = true;
      print.material.visible = mine.length > 0;
    }
    this.dirty = true;
  }

  showBody(on: boolean) {
    if (this.form) this.form.visible = on;
    this.dirty = true;
  }

  turnTo(side: PrintSide) {
    this.aim = side === 'front' ? 0 : Math.PI;
    this.dirty = true;
  }

  zoom(step: number) {
    const away = this.camera.position.clone().sub(this.controls.target);
    away.setLength(THREE.MathUtils.clamp(away.length() * step, this.controls.minDistance, this.controls.maxDistance));
    this.camera.position.copy(this.controls.target).add(away);
    this.dirty = true;
  }

  /** What is on screen now, as a picture. */
  picture(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  private apply(share: number) {
    let left = Math.abs(this.shape.tallTo - this.shape.tall);
    this.shape.tall += (this.shape.tallTo - this.shape.tall) * share;
    for (const [size, to] of Object.entries(this.shape.to)) {
      const now = this.shape.now[size] ?? 0;
      left = Math.max(left, Math.abs(to - now));
      this.shape.now[size] = left < 1e-3 ? to : now + (to - now) * share;
    }
    this.worn.scale.y = this.shape.tall;
    this.worn.position.y = NECK * (1 - this.shape.tall);
    for (const mesh of this.meshes) {
      for (const [size, i] of Object.entries(this.sizes)) mesh.morphTargetInfluences![i] = this.shape.now[size] ?? 0;
    }
    return left > 1e-3;
  }

  private frame = (time: number) => {
    const seconds = Math.min(0.2, (time - this.last) / 1000);
    this.last = time;
    const share = this.calm ? 1 : 1 - Math.exp(-seconds * 7);
    if (this.aim !== null) {
      const away = this.camera.position.clone().sub(this.controls.target), s = new THREE.Spherical().setFromVector3(away);
      const turn = Math.atan2(Math.sin(this.aim - s.theta), Math.cos(this.aim - s.theta));
      if (Math.abs(turn) < 2e-3) this.aim = null;
      else { s.theta += turn * share * 0.7; this.camera.position.copy(this.controls.target).add(away.setFromSpherical(s)); this.dirty = true; }
    }
    if (this.apply(share)) this.dirty = true;
    this.controls.update();
    if (!this.dirty) return;
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
  };

  private passWheel = (e: WheelEvent) => { if (!e.ctrlKey) e.stopPropagation(); };

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  dispose() {
    this.gone = true;
    this.renderer.setAnimationLoop(null);
    this.observer.disconnect();
    this.controls.dispose();
    this.host.removeEventListener('wheel', this.passWheel, { capture: true });
    this.scene.environment?.dispose();
    this.scene.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      const m = o.material as THREE.MeshStandardMaterial;
      m.map?.dispose();
      m.normalMap?.dispose();
      m.dispose();
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // browsers allow only a few 3D views at a time, and each garment opens a new one
    this.renderer.domElement.remove();
  }
}
