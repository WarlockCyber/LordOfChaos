// Animated 3D preview stage for cards and help panels.
//
// Renders the same CC0 glTF models and animation clips as the isometric game
// view on a small transparent WebGL canvas: one unit (unit card, creature
// help) or a small group (e.g. several goblins for the Magic Attack preview).
// When WebGL or a model asset is unavailable it draws the generated pixel
// sprite instead so a preview is never empty.
import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { unitCanvas } from './art';
import { modelLibrary, UNIT_MODELS } from './models';
import { preloadUnitSnapshots, unitSnapshotImage } from './unitSnapshots';

export type ModelSlot = 'idle' | 'walk' | 'attack' | 'hit' | 'death' | 'cast';
export type StageState = 'loading' | 'ready' | 'fallback';

export interface StageUnitSpec {
  kind: 'wizard' | 'creature';
  defId: string;
  /** Horizontal / depth offset in world units (multi-model scenes). */
  x?: number;
  z?: number;
  /** Extra size multiplier on top of UNIT_MODELS scale. */
  scale?: number;
  /** Preferred animation slot; falls back to walk, then idle. */
  slot?: ModelSlot;
  /** Material tint multiplier (default white = original colours). */
  tint?: number;
  /** Desynchronise the starting frame of the looping clip. */
  timeOffset?: number;
  /** Camera zoom factor (1 = fit to bounds, >1 = closer / slightly cropped). */
  zoom?: number;
}

export interface StageOptions {
  width: number;
  height: number;
  fov?: number;
  yaw?: number;
  elev?: number;
  /** Camera margin multiplier; 1 = tight fit, 1.1 = 10% margin. */
  fit?: number;
  shadow?: boolean;
  onState?: (state: StageState) => void;
}

interface StageEntry {
  object: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  materials: THREE.MeshStandardMaterial[];
  /** Original material colours (glTF baseColorFactor etc.) before tinting. */
  baseColors: THREE.Color[];
  sprite: THREE.Sprite | null;
  spriteMaterial: THREE.SpriteMaterial | null;
  spriteBaseColor: number;
  baseY: number;
  phase: number;
  turntable: boolean;
  tint: number;
  zoom: number;
}

interface StageShadow {
  mesh: THREE.Mesh;
}

function makeShadowTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(0,0,0,0.55)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.28)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
}

export class ModelStage {
  private readonly width: number;
  private readonly height: number;
  private readonly options: StageOptions;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private unitsRoot: THREE.Group | null = null;
  private shadowTexture: THREE.Texture | null = null;
  private shadowGeometry: THREE.BufferGeometry | null = null;
  private shadowMaterial: THREE.MeshBasicMaterial | null = null;
  private entries: StageEntry[] = [];
  private shadows: StageShadow[] = [];
  private disposables: (() => void)[] = [];
  private clock = new THREE.Clock();
  private raf = 0;
  private disposed = false;
  private token = 0;
  private time = 0;
  private visible = true;
  // 2D fallback when WebGL is not available at all.
  private ctx2d: CanvasRenderingContext2D | null = null;
  private fallback: { sprite: HTMLCanvasElement; x: number; phase: number; smooth: boolean }[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    options: StageOptions,
  ) {
    this.options = options;
    this.width = options.width;
    this.height = options.height;
    this.init3d();
    this.raf = requestAnimationFrame(this.loop);
  }

  private setState(state: StageState): void {
    this.options.onState?.(state);
  }

  private init3d(): void {
    try {
      const renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'low-power',
      });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.setSize(this.width, this.height, false);
      renderer.setClearColor(0x000000, 0);
      this.renderer = renderer;

      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xfff0d6, 0x2c2444, 2.4));
      const key = new THREE.DirectionalLight(0xfff6e2, 2.4);
      key.position.set(2.5, 4, 3);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0x9fb4ff, 1.1);
      rim.position.set(-3, 2, -2.5);
      scene.add(rim);
      this.scene = scene;

      this.camera = new THREE.PerspectiveCamera(this.options.fov ?? 30, this.width / this.height, 0.05, 100);
      this.unitsRoot = new THREE.Group();
      scene.add(this.unitsRoot);

      this.shadowTexture = makeShadowTexture();
      this.shadowGeometry = new THREE.CircleGeometry(0.5, 28).rotateX(-Math.PI / 2);
      this.shadowMaterial = new THREE.MeshBasicMaterial({
        map: this.shadowTexture,
        transparent: true,
        depthWrite: false,
      });
    } catch {
      // No WebGL: draw the generated 2D sprite on a plain 2D canvas.
      this.renderer = null;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.canvas.width = Math.round(this.width * dpr);
      this.canvas.height = Math.round(this.height * dpr);
      const ctx = this.canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.ctx2d = ctx;
      }
    }
  }

  /**
   * Replace the models shown by the stage. Safe to call while a previous
   * model is still loading: stale loads are discarded via a request token.
   */
  async setUnits(specs: StageUnitSpec[]): Promise<void> {
    const token = ++this.token;
    this.clearUnits();
    if (specs.length === 0) {
      this.setState('ready');
      return;
    }
    if (!this.renderer || !this.scene || !this.camera || !this.unitsRoot) {
      await this.build2dFallback(specs);
      return;
    }
    this.setState('loading');

    const snapAssets = specs
      .map((spec) => UNIT_MODELS[spec.kind === 'wizard' ? 'wizard' : spec.defId]?.asset)
      .filter((key): key is string => !!key);
    const snapReady = preloadUnitSnapshots(snapAssets);
    const loaded = await Promise.all(
      specs.map(async (spec) => {
        const unitModel = UNIT_MODELS[spec.kind === 'wizard' ? 'wizard' : spec.defId];
        const asset = unitModel ? await modelLibrary.load(unitModel.asset) : null;
        return { spec, unitModel, asset };
      }),
    );
    await snapReady;
    if (token !== this.token || this.disposed) return;
    if (!this.scene || !this.camera || !this.unitsRoot) return;

    let usedModel = false;
    loaded.forEach(({ spec, unitModel, asset }, index) => {
      if (unitModel && asset) {
        usedModel = true;
        this.addModelEntry(spec, unitModel, asset, index);
      } else {
        this.addSpriteEntry(spec, index);
      }
    });
    this.afterBuild(usedModel ? 'ready' : 'fallback');
  }

  private addModelEntry(
    spec: StageUnitSpec,
    unitModel: { asset: string; scale?: number },
    asset: NonNullable<ReturnType<typeof modelLibrary.get>>,
    index: number,
  ): void {
    if (!this.scene || !this.camera || !this.unitsRoot) return;
    const unitScale = unitModel.scale ?? 1;
    const clone = cloneSkeleton(asset.scene) as THREE.Group;
    clone.scale.multiplyScalar(unitScale * (spec.scale ?? 1));
    const materials: THREE.MeshStandardMaterial[] = [];
    clone.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[];
      if (Array.isArray(src)) {
        mesh.material = src.map((m) => {
          const cloned = m.clone();
          materials.push(cloned);
          return cloned;
        });
      } else {
        const cloned = src.clone();
        materials.push(cloned);
        mesh.material = cloned;
      }
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
    });
    const baseColors = materials.map((mat) => mat.color.clone());
    clone.position.set(0, 0, 0);
    clone.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = box.getSize(new THREE.Vector3());

    const root = new THREE.Group();
    root.position.set(spec.x ?? 0, 0, spec.z ?? 0);
    root.add(clone);
    this.unitsRoot.add(root);

    const tint = spec.tint ?? 0xffffff;
    if (tint !== 0xffffff) {
      const mult = new THREE.Color(tint);
      materials.forEach((mat, i) => mat.color.copy(baseColors[i]).multiply(mult));
    }

    const shadowFoot = Math.max(0.3, Math.max(size.x, size.z) * 1.08);
    this.addShadow(root.position.x, root.position.z, shadowFoot);

    const mixer = new THREE.AnimationMixer(clone);
    const clips = asset.def.clips as Record<string, string | undefined>;
    const wanted = spec.slot ? clips[spec.slot] : undefined;
    const clipName = wanted ?? clips.walk ?? clips.idle;
    const clip = clipName ? asset.animations.find((c) => c.name === clipName) : undefined;
    let turntable = false;
    if (clip) {
      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.clampWhenFinished = false;
      action.play();
      action.time = spec.timeOffset ?? (index * 0.37) % Math.max(clip.duration, 0.001);
    } else {
      turntable = true;
    }

    this.entries.push({
      object: root,
      mixer,
      materials,
      baseColors,
      sprite: null,
      spriteMaterial: null,
      spriteBaseColor: tint,
      baseY: 0,
      phase: index * 1.3,
      turntable,
      tint,
      zoom: spec.zoom ?? 1,
    });
    this.disposables.push(() => {
      mixer.stopAllAction();
      for (const mat of materials) mat.dispose();
    });
  }

  private addSpriteEntry(spec: StageUnitSpec, index: number): void {
    if (!this.unitsRoot) return;
    const unitModel = UNIT_MODELS[spec.kind === 'wizard' ? 'wizard' : spec.defId];
    const snap = unitModel ? unitSnapshotImage(unitModel.asset) : null;
    let tex: THREE.Texture;
    if (snap) {
      tex = new THREE.Texture(snap);
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
    } else {
      tex = new THREE.CanvasTexture(unitCanvas(spec.kind, spec.defId));
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
    }
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    // Snapshots are full-colour renders: keep original colours unless a tint is requested.
    const tint = spec.tint ?? (snap ? 0xffffff : 0xffe2a0);
    const material = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.05,
      depthWrite: false,
      color: tint,
    });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(1.55, 1.55, 1);
    sprite.position.y = 0.78;

    const root = new THREE.Group();
    root.position.set(spec.x ?? 0, 0, spec.z ?? 0);
    root.add(sprite);
    this.unitsRoot.add(root);
    this.addShadow(root.position.x, root.position.z, 0.85);

    this.entries.push({
      object: root,
      mixer: null,
      materials: [],
      baseColors: [],
      sprite,
      spriteMaterial: material,
      spriteBaseColor: tint,
      baseY: 0.78,
      phase: index * 1.4,
      turntable: false,
      tint,
      zoom: spec.zoom ?? 1,
    });
    this.disposables.push(() => {
      tex.dispose();
      material.dispose();
    });
  }

  private addShadow(x: number, z: number, footprint: number): void {
    if (!this.scene || !this.shadowGeometry || !this.shadowMaterial || this.options.shadow === false) return;
    const mesh = new THREE.Mesh(this.shadowGeometry, this.shadowMaterial);
    mesh.position.set(x, 0.004, z);
    mesh.scale.set(footprint, 1, footprint);
    mesh.renderOrder = 1;
    this.scene.add(mesh);
    this.shadows.push({ mesh });
  }

  /** Fit the camera to the bounding box of all loaded entries. */
  private afterBuild(state: StageState): void {
    if (!this.camera || !this.unitsRoot || !this.renderer) {
      this.setState(state);
      return;
    }
    this.unitsRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.unitsRoot);
    if (box.isEmpty()) {
      this.setState(state);
      return;
    }
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const half = size.clone().multiplyScalar(0.5);

    const yaw = this.options.yaw ?? 0.55;
    const elev = this.options.elev ?? 0.18;
    const dir = new THREE.Vector3(
      Math.sin(yaw) * Math.cos(elev),
      Math.sin(elev),
      Math.cos(yaw) * Math.cos(elev),
    ).normalize();
    const forward = dir.clone().negate();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();
    const extentRight = Math.abs(right.x) * half.x + Math.abs(right.y) * half.y + Math.abs(right.z) * half.z;
    const extentUp = Math.abs(up.x) * half.x + Math.abs(up.y) * half.y + Math.abs(up.z) * half.z;
    const extentForward =
      Math.abs(forward.x) * half.x + Math.abs(forward.y) * half.y + Math.abs(forward.z) * half.z;

    const aspect = this.width / this.height;
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    const tanH = tanV * aspect;
    const fit = this.options.fit ?? 1.08;
    let zoom = 1;
    for (const entry of this.entries) zoom = Math.max(zoom, entry.zoom);
    const dist = ((Math.max(extentRight / tanH, extentUp / tanV) + extentForward) * fit) / zoom;

    this.camera.aspect = aspect;
    this.camera.position.copy(centre).addScaledVector(dir, dist);
    this.camera.lookAt(centre);
    this.camera.updateProjectionMatrix();
    this.setState(state);
  }

  private async build2dFallback(specs: StageUnitSpec[]): Promise<void> {
    this.fallback = [];
    if (!this.ctx2d) {
      this.setState('fallback');
      return;
    }
    const snapAssets = specs
      .map((spec) => UNIT_MODELS[spec.kind === 'wizard' ? 'wizard' : spec.defId]?.asset)
      .filter((key): key is string => !!key);
    await preloadUnitSnapshots(snapAssets);
    if (this.disposed) return;
    this.fallback = specs.map((spec, index) => {
      const unitModel = UNIT_MODELS[spec.kind === 'wizard' ? 'wizard' : spec.defId];
      const snap = unitModel ? unitSnapshotImage(unitModel.asset) : null;
      const src = snap ?? unitCanvas(spec.kind, spec.defId);
      const tinted = document.createElement('canvas');
      tinted.width = src.width;
      tinted.height = src.height;
      const c = tinted.getContext('2d');
      if (c) {
        c.imageSmoothingEnabled = !!snap;
        c.drawImage(src, 0, 0);
        if (snap) {
          // Soft owner tint over the snapshot without flattening it to a silhouette.
          c.globalCompositeOperation = 'source-atop';
          c.fillStyle = 'rgba(255, 226, 160, 0.16)';
          c.fillRect(0, 0, tinted.width, tinted.height);
        } else {
          c.globalCompositeOperation = 'source-in';
          c.fillStyle = '#ffe2a0';
          c.fillRect(0, 0, tinted.width, tinted.height);
        }
      }
      const spread = Math.min(this.width, this.height) * 0.3;
      return {
        sprite: tinted,
        x: this.width / 2 + (spec.x ?? 0) * spread * (1 + index * 0.001),
        phase: index * 1.3,
        smooth: !!snap,
      };
    });
    this.setState('fallback');
  }

  /**
   * Tint one entry's materials (multiplied with the model texture).
   * Pass 0xffffff to restore the original colours.
   */
  setTint(index: number, color: number): void {
    const entry = this.entries[index];
    if (!entry || entry.tint === color) return;
    entry.tint = color;
    // Multiply the original material colour so the model keeps its texture/base
    // colours and only shifts hue (0xffffff restores the original look).
    const mult = new THREE.Color(color);
    entry.materials.forEach((mat, i) => mat.color.copy(entry.baseColors[i]).multiply(mult));
    entry.spriteMaterial?.color.setHex(color);
  }

  /** Pause/resume rendering when the preview is scrolled out of sight or unused. */
  setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.canvas.style.visibility = visible ? 'visible' : 'hidden';
  }

  private clearUnits(): void {
    for (const d of this.disposables) d();
    this.disposables = [];
    for (const entry of this.entries) {
      entry.object.removeFromParent();
    }
    this.entries = [];
    for (const s of this.shadows) s.mesh.removeFromParent();
    this.shadows = [];
    this.fallback = [];
  }

  private loop = (): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    this.time += dt;
    if (this.renderer && this.scene && this.camera) {
      if (!this.visible) return;
      for (const entry of this.entries) {
        if (entry.mixer) entry.mixer.update(dt);
        if (entry.sprite) {
          entry.object.position.y = Math.sin(this.time * 5 + entry.phase) * 0.05;
          entry.sprite.position.x = Math.sin(this.time * 2.6 + entry.phase) * 0.1;
        } else if (entry.turntable) {
          entry.object.rotation.y += dt * 0.9;
        }
      }
      this.renderer.render(this.scene, this.camera);
      return;
    }
    if (this.ctx2d && this.fallback.length > 0 && this.visible) {
      const ctx = this.ctx2d;
      ctx.clearRect(0, 0, this.width, this.height);
      const base = Math.min(this.width, this.height) * 0.72;
      for (const item of this.fallback) {
        ctx.imageSmoothingEnabled = item.smooth;
        const bob = Math.sin(this.time * 6 + item.phase) * 4;
        const sway = Math.sin(this.time * 3 + item.phase) * 6;
        const scale = this.width > this.height ? 0.8 : 1;
        const w = base * scale;
        ctx.drawImage(item.sprite, item.x - w / 2 + sway, this.height / 2 - w / 2 + bob, w, w);
      }
    }
  };

  destroy(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.clearUnits();
    this.shadowGeometry?.dispose();
    this.shadowMaterial?.dispose();
    this.shadowTexture?.dispose();
    this.shadowGeometry = null;
    this.shadowMaterial = null;
    this.shadowTexture = null;
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer = null;
    }
    this.scene = null;
    this.camera = null;
    this.unitsRoot = null;
    this.ctx2d = null;
  }
}
