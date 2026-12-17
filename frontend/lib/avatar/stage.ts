/**
 * The stage for "My 3D": one person made of pieces (head, top, bottom, shoes, cap) that share one place and size,
 * so changing clothes only swaps a piece. Height, weight and garment size are done in the shader, at once.
 *
 * Extra numbers per corner in the files: _mix = photo share, daylight, step back where pieces meet, and 1 for the
 * strip of the customer's own trousers that hangs under a new top (hidden as soon as other trousers are worn);
 * _grow = which way the corner goes when the body is one part wider (xyz / 0.16), and how much it is cloth (w).
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export type Slot = 'head' | 'top' | 'bottom' | 'shoes' | 'cap';
interface Piece { root: THREE.Group; room: { value: number } }

export class AvatarStage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(26, 1, 0.05, 40);
  private controls: OrbitControls;
  private person = new THREE.Group();
  private key = new THREE.DirectionalLight('#fff6ea', 1.15);
  private rim = new THREE.DirectionalLight('#dfe8ff', 0.7);
  private girth = { value: 0 };
  private tall = { value: 1.75 };
  private ownTrousers = { value: 1 };
  private pieces = new Map<string, Promise<Piece>>();
  private worn = new Map<Slot, { name: string; piece: Piece }>();
  private wanted = new Map<Slot, string>();
  private observer: ResizeObserver;
  private ease = { girth: 0, tall: 1.75 };
  private last = 0;
  onTouched?: () => void;

  constructor(private host: HTMLElement, private fetchFile: (name: string) => Promise<ArrayBuffer>) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    host.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color('#dfe0e4');
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#d8d5cf', 3.1), this.key, this.rim, this.key.target, this.rim.target, this.person, this.floor());
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableDamping: true, enablePan: false, maxPolarAngle: Math.PI * 0.56, autoRotate: true, autoRotateSpeed: 1.2 });
    this.controls.addEventListener('start', () => { this.controls.autoRotate = false; this.onTouched?.(); });
    // The wheel scrolls the page; Ctrl + wheel (and a trackpad pinch, which sends it) zooms.
    host.addEventListener('wheel', this.passWheel, { capture: true });
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.frame('body');
    this.renderer.setAnimationLoop(() => this.draw());
  }

  private passWheel = (e: WheelEvent) => { if (!e.ctrlKey) e.stopPropagation(); };

  private floor() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(128, 128, 8, 128, 128, 126);
    g.addColorStop(0, 'rgba(20,20,26,.5)');
    g.addColorStop(0.45, 'rgba(20,20,26,.2)');
    g.addColorStop(1, 'rgba(20,20,26,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    return m;
  }

  private resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Photo and modelled colours, weight, garment size, and collars over necks, hems over waists. */
  private dress(mesh: THREE.Mesh, room: { value: number }) {
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (m.map) m.map.anisotropy = 8;
    const unit = { value: mesh.scale.x || 1 };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uGirth: this.girth, uTall: this.tall, uRoom: room, uUnit: unit, uOwn: this.ownTrousers });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 _mix; attribute vec4 _grow; varying vec3 vMix; uniform float uGirth, uRoom, uTall, uUnit;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMix = _mix.xyw; transformed += _grow.xyz * (.16 / uUnit) * (uGirth + _grow.w * uRoom);')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 back = projectionMatrix * vec4(mvPosition.xy, mvPosition.z - _mix.z * .03 * uTall, 1.); gl_Position.z = back.z / back.w * gl_Position.w;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMix; uniform float uOwn;')
        .replace('#include <map_fragment>', 'if (vMix.z > .5 && uOwn < .5) discard;\ndiffuseColor.rgb = mix(vColor.rgb, texture2D(map, vMapUv).rgb, vMix.x);')
        .replace('#include <color_fragment>', '')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); if (dot(normal, normalize(vViewPosition)) < -.15) normal = -normal; vec3 nonPerturbedNormal = normal;')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= mix(.5 + .5 * vMix.y, 1., vMix.x * .7);');
    };
    m.needsUpdate = true;
  }

  private load(name: string): Promise<Piece> {
    let p = this.pieces.get(name);
    if (!p) {
      p = this.fetchFile(name).then(b => new GLTFLoader().parseAsync(b, '')).then(g => {
        const room = { value: 0 };
        g.scene.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.frustumCulled = false; this.dress(o as THREE.Mesh, room); } });
        return { root: g.scene, room };
      });
      p.catch(() => this.pieces.delete(name)); // a lost connection must not stick
      this.pieces.set(name, p);
    }
    return p;
  }

  /** Puts a file into a slot ('' takes it off). The old piece stays on until the new one is there. */
  async wear(slot: Slot, name: string): Promise<void> {
    this.wanted.set(slot, name);
    const piece = name ? await this.load(name) : null;
    if (this.wanted.get(slot) !== name) return; // something else was chosen meanwhile
    const now = this.worn.get(slot);
    if (now?.name === name) return;
    if (now) this.person.remove(now.piece.root);
    if (piece) { this.person.add(piece.root); this.worn.set(slot, { name, piece }); } else this.worn.delete(slot);
    if (slot === 'bottom') this.ownTrousers.value = /(^|\/)(plain-)?bottom\.glb/.test(name) ? 1 : 0;
  }

  /** Loads a piece before it is asked for, so the change is instant. */
  warm(name: string) { this.load(name).catch(() => {}); }

  body(heightCm: number, girth: number) { this.ease = { girth, tall: heightCm / 100 }; }

  room(slot: Slot, value: number) { const w = this.worn.get(slot); if (w) w.piece.room.value = value; }

  frame(what: 'body' | 'face') {
    const tall = this.ease.tall, d = this.camera.position.clone().sub(this.controls.target).setY(0);
    if (d.length() < 0.01) d.set(0, 0, 1);
    d.normalize();
    const half = Math.tan((this.camera.fov * Math.PI) / 360), need = what === 'face' ? 0.42 : tall * 1.2;
    const far = Math.max(need / 2 / half, (what === 'face' ? 0.34 : 0.86) / 2 / half / Math.max(this.camera.aspect, 0.2));
    this.controls.target.set(0, what === 'face' ? tall * 0.88 : tall * 0.47, 0);
    this.camera.position.copy(this.controls.target).addScaledVector(d, far).add(new THREE.Vector3(0, 0.06 * far, 0));
    this.controls.minDistance = 0.5;
    this.controls.maxDistance = Math.max(6, far * 1.5);
    this.controls.update();
  }

  turn(deg: number) {
    this.controls.autoRotate = false;
    const t = this.controls.target, o = this.camera.position.clone().sub(t).applyAxisAngle(new THREE.Vector3(0, 1, 0), (deg * Math.PI) / 180);
    this.camera.position.copy(t).add(o);
    this.controls.update();
  }

  front() { this.camera.position.set(0, this.camera.position.y, 0).add(new THREE.Vector3(0, 0, 4)); this.frame('body'); this.controls.autoRotate = false; }

  spin(on: boolean) { this.controls.autoRotate = on; }

  private draw() {
    // Height and weight glide to their new value, in the same time on a slow and a fast screen.
    const now = performance.now(), step = 1 - Math.exp(-(now - this.last) / 90);
    this.last = now;
    this.girth.value += (this.ease.girth - this.girth.value) * step;
    this.tall.value += (this.ease.tall - this.tall.value) * step;
    this.person.scale.setScalar(this.tall.value);
    this.controls.update();
    const t = this.controls.target, d = this.camera.position.clone().sub(t).setY(0).normalize();
    this.key.position.set(d.x * 2 - d.z * 1.6, 3.4, d.z * 2 + d.x * 1.6).add(t);
    this.key.target.position.copy(t);
    this.rim.position.set(-d.x * 2 + d.z * 2, 2.6, -d.z * 2 - d.x * 2).add(t);
    this.rim.target.position.copy(t);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.host.removeEventListener('wheel', this.passWheel, { capture: true });
    this.observer.disconnect();
    this.controls.dispose();
    const free = (o: THREE.Object3D) => o.traverse(x => {
      const m = x as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.map?.dispose();
      mat.dispose();
    });
    free(this.scene);
    for (const p of this.pieces.values()) p.then(x => free(x.root)).catch(() => {});
    this.pieces.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
