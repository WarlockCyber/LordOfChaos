// True 3D isometric view on three.js: an orthographic camera at ~35° gives the
// classic isometric look, tiles are boxes with the generated pixel-art textures
// on top, units are animated glTF models (with a snapshot of the 3D model as
// the fallback while the model loads, and pixel art only as a last resort),
// picking goes through the three.js raycaster. The rules layer (src/core) is
// untouched: gameplay events from GameState.events drive the animations.
import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { TERRAIN } from '../core/terrain';
import { isUndead } from '../core/combat';
import { exploredTiles, visibleTiles } from '../core/visibility';
import { distance } from '../core/map';
import { SPELLS, SPELL_IDS, spellRange } from '../core/spells';
import { ITEMS } from '../core/items';
import type { GameEvent, GameState, TerrainId } from '../core/types';
import { itemArtKey, itemCanvas, tileCanvasWithBase, unitCanvas, type ItemArtKey } from './art';
import { hdItemIcon, hdItemImage, hdTileImage, hdTilesLoaded, loadHdAssets, onHdTilesLoaded } from './hd';
import { itemModelFor, modelLibrary, UNIT_MODELS } from './models';
import { preloadUnitSnapshots, unitSnapshotTexture } from './unitSnapshots';
import { Effects3D, makeGlowTexture } from './fx3d';
import { createMagicalCauldron, type CauldronView } from './cauldron';
import { createFire, type FireView } from './fire';
import { createPortal, type PortalView } from './portal';
import { createBlobTile, type BlobView } from './blob';
import { getVineVariants } from './vines';
import {
  WATER_MASK_COUNT,
  buildWaterTileGeometry,
  makeWaterBankTexture,
  waterCornerMask,
} from './waterTiles';
import { makeNameLabel } from './nameLabel';
import { findBridgeRuns, type BridgeRun } from './bridges';
import type { GameView, RenderOptions } from './view';

const TERRAIN_IDS = Object.keys(TERRAIN) as TerrainId[];
const CAPACITY = 40 * 40;
const MOVE_MS_PER_CELL = 240;
const DEATH_MS = 900;
const CAM_OFFSET = new THREE.Vector3(40, 42, 40);
/** Camera height for the top-down view (looks straight down, north up). */
const TOP_DOWN_HEIGHT = 60;

export interface ThreeRendererOptions {
  /** Top-down orthographic camera instead of the isometric one (3D view from above). */
  topDown?: boolean;
  /**
   * Eagerly load every non-lazy model on init (default true). Set to false
   * for the menu backdrop: models then load on demand for the units, items
   * and scenery actually on screen.
   */
  preloadModels?: boolean;
}
/** Top of the water surface plate (same height the old water box had). */
const WATER_SURFACE_Y = 0.06;
/** Height of the earth bank under water cells (visible at rounded corners). */
const WATER_BANK_HEIGHT = 0.035;

type AnyTexSource = HTMLCanvasElement | HTMLImageElement;
function makeCanvasTexture(canvas: AnyTexSource): THREE.CanvasTexture<AnyTexSource> {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWhiteTexture(): THREE.CanvasTexture<AnyTexSource> {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 4;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 4, 4);
  }
  return makeCanvasTexture(canvas);
}

/**
 * Visual ground height for a terrain cell. Tiles that are drawn as a low
 * floor with a model on top (door, portal, cauldron, forest) must use the
 * floor height for units, or a unit walking onto them would step up like a
 * staircase.
 */
function groundElevation(id: TerrainId | undefined): number {
  let base: TerrainId = id ?? 'floor';
  if (base === 'door' || base === 'portal' || base === 'cauldron' || base === 'forest') base = 'floor';
  if (base === 'rock' || base === 'vine' || base === 'blob') base = 'grass';
  return Math.max(0.06, TERRAIN[base]?.elevation ?? 0.1);
}

function ownerColor(state: GameState, owner: number): number {
  if (owner === 0) return 0x9a9a9a;
  return state.players.find((p) => p.id === owner)?.color ?? 0xffffff;
}

/** Blend a colour towards white (k = 0 keeps the colour, k = 1 is white). */
function blendTowardWhite(color: number, k: number): number {
  const r = Math.round(((color >> 16) & 0xff) * (1 - k) + 255 * k);
  const g = Math.round(((color >> 8) & 0xff) * (1 - k) + 255 * k);
  const b = Math.round((color & 0xff) * (1 - k) + 255 * k);
  return (r << 16) | (g << 8) | b;
}

interface ItemView {
  key: string;
  root: THREE.Group;
  sprite: THREE.Sprite | null;
  model: THREE.Object3D | null;
  spin: boolean;
  baseY: number;
  phase: number;
}

interface DoorView {
  group: THREE.Group;
  /** Hinged leaf node inside the arch model (null when the model has none). */
  leaf: THREE.Object3D | null;
  /** Current opening angle in radians (0 = closed). */
  angle: number;
  /** Target opening angle (0 or OPEN_RADIANS). */
  target: number;
}

const DOOR_OPEN_ANGLE = -1.85;

interface UnitView {
  unitId: number;
  kind: 'model' | 'sprite';
  key: string; // `${kind}:${defId}`
  assetKey: string | null;
  root: THREE.Group;
  sprite: THREE.Sprite | null;
  /** Fallback sprite is a pre-rendered snapshot of the 3D model (not pixel art). */
  snapshot: boolean;
  model: THREE.Object3D | null;
  mixer: THREE.AnimationMixer | null;
  actions: Map<string, THREE.AnimationAction>;
  /** Animation behaviour per slot: clip name. */
  clips: Record<string, string | undefined>;
  currentBase: string | null;
  oneShotName: string | null;
  oneShotUntil: number;
  /** Cloned model materials for owner tinting. */
  materials: THREE.MeshStandardMaterial[];
  tint: number;
  flying: boolean;
  dyingUntil: number;
  barsVisible: boolean;
  /** Performance timestamp when the unit was summoned (scale-in animation). */
  spawnAt: number;
  // Movement animation along a cell path.
  path: THREE.Vector3[];
  pathIndex: number;
  segFrom: THREE.Vector3;
  segStart: number;
  segDur: number;
  facing: number;
  targetFacing: number;
  // Health bar.
  barBg: THREE.Sprite;
  barFg: THREE.Sprite;
  healthRatio: number;
  barHeight: number;
  /** Icon of the item currently held (u.itemInUse), shown above the unit. */
  itemBadge: THREE.Sprite | null;
  badgeDefId: string | null;
  /** Name label shown while the Alt key is held. */
  nameSprite: THREE.Sprite;
  nameKey: string;
  /** True while a wall stands between the camera and the unit. */
  occluded: boolean;
  /** True while the semi-transparent "ghost" material state is applied. */
  ghosted: boolean;
  /** Meshes of the 3D model, used to switch render order for the ghost look. */
  modelMeshes: THREE.Mesh[];
}

export class ThreeRenderer implements GameView {
  private readonly topDown: boolean;
  private readonly preloadModels: boolean;
  private host: HTMLElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.OrthographicCamera | null = null;
  private tileMeshes = new Map<TerrainId, THREE.InstancedMesh>();
  /** Rounded water surface plates, one InstancedMesh per corner mask. */
  private waterMeshes: THREE.InstancedMesh[] = [];
  /** Low earth bank boxes under water cells (visible in rounded-off corners). */
  private waterBankMesh: THREE.InstancedMesh | null = null;
  private waterMaterial: THREE.MeshLambertMaterial | null = null;
  private waterBankMaterial: THREE.MeshLambertMaterial | null = null;
  private fogMesh: THREE.InstancedMesh | null = null;
  private reachMesh: THREE.InstancedMesh | null = null;
  private rangeMesh: THREE.InstancedMesh | null = null;
  private ringGeo: THREE.RingGeometry | null = null;
  private portalView: PortalView | null = null;
  private unitViews = new Map<number, UnitView>();
  private itemViews: (ItemView | undefined)[] = [];
  private rings: THREE.Mesh[] = [];
  private whiteTexture: THREE.CanvasTexture<AnyTexSource> | null = null;
  private texCache = new Map<string, THREE.CanvasTexture<AnyTexSource>>();
  private raycaster = new THREE.Raycaster();
  private tmpMatrix = new THREE.Matrix4();
  private tmpQuat = new THREE.Quaternion();
  private tmpPos = new THREE.Vector3();
  private tmpScale = new THREE.Vector3();
  private cameraRight = new THREE.Vector3();
  private resizeObserver: ResizeObserver | null = null;
  private wheelHandler: ((e: WheelEvent) => void) | null = null;
  private mapW = 36;
  private mapH = 36;
  private baseZoom = 1;
  private userZoom = 1;
  /** Continuous camera yaw in radians (0 = front, PI/2 = right, PI = back, 3PI/2 = left). */
  private camAngle = 0;
  /** Target camera yaw; the camera eases toward it each frame. */
  private camTargetAngle = 0;
  private lastState: GameState | null = null;
  private lastOpts: RenderOptions | null = null;
  /** Damage dealt in the event batch being processed (unitId -> killed). */
  private batchDamage = new Map<number, boolean>();
  private unsubscribeModels: (() => void) | null = null;
  private hdCancel: (() => void) | null = null;
  private lastTime = 0;
  private fx: Effects3D | null = null;
  private glowTexture: THREE.Texture | null = null;
  private pendingSpawn = new Map<number, number>();
  private decorInstances = new Map<string, { mesh: THREE.InstancedMesh; base: THREE.Matrix4 }>();
  private cauldronViews = new Map<number, CauldronView>();
  private doorViews = new Map<number, DoorView>();
  private fireViews = new Map<number, FireView>();
  private blobViews = new Map<number, BlobView>();
  private vineInstances: THREE.InstancedMesh[] = [];
  /** Stone bridge models, one per contiguous bridge run (keyed by run bounds). */
  private bridgeViews = new Map<string, THREE.Group>();

  constructor(options: ThreeRendererOptions = {}) {
    this.topDown = !!options.topDown;
    this.preloadModels = options.preloadModels !== false;
  }

  async init(host: HTMLElement): Promise<void> {
    this.host = host;

    const renderer = new THREE.WebGLRenderer({ antialias: false });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setClearColor(0x050508, 1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    host.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050508);
    scene.add(new THREE.AmbientLight(0xffffff, 0.52));
    const sun = new THREE.DirectionalLight(0xffffff, 1.75);
    // Light from the opposite side of the camera so cast shadows fall visibly on the map.
    sun.position.set(-11, 24, 13);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -24;
    sun.shadow.camera.right = 24;
    sun.shadow.camera.top = 24;
    sun.shadow.camera.bottom = -24;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 80;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.02;
    sun.shadow.camera.updateProjectionMatrix();
    scene.add(sun);
    scene.add(sun.target);
    this.scene = scene;

    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
    if (this.topDown) {
      // Straight down, map north (-Z) at the top of the screen.
      camera.up.set(0, 0, -1);
      camera.position.set(0, TOP_DOWN_HEIGHT, 0);
    } else {
      camera.position.copy(CAM_OFFSET);
    }
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    this.camera = camera;

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    for (const id of TERRAIN_IDS) {
      // Water is drawn as rounded flat plates on an earth bank instead of boxes.
      if (id === 'water') continue;
      const tex = this.getTexture(`tile:${id}`, () => tileCanvasWithBase(id, TERRAIN[id].color));
      const mat = new THREE.MeshLambertMaterial({ map: tex });
      const mesh = new THREE.InstancedMesh(boxGeo, mat, CAPACITY);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.tileIds = [] as number[];
      scene.add(mesh);
      this.tileMeshes.set(id, mesh);
    }

    // Rounded water: 16 flat plate variants (which corners curve away from
    // land) sharing one material, over a low earth bank box per water cell.
    const waterTex = this.getTexture('tile:water', () =>
      tileCanvasWithBase('water', TERRAIN.water.color),
    );
    this.waterMaterial = new THREE.MeshLambertMaterial({ map: waterTex });
    for (let mask = 0; mask < WATER_MASK_COUNT; mask++) {
      const geo = buildWaterTileGeometry(mask);
      const mesh = new THREE.InstancedMesh(geo, this.waterMaterial, CAPACITY);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.userData.tileIds = [] as number[];
      scene.add(mesh);
      this.waterMeshes.push(mesh);
    }
    const bankTex = this.getTexture('tile:waterbank', makeWaterBankTexture);
    this.waterBankMaterial = new THREE.MeshLambertMaterial({ map: bankTex });
    const bankMesh = new THREE.InstancedMesh(boxGeo, this.waterBankMaterial, CAPACITY);
    bankMesh.count = 0;
    bankMesh.frustumCulled = false;
    bankMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    bankMesh.castShadow = false;
    bankMesh.receiveShadow = true;
    bankMesh.userData.tileIds = [] as number[];
    scene.add(bankMesh);
    this.waterBankMesh = bankMesh;

    const fogMat = new THREE.MeshBasicMaterial({ color: 0x0d0d15 });
    this.fogMesh = new THREE.InstancedMesh(boxGeo, fogMat, CAPACITY);
    this.fogMesh.count = 0;
    this.fogMesh.frustumCulled = false;
    this.fogMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fogMesh.userData.tileIds = [] as number[];
    scene.add(this.fogMesh);

    const quadGeo = new THREE.PlaneGeometry(0.88, 0.88).rotateX(-Math.PI / 2);
    this.reachMesh = new THREE.InstancedMesh(
      quadGeo,
      new THREE.MeshBasicMaterial({ color: 0x60ff80, transparent: true, opacity: 0.3, depthWrite: false }),
      CAPACITY,
    );
    this.reachMesh.count = 0;
    this.reachMesh.frustumCulled = false;
    this.reachMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.reachMesh.renderOrder = 2;
    scene.add(this.reachMesh);

    this.rangeMesh = new THREE.InstancedMesh(
      quadGeo,
      new THREE.MeshBasicMaterial({ color: 0xffe060, transparent: true, opacity: 0.22, depthWrite: false }),
      CAPACITY,
    );
    this.rangeMesh.count = 0;
    this.rangeMesh.frustumCulled = false;
    this.rangeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rangeMesh.renderOrder = 2;
    scene.add(this.rangeMesh);

    this.ringGeo = new THREE.RingGeometry(0.4, 0.56, 28).rotateX(-Math.PI / 2);

    this.whiteTexture = makeWhiteTexture();
    this.glowTexture = makeGlowTexture();
    this.fx = new Effects3D(scene, this.glowTexture, this.ringGeo);

    this.applySize();
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.applySize());
      this.resizeObserver.observe(host);
    }
    window.addEventListener('resize', this.onWindowResize);
    this.wheelHandler = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      this.userZoom = Math.min(6, Math.max(0.6, this.userZoom * factor));
      this.applySize();
    };
    host.addEventListener('wheel', this.wheelHandler, { passive: false });

    this.lastTime = performance.now();
    renderer.setAnimationLoop(() => this.tick());

    // Snapshot images of the unit models: shown as the sprite fallback while
    // the glTF models are still loading, so no flat pixel sprite appears.
    await preloadUnitSnapshots(Object.values(UNIT_MODELS).map((m) => m.asset));

    // Start loading 3D models; when one arrives, redraw the current state.
    this.unsubscribeModels = modelLibrary.onChange(() => this.refresh());
    if (this.lastState) this.refresh();
    if (this.preloadModels) {
      void modelLibrary.loadAll().then(() => {
        (window as unknown as { __locModelsReady?: boolean }).__locModelsReady = true;
      });
    }

    // HD terrain/item art (CC0 Dungeon Crawl Stone Soup tiles); generated pixel
    // art stays as the fallback until the images arrive.
    this.hdCancel = onHdTilesLoaded(() => this.applyHdTextures());
    if (hdTilesLoaded()) this.applyHdTextures();
    void loadHdAssets();
  }

  /** Lazily create an InstancedMesh for a scenery model asset. */
  private decorInstance(assetKey: string): { mesh: THREE.InstancedMesh; base: THREE.Matrix4 } | null {
    const existing = this.decorInstances.get(assetKey);
    if (existing) return existing;
    if (!this.scene) return null;
    const asset = modelLibrary.get(assetKey);
    if (asset === undefined) {
      void modelLibrary.load(assetKey);
      return null;
    }
    if (!asset) return null;
    asset.scene.updateMatrixWorld(true);
    let source: THREE.Mesh | null = null;
    asset.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!source && m.isMesh) source = m;
    });
    const mesh0 = source as THREE.Mesh | null;
    if (!mesh0) return null;
    const inst = new THREE.InstancedMesh(
      mesh0.geometry,
      mesh0.material as THREE.Material | THREE.Material[],
      600,
    );
    inst.count = 0;
    inst.frustumCulled = false;
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(inst);
    const entry = { mesh: inst, base: mesh0.matrixWorld.clone() };
    this.decorInstances.set(assetKey, entry);
    return entry;
  }

  /** Deterministic per-cell pseudo-random value in [0, 1). */
  private static cellHash(n: number): number {
    const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return v - Math.floor(v);
  }

  /**
   * Stone bridges for river crossings. One KayKit Medieval bridge model spans
   * the whole run of `bridge` cells: aligned along the run, stretched to its
   * length and placed with its deck at the bridge terrain elevation. When the
   * run crosses water, the water plate and earth bank were drawn underneath
   * by the terrain loop.
   */
  private renderBridges(
    offX: number,
    offZ: number,
    runs: BridgeRun[],
    isRevealed: (x: number, y: number) => boolean,
  ): void {
    if (!this.scene) return;
    // KayKit's hex bridges are authored for a hex grid, so their length runs
    // diagonally in the source geometry: bridge_a along +60°, bridge_b along
    // -60° (in the XZ plane). An inner alignment group turns each variant so
    // its length lies along local +X and its width along local +Z; after that
    // both variants measure 2.00 long, 0.384 wide, 1.25 tall.
    const BRIDGE_ALIGN: Record<string, number> = {
      bridge_a: Math.PI / 3,
      bridge_b: -Math.PI / 3,
    };
    const MODEL_HEIGHT = 1.25;
    const MODEL_LENGTH = 2.0;
    const MODEL_WIDTH = 0.384;
    // The stone deck covers most of the road cell width.
    const TARGET_WIDTH = 0.88;
    const widthScale = TARGET_WIDTH / MODEL_WIDTH;
    const deckElev = Math.max(0.06, TERRAIN.bridge.elevation);
    const active = new Set<string>();
    runs.forEach((run, index) => {
      // Keep a bridge hidden until all of its cells are explored, otherwise the
      // model would stick out of the fog of war.
      if (!run.cells.every((cell) => isRevealed(cell.x, cell.y))) return;
      const key = `${run.x0},${run.y0},${run.x1},${run.y1},${run.horizontal ? 'h' : 'v'}`;
      let view = this.bridgeViews.get(key);
      if (!view) {
        const assetKey = index % 2 === 0 ? 'bridge_a' : 'bridge_b';
        const asset = modelLibrary.get(assetKey);
        if (asset === undefined) {
          void modelLibrary.load(assetKey);
          return;
        }
        if (!asset) return;
        const inner = cloneSkeleton(asset.scene) as THREE.Group;
        inner.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.frustumCulled = false;
        });
        inner.rotation.y = BRIDGE_ALIGN[assetKey] ?? 0;
        // Outer group: world placement, run direction and length/width scaling.
        view = new THREE.Group();
        view.add(inner);
        this.scene?.add(view);
        this.bridgeViews.set(key, view);
      }
      const length = (run.horizontal ? run.x1 - run.x0 + 1 : run.y1 - run.y0 + 1) + 0.12;
      const lengthScale = length / MODEL_LENGTH;
      const cx = (run.x0 + run.x1) / 2 - offX;
      const cz = (run.y0 + run.y1) / 2 - offZ;
      view.visible = true;
      view.position.set(cx, deckElev - MODEL_HEIGHT, cz);
      // Local +X is the bridge length: keep it along world X for east-west
      // runs and turn it onto world Z for north-south runs.
      view.rotation.y = run.horizontal ? 0 : Math.PI / 2;
      view.scale.set(lengthScale, 1, widthScale);
      active.add(key);
    });
    for (const [key, view] of this.bridgeViews) {
      if (!active.has(key)) view.visible = false;
    }
  }

  /** Place scenery models (trees, rocks, vines, cauldrons) and fire/blob views. */
  private renderDecor(
    state: GameState,
    offX: number,
    offZ: number,
    decorCells: {
      index: number;
      kind: 'forest' | 'cauldron' | 'door' | 'fire' | 'rock' | 'vine' | 'blob';
    }[],
  ): void {
    if (!this.scene) return;
    const w = state.width;
    type DecorInst = { x: number; y: number; z: number; angle: number; scale: number; tileId: number };
    const buckets = new Map<string, DecorInst[]>();
    const push = (
      assetKey: string,
      item: { x: number; y: number; z: number; angle: number; scale: number },
      tileId: number,
    ): void => {
      let list = buckets.get(assetKey);
      if (!list) {
        list = [];
        buckets.set(assetKey, list);
      }
      list.push({ ...item, tileId });
    };
    const cauldronCells: { index: number; x: number; y: number; z: number; angle: number }[] = [];
    const doorCells: { index: number; x: number; y: number; z: number; angle: number }[] = [];
    const fireCells: { index: number; x: number; y: number; z: number; level: number }[] = [];
    const blobCells: { index: number; x: number; y: number; z: number }[] = [];
    const vineCells: DecorInst[] = [];
    const isWallLike = (cx: number, cy: number): boolean => {
      if (cx < 0 || cy < 0 || cx >= w || cy >= state.height) return false;
      const t = state.terrain[cy * w + cx];
      return t === 'wall' || t === 'door';
    };
    for (const cell of decorCells) {
      const x = cell.index % w;
      const y = Math.floor(cell.index / w);
      const h1 = ThreeRenderer.cellHash(cell.index);
      const h2 = ThreeRenderer.cellHash(cell.index + 17);
      if (cell.kind === 'forest') {
        const assetKey = h1 < 0.5 ? 'tree_a' : 'tree_b';
        const ground = Math.max(0.06, TERRAIN.grass.elevation);
        push(
          assetKey,
          {
            x: x - offX,
            y: ground,
            z: y - offZ,
            angle: h2 * Math.PI * 2,
            scale: 0.85 + ThreeRenderer.cellHash(cell.index + 31) * 0.3,
          },
          cell.index,
        );
      } else if (cell.kind === 'rock') {
        const assetKey = h1 < 0.34 ? 'rock_1' : h1 < 0.67 ? 'rock_2' : 'rock_3';
        const ground = Math.max(0.06, TERRAIN.grass.elevation);
        push(
          assetKey,
          {
            x: x - offX,
            y: ground,
            z: y - offZ,
            angle: h2 * Math.PI * 2,
            scale: 0.82 + ThreeRenderer.cellHash(cell.index + 31) * 0.36,
          },
          cell.index,
        );
      } else if (cell.kind === 'vine') {
        const ground = Math.max(0.06, TERRAIN.grass.elevation);
        vineCells.push({
          x: x - offX,
          y: ground,
          z: y - offZ,
          angle: h2 * Math.PI * 2,
          scale: 0.92 + ThreeRenderer.cellHash(cell.index + 31) * 0.22,
          tileId: cell.index,
        });
      } else if (cell.kind === 'blob') {
        const ground = Math.max(0.06, TERRAIN.grass.elevation);
        blobCells.push({ index: cell.index, x: x - offX, y: ground, z: y - offZ });
      } else if (cell.kind === 'cauldron') {
        const ground = Math.max(0.06, TERRAIN.floor.elevation);
        cauldronCells.push({ index: cell.index, x: x - offX, y: ground, z: y - offZ, angle: h2 * Math.PI * 2 });
      } else if (cell.kind === 'fire') {
        const field = state.fires.find((f) => f.y * w + f.x === cell.index);
        const base = field?.base;
        const baseId: TerrainId = base && base !== 'fire' && base !== 'blob' && TERRAIN[base] ? base : 'floor';
        const ground = Math.max(0.06, TERRAIN[baseId].elevation);
        fireCells.push({ index: cell.index, x: x - offX, y: ground, z: y - offZ, level: field?.level ?? 1 });
      } else {
        // Door: the frame runs along the wall line (X when walls are left/right,
        // Z when walls are above/below on the grid).
        const ground = Math.max(0.06, TERRAIN.floor.elevation);
        const sideWalls = (isWallLike(x - 1, y) ? 1 : 0) + (isWallLike(x + 1, y) ? 1 : 0);
        const frontWalls = (isWallLike(x, y - 1) ? 1 : 0) + (isWallLike(x, y + 1) ? 1 : 0);
        const angle = sideWalls === 0 && frontWalls > 0 ? Math.PI / 2 : 0;
        doorCells.push({ index: cell.index, x: x - offX, y: ground, z: y - offZ, angle });
      }
    }
    // Doors: cloned wall_doorway model oriented along the adjacent walls; the
    // hinged leaf swings open when a living unit is on or next to the door.
    const activeDoors = new Set<number>();
    for (const d of doorCells) {
      let view = this.doorViews.get(d.index);
      if (!view) {
        const asset = modelLibrary.get('door_wall');
        if (asset === undefined) {
          void modelLibrary.load('door_wall');
          continue;
        }
        if (!asset) continue;
        const group = cloneSkeleton(asset.scene) as THREE.Group;
        group.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.frustumCulled = false;
        });
        const leaf = group.getObjectByName('wall_doorway_door') ?? null;
        view = { group, leaf, angle: 0, target: 0 };
        this.scene.add(group);
        this.doorViews.set(d.index, view);
      }
      const wx = d.index % w;
      const wy = Math.floor(d.index / w);
      const open = state.units.some(
        (u) => u.alive && distance(w, state.height, wx, wy, u.x, u.y) < 4,
      );
      view.target = open ? DOOR_OPEN_ANGLE : 0;
      view.group.visible = true;
      view.group.position.set(d.x, d.y, d.z);
      view.group.rotation.y = d.angle;
      activeDoors.add(d.index);
    }
    for (const [idx, view] of this.doorViews) {
      if (!activeDoors.has(idx)) view.group.visible = false;
    }
    // Burning cells: layered animated flames, embers, smoke and ground glow.
    if (this.glowTexture) {
      const activeFires = new Set<number>();
      for (const c of fireCells) {
        let view = this.fireViews.get(c.index);
        if (!view) {
          view = createFire(c.index, this.glowTexture);
          this.fireViews.set(c.index, view);
          this.scene.add(view.group);
        }
        view.group.visible = true;
        view.group.position.set(c.x, c.y, c.z);
        // Stronger fires (higher spell level) burn a little larger.
        view.group.scale.setScalar(0.9 + Math.min(0.45, Math.max(0, c.level - 1) * 0.09));
        activeFires.add(c.index);
      }
      for (const [idx, view] of this.fireViews) {
        if (!activeFires.has(idx)) view.group.visible = false;
      }
    }
    // Magical cauldrons: animated procedural models (brewing brew, bubbles, glow).
    if (this.glowTexture) {
      const activeCauldrons = new Set<number>();
      for (const c of cauldronCells) {
        let view = this.cauldronViews.get(c.index);
        if (!view) {
          view = createMagicalCauldron(this.glowTexture);
          this.cauldronViews.set(c.index, view);
          this.scene.add(view.group);
        }
        view.group.visible = true;
        view.group.position.set(c.x, c.y, c.z);
        view.group.rotation.y = c.angle;
        activeCauldrons.add(c.index);
      }
      for (const [idx, view] of this.cauldronViews) {
        if (!activeCauldrons.has(idx)) view.group.visible = false;
      }
    }
    // Gooey Blob slime puddles: swirling green goo with bubbles and glow.
    const activeBlobs = new Set<number>();
    for (const c of blobCells) {
      let view = this.blobViews.get(c.index);
      if (!view) {
        view = createBlobTile(c.index);
        this.blobViews.set(c.index, view);
        this.scene.add(view.group);
      }
      view.group.visible = true;
      view.group.position.set(c.x, c.y, c.z);
      activeBlobs.add(c.index);
    }
    for (const [idx, view] of this.blobViews) {
      if (!activeBlobs.has(idx)) view.group.visible = false;
    }

    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const activeKeys = new Set<string>();
    for (const [assetKey, list] of buckets) {
      const inst = this.decorInstance(assetKey);
      if (!inst) continue;
      activeKeys.add(assetKey);
      const count = Math.min(list.length, 600);
      for (let i = 0; i < count; i++) {
        const it = list[i];
        q.setFromAxisAngle(up, it.angle);
        this.tmpPos.set(it.x, it.y, it.z);
        this.tmpScale.set(it.scale, it.scale, it.scale);
        this.tmpMatrix.compose(this.tmpPos, q, this.tmpScale).multiply(inst.base);
        inst.mesh.setMatrixAt(i, this.tmpMatrix);
      }
      inst.mesh.count = count;
      inst.mesh.userData.tileIds = list.slice(0, count).map((it) => it.tileId);
      inst.mesh.instanceMatrix.needsUpdate = true;
      inst.mesh.boundingSphere = null;
      inst.mesh.visible = count > 0;
    }
    for (const [assetKey, inst] of this.decorInstances) {
      if (!activeKeys.has(assetKey)) {
        inst.mesh.count = 0;
        inst.mesh.visible = false;
        inst.mesh.userData.tileIds = [];
      }
    }

    // Tangle-vine thickets: procedural merged geometry in two instanced variants.
    const variants = getVineVariants();
    const vineByVariant: DecorInst[][] = variants.map(() => []);
    for (const v of vineCells) {
      const idx = Math.min(variants.length - 1, Math.floor(ThreeRenderer.cellHash(v.tileId + 53) * variants.length));
      vineByVariant[idx].push(v);
    }
    for (let vi = 0; vi < variants.length; vi++) {
      let inst = this.vineInstances[vi];
      if (!inst) {
        const variant = variants[vi];
        inst = new THREE.InstancedMesh(variant.geometry, variant.materials, 600);
        inst.count = 0;
        inst.frustumCulled = false;
        inst.castShadow = true;
        inst.receiveShadow = true;
        inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.scene.add(inst);
        this.vineInstances[vi] = inst;
      }
      const list = vineByVariant[vi];
      const count = Math.min(list.length, 600);
      for (let i = 0; i < count; i++) {
        const it = list[i];
        q.setFromAxisAngle(up, it.angle);
        this.tmpPos.set(it.x, it.y, it.z);
        this.tmpScale.set(it.scale, it.scale, it.scale);
        this.tmpMatrix.compose(this.tmpPos, q, this.tmpScale);
        inst.setMatrixAt(i, this.tmpMatrix);
      }
      inst.count = count;
      inst.userData.tileIds = list.slice(0, count).map((it) => it.tileId);
      inst.instanceMatrix.needsUpdate = true;
      inst.boundingSphere = null;
      inst.visible = count > 0;
    }
  }

  /** Swap tile and item textures to the HD images once they are loaded. */
  private applyHdTextures(): void {
    if (!this.scene) return;
    for (const id of TERRAIN_IDS) {
      const img = hdTileImage(id, 128);
      const mat =
        id === 'water'
          ? this.waterMaterial
          : (this.tileMeshes.get(id)?.material as THREE.MeshLambertMaterial | undefined);
      if (!img || !mat) continue;
      const old = this.texCache.get(`tile:${id}`);
      const tex = makeCanvasTexture(img);
      this.texCache.set(`tile:${id}`, tex);
      mat.map = tex;
      mat.needsUpdate = true;
      if (old && old !== tex) old.dispose();
    }
    // Recreate map item views so fallback sprite icons pick up HD art.
    this.clearItemViews();
    this.refresh();
  }

  private disposeItemView(iv: ItemView): void {
    if (this.scene) this.scene.remove(iv.root);
    if (iv.sprite) {
      (iv.sprite.material as THREE.SpriteMaterial).dispose();
    }
    iv.root.clear();
  }

  private clearItemViews(): void {
    for (const iv of this.itemViews) {
      if (iv) this.disposeItemView(iv);
    }
    this.itemViews = [];
  }

  private createItemView(
    key: string,
    defId: string,
    artKey: ItemArtKey,
    modelDef: { asset: string; scale?: number; spin?: boolean } | null,
    modelAsset: ReturnType<typeof modelLibrary.get>,
  ): ItemView {
    const root = new THREE.Group();
    this.scene?.add(root);
    let model: THREE.Object3D | null = null;
    let sprite: THREE.Sprite | null = null;
    const useModel = !!modelDef && !!modelAsset;
    if (useModel && modelDef && modelAsset) {
      const clone = cloneSkeleton(modelAsset.scene) as THREE.Group;
      const sc = modelDef.scale ?? 1;
      clone.scale.multiplyScalar(sc);
      clone.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.frustumCulled = false;
        }
      });
      root.add(clone);
      model = clone;
    } else {
      sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.itemTexture(artKey),
          transparent: true,
          alphaTest: 0.05,
          depthWrite: false,
        }),
      );
      sprite.scale.set(0.65, 0.65, 1);
      sprite.position.y = 0.32;
      sprite.renderOrder = 8;
      root.add(sprite);
    }
    void defId;
    return {
      key,
      root,
      sprite,
      model,
      spin: modelDef?.spin ?? true,
      baseY: 0,
      phase: Math.random() * Math.PI * 2,
    };
  }

  private itemTexture(key: ItemArtKey): THREE.CanvasTexture<AnyTexSource> {
    const img = hdItemImage(key);
    if (img) return this.getTexture(`itemhd:${key}`, () => img);
    return this.getTexture(`item:${key}`, () => itemCanvas(key));
  }

  private refresh(): void {
    if (this.lastState && this.lastOpts) this.render(this.lastState, this.lastOpts);
  }

  private tick(): void {
    if (!this.scene || !this.camera || !this.renderer) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.updateUnits(now, dt);
    this.animateItems(now, dt);
    for (const view of this.cauldronViews.values()) {
      if (view.group.visible) view.update(now, dt);
    }
    for (const view of this.fireViews.values()) {
      if (view.group.visible) view.update(now, dt);
    }
    for (const view of this.blobViews.values()) {
      if (view.group.visible) view.update(now, dt);
    }
    this.fx?.update(now, dt);
    if (this.portalView && this.portalView.group.visible) this.portalView.update(now, dt);
    this.updateCameraRotation(dt);
    this.updateDoors(dt);
    this.renderer.render(this.scene, this.camera);
  }

  /** Gentle hover and slow spin for items lying on the map. */
  private animateItems(now: number, dt: number): void {
    for (const iv of this.itemViews) {
      if (!iv || !iv.root.visible) continue;
      iv.root.position.y = iv.baseY + 0.03 + Math.sin(now / 520 + iv.phase) * 0.04;
      if (iv.spin) iv.root.rotation.y += dt * 0.9;
      void now;
    }
  }

  /** Per-frame update: movement interpolation, facing, animation mixers, bars. */
  private updateUnits(now: number, dt: number): void {
    if (!this.camera) return;
    this.camera.updateMatrixWorld();
    this.cameraRight.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
    for (const view of this.unitViews.values()) {
      const root = view.root;
      // Movement animation along the path, cell by cell.
      let moving = false;
      if (view.pathIndex < view.path.length) {
        const target = view.path[view.pathIndex];
        if (view.segDur <= 0) {
          root.position.copy(target);
          view.pathIndex++;
          if (view.pathIndex < view.path.length) this.startSegment(view, now);
          else {
            view.path = [];
            view.pathIndex = 0;
          }
        } else {
          const t = Math.min(1, Math.max(0, (now - view.segStart) / view.segDur));
          const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          root.position.set(
            view.segFrom.x + (target.x - view.segFrom.x) * ease,
            view.segFrom.y + (target.y - view.segFrom.y) * ease,
            view.segFrom.z + (target.z - view.segFrom.z) * ease,
          );
          if (t >= 1) {
            root.position.copy(target);
            view.pathIndex++;
            if (view.pathIndex < view.path.length) this.startSegment(view, now);
            else {
              view.path = [];
              view.pathIndex = 0;
            }
          } else {
            moving = true;
          }
        }
      }
      // Facing smoothing.
      let diff = view.targetFacing - view.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > 0.001) {
        view.facing += diff * Math.min(1, dt * 14);
        root.rotation.y = view.facing;
      }

      // Summon scale-in with a small overshoot.
      if (view.spawnAt > 0) {
        const st = Math.min(1, Math.max(0, (now - view.spawnAt) / 480));
        if (st >= 1) {
          view.spawnAt = 0;
          root.scale.setScalar(1);
        } else {
          const c1 = 1.70158;
          const c3 = c1 + 1;
          const e = 1 + c3 * Math.pow(st - 1, 3) + c1 * Math.pow(st - 1, 2);
          root.scale.setScalar(Math.max(0.05, 0.12 + 0.88 * e));
        }
      }

      if (view.mixer) {
        // One-shot animations finish and fall back to idle/walk.
        if (view.oneShotName && now >= view.oneShotUntil) {
          view.oneShotName = null;
          this.setBaseClip(view, moving ? 'walk' : 'idle');
        }
        if (!view.oneShotName) {
          this.setBaseClip(view, moving ? 'walk' : 'idle');
        }
        view.mixer.update(dt);
      }

      // Health bar follows the root.
      const p = root.position;
      const barY = p.y + view.barHeight;
      view.barBg.visible = view.barsVisible;
      view.barBg.position.set(p.x, barY, p.z);
      const ratio = view.healthRatio;
      view.barFg.visible = view.barsVisible && ratio > 0;
      view.barFg.position.set(
        p.x + this.cameraRight.x * (0.45 * (ratio - 1)),
        barY,
        p.z + this.cameraRight.z * (0.45 * (ratio - 1)),
      );

      // Icon of the item in use floats above the health bar.
      const badge = view.itemBadge;
      if (badge) {
        const defId = view.barsVisible ? view.badgeDefId : null;
        const img = defId ? hdItemIcon(defId) : null;
        const def = defId ? ITEMS[defId] : undefined;
        const tex = img
          ? this.getTexture(`badge:${defId}`, () => img)
          : def
            ? this.itemTexture(itemArtKey(def))
            : null;
        if (defId && tex) {
          const mat = badge.material as THREE.SpriteMaterial;
          if (mat.map !== tex) {
            mat.map = tex;
            mat.needsUpdate = true;
          }
          mat.color.setHex(defId.startsWith('magic_') ? 0xffd870 : 0xffffff);
          badge.visible = true;
          badge.position.set(p.x, barY + 0.42, p.z);
        } else {
          badge.visible = false;
        }
      }

      // Hidden behind a wall: the unit itself shows through semi-transparently.
      this.applyGhost(view, view.barsVisible && view.occluded);
      if (view.ghosted && view.sprite) {
        const smat = view.sprite.material as THREE.SpriteMaterial;
        smat.opacity = 0.45 * (0.75 + 0.25 * Math.sin(now / 260));
      }

      // Name label (held Alt): follows the unit above badge / bar.
      const nameSprite = view.nameSprite;
      const showNames = !!this.lastOpts?.showNames && view.barsVisible;
      if (showNames) {
        const label = view.nameKey;
        if (label && nameSprite.material.map) {
          const lift = badge && badge.visible ? 0.78 : 0.36;
          nameSprite.visible = true;
          nameSprite.position.set(p.x, barY + lift, p.z);
          const canvas = nameSprite.material.map.image as HTMLCanvasElement | undefined;
          const aspect = canvas && canvas.height > 0 ? canvas.width / canvas.height : 4;
          const h = 0.34;
          nameSprite.scale.set(h * aspect, h, 1);
        } else {
          nameSprite.visible = false;
        }
      } else {
        nameSprite.visible = false;
      }

      // Remove finished death animations.
      if (view.dyingUntil > 0 && now > view.dyingUntil) {
        view.dyingUntil = 0;
        view.root.visible = false;
        view.barBg.visible = false;
        view.barFg.visible = false;
        if (view.itemBadge) view.itemBadge.visible = false;
        view.nameSprite.visible = false;
        this.applyGhost(view, false);
      }
    }
    // Selection / engaged rings follow the animated unit positions.
    for (const ring of this.rings) {
      const uid = ring.userData.unitId as number | undefined;
      if (uid === undefined || !ring.visible) continue;
      const view = this.unitViews.get(uid);
      if (!view) continue;
      const p = view.root.position;
      ring.position.set(p.x, p.y - (view.flying ? 1.0 : 0) + 0.08, p.z);
    }
  }

  private onWindowResize = (): void => {
    this.applySize();
  };

  private getTexture(key: string, build: () => AnyTexSource): THREE.CanvasTexture<AnyTexSource> {
    let tex = this.texCache.get(key);
    if (!tex) {
      tex = makeCanvasTexture(build());
      this.texCache.set(key, tex);
    }
    return tex;
  }

  private applySize(): void {
    if (!this.host || !this.renderer || !this.camera) return;
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h);
    const aspect = w / h;
    const halfH = 26;
    const cam = this.camera;
    cam.top = halfH;
    cam.bottom = -halfH;
    cam.left = -halfH * aspect;
    cam.right = halfH * aspect;
    // Compute the fit zoom with the camera looking at the map centre.
    const off = this.cameraOffset();
    cam.position.set(off.x, off.y, off.z);
    cam.lookAt(0, 0, 0);
    cam.zoom = 1;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.fitZoom();
    this.updateCamera();
  }

  /** Place the camera: look at the map centre, or at the selected unit when zoomed in. */
  private updateCamera(): void {
    const cam = this.camera;
    if (!cam) return;
    let fx = 0;
    let fy = 0;
    let fz = 0;
    if (this.userZoom > 1.2 && this.lastState && this.lastOpts?.selectedUnitId != null) {
      const sel = this.lastState.units.find((u) => u.id === this.lastOpts!.selectedUnitId && u.alive);
      if (sel) {
        fx = sel.x - (this.mapW - 1) / 2;
        fz = sel.y - (this.mapH - 1) / 2;
        fy = 0.4;
      }
    }
    const off = this.cameraOffset();
    cam.position.set(fx + off.x, fy + off.y, fz + off.z);
    cam.lookAt(fx, fy, fz);
    cam.zoom = this.baseZoom * this.userZoom;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  /** Camera offset for the current yaw (front -> right -> back -> left). */
  private cameraOffset(): THREE.Vector3 {
    if (this.topDown) return new THREE.Vector3(0, TOP_DOWN_HEIGHT, 0);
    const theta = this.camAngle;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    return new THREE.Vector3(
      CAM_OFFSET.x * c + CAM_OFFSET.z * s,
      CAM_OFFSET.y,
      -CAM_OFFSET.x * s + CAM_OFFSET.z * c,
    );
  }

  /** Rotate the camera one quarter turn clockwise (dir=1) or counter-clockwise. */
  rotateView(dir: 1 | -1): void {
    // The top-down view is fixed north-up: no rotation.
    if (this.topDown) return;
    this.camTargetAngle += dir * (Math.PI / 2);
  }

  /** Ease the camera toward the target yaw; called every animation frame. */
  private updateCameraRotation(dt: number): void {
    if (this.topDown) return;
    const diff = this.camTargetAngle - this.camAngle;
    if (Math.abs(diff) < 0.0005) {
      if (this.camAngle !== this.camTargetAngle) {
        this.camAngle = this.camTargetAngle;
        this.updateCamera();
        this.updatePortalOrientation();
      }
      return;
    }
    // Critically-damped exponential ease (~0.25 s to settle).
    const k = 1 - Math.exp(-dt * 11);
    this.camAngle += diff * k;
    if (Math.abs(this.camTargetAngle - this.camAngle) < 0.002) this.camAngle = this.camTargetAngle;
    this.updateCamera();
    this.updatePortalOrientation();
  }

  /** Ease door leaves toward their open/closed target angle. */
  private updateDoors(dt: number): void {
    const k = 1 - Math.exp(-dt * 10);
    for (const view of this.doorViews.values()) {
      if (!view.group.visible || !view.leaf) continue;
      const diff = view.target - view.angle;
      if (Math.abs(diff) < 0.0005) {
        if (view.angle !== view.target) view.angle = view.target;
      } else {
        view.angle += diff * k;
        if (Math.abs(view.target - view.angle) < 0.002) view.angle = view.target;
      }
      view.leaf.rotation.y = view.angle;
    }
  }

  viewAngle(): number {
    if (this.topDown) return 0;
    const q = Math.round(this.camTargetAngle / (Math.PI / 2));
    return ((q % 4) + 4) % 4;
  }

  private updatePortalOrientation(): void {
    if (!this.portalView) return;
    this.portalView.group.rotation.y = this.camAngle;
  }

  /**
   * Whether a wall stands between the camera and this cell for the current
   * camera quarter turn. Only walls are tall enough to hide a unit.
   */
  private isOccludedByWall(state: GameState, x: number, y: number): boolean {
    // From straight above a wall only covers its own cell: nothing is hidden.
    if (this.topDown) return false;
    const theta = this.camAngle;
    const ox = Math.cos(theta) + Math.sin(theta);
    const oz = Math.cos(theta) - Math.sin(theta);
    const sx = Math.sign(Math.round(ox * 1000));
    const sz = Math.sign(Math.round(oz * 1000));
    if (sx === 0 && sz === 0) return false;
    const w = state.width;
    const h = state.height;
    const cells: [number, number][] = [
      [sx, sz],
      [sx, 0],
      [0, sz],
      [sx * 2, sz * 2],
    ];
    for (const [dx, dy] of cells) {
      const cx = ((x + dx) % w + w) % w;
      const cy = ((y + dy) % h + h) % h;
      if (state.terrain[cy * w + cx] === 'wall') return true;
    }
    return false;
  }

  /**
   * Semi-transparent "ghost" state for a unit hidden behind a wall: the real
   * 3D model (or fallback sprite) is drawn over the wall with depth testing
   * disabled so the unit itself shows through instead of a flat silhouette.
   */
  private applyGhost(view: UnitView, ghost: boolean): void {
    if (view.ghosted === ghost) return;
    view.ghosted = ghost;
    if (view.kind === 'model') {
      for (const mat of view.materials) {
        mat.transparent = ghost;
        mat.opacity = ghost ? 0.42 : 1;
        mat.depthTest = !ghost;
        mat.depthWrite = !ghost;
        mat.needsUpdate = true;
      }
      for (const mesh of view.modelMeshes) {
        mesh.renderOrder = ghost ? 9 : 0;
      }
    } else if (view.sprite) {
      const mat = view.sprite.material as THREE.SpriteMaterial;
      mat.depthTest = !ghost;
      view.sprite.renderOrder = ghost ? 9 : 10;
      if (!ghost) mat.opacity = 1;
    }
  }

  /** Compute the zoom at which the whole map fits the viewport. */
  private fitZoom(): void {
    if (!this.camera) return;
    const hx = this.mapW / 2;
    const hz = this.mapH / 2;
    const v = new THREE.Vector3();
    let maxAbs = 0;
    for (const x of [-hx, hx]) {
      for (const z of [-hz, hz]) {
        for (const y of [-0.1, 1.6, 3]) {
          v.set(x, y, z).project(this.camera);
          maxAbs = Math.max(maxAbs, Math.abs(v.x), Math.abs(v.y));
        }
      }
    }
    this.baseZoom = maxAbs > 0 ? 0.94 / maxAbs : 1;
  }

  // -------------------------------------------------------------------------
  // Unit views
  // -------------------------------------------------------------------------

  private createView(
    u: { id: number; kind: 'wizard' | 'creature'; defId: string },
  ): UnitView | null {
    if (!this.scene || !this.whiteTexture) return null;
    const unitModel = UNIT_MODELS[u.kind === 'wizard' ? 'wizard' : u.defId];
    const asset = unitModel ? modelLibrary.get(unitModel.asset) : null;
    // Lazy assets are requested on first need; onChange() re-renders and upgrades the view.
    if (unitModel && asset === undefined) void modelLibrary.load(unitModel.asset);
    const useModel = !!unitModel && !!asset;

    const root = new THREE.Group();
    this.scene.add(root);

    const barBg = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.whiteTexture, color: 0x101010, depthTest: false }),
    );
    barBg.scale.set(0.9, 0.1, 1);
    barBg.renderOrder = 11;
    const barFg = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.whiteTexture, depthTest: false }),
    );
    barFg.scale.set(0.9, 0.09, 1);
    barFg.renderOrder = 12;
    this.scene.add(barBg, barFg);

    const itemBadge = new THREE.Sprite(
      new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.05, depthTest: false, depthWrite: false }),
    );
    itemBadge.scale.set(0.52, 0.52, 1);
    itemBadge.renderOrder = 13;
    itemBadge.visible = false;
    this.scene.add(itemBadge);

    const nameSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false }),
    );
    nameSprite.scale.set(1, 0.3, 1);
    nameSprite.renderOrder = 14;
    nameSprite.visible = false;
    this.scene.add(nameSprite);

    const view: UnitView = {
      unitId: u.id,
      kind: useModel ? 'model' : 'sprite',
      key: `${u.kind}:${u.defId}`,
      assetKey: useModel ? unitModel!.asset : null,
      root,
      sprite: null,
      snapshot: false,
      model: null,
      mixer: null,
      actions: new Map(),
      clips: {},
      currentBase: null,
      oneShotName: null,
      oneShotUntil: 0,
      materials: [],
      tint: 0xffffff,
      flying: false,
      dyingUntil: 0,
      barsVisible: false,
      spawnAt: 0,
      path: [],
      pathIndex: 0,
      segFrom: new THREE.Vector3(),
      segStart: 0,
      segDur: 0,
      facing: 0,
      targetFacing: 0,
      barBg,
      barFg,
      healthRatio: 1,
      barHeight: useModel ? 1.55 : 1.4,
      itemBadge,
      badgeDefId: null,
      nameSprite,
      nameKey: '',
      occluded: false,
      ghosted: false,
      modelMeshes: [],
    };

    if (useModel && asset) {
      const scale = unitModel!.scale ?? 1;
      const clone = cloneSkeleton(asset.scene) as THREE.Group;
      clone.scale.multiplyScalar(scale);
      const materials: THREE.MeshStandardMaterial[] = [];
      clone.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const srcMat = mesh.material as THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[];
        if (Array.isArray(srcMat)) {
          mesh.material = srcMat.map((m) => this.cloneMaterial(m, materials));
        } else {
          mesh.material = this.cloneMaterial(srcMat, materials);
        }
        mesh.castShadow = true;
        mesh.receiveShadow = false;
        mesh.frustumCulled = false;
      });
      root.add(clone);
      view.model = clone;
      view.materials = materials;
      clone.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) view.modelMeshes.push(mesh);
      });
      view.mixer = new THREE.AnimationMixer(clone);
      view.clips = asset.def.clips as Record<string, string | undefined>;
      for (const slot of ['idle', 'walk', 'attack', 'hit', 'death', 'cast']) {
        const name = view.clips[slot];
        if (!name) continue;
        const clip = asset.animations.find((c) => c.name === name);
        if (clip) view.actions.set(name, view.mixer.clipAction(clip));
      }
      view.barHeight = 1.55 * Math.max(0.75, Math.min(1.4, scale));
      this.setBaseClip(view, 'idle');
    } else {
      const snapshotTex = unitModel ? unitSnapshotTexture(unitModel.asset) : null;
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map:
            snapshotTex ??
            this.getTexture(`unit:${u.kind}:${u.defId}`, () => unitCanvas(u.kind, u.defId)),
          transparent: true,
          alphaTest: 0.05,
          depthWrite: false,
        }),
      );
      sprite.scale.set(1.35, 1.35, 1);
      sprite.position.y = 0.7;
      sprite.renderOrder = 10;
      root.add(sprite);
      view.sprite = sprite;
      view.snapshot = !!snapshotTex;
    }

    this.unitViews.set(u.id, view);
    return view;
  }

  private cloneMaterial(src: THREE.Material, sink: THREE.MeshStandardMaterial[]): THREE.Material {
    const mat = (src as THREE.MeshStandardMaterial).clone();
    sink.push(mat);
    return mat;
  }

  private setBaseClip(view: UnitView, slot: 'idle' | 'walk'): void {
    if (!view.mixer) return;
    const name = view.clips[slot] ?? view.clips.idle;
    if (!name) return;
    const action = this.actionFor(view, name);
    if (!action) return;
    if (view.currentBase === name) return;
    const prevName = view.currentBase;
    action.enabled = true;
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.clampWhenFinished = false;
    action.reset();
    action.setEffectiveTimeScale(1);
    action.setEffectiveWeight(1);
    action.fadeIn(0.15);
    action.play();
    if (prevName && prevName !== name) {
      const prev = view.actions.get(prevName);
      if (prev) prev.fadeOut(0.15);
    }
    view.currentBase = name;
  }

  private actionFor(view: UnitView, name: string): THREE.AnimationAction | null {
    if (!view.mixer) return null;
    let action = view.actions.get(name);
    if (action) return action;
    const asset = view.assetKey ? modelLibrary.get(view.assetKey) : null;
    if (!asset) return null;
    const clip = asset.animations.find((c) => c.name === name);
    if (!clip) return null;
    action = view.mixer.clipAction(clip);
    view.actions.set(name, action);
    return action;
  }

  private playOneShot(view: UnitView, slot: 'attack' | 'hit' | 'death' | 'cast', now: number): void {
    if (!view.mixer) return;
    const name = view.clips[slot];
    if (!name) return;
    // Avoid restarting the same reaction twice (melee + damage events for one hit).
    if (view.oneShotName === name && now < view.oneShotUntil - 50) return;
    if (slot === 'death' && view.dyingUntil > 0) return;
    const action = this.actionFor(view, name);
    if (!action) return;
    const prevBase = view.currentBase;
    action.enabled = true;
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.reset();
    action.setEffectiveTimeScale(1);
    action.setEffectiveWeight(1);
    action.fadeIn(0.08);
    action.play();
    if (prevBase && prevBase !== name) {
      const prev = view.actions.get(prevBase);
      if (prev) prev.fadeOut(0.08);
      view.currentBase = null;
    }
    const clip = action.getClip();
    const durationMs = Math.max(300, clip.duration * 1000);
    view.oneShotName = name;
    view.oneShotUntil = now + (slot === 'death' ? Math.max(durationMs, DEATH_MS) : durationMs);
  }

  private faceToward(view: UnitView, target: UnitView): void {
    const dx = target.root.position.x - view.root.position.x;
    const dz = target.root.position.z - view.root.position.z;
    if (Math.abs(dx) < 0.001 && Math.abs(dz) < 0.001) return;
    view.targetFacing = Math.atan2(dx, dz);
  }

  /** World position of a map cell (cell centres are integer world coordinates). */
  private cellWorld(state: GameState, x: number, y: number, flying: boolean): THREE.Vector3 {
    const w = state.width;
    const h = state.height;
    const tile = state.terrain[y * w + x];
    const elev = groundElevation(tile);
    return new THREE.Vector3(x - (w - 1) / 2, elev + (flying ? 1.0 : 0), y - (h - 1) / 2);
  }

  /** Append waypoints to a unit's movement path (or start it when idle). */
  private enqueuePath(view: UnitView, pts: THREE.Vector3[], now: number): void {
    if (pts.length === 0) return;
    const idle = view.pathIndex >= view.path.length;
    if (idle) {
      view.path = pts;
      view.pathIndex = 0;
      this.startSegment(view, now);
    } else {
      view.path.push(...pts);
    }
  }

  /** Begin the current path segment: duration from its length, facing toward it. */
  private startSegment(view: UnitView, now: number): void {
    const target = view.path[view.pathIndex];
    if (!target) return;
    view.segFrom.copy(view.root.position);
    const dx = target.x - view.segFrom.x;
    const dz = target.z - view.segFrom.z;
    const dist = view.segFrom.distanceTo(target);
    view.segStart = now;
    view.segDur = dist < 0.001 ? 0 : Math.max(MOVE_MS_PER_CELL * 0.6, dist * MOVE_MS_PER_CELL);
    if (Math.hypot(dx, dz) > 0.001) {
      view.targetFacing = Math.atan2(dx, dz);
    }
  }

  /** World position of a unit (its animated root, or its cell). */
  private unitWorld(state: GameState, unitId: number): THREE.Vector3 | null {
    const view = this.unitViews.get(unitId);
    if (view) return view.root.position.clone();
    const u = state.units.find((x) => x.id === unitId);
    if (!u) return null;
    return this.cellWorld(state, u.x, u.y, u.flying);
  }

  /** Spawn visual effects for a cast spell (projectiles, bursts, auras...). */
  private spawnSpellFx(ev: Extract<GameEvent, { type: 'spell' }>, now: number): void {
    const st = this.lastState;
    const fx = this.fx;
    if (!st || !fx) return;
    const casterFeet = this.unitWorld(st, ev.unitId) ?? this.cellWorld(st, 0, 0, false);
    const caster = casterFeet.clone().add(new THREE.Vector3(0, 0.55, 0));
    const hasTarget = ev.tx !== undefined && ev.ty !== undefined;
    const targetFeet = hasTarget ? this.cellWorld(st, ev.tx!, ev.ty!, false) : casterFeet.clone();
    const target = targetFeet.clone().add(new THREE.Vector3(0, 0.55, 0));
    const spell = SPELLS[ev.spellId];
    const id = ev.spellId;

    // Small cast ring under the caster for every spell.
    fx.shockwave(casterFeet, 0x9f8fff, { from: 0.15, to: 0.95, duration: 450, opacity: 0.55 });

    if (spell && (spell.category === 'summon' || spell.category === 'dragon')) {
      fx.aura(caster, 0xffe070, 520);
      return;
    }
    switch (id) {
      case 'magic_bolt': {
        // Hurt reaction waits for the bolt to land (damage info from the batch).
        const victim = hasTarget ? st.units.find((u) => u.x === ev.tx && u.y === ev.ty) : undefined;
        const victimKilled = victim ? this.batchDamage.get(victim.id) : undefined;
        const boltDir = targetFeet.clone().sub(casterFeet).setY(0);
        fx.projectile(caster, target, 0x66ccff, () => {
          fx.burst(target, 0x66ccff, { count: 12, speed: 1.8, life: 600, size: 0.4, color2: 0xffffff });
          fx.flash(target, 0x66ccff, 2.0, 300);
          fx.shockwave(targetFeet, 0x66ccff, { from: 0.2, to: 1.4, duration: 450 });
          if (victim && victimKilled !== undefined) {
            this.spawnHurtFx(victim.id, victimKilled, boltDir);
          }
        });
        break;
      }
      case 'magic_lightning':
        fx.lightning(caster, target, 0x8fd8ff);
        break;
      case 'magic_attack':
        fx.shockwave(targetFeet, 0xc050ff, { from: 0.25, to: 2.0, duration: 600 });
        fx.burst(target, 0xc050ff, { count: 16, speed: 2.0, life: 700, size: 0.42, color2: 0xffffff });
        fx.flash(target, 0xc050ff, 2.2, 340);
        break;
      case 'curse':
        fx.shockwave(targetFeet, 0x7a30ff, { from: 0.2, to: 1.5, duration: 750 });
        fx.burst(target, 0x7a30ff, { count: 12, speed: 1.0, life: 800, gravity: -0.4, size: 0.4, color2: 0x301050 });
        fx.flash(target, 0x9a50ff, 1.6, 450);
        break;
      case 'subversion':
        fx.shockwave(targetFeet, 0xff60c0, { from: 0.2, to: 1.6, duration: 700 });
        fx.burst(target, 0xff60c0, { count: 12, speed: 1.2, life: 750, gravity: -0.5, size: 0.38, color2: 0xffffff });
        break;
      case 'magic_fire':
        fx.flames(targetFeet, 0xff7020);
        break;
      case 'gooey_blob':
        fx.shockwave(targetFeet, 0x80e040, { from: 0.2, to: 1.7, duration: 650 });
        fx.burst(target, 0x80e040, { count: 14, speed: 1.5, life: 700, gravity: -2.6, size: 0.42, color2: 0xc050ff });
        break;
      case 'tangle_vine':
        fx.shockwave(targetFeet, 0x40d060, { from: 0.3, to: 2.8, duration: 850, opacity: 0.8 });
        fx.burst(target, 0x40d060, { count: 16, speed: 1.3, life: 900, gravity: -1.0, size: 0.36, color2: 0x1f8f4f });
        break;
      case 'flood':
        fx.shockwave(targetFeet, 0x40a0ff, { from: 0.3, to: 2.8, duration: 850, opacity: 0.8 });
        fx.burst(target, 0x40a0ff, { count: 16, speed: 1.2, life: 850, gravity: -1.6, size: 0.36, color2: 0x8fd8ff });
        break;
      case 'magic_shield':
        fx.aura(casterFeet.clone().add(new THREE.Vector3(0, 0.6, 0)), 0xffd040, 1100);
        fx.shockwave(casterFeet, 0xffd040, { from: 0.3, to: 1.4, duration: 700 });
        break;
      case 'magic_eye':
        fx.shockwave(targetFeet, 0x30d0e0, { from: 0.15, to: 1.3, duration: 650 });
        fx.flash(target, 0x30d0e0, 1.8, 420);
        fx.burst(target, 0x30d0e0, { count: 8, speed: 0.9, life: 700, gravity: -0.6, size: 0.32 });
        break;
      case 'enchant':
        fx.shockwave(targetFeet, 0xffd040, { from: 0.15, to: 1.2, duration: 650 });
        fx.burst(target, 0xffd040, { count: 10, speed: 1.0, life: 700, gravity: -1.0, size: 0.34, color2: 0xffffff });
        break;
      case 'teleport':
        // The teleport event (final position) spawns the collapse/reappear fxs.
        break;
      case 'strength_potion':
        fx.aura(caster, 0xff6040, 800);
        fx.burst(caster, 0xff6040, { count: 10, speed: 0.8, life: 800, gravity: -1.2, size: 0.36 });
        break;
      case 'protection_potion':
        fx.aura(caster, 0x60b0ff, 800);
        fx.burst(caster, 0x60b0ff, { count: 10, speed: 0.8, life: 800, gravity: -1.2, size: 0.36 });
        break;
      case 'invisibility_potion':
        fx.aura(caster, 0xc8c8ff, 800);
        fx.burst(caster, 0xc8c8ff, { count: 10, speed: 0.8, life: 800, gravity: -1.2, size: 0.36 });
        break;
      case 'speed_potion':
        fx.aura(caster, 0xffe040, 800);
        fx.burst(caster, 0xffe040, { count: 10, speed: 0.9, life: 750, gravity: -1.2, size: 0.36 });
        break;
      case 'flying_potion':
        fx.aura(caster, 0x80e8ff, 800);
        fx.burst(caster, 0x80e8ff, { count: 10, speed: 0.9, life: 800, gravity: -1.0, size: 0.36 });
        break;
      case 'super_potion':
        fx.aura(caster, 0xffd040, 950);
        fx.burst(caster, 0xffd040, { count: 14, speed: 1.0, life: 850, gravity: -1.2, size: 0.38, color2: 0xffffff });
        break;
      case 'healing_potion':
        fx.aura(caster, 0x50e070, 850);
        fx.burst(caster, 0x50e070, { count: 12, speed: 0.8, life: 850, gravity: -1.3, size: 0.36, color2: 0xffffff });
        break;
      default:
        fx.aura(caster, 0x9f8fff, 500);
        break;
    }
    void now;
  }

  private handleEvents(events: GameEvent[]): void {
    const now = performance.now();
    // Pre-scan the batch: damage info for projectile callbacks, and targets
    // whose hurt reaction (blood / undead smoke) should wait for the projectile
    // to land instead of popping at the caster's turn start.
    this.batchDamage.clear();
    const deferredHurt = new Set<number>();
    for (const ev of events) {
      if (ev.type === 'damage') this.batchDamage.set(ev.unitId, ev.killed);
      if (ev.type === 'ranged' && ev.hit) deferredHurt.add(ev.targetId);
      if (
        ev.type === 'spell' &&
        ev.spellId === 'magic_bolt' &&
        ev.tx !== undefined &&
        ev.ty !== undefined
      ) {
        const target = this.lastState?.units.find((u) => u.x === ev.tx && u.y === ev.ty);
        if (target) deferredHurt.add(target.id);
      }
    }
    for (const ev of events) {
      switch (ev.type) {
        case 'melee': {
          const attacker = this.unitViews.get(ev.attackerId);
          const target = this.unitViews.get(ev.targetId);
          if (attacker) {
            this.playOneShot(attacker, 'attack', now);
            if (target) {
              this.faceToward(attacker, target);
              snapFacing(attacker);
            }
          }
          if (target && ev.hit) {
            this.playOneShot(target, 'hit', now);
            this.spawnHitFx(ev.targetId, 0xffd070);
          }
          break;
        }
        case 'ranged': {
          const attacker = this.unitViews.get(ev.attackerId);
          const target = this.unitViews.get(ev.targetId);
          if (attacker) {
            this.playOneShot(attacker, 'attack', now);
            if (target) {
              this.faceToward(attacker, target);
              snapFacing(attacker);
            }
          }
          const st = this.lastState;
          const fx = this.fx;
          const from = st && attacker ? attacker.root.position.clone().add(new THREE.Vector3(0, 0.55, 0)) : null;
          const to = st ? this.unitWorld(st, ev.targetId)?.add(new THREE.Vector3(0, 0.55, 0)) ?? null : null;
          if (fx && from && to) {
            const shotDir = to.clone().sub(from).setY(0);
            fx.projectile(from, to, 0xffd070, () => {
              if (ev.hit) {
                fx.burst(to, 0xffd070, { count: 8, speed: 1.4, life: 450, size: 0.32 });
                this.spawnHurtFx(ev.targetId, ev.killed, shotDir);
              }
            });
          }
          if (target && ev.hit) this.playOneShot(target, 'hit', now);
          break;
        }
        case 'damage': {
          const view = this.unitViews.get(ev.unitId);
          if (view && !ev.killed) {
            this.playOneShot(view, 'hit', now);
            // Projectile hits show their hurt reaction on impact (see ranged/bolt).
            if (!deferredHurt.has(ev.unitId)) this.spawnHurtFx(ev.unitId, false);
          }
          break;
        }
        case 'death': {
          const view = this.unitViews.get(ev.unitId);
          if (view) {
            this.playOneShot(view, 'death', now);
            view.dyingUntil = now + DEATH_MS;
            view.barsVisible = false;
            if (!deferredHurt.has(ev.unitId)) this.spawnHurtFx(ev.unitId, true);
          }
          break;
        }
        case 'stun': {
          this.spawnHitFx(ev.unitId, 0x9fb0ff, false);
          break;
        }
        case 'spell': {
          const view = this.unitViews.get(ev.unitId);
          if (view) this.playOneShot(view, 'cast', now);
          this.spawnSpellFx(ev, now);
          break;
        }
        case 'teleport': {
          const view = this.unitViews.get(ev.unitId);
          if (view && this.lastState) {
            const w = this.lastState.width;
            const h = this.lastState.height;
            const tile = this.lastState.terrain[ev.toY * w + ev.toX];
            const elev = groundElevation(tile);
            const z = elev + (view.flying ? 1.0 : 0);
            const px = ev.toX - (w - 1) / 2;
            const pz = ev.toY - (h - 1) / 2;
            const fromVec = view.root.position.clone();
            view.root.position.set(px, z, pz);
            view.path = [];
            view.pathIndex = 0;
            view.segDur = 0;
            this.fx?.teleport(fromVec, new THREE.Vector3(px, z, pz), 0x9f8fff);
          }
          break;
        }
        case 'move': {
          const view = this.unitViews.get(ev.unitId);
          const st = this.lastState;
          if (view && st) {
            const cells = ev.path && ev.path.length > 0 ? ev.path : [{ x: ev.toX, y: ev.toY }];
            const pts = cells.map((c) => this.cellWorld(st, c.x, c.y, view.flying));
            this.enqueuePath(view, pts, now);
          }
          break;
        }
        case 'summon': {
          const st = this.lastState;
          const u = st?.units.find((x) => x.id === ev.unitId);
          if (st && u) {
            const pos = this.cellWorld(st, u.x, u.y, u.flying);
            this.fx?.summonCircle(pos.clone().add(new THREE.Vector3(0, 0.05, 0)), 0xffe070);
            this.pendingSpawn.set(ev.unitId, now);
          }
          break;
        }
        case 'turn':
          break;
      }
    }
  }

  /** Small impact sparks at a unit (melee hit, damage, death). */
  private spawnHitFx(unitId: number, color: number, big = false): void {
    const st = this.lastState;
    const fx = this.fx;
    if (!st || !fx) return;
    const pos = this.unitWorld(st, unitId);
    if (!pos) return;
    const center = pos.clone().add(new THREE.Vector3(0, 0.55, 0));
    fx.burst(center, color, {
      count: big ? 16 : 8,
      speed: big ? 2.0 : 1.4,
      life: big ? 650 : 430,
      size: big ? 0.45 : 0.32,
      color2: 0xffffff,
    });
    if (big) fx.flash(center, color, 1.8, 320);
  }

  /**
   * Hurt reaction for a damaged unit: living creatures spray blood droplets,
   * undead dissolve into black smoke. `big` is used for killing blows.
   */
  private spawnHurtFx(unitId: number, big = false, dir?: THREE.Vector3): void {
    const st = this.lastState;
    const fx = this.fx;
    if (!st || !fx) return;
    const pos = this.unitWorld(st, unitId);
    if (!pos) return;
    const u = st.units.find((x) => x.id === unitId);
    const center = pos.clone().add(new THREE.Vector3(0, 0.62, 0));
    const groundY = pos.y - (u?.flying ? 1.0 : 0);
    if (u && isUndead(u)) {
      fx.darkSmoke(center, { big, groundY });
    } else {
      fx.blood(center, groundY + 0.01, { big, dir });
    }
  }

  // -------------------------------------------------------------------------
  // Main render
  // -------------------------------------------------------------------------

  render(state: GameState, opts: RenderOptions): void {
    if (!this.scene || !this.camera || !this.renderer) return;
    this.lastState = state;
    this.lastOpts = opts;
    const now = performance.now();

    // Consume gameplay events for animations (single consumer).
    if (state.events.length > 0) {
      this.handleEvents(state.events);
      state.events.length = 0;
    }

    const w = state.width;
    const h = state.height;
    if (w !== this.mapW || h !== this.mapH) {
      this.mapW = w;
      this.mapH = h;
      this.applySize();
    } else if (this.userZoom > 1.2) {
      this.updateCamera();
    }
    const offX = (w - 1) / 2;
    const offZ = (h - 1) / 2;

    const player = state.currentPlayer;
    const spectator = !!opts.spectator;
    const visible = spectator ? null : visibleTiles(state, player);
    const explored = spectator ? null : exploredTiles(state, player);
    const eye = !spectator && state.magicEye && state.magicEye.player === player ? state.magicEye : null;
    // The map stays revealed once explored; only units stay hidden by sight.
    // In spectator mode (menu backdrop) the whole map and all units are shown.
    const isRevealed = (x: number, y: number): boolean => spectator || explored!.has(y * w + x);

    // --- Terrain tiles + fog ------------------------------------------------
    const counters = new Map<TerrainId, number>();
    const tileIds = new Map<TerrainId, number[]>();
    for (const id of TERRAIN_IDS) {
      counters.set(id, 0);
      tileIds.set(id, []);
    }
    const waterCounters = new Array<number>(WATER_MASK_COUNT).fill(0);
    const waterIds: number[][] = Array.from({ length: WATER_MASK_COUNT }, () => []);
    const waterBankIds: number[] = [];
    // Water crossings are runs of `bridge` cells; over water their cells are
    // drawn with the water plate + bank underneath the bridge model.
    const bridgeRuns = findBridgeRuns(w, h, state.terrain);
    const bridgeWaterCells = new Set<number>();
    for (const run of bridgeRuns) {
      if (run.overWater) for (const cell of run.cells) bridgeWaterCells.add(cell.index);
    }
    const isWaterCell = (cx: number, cy: number): boolean => {
      if (cx < 0 || cy < 0 || cx >= w || cy >= h) return false;
      const idx = cy * w + cx;
      return state.terrain[idx] === 'water' || bridgeWaterCells.has(idx);
    };
    const fogIds: number[] = [];
    const portal = state.portal && state.portal.active ? state.portal : null;
    // Terrain cells drawn as a low ground tile with a 3D model on top.
    const decorCells: {
      index: number;
      kind: 'forest' | 'cauldron' | 'door' | 'fire' | 'rock' | 'vine' | 'blob';
    }[] = [];
    const GROUND_OVERRIDE: Partial<Record<TerrainId, TerrainId>> = {
      forest: 'grass',
      cauldron: 'floor',
      door: 'floor',
      portal: 'floor',
      rock: 'grass',
      vine: 'grass',
    };
    // Terrain hidden under a fire/blob field (restored when the field dies out).
    const fireBase = new Map<number, TerrainId>();
    for (const f of state.fires) {
      if (f.base && f.base !== 'fire' && f.base !== 'blob') fireBase.set(f.y * w + f.x, f.base);
    }
    const blobBase = new Map<number, TerrainId>();
    for (const b of state.blobs) {
      if (b.base && b.base !== 'fire' && b.base !== 'blob') blobBase.set(b.y * w + b.x, b.base);
    }

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const index = y * w + x;
        const wx = x - offX;
        const wz = y - offZ;
        if (!isRevealed(x, y)) {
          const n = fogIds.length;
          this.tmpPos.set(wx, 0.03, wz);
          this.tmpScale.set(1, 0.06, 1);
          this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          this.fogMesh?.setMatrixAt(n, this.tmpMatrix);
          fogIds.push(index);
          continue;
        }
        const isPortal = !!portal && portal.x === x && portal.y === y;
        const trueId: TerrainId = isPortal ? 'portal' : state.terrain[index];
        if (
          trueId === 'forest' ||
          trueId === 'cauldron' ||
          trueId === 'door' ||
          trueId === 'fire' ||
          trueId === 'rock' ||
          trueId === 'vine' ||
          trueId === 'blob'
        ) {
          decorCells.push({ index, kind: trueId });
        }
        // Special cells render a low ground tile with a 3D object on top instead
        // of a textured cube: fire/blob reveal the scorched/base ground beneath.
        // Bridges over water show the river underneath the stone bridge model.
        const id: TerrainId =
          trueId === 'fire'
            ? fireBase.get(index) ?? 'floor'
            : trueId === 'blob'
              ? blobBase.get(index) ?? 'grass'
              : trueId === 'bridge'
                ? bridgeWaterCells.has(index)
                  ? 'water'
                  : 'grass'
                : GROUND_OVERRIDE[trueId] ?? trueId;
        if (id === 'water') {
          // Rounded water plate + earth bank underneath.
          const mask = waterCornerMask(isWaterCell, x, y);
          const wn = waterCounters[mask];
          const plate = this.waterMeshes[mask];
          if (plate && wn < CAPACITY) {
            this.tmpPos.set(wx, WATER_SURFACE_Y, wz);
            this.tmpScale.set(1, 1, 1);
            this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
            plate.setMatrixAt(wn, this.tmpMatrix);
            waterIds[mask].push(index);
            waterCounters[mask] = wn + 1;
          }
          if (this.waterBankMesh && waterBankIds.length < CAPACITY) {
            this.tmpPos.set(wx, WATER_BANK_HEIGHT / 2, wz);
            this.tmpScale.set(1, WATER_BANK_HEIGHT, 1);
            this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
            this.waterBankMesh.setMatrixAt(waterBankIds.length, this.tmpMatrix);
            waterBankIds.push(index);
          }
          continue;
        }
        const elev = Math.max(0.06, TERRAIN[id].elevation);
        const n = counters.get(id)!;
        const mesh = this.tileMeshes.get(id)!;
        this.tmpPos.set(wx, elev / 2, wz);
        this.tmpScale.set(1, elev, 1);
        this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        mesh.setMatrixAt(n, this.tmpMatrix);
        tileIds.get(id)!.push(index);
        counters.set(id, n + 1);
      }
    }
    for (const id of TERRAIN_IDS) {
      const mesh = this.tileMeshes.get(id);
      if (!mesh) continue;
      mesh.count = counters.get(id)!;
      mesh.userData.tileIds = tileIds.get(id)!;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = null;
    }
    for (let mask = 0; mask < this.waterMeshes.length; mask++) {
      const mesh = this.waterMeshes[mask];
      mesh.count = waterCounters[mask];
      mesh.userData.tileIds = waterIds[mask];
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = null;
      mesh.visible = mesh.count > 0;
    }
    if (this.waterBankMesh) {
      this.waterBankMesh.count = waterBankIds.length;
      this.waterBankMesh.userData.tileIds = waterBankIds;
      this.waterBankMesh.instanceMatrix.needsUpdate = true;
      this.waterBankMesh.boundingSphere = null;
      this.waterBankMesh.visible = waterBankIds.length > 0;
    }
    if (this.fogMesh) {
      this.fogMesh.count = fogIds.length;
      this.fogMesh.userData.tileIds = fogIds;
      this.fogMesh.instanceMatrix.needsUpdate = true;
      this.fogMesh.boundingSphere = null;
    }

    // --- Stone bridges across rivers and ponds -----------------------------
    this.renderBridges(offX, offZ, bridgeRuns, isRevealed);

    // --- Scenery models on terrain cells (trees in forests, cauldrons) -----
    this.renderDecor(state, offX, offZ, decorCells);

    // --- Portal: rune circle + standing arch with a swirling vortex -------
    if (portal && this.glowTexture) {
      if (!this.portalView) {
        this.portalView = createPortal(this.glowTexture);
        this.scene.add(this.portalView.group);
      }
      const floorElev = Math.max(0.06, TERRAIN.floor.elevation);
      this.portalView.group.visible = true;
      this.portalView.group.position.set(portal.x - offX, floorElev, portal.y - offZ);
      this.portalView.group.rotation.y = this.camAngle;
    } else if (this.portalView) {
      this.portalView.group.visible = false;
    }

    // --- Reachable tiles highlight -----------------------------------------
    let reachCount = 0;
    if (this.reachMesh && opts.reachable) {
      for (const node of opts.reachable.values()) {
        const tile = state.terrain[node.y * w + node.x];
        const elev = groundElevation(tile) + 0.05;
        this.tmpPos.set(node.x - offX, elev, node.y - offZ);
        this.tmpScale.set(1, 1, 1);
        this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.reachMesh.setMatrixAt(reachCount++, this.tmpMatrix);
      }
    }
    if (this.reachMesh) {
      this.reachMesh.count = reachCount;
      this.reachMesh.instanceMatrix.needsUpdate = true;
    }

    // --- Spell range highlight ---------------------------------------------
    const selected = state.units.find((u) => u.id === opts.selectedUnitId && u.alive);
    let rangeCount = 0;
    if (this.rangeMesh && opts.pendingSpell && selected) {
      const spell = SPELLS[opts.pendingSpell];
      const idx = SPELL_IDS.indexOf(opts.pendingSpell);
      const level = selected.spellLevels?.[idx] ?? 0;
      if (spell && level > 0) {
        const range = spellRange(spell, level);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const D = distance(w, h, selected.x, selected.y, x, y);
            if (D <= range && D > 0) {
              const tile = state.terrain[y * w + x];
              const elev = groundElevation(tile) + 0.045;
              this.tmpPos.set(x - offX, elev, y - offZ);
              this.tmpScale.set(1, 1, 1);
              this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
              this.rangeMesh.setMatrixAt(rangeCount++, this.tmpMatrix);
            }
          }
        }
      }
    }
    if (this.rangeMesh) {
      this.rangeMesh.count = rangeCount;
      this.rangeMesh.instanceMatrix.needsUpdate = true;
    }

    // --- Items on the map ---------------------------------------------------
    let itemCursor = 0;
    for (const it of state.droppedItems) {
      if (it.x === undefined || it.y === undefined || !isRevealed(it.x, it.y)) continue;
      const def = ITEMS[it.defId];
      if (!def) continue;
      const artKey = itemArtKey(def);
      const isPotion = def.id === 'potion' || it.defId === 'potion';
      const modelDef = itemModelFor(it.defId, isPotion);
      const modelAsset = modelDef ? modelLibrary.get(modelDef.asset) : null;
      if (modelDef && modelAsset === undefined) void modelLibrary.load(modelDef.asset);
      const wantedKey = modelDef && modelAsset
        ? `model:${modelDef.asset}:${modelDef.scale ?? 1}`
        : `sprite:${artKey}`;
      let iv = this.itemViews[itemCursor];
      if (iv && iv.key !== wantedKey) {
        this.disposeItemView(iv);
        this.itemViews[itemCursor] = undefined;
        iv = undefined;
      }
      if (!iv) {
        iv = this.createItemView(wantedKey, it.defId, artKey, modelDef, modelAsset);
        this.itemViews[itemCursor] = iv;
      }
      const elev = groundElevation(state.terrain[it.y * w + it.x]);
      iv.root.visible = true;
      iv.baseY = elev + 0.02;
      iv.root.position.set(it.x - offX, iv.baseY + 0.03, it.y - offZ);
      itemCursor++;
    }
    for (let i = itemCursor; i < this.itemViews.length; i++) {
      const iv = this.itemViews[i];
      if (iv) iv.root.visible = false;
    }

    // --- Units --------------------------------------------------------------
    this.camera.updateMatrixWorld();
    this.cameraRight.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();

    let ringCursor = 0;
    const addRing = (x: number, y: number, z: number, color: number, opacity = 0.9, unitId?: number): void => {
      let ring = this.rings[ringCursor];
      if (!ring) {
        const mat = new THREE.MeshBasicMaterial({
          color,
          side: THREE.DoubleSide,
          transparent: true,
          opacity,
          depthWrite: false,
        });
        ring = new THREE.Mesh(this.ringGeo!, mat);
        ring.renderOrder = 4;
        this.scene!.add(ring);
        this.rings.push(ring);
      }
      ring.visible = true;
      ring.position.set(x, y, z);
      ring.userData.unitId = unitId;
      const mat = ring.material as THREE.MeshBasicMaterial;
      mat.color.setHex(color);
      mat.opacity = opacity;
      ringCursor++;
    };

    const active = new Set<number>();
    for (const u of state.units) {
      if (!u.alive) continue;
      const own = u.owner === player;
      const inEye = !!eye && distance(w, h, eye.x, eye.y, u.x, u.y) <= eye.range;
      if (!own && !spectator) {
        const inSight = visible!.has(u.y * w + u.x);
        if (!inEye && (!inSight || u.invisible)) continue;
      }
      active.add(u.id);

      const desiredKey = `${u.kind}:${u.defId}`;
      let view = this.unitViews.get(u.id);
      if (view) {
        // Upgrade/downgrade between sprite and model once assets arrive.
        const unitModel = UNIT_MODELS[u.kind === 'wizard' ? 'wizard' : u.defId];
        const modelAsset = unitModel ? modelLibrary.get(unitModel.asset) : null;
        if (unitModel && modelAsset === undefined) void modelLibrary.load(unitModel.asset);
        const modelReady = !!unitModel && !!modelAsset;
        const wantKind = modelReady ? 'model' : 'sprite';
        if (view.key !== desiredKey || view.kind !== wantKind) {
          this.disposeView(view);
          this.unitViews.delete(u.id);
          view = undefined;
        }
      }
      const tile = state.terrain[u.y * w + u.x];
      const groundElev = groundElevation(tile);
      const wx = u.x - offX;
      const wz = u.y - offZ;
      const y = groundElev + (u.flying ? 1.0 : 0);
      if (!view) {
        view = this.createView(u) ?? undefined;
        if (!view) continue;
        // Start at the current position without sliding in.
        view.root.position.set(wx, y, wz);
        view.flying = u.flying;
      }
      const pendingSpawn = this.pendingSpawn.get(u.id);
      if (pendingSpawn !== undefined) {
        view.spawnAt = pendingSpawn;
        this.pendingSpawn.delete(u.id);
      }

      // Visibility: dying units keep playing their death animation.
      if (view.dyingUntil > 0) {
        view.barsVisible = false;
        continue;
      }
      view.root.visible = true;
      view.barsVisible = true;
      view.flying = u.flying;

      // State position sync: move events animate the unit along its path; if
      // the state changed without a move event (take-off, landing, teleport
      // fallback, a test that edits positions directly), animate or snap here.
      const walking = view.pathIndex < view.path.length;
      const rootPos = view.root.position;
      const dx = wx - rootPos.x;
      const dy = y - rootPos.y;
      const dz = wz - rootPos.z;
      const off = Math.hypot(dx, dy, dz);
      if (!walking && off > 0.002) {
        const distXZ = Math.hypot(dx, dz);
        if (distXZ > 1.5) {
          // Long jumps (teleport without an event) happen instantly.
          rootPos.set(wx, y, wz);
        } else {
          const target = new THREE.Vector3(wx, y, wz);
          view.path = [target];
          view.pathIndex = 0;
          this.startSegment(view, now);
        }
      }

      const color = ownerColor(state, u.owner);
      if (view.kind === 'model') {
        const tint = blendTowardWhite(color, 0.45);
        if (view.tint !== tint) {
          view.tint = tint;
          for (const mat of view.materials) mat.color.setHex(tint);
        }
      } else if (view.sprite) {
        const mat = view.sprite.material as THREE.SpriteMaterial;
        // Snapshots are full-colour renders of the 3D model, so they get the
        // same soft owner tint as the models; pixel art keeps the hard tint.
        mat.color.setHex(view.snapshot ? blendTowardWhite(color, 0.45) : color);
        mat.opacity = u.invisible ? 0.45 : 1;
      }
      // Hidden behind a wall: the unit itself will show through semi-transparently.
      view.occluded = this.isOccludedByWall(state, u.x, u.y);

      const heldItem = u.itemInUse >= 0 ? u.items[u.itemInUse] : undefined;
      view.badgeDefId = heldItem ? heldItem.defId : null;
      // Name label texture is rebuilt only when the name or owner colour changes.
      const nameKey = `${u.name}|${color}`;
      if (view.nameKey !== nameKey) {
        view.nameKey = nameKey;
        const label = makeNameLabel(u.name, color);
        const tex = new THREE.CanvasTexture(label.canvas);
        tex.magFilter = THREE.LinearFilter;
        tex.minFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        tex.colorSpace = THREE.SRGBColorSpace;
        const mat = view.nameSprite.material as THREE.SpriteMaterial;
        if (mat.map && mat.map !== this.whiteTexture) mat.map.dispose();
        mat.map = tex;
        mat.needsUpdate = true;
        view.nameSprite.scale.set(0.34 * (label.width / label.height), 0.34, 1);
      }
      view.healthRatio = Math.max(0, Math.min(1, u.con / u.maxCon));
      const ratio = view.healthRatio;
      (view.barFg.material as THREE.SpriteMaterial).color.setHex(
        ratio > 0.5 ? 0x50e010 : ratio > 0.25 ? 0xffe850 : 0xff4030,
      );
      view.barFg.scale.set(0.9 * ratio, 0.09, 1);

      // Selection / engaged rings at the unit's feet.
      if (u.id === opts.selectedUnitId) {
        addRing(wx, groundElev + 0.08, wz, 0xffffff, 0.95, u.id);
      } else if (u.engaged) {
        addRing(wx, groundElev + 0.08, wz, 0xff4030, 0.85, u.id);
      }
    }

    for (let i = ringCursor; i < this.rings.length; i++) {
      this.rings[i].visible = false;
      this.rings[i].userData.unitId = undefined;
    }
    for (const [id, view] of this.unitViews) {
      if (active.has(id)) continue;
      if (view.dyingUntil > 0 && now <= view.dyingUntil) continue;
      view.root.visible = false;
      view.barsVisible = false;
      view.barBg.visible = false;
      view.barFg.visible = false;
      if (view.itemBadge) view.itemBadge.visible = false;
      view.nameSprite.visible = false;
      this.applyGhost(view, false);
    }
  }

  zoomBy(factor: number): void {
    this.userZoom = Math.min(6, Math.max(0.6, this.userZoom * factor));
    this.applySize();
  }

  pick(clientX: number, clientY: number): { x: number; y: number } | null {
    if (!this.renderer || !this.camera) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    // A glowing silhouette behind a wall is clickable: prefer the occluded
    // unit under the pointer over the wall tile that hides it.
    if (this.lastState) {
      const pixelsPerUnit = (rect.height * this.camera.zoom) / 52;
      const radius = Math.max(14, 0.68 * pixelsPerUnit);
      let best: { x: number; y: number; dist: number } | null = null;
      for (const view of this.unitViews.values()) {
        if (!view.occluded || !view.barsVisible) continue;
        const u = this.lastState.units.find((un) => un.id === view.unitId);
        if (!u || !u.alive) continue;
        const pos = view.root.position.clone();
        pos.y += 0.75;
        const v = pos.project(this.camera);
        const scx = rect.left + (v.x * 0.5 + 0.5) * rect.width;
        const scy = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
        const dist = Math.hypot(scx - clientX, scy - clientY);
        if (dist <= radius && (!best || dist < best.dist)) {
          best = { x: u.x, y: u.y, dist };
        }
      }
      if (best) return { x: best.x, y: best.y };
    }
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const pickables: THREE.Object3D[] = [];
    for (const mesh of this.tileMeshes.values()) {
      if (mesh.count > 0) pickables.push(mesh);
    }
    for (const mesh of this.waterMeshes) {
      if (mesh.count > 0) pickables.push(mesh);
    }
    if (this.waterBankMesh && this.waterBankMesh.count > 0) pickables.push(this.waterBankMesh);
    if (this.fogMesh && this.fogMesh.count > 0) pickables.push(this.fogMesh);
    // Scenery props (trees, rocks, walls, vines) are clickable as their cell.
    for (const inst of this.decorInstances.values()) {
      if (inst.mesh.count > 0 && inst.mesh.userData.tileIds) pickables.push(inst.mesh);
    }
    for (const inst of this.vineInstances) {
      if (inst.count > 0) pickables.push(inst);
    }
    const hits = this.raycaster.intersectObjects(pickables, false);
    for (const hit of hits) {
      const ids = hit.object.userData.tileIds as number[] | undefined;
      if (ids && hit.instanceId !== undefined && hit.instanceId < ids.length) {
        const index = ids[hit.instanceId];
        if (index !== undefined) {
          return { x: index % this.mapW, y: Math.floor(index / this.mapW) };
        }
      }
    }
    return null;
  }

  cellToClient(x: number, y: number): { x: number; y: number } | null {
    if (!this.renderer || !this.camera) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const wx = x - (this.mapW - 1) / 2;
    const wz = y - (this.mapH - 1) / 2;
    const elev = groundElevation(this.lastTerrainAt(x, y));
    const v = new THREE.Vector3(wx, elev, wz).project(this.camera);
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
    };
  }

  private lastTerrainAt(x: number, y: number): TerrainId {
    if (!this.lastState) return 'grass';
    const idx = y * this.lastState.width + x;
    return this.lastState.terrain[idx] ?? 'grass';
  }

  private disposeView(view: UnitView): void {
    if (this.scene) {
      this.scene.remove(view.root, view.barBg, view.barFg, view.nameSprite);
      if (view.itemBadge) this.scene.remove(view.itemBadge);
    }
    view.mixer?.stopAllAction();
    // Geometry is shared between clones of one asset — never dispose it here.
    for (const mat of view.materials) mat.dispose();
    if (view.sprite) {
      (view.sprite.material as THREE.SpriteMaterial).dispose();
    }
    (view.barBg.material as THREE.SpriteMaterial).dispose();
    (view.barFg.material as THREE.SpriteMaterial).dispose();
    view.itemBadge?.material.dispose();
    const nameMat = view.nameSprite.material as THREE.SpriteMaterial;
    if (nameMat.map && nameMat.map !== this.whiteTexture) nameMat.map.dispose();
    nameMat.dispose();
  }

  destroy(): void {
    this.unsubscribeModels?.();
    this.unsubscribeModels = null;
    this.hdCancel?.();
    this.hdCancel = null;
    this.fx?.clear();
    this.fx = null;
    this.glowTexture?.dispose();
    this.glowTexture = null;
    this.pendingSpawn.clear();
    this.lastState = null;
    this.lastOpts = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.removeEventListener('resize', this.onWindowResize);
    if (this.host && this.wheelHandler) this.host.removeEventListener('wheel', this.wheelHandler);
    this.wheelHandler = null;
    for (const view of this.unitViews.values()) this.disposeView(view);
    this.unitViews.clear();
    if (this.renderer) {
      this.renderer.setAnimationLoop(null);
      this.renderer.dispose();
      this.renderer.domElement.remove();
      this.renderer = null;
    }
    for (const tex of this.texCache.values()) tex.dispose();
    this.texCache.clear();
    this.whiteTexture?.dispose();
    this.whiteTexture = null;
    if (this.scene) {
      for (const inst of this.decorInstances.values()) {
        this.scene.remove(inst.mesh);
      }
      for (const view of this.cauldronViews.values()) {
        this.scene.remove(view.group);
        view.dispose();
      }
      for (const view of this.doorViews.values()) {
        this.scene.remove(view.group);
      }
      for (const view of this.bridgeViews.values()) {
        this.scene.remove(view);
      }
      this.bridgeViews.clear();
      for (const view of this.fireViews.values()) {
        this.scene.remove(view.group);
        view.dispose();
      }
      for (const view of this.blobViews.values()) {
        this.scene.remove(view.group);
        view.dispose();
      }
      for (const inst of this.vineInstances) {
        this.scene.remove(inst);
      }
      for (const mesh of this.waterMeshes) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        mesh.dispose();
      }
      if (this.waterBankMesh) {
        this.scene.remove(this.waterBankMesh);
        this.waterBankMesh.dispose();
        this.waterBankMesh = null;
      }
      if (this.portalView) {
        this.scene.remove(this.portalView.group);
        this.portalView.dispose();
        this.portalView = null;
      }
    }
    this.decorInstances.clear();
    this.cauldronViews.clear();
    this.doorViews.clear();
    this.fireViews.clear();
    this.blobViews.clear();
    this.vineInstances = [];
    this.waterMeshes = [];
    this.waterMaterial?.dispose();
    this.waterMaterial = null;
    this.waterBankMaterial?.dispose();
    this.waterBankMaterial = null;
    this.scene = null;
    this.camera = null;
    this.tileMeshes.clear();
    this.fogMesh = null;
    this.reachMesh = null;
    this.rangeMesh = null;
    this.ringGeo = null;
    this.clearItemViews();
    this.rings = [];
  }
}

/** Snap a view's rotation to its target facing immediately (for attacks). */
function snapFacing(view: UnitView): void {
  view.facing = view.targetFacing;
  view.root.rotation.y = view.facing;
}
