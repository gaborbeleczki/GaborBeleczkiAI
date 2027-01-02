import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import '@fontsource/caveat/500.css';
import '@fontsource/caveat/700.css';
import { adoptionDone, captions, openingLines, questCards } from '../../content/gags.ts';
import { cases, folios, profile, type FolioId } from '../../content/profile.ts';
import { Lounge } from './audio/lounge.ts';
import type { Book } from './core/book.ts';
import { Desk, CARD_PX, PHONE_PX, type Held } from './core/desk.ts';
import { Shelf, type DossierDims } from './core/shelf.ts';
import { NO_SUN, bakedMaterial, configureTexture, displayGlass, emitterMaterial, glassMaterial, motionUniforms, surfaceUniforms, type Lamp, type MotionUniforms, type SurfaceRow, type SurfaceUniforms } from './core/materials.ts';
import { airUniforms, installAir, type AirUniforms } from './core/air.ts';
import { installGrade } from './core/grade.ts';
import { Pace } from './core/pace.ts';
import { Pendant } from './core/pendant.ts';
import { reflectUniforms, setReflection, type ReflectUniforms } from './core/reflect.ts';
import { Flame } from './core/flame.ts';
import { GLOW_LAYER, Post } from './core/post.ts';
import { FixedStep, Glide } from './core/physics.ts';
import { CameraRig, LOOKS, type Pose } from './core/rig.ts';
import { Turntable, type Glint } from './core/turntable.ts';
import { WallClock } from './core/clock.ts';
import { WindowView, type VehicleMeta, type WindowMeta, type WindowTextures } from './core/window.ts';
import { Screen } from './screen/screen.ts';
import { download, fetchGzipped, loadTexture, nextFrame, redecodeAll } from './core/textures.ts';
import { Arcade, type ArcadeMeta, type GamePhase } from './core/arcade.ts';
import { Adoption } from './ui/adoption.ts';
import { Hotspots, type Spot } from './ui/hotspots.ts';
import { Hud, type HudAction } from './ui/hud.ts';
import { XgGame } from './ui/xg.ts';
import { HubDeck, HubScreen } from './ui/hub.ts';
import { ownSwipe } from './ui/touch.ts';

interface StudioMeta {
  poses: Record<string, { pos: number[]; target: number[]; fit: [number, number] }>;
  screen: { size: [number, number]; pixels: [number, number] };
  folios: { id: FolioId; object: string; color: string }[];
  dossier: DossierDims;
  objects: Record<string, number[]>;
  /** the cards on the cork board */
  quests?: Record<string, number[]>;
  /** each card's width and height on the board */
  questSize?: Record<string, [number, number]>;
  /** the Family Hub tablet's screen on the bench */
  hubScreen?: { center: number[]; size: [number, number] };
  runlog?: { w: number; h: number; cover_t: number; pages_t: number; page_w: number; page_h: number; page_x: number };
  /** where a book is laid open to read: the desk's surface in front of the keyboard */
  reading?: { spot: number[] };
  lights: Record<string, number[]>;
  flame: number[];
  /** the candle and the lantern on the sill */
  flames?: number[][];
  pendantPivot?: number[];
  tonearm?: { pivot: number[]; start: number; end: number };
  /** the wall clock's middle */
  clock?: number[];
  window: { center: number[]; size: [number, number] };
  /** what each kind of surface is like to the eye (blender/lib/surfaces.py) */
  surfaces?: SurfaceRow[];
  floorSurface?: number;
  /** the sunbeams: direction, the window's plane, its clear panes, the desk top that shades */
  sun?: { dir: number[]; light?: number[]; plane: number; panes: number[][]; desk: { y: number; rect: number[] } };
  room?: { min: number[]; max: number[] };
  /** where the reflections were rendered from */
  probe?: number[];
  /** the console corner: the television, the console's lid, the disc */
  arcade?: ArcadeMeta;
  atlases: string[];
  /** the atlases the first view does without (the side-quest wall, the shoes): studio-rear.glb, loaded after the first frame */
  rear?: string[];
  /** the atlases (`floor_albedo`, …) that come in a medium size too, for tablets and small machines */
  medium?: string[];
  bake: Record<string, { evening?: { scale: number[] }; day?: { scale: number[] }; sun?: boolean }>;
}

export interface StudioOptions {
  onExit(): void;
  onFatal(reason: string): void;
}

type Focus = 'home' | 'desk' | 'shelf' | 'window' | 'scope' | 'record' | 'objects' | 'quests' | 'board' | 'run' | 'shoes' | 'console' | 'crt';

/**
 * How far the camera's iris opens for a view, in stops: in the evening, by day. The room is shown
 * as bright as it is; only down by the shoes, in the shade of the window sill, does it open up, as
 * a photographer would.
 */
const IRIS: Partial<Record<Focus, [number, number]>> = { shoes: [0.75, 1.2] };

/** Texels handed to WebGL in one frame: a quarter of the largest atlas, so small ones never add up to a stutter. */
const UPLOAD_SHARE = 2048 * 2048;

/**
 * The order things are drawn in, nearest first, so that nothing is coloured in only to be covered:
 * what moves or glows (0), what stands on the furniture, the furniture, the room itself, and last
 * what is outside (the city is at 1). Within a group the nearer pieces come first, too
 * (scripts/optimize-assets.mjs).
 */
const FRONT_TO_BACK: Record<string, number> = { props: 0.1, furniture: 0.2, quests: 0.2, arcade: 0.2, shoes: 0.2, walls: 0.5, floor: 0.6, lookout: 0.7 };

/** One step back from each place: the board and the console corner are on the side-quest wall. */
const PARENT: Partial<Record<Focus, Focus>> = { board: 'quests', console: 'quests', crt: 'console', scope: 'window', shoes: 'run' };
const atWall = (f: Focus) => f === 'quests' || f === 'board' || f === 'console' || f === 'crt';

/** What is in the visitor's hands: a dossier or the notebook (a Book), or a card, the CV, the phone. */
type InHand = { kind: 'book'; book: Book; id: string } | { kind: 'held'; held: Held; id: string } | null;

const v3 = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);

/** Asset URL with the build's asset version (cache busting across deploys). */
const asset = (path: string) => `${path}?v=${import.meta.env.VITE_ASSET_V ?? '0'}`;

const HINTS: Record<Focus, string> = {
  home: 'The dots mark what you can use · take a dossier from the shelf, sit at the desk, look outside · <kbd>Q</kbd> turn around for the side quests',
  desk: 'Use the dock on the display · <kbd>←</kbd> <kbd>→</kbd> to switch chapters · <kbd>Esc</kbd> to step back',
  shelf: 'Eight dossiers, one chapter each · click one to take it down and read',
  objects: 'Pick something up: the cards, the CV, the phone, the notebook · <kbd>Esc</kbd> to step back',
  window: 'Budapest across the Danube · move to look around · watch for tram 2<br><small>Photos: Wilfredor (CC0) · Yair-haklai (CC BY-SA 4.0), Wikimedia Commons; evening sky: Poly Haven (CC0)</small>',
  scope: 'Through the telescope · move to look along the river · <kbd>L</kbd> day or evening · <kbd>Esc</kbd> to step back',
  record: 'Budapest sessions: lounge deep house, generated live · click again to stop',
  quests: 'The side-quest wall: none of it was on the roadmap · pick a card · <kbd>Q</kbd> back to the desk',
  board: 'Nine things that shipped anyway · pick a card for what it does and what it is made of · <kbd>Q</kbd> back to the desk',
  run: 'The runner’s corner · the training log is on the sill · <kbd>Esc</kbd> to step back',
  shoes: 'ASICS Megablast, Ekiden colourway · move to look around them · <kbd>Esc</kbd> to step back',
  console: 'The console corner · put the yellow disc in to play the game from my portfolio page · <kbd>Esc</kbd> to step back',
  crt: 'A day in the role · <kbd>Enter</kbd> start · <kbd>←</kbd> <kbd>→</kbd> move · <kbd>Space</kbd> jump · <kbd>Shift</kbd> run · <kbd>P</kbd> pause · <kbd>Esc</kbd> step back',
};

export class Studio {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private rig!: CameraRig;
  private readonly hud: Hud;
  private readonly timer = new THREE.Timer();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2(2, 2);
  private readonly reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private meta!: StudioMeta;
  private poses: Record<string, Pose> = {};
  private focus: Focus = 'home';
  private baked: THREE.ShaderMaterial[] = [];
  private emitters: THREE.MeshStandardMaterial[] = [];
  private hitTargets: THREE.Object3D[] = [];
  private screen!: Screen;
  private screenMesh?: THREE.Mesh;
  private windowView?: WindowView;
  private windowMeta?: WindowMeta;
  private loadRear?: () => Promise<void>;
  /** what fades in because it arrived after the first frame, though the first view shows it */
  private arriving?: { mesh: THREE.Mesh; drawn: boolean };
  private sharpening?: Promise<boolean>;
  /** the other light's previews, window photo, traffic and reflections: fetched after the first frame */
  private otherState?: Promise<void>;
  private loadOther?: () => Promise<void>;
  private otherSettled = false;
  /** textures waiting for WebGL: one is handed over per frame (see upload) */
  private uploads: [THREE.Texture, () => void][] = [];
  /** the light the room was first loaded in (its files came first) */
  private firstLight: 'evening' | 'day' = 'evening';
  private shelf?: Shelf;
  private desk?: Desk;
  private hotspots?: Hotspots;
  private inHand: InHand = null;
  private handLook: Focus = 'home';
  private photo: HTMLImageElement | null = null;
  private readonly paperTint = new THREE.Color(1, 1, 1);
  private wheelAcc = 0;
  private wheelAt = 0;
  /** dot labels stay named for a moment after arriving somewhere */
  private namedUntil = 6;
  private turntable?: Turntable;
  private readonly music = new Lounge();
  private envs: { evening?: THREE.Texture; day?: THREE.Texture } = {};
  /** what shiny surfaces mirror: the room as seen from Blender's probe */
  private reflect!: ReflectUniforms;
  /** the lantern's panes follow the light in the room */
  private readonly glassMix = { value: 0 };
  private surfaces?: SurfaceUniforms;
  private readonly air: AirUniforms = airUniforms();
  private readonly flames: Flame[] = [];
  private clock?: WallClock;
  private warmLight = new THREE.PointLight('#ffb36b', 0, 6, 1.6);
  private sunLight = new THREE.DirectionalLight('#fff3e2', 0);
  private night = true;
  private dayT = 0;
  /** calibrated against the Cycles reference renders (scripts/qa/pixeldiff.mjs): three.js AgX
   *  reads ~18% brighter than Blender's AgX at the same exposure */
  private exposure = 0.82;
  private readonly iris = [new Glide(0), new Glide(0)];
  private dayGoal = 0;
  private raf = 0;
  private running = false;
  private disposed = false;
  /** `aside`: where the gaze was when the finger came down */
  private down: { x: number; y: number; t: number; aside: number } | null = null;
  private dragLook = false;
  private readonly touch = matchMedia('(pointer: coarse)').matches;
  /** was it a finger that last touched the picture? (a laptop can have both) */
  private finger = this.touch;
  private hovered: THREE.Object3D | null = null;
  private time = 0;
  private stale = false;
  private dpr = Math.min(window.devicePixelRatio || 1, 2);
  // on a standard-density screen a fast GPU may draw at up to 1.5x and let the browser scale it
  // down: thin edges (the display's bezel, the sideboard's ribs) no longer crawl as the view moves
  private readonly pace = new Pace(this.dpr, Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2));
  /** every texture is in, at full size */
  private settled = false;
  private contextLostTimer = 0;
  private readonly cleanups: (() => void)[] = [];
  private readonly stepper = new FixedStep();
  private motion!: MotionUniforms;
  private pendant?: Pendant;
  private readonly capture = /[?&]capture\b/.test(location.search);
  private drift = 0;
  private readonly adoption: Adoption;
  /** the spot on the desk where books are read (world, on the desk's surface) */
  private readingSpot = new THREE.Vector3(-0.1, 0.75, -1.56);
  /** bloom, vignette, grain (off with ?nopost, and on devices that are already struggling) */
  private post: Post | null = null;
  /** a line for the reading bar while a dossier is on its way */
  private openingLine = openingLines[0];
  private legendBusy = false;
  /** the console corner, and Matchday Lab's little xG game */
  private arcade?: Arcade;
  private xg?: XgGame;
  private hub?: HubDeck;
  private hubScreen?: HubScreen;

  constructor(private readonly host: HTMLElement, private readonly opts: StudioOptions) {
    host.classList.add('studio');
    const poster = document.createElement('div');
    poster.className = 'studio__poster';
    const night = this.initialNight();
    poster.style.backgroundImage = `url(/img/studio-${night ? 'evening' : 'day'}.webp)`;
    host.appendChild(poster);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: /[?&]capture\b/.test(location.search) });
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const graded = installGrade();
    this.renderer.toneMapping = graded; // AgX with the studio's grade (core/grade.ts)
    if (!/[?&]nopost\b/.test(location.search)) {
      const ext = this.renderer.extensions;
      this.post = new Post(ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float'));
    }
    const canvas = this.renderer.domElement;
    canvas.className = 'studio__gl';
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', '3D studio. Use the Chapters button or the number keys 0 to 7 to open chapters.');
    host.appendChild(canvas);
    this.hud = new Hud(host, {
      back: () => (this.inHand ? this.putDown() : this.setFocus(PARENT[this.focus] ?? 'home')),
      toggleLights: () => this.setNight(!this.night),
      toggleSound: () => this.toggleMusic(),
      pageView: () => this.opts.onExit(),
      open: (id) => this.openDossier(id),
      prev: () => this.turnPage(-1),
      next: () => this.turnPage(1),
      close: () => this.putDown(),
      act: (id) => this.act(id),
    });
    this.night = night;
    this.dayT = this.dayGoal = night ? 0 : 1;
    this.host.classList.toggle('is-evening', night);
    this.hud.setNight(night);
    this.hud.setHint(HINTS.home);
    this.adoption = new Adoption((a, percent, complete) => {
      this.hud.setAdoption(percent, this.adoption.list());
      if (this.capture) return;
      this.hud.showToast(complete ? 'Adoption 100%' : `${a.title} · adoption ${percent}%`, complete ? adoptionDone : a.line);
    });
    this.hud.setAdoption(this.adoption.percent, this.adoption.list());
  }

  private initialNight(): boolean {
    const q = location.search;
    if (/[?&]day\b/.test(q)) return false;
    if (/[?&](evening|night)\b/.test(q)) return true;
    const h = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Europe/Budapest' }));
    return !(h >= 7 && h < 17);
  }

  // ------------------------------------------------------------------ loading

  async load(): Promise<void> {
    const manager = new THREE.LoadingManager();
    manager.onProgress = (_url, loaded, total) => this.hud.progress(loaded / Math.max(total, 1));
    // count a plain fetch in the loading bar like the loaders' own files
    const tracked = <T>(url: string, job: Promise<T>): Promise<T> => {
      manager.itemStart(url);
      return job.then(
        (v) => (manager.itemEnd(url), v),
        (e) => (manager.itemError(url), manager.itemEnd(url), Promise.reject(e)),
      );
    };
    const json = async <T>(url: string): Promise<T> => JSON.parse(await (await download(asset(url))).text()) as T;
    // everything starts at once: the room's metadata, the model, the handwriting font
    const metaJob = json<StudioMeta>('/models/studio.json');
    const viewJob = json<WindowMeta>('/models/window.json');
    const vehiclesJob = json<VehicleMeta>('/models/vehicles.json');
    // the handwriting on sticky notes: have it ready before a page is typeset (or do without)
    const handJob = document.fonts?.load
      ? Promise.race([Promise.all([document.fonts.load('700 36px Caveat'), document.fonts.load('500 36px Caveat')]).catch(() => null), new Promise((r) => window.setTimeout(r, 2500))])
      : Promise.resolve();
    const gltfLoader = new GLTFLoader(manager);
    gltfLoader.setMeshoptDecoder(MeshoptDecoder);
    // (published gzipped too: the host sends models and HDR images uncompressed)
    const model = (name: string) =>
      tracked(
        name,
        fetchGzipped(asset(`/models/${name}`)).then(async (url) => {
          try {
            return await gltfLoader.loadAsync(url);
          } finally {
            URL.revokeObjectURL(url);
          }
        }),
      );
    const modelJob = model('studio.glb');
    const aniso = this.renderer.capabilities.getMaxAnisotropy() >= 8 ? 8 : 4;
    const tex = (url: string, srgb: boolean, flipY: boolean) => tracked(url, loadTexture(asset(url), { srgb, flipY, aniso }));
    const hdr = new HDRLoader(manager);
    const loadHdr = async (url: string) => {
      const blobUrl = await tracked(url, fetchGzipped(asset(url)));
      try {
        return await hdr.loadAsync(blobUrl);
      } finally {
        URL.revokeObjectURL(blobUrl);
      }
    };
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const toEnv = (t: THREE.Texture | null) => {
      if (!t) return undefined;
      t.mapping = THREE.EquirectangularReflectionMapping;
      const env = pmrem.fromEquirectangular(t).texture;
      t.dispose();
      return env;
    };

    // Only the light the visitor arrives in is fetched before the first frame: small previews
    // of its bake (sharpen() swaps in the full 4K/2K atlases), its window photo, its traffic and
    // its reflections. The other light follows straight after (loadOther); until then it borrows
    // these, and the light switch waits the moment it takes.
    const cur: 'evening' | 'day' = this.night ? 'evening' : 'day';
    const other: 'evening' | 'day' = this.night ? 'day' : 'evening';
    this.firstLight = cur;
    // the window: small plates first, the sharp ones arrive after the first frames (sharpen)
    const windowSet = async (state: 'evening' | 'day'): Promise<WindowTextures> => {
      const [plate, data, fill] = await Promise.all([
        tex(`/textures/window_${state}_lo.webp`, true, true),
        tex(`/textures/window_${state}_data.webp`, false, true),
        tex(`/textures/window_${state}_fill.webp`, true, true),
      ]);
      data.generateMipmaps = false;
      data.minFilter = THREE.LinearFilter;
      data.anisotropy = 1;
      return { plate, data, fill };
    };
    // the vehicles' sprite sheets hold premultiplied colour: read them raw, decode in the shader
    const sprites = (state: 'evening' | 'day') =>
      tex(`/textures/vehicles_${state === 'evening' ? 'night' : 'day'}.webp`, false, true).then((t) => {
        t.premultiplyAlpha = false;
        t.anisotropy = 1;
        return t;
      });
    // (none of these needs the room's metadata: they start before it arrives)
    const winJob = windowSet(cur);
    const vehJob = sprites(cur);
    const envJob = loadHdr(`/textures/room_${cur}.hdr`).catch(() => null);
    // (should the metadata fail first, these settle quietly)
    for (const j of [winJob, vehJob, modelJob]) j.catch(() => undefined);
    const meta = await metaJob;
    const [view, vehicles] = await Promise.all([viewJob, vehiclesJob]);
    this.meta = meta;
    this.windowMeta = view;
    for (const [k, p] of Object.entries(meta.poses)) this.poses[k] = { pos: v3(p.pos), target: v3(p.target), fit: p.fit };
    // the telescope: close to the glass and above the balcony's rail, some 15 degrees of city in
    // the eyepiece. It starts a few degrees left of both photographs' middle (WINDOW_VIEW), at night
    // on the bridge's near tower, and pans 25 degrees each way (LOOKS.scope), inside their edges.
    this.poses.scope = { pos: v3([0.1, 1.46, -2.16]), target: v3([0.1 - 4 * Math.tan(THREE.MathUtils.degToRad(9)), 1.4, -6.16]), fit: [1.1, 1.1] };

    // what the first view does without (the side-quest wall behind the visitor, the shoes) follows just after the first frame
    const rear = meta.rear ?? [];
    type AtlasSet = { albedo: THREE.Texture; evening: THREE.Texture; day: THREE.Texture; sun: THREE.Texture };
    const sunMap = async (g: string): Promise<THREE.Texture> => {
      const url = `/textures/${g}_sun.webp`;
      return meta.bake?.[g]?.sun ? tracked(url, loadTexture(asset(url), { srgb: false, flipY: false, grey: true, aniso })) : NO_SUN;
    };
    const atlasSet = async (g: string): Promise<AtlasSet> => {
      const [albedo, light, sun] = await Promise.all([tex(`/textures/${g}_albedo_lo.webp`, true, false), tex(`/textures/${g}_light_${cur}_lo.webp`, true, false), cur === 'day' ? sunMap(g) : NO_SUN]);
      return { albedo, evening: light, day: light, sun };
    };
    const atlasJobs = meta.atlases.filter((g) => !rear.includes(g)).map(async (g) => [g, await atlasSet(g)] as const);
    const [gltf, atlases, photos, veh, env] = await Promise.all([modelJob, Promise.all(atlasJobs), winJob, vehJob, envJob, handJob]);
    this.envs[cur] = toEnv(env);
    this.reflect = reflectUniforms(
      { min: v3(meta.room?.min ?? [-1.9, 0, -2.2]), max: v3(meta.room?.max ?? [1.7, 2.75, 1.05]) },
      v3(meta.probe ?? [-0.9, 1.25, -0.7]),
    );
    if (this.envs[cur]) setReflection(this.reflect, cur, this.envs[cur], true);

    this.loadOther = async () => {
      const [lights, suns, otherWin, otherVeh, otherEnv] = await Promise.all([
        Promise.all(meta.atlases.map((g) => tex(`/textures/${g}_light_${other}_lo.webp`, true, false).then((t) => [g, t] as const))),
        Promise.all(meta.atlases.map(async (g) => [g, other === 'day' ? await sunMap(g) : NO_SUN] as const)),
        windowSet(other),
        sprites(other),
        loadHdr(`/textures/room_${other}.hdr`).catch(() => null),
      ]);
      // one upload per frame, so the room never stutters while they arrive
      const sunny = suns.filter(([, t]) => t !== NO_SUN);
      await Promise.all([...lights.map(([, t]) => t), ...sunny.map(([, t]) => t), otherWin.plate, otherWin.data, otherWin.fill, otherVeh].map((t) => this.upload(t)));
      if (this.disposed) return;
      const byAtlas = new Map(lights), sunOf = new Map(sunny);
      for (const m of this.baked) {
        const g = m.userData.atlas as string, t = byAtlas.get(g), s = sunOf.get(g);
        if (t) this.swapTexture(m, other === 'evening' ? 'lightA' : 'lightB', t);
        if (s) m.uniforms.sunMap.value = s;
      }
      this.windowView?.setTextures(other, otherWin);
      this.windowView?.setVehicles(other, otherVeh);
      await nextFrame();
      if (this.disposed) return;
      this.envs[other] = toEnv(otherEnv);
      if (this.envs[other]) setReflection(this.reflect, other, this.envs[other], false);
      pmrem.dispose();
      this.applyState(this.dayT);
    };

    const sets = new Map(atlases);
    const root = gltf.scene;
    this.motion = motionUniforms(v3(meta.pendantPivot ?? [-0.15, 2.85, -1.62]));
    // where the light comes from, for the grain of things (weights: roughly the lamps' watts)
    const lamp = (at: number[] | undefined, weight: number): Lamp[] => (at ? [{ pos: v3(at), weight }] : []);
    const L = meta.lights;
    const win = v3(meta.window.center);
    const surfaces = surfaceUniforms(
      meta.surfaces ?? [],
      meta.floorSurface ?? -1,
      [...lamp(L.pendant, 0.5), ...lamp(L.desk_lamp, 0.2), ...lamp(L.paper_lantern, 0.28), ...lamp(L.sconce, 0.16), ...lamp(L.mushroom, 0.1), { pos: win, weight: 0.12 }],
      [{ pos: win.clone().add(new THREE.Vector3(-0.6, 0.25, 0)), weight: 1.1 }, { pos: win.clone().add(new THREE.Vector3(0.6, 0.1, 0)), weight: 0.7 }],
      v3(meta.sun?.light ?? [0, 0, 0]),
    );
    this.surfaces = surfaces;
    // the sun in the air: the clear panes, as the sun sees them
    const sun = meta.sun;
    if (sun) {
      const u = this.air;
      u.airSun.value.copy(v3(sun.dir)).normalize();
      u.airPlane.value.set(sun.plane, sun.desk.y);
      u.airDesk.value.fromArray(sun.desk.rect);
      sun.panes.forEach((p, i) => u.airPanes.value[i]?.fromArray(p));
      const edge = (i: number, of: (...v: number[]) => number) => of(...sun.panes.map((p) => p[i]));
      u.airAll.value.set(edge(0, Math.min), edge(1, Math.min), edge(2, Math.max), edge(3, Math.max));
    }
    this.scene.fog = installAir(this.air);
    const dress = (mesh: THREE.Mesh, set: AtlasSet | undefined) => {
      const g = mesh.name.slice(5);
      const scales = meta.bake?.[g] ?? {};
      // Blender's 'sway' colour (movement, and in its alpha the surface) arrives as glTF COLOR_0
      const geo = mesh.geometry;
      const sway = geo.getAttribute('color');
      if (sway) {
        geo.setAttribute('sway', sway);
        geo.deleteAttribute('color');
      }
      if (set) {
        const white = (s: 'evening' | 'day') => new THREE.Vector3(...(scales[s]?.scale ?? [1, 1, 1]));
        const m = bakedMaterial({ ...set, scaleEvening: white('evening'), scaleDay: white('day') }, this.motion, surfaces, this.reflect, this.air, !!sway);
        mesh.material = m;
        m.userData.atlas = g;
        mesh.renderOrder = FRONT_TO_BACK[g] ?? 0.2;
        this.baked.push(m);
      }
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
    };
    this.loadRear = async () => {
      const [back, ...rearSets] = await Promise.all([model('studio-rear.glb'), ...rear.map(atlasSet)]);
      await Promise.all([...new Set(rearSets.flatMap((t) => [t.albedo, t.evening, t.sun]))].map((t) => this.upload(t)));
      if (this.disposed) return;
      const meshes: THREE.Mesh[] = [];
      back.scene.traverse((o) => o.name.startsWith('bake_') && (o as THREE.Mesh).isMesh && meshes.push(o as THREE.Mesh));
      for (const mesh of meshes) {
        dress(mesh, rearSets[rear.indexOf(mesh.name.slice(5))]);
        root.add(mesh);
        if (mesh.name === 'bake_shoes') this.arrive(mesh);
      }
      this.applyState(this.dayT);
    };
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const ud = o.userData || {};
      if (o.name.startsWith('bake_') && mesh.isMesh) {
        dress(mesh, sets.get(o.name.slice(5)));
      } else if (ud.hit && ud.invisible) {
        mesh.visible = false;
        this.hitTargets.push(o);
      } else if (ud.dyn === 'emitter' && mesh.isMesh) {
        const m = emitterMaterial(new THREE.Color(ud.base || '#1a1a1a'), new THREE.Color(ud.glow || '#ffd9a8'), Number(ud.strength || 1));
        mesh.material = m;
        mesh.layers.enable(GLOW_LAYER);
        this.emitters.push(m);
      } else if (ud.dyn === 'screen' && mesh.isMesh) {
        this.screenMesh = mesh;
      } else if (ud.dyn === 'glass' && mesh.isMesh) {
        mesh.material = glassMaterial(this.reflect, this.glassMix);
      } else if (mesh.isMesh) {
        const m = mesh.material as THREE.MeshStandardMaterial;
        if (m && 'envMapIntensity' in m) m.envMapIntensity = 1.0;
      }
      if (ud.hit && !ud.invisible) this.hitTargets.push(o);
    });
    this.scene.add(root);

    // display canvas
    this.screen = new Screen(
      {
        // the display's dock switches its own chapters; nothing else in the room moves
        onOpen: (id) => this.showOnScreen(id),
        onLegend: () => void this.playLegend(),
        onCursor: (c) => {
          if (this.focus === 'desk') this.renderer.domElement.style.cursor = c || 'default';
        },
        link: (url, newTab) => {
          if (newTab) window.open(url, '_blank', 'noopener');
          else window.location.href = url;
        },
        copy: (text) => void navigator.clipboard?.writeText(text).catch(() => {}),
        pageView: () => this.opts.onExit(),
        announce: (t) => this.hud.announce(t),
      },
      this.reduceMotion,
    );
    if (this.screenMesh) this.screenMesh.material = new THREE.MeshBasicMaterial({ map: this.screen.texture, toneMapped: false, fog: false });
    await this.screen.show('hello');

    // window
    this.windowView = new WindowView({
      center: v3(meta.window.center),
      size: meta.window.size,
      meta: view,
      // (the other light borrows this one's photo and traffic until loadOther brings its own)
      evening: photos,
      day: photos,
      vehicles,
      vehicleTextures: { day: veh, night: veh },
      reflect: this.reflect,
    });
    // (the window stays out of the glow pass: blooming city lights shimmered as the view moved)
    this.scene.add(this.windowView.mesh, this.windowView.drops.mesh, this.windowView.pane);

    // the dossiers on the shelf, the things on the desk, the record player
    const photo = new Image();
    photo.decoding = 'async';
    photo.src = '/img/intro-portrait.jpg'; // the legend's hero introduces him on the desk, not a photo
    // decoded off the main thread before a cover is drawn with it
    void photo.decode().then(
      () => (this.photo = photo),
      () => (photo.onload = () => (this.photo = photo)),
    );
    this.shelf = new Shelf(root, meta.dossier, () => this.photo, this.reduceMotion);
    this.desk = new Desk(root, meta.objects?.coffee ? v3(meta.objects.coffee) : null, this.reduceMotion, (picture) => displayGlass(picture, this.reflect, this.glassMix), { runlog: meta.runlog });
    // every book is read lying open on the desk (not held up and tilted): how far each reaches
    // below its page surface keeps it resting on the desk rather than in it
    if (meta.reading?.spot) this.readingSpot = v3(meta.reading.spot);
    const d = meta.dossier;
    for (const e of this.shelf.list) e.book.readOnDesk(this.readingSpot, d.thick - d.board_t - 0.0005);
    this.desk.notebook?.readOnDesk(this.readingSpot, 0.0022 + 0.0116);
    const rl = meta.runlog;
    this.desk.runlog?.readOnDesk(this.readingSpot, rl ? rl.cover_t + rl.pages_t : 0.0118);
    this.hotspots = new Hotspots(this.host, this.spotList(meta, root), (id) => this.use(id));
    // the tonearm swings about its bearing: give it a pivot there (the optimiser moved its origin)
    let arm = root.getObjectByName('tonearm');
    if (arm && meta.tonearm?.pivot) {
      const pivot = new THREE.Object3D();
      pivot.position.copy(v3(meta.tonearm.pivot));
      arm.parent?.add(pivot);
      root.updateWorldMatrix(true, true);
      pivot.attach(arm);
      arm = pivot;
    }
    // what its grooves mirror: the lamps in the evening, the window's two halves by day
    const glint = (k: string, power: number, wide: number): Glint[] => (L[k] ? [{ pos: v3(L[k]), wide, evening: [power, power * 0.76, power * 0.5], day: [0, 0, 0] }] : []);
    const pane = (dx: number, power: number): Glint => ({ pos: win.clone().add(new THREE.Vector3(dx, 0.15, 0)), wide: 0.17, evening: [0.03, 0.045, 0.075], day: [power, power * 0.97, power * 0.92] });
    this.turntable = new Turntable(root.getObjectByName('tt_platter'), root.getObjectByName('tt_record'), arm, meta.tonearm ?? { start: -20, end: -42 }, [
      ...glint('mushroom', 0.24, 0.13),
      ...glint('pendant', 0.75, 0.1),
      ...glint('desk_lamp', 0.3, 0.08),
      ...glint('paper_lantern', 0.4, 0.1),
      ...glint('sconce', 0.2, 0.07),
      pane(-0.6, 1.9),
      pane(0.55, 1.25),
    ]);
    // the clock on the side-quest wall tells the time in Budapest
    if (meta.clock) this.clock = new WallClock(root, v3(meta.clock), this.capture);

    // the console corner: a disc, a top-loader and a small television that plays the portfolio's game
    if (meta.arcade) {
      this.arcade = new Arcade(root, meta.arcade, this.host, {
        onPhase: (p) => this.onGamePhase(p),
        onCollect: (d, got) => this.hud.announce(`Deliverable ${d.n} collected: ${d.t}. ${d.d} ${got} of 5.`),
        announce: (t) => this.hud.announce(t),
      }, this.reduceMotion);
    }
    this.xg = new XgGame(this.host, {
      onDone: () => this.adoption.mark('xg'),
      onClose: () => this.renderer.domElement.focus({ preventScroll: true }),
      announce: (t) => this.hud.announce(t),
      seed: this.capture ? 7 : undefined,
      reduceMotion: this.reduceMotion,
    });
    // the Family Hub: its "Today" page on the tablet, and the morning deck to sort
    const hubMesh = root.getObjectByName('hub_screen');
    if (hubMesh instanceof THREE.Mesh) {
      this.hubScreen = new HubScreen(hubMesh);
      this.hubScreen.setNight(this.night);
    }
    this.hub = new HubDeck(this.host, {
      onDone: () => this.adoption.mark('hub'),
      onClose: () => this.renderer.domElement.focus({ preventScroll: true }),
      announce: (t) => this.hud.announce(t),
      reduceMotion: this.reduceMotion,
    });

    // the flames of the candle and the lantern
    for (const at of meta.flames ?? [meta.flame]) {
      // (the light itself sits in the middle of the flame)
      const f = new Flame(v3(at).add(new THREE.Vector3(0, -0.018, 0)));
      this.flames.push(f);
      this.scene.add(f);
    }

    // a little directional help for the live-lit objects
    this.warmLight.position.copy(v3(meta.lights.pendant ?? [0, 1.9, -1.6]));
    this.scene.add(this.warmLight);
    this.sunLight.position.set(-3, 4, -6);
    this.scene.add(this.sunLight);

    // the pendant swings on its cord; the glowing diffuser and the live light go with it
    this.pendant = new Pendant(this.motion.pivot.value, this.motion, [root.getObjectByName('pendant_diffuser'), root.getObjectByName('hit_pendant')], this.warmLight);
    // the room holds still: no swinging lamp, no drifting dust, no breeze in the curtains (anything
    // that moves on its own in a still room read as flicker)
    this.pendant.calm = true;
    this.applyState(this.dayT);

    this.rig = new CameraRig(this.poses.home);
    this.rig.calm = this.reduceMotion || this.capture;
    const start = this.poses.home;
    // arrive with a short dolly
    const from: Pose = { pos: start.pos.clone().add(new THREE.Vector3(0.5, 0.18, 0.9)), target: start.target.clone(), fit: start.fit };
    this.rig.goTo(from, 0, true);
    this.rig.goTo(start, this.reduceMotion ? 0.01 : 2.6);
    this.resize();
    this.hud.setHint(this.hintFor('home'));
    // compile the shaders before the first visible frame, in parallel where the browser can
    // (KHR_parallel_shader_compile), so the first frame does not wait on them; and hand the
    // previews to WebGL now rather than in that frame
    // (the light that rests on the papers comes first: with it their shaders are different ones)
    this.desk.setLight(this.dayT, 0);
    this.shelf.setLight(this.dayT, 0);
    await Promise.all([this.post?.warm(this.renderer, this.scene, this.rig.camera), this.renderer.compileAsync(this.scene, this.rig.camera)]);
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const mat of m ? (Array.isArray(m) ? m : [m]) : []) {
        for (const v of Object.values((mat as THREE.ShaderMaterial).uniforms ?? {})) if ((v.value as THREE.Texture)?.isTexture) this.renderer.initTexture(v.value as THREE.Texture);
        const map = (mat as THREE.MeshStandardMaterial).map;
        if (map) this.renderer.initTexture(map);
      }
    });
  }

  /**
   * Full-resolution textures, swapped in once the studio is on screen: the bake atlases (the
   * current light first), then the window photos. Until then the small previews stand in.
   */
  private async sharpen(): Promise<boolean> {
    const aniso = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    // three downloads at a time, each decoded off the main thread and handed to WebGL in a frame
    // of its own: the room sharpens without a stutter
    const slots = { free: 3, waiting: [] as (() => void)[] };
    const gate = async <T>(job: () => Promise<T>): Promise<T> => {
      if (slots.free > 0) slots.free--;
      else await new Promise<void>((r) => slots.waiting.push(r));
      try {
        return await job();
      } finally {
        const next = slots.waiting.shift();
        if (next) next();
        else slots.free++;
      }
    };
    const load = (url: string, flipY: boolean) => gate(() => loadTexture(asset(url), { srgb: true, flipY, aniso })).then((t) => this.upload(t));
    // the full 4K bake needs about 570 MB of video memory: desktops get it, tablets and
    // low-memory devices get the 2K set (270 MB)
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    const full = mem >= 8 && !this.touch && this.renderer.capabilities.maxTextureSize >= 4096;
    // (an atlas that is small already has no smaller copy: the optimiser lists those that do)
    const medium = new Set(full ? [] : this.meta?.medium);
    const sharp = (g: string, kind: string) => `/textures/${g}_${kind}${medium.has(`${g}_${kind}`) ? '_md' : ''}.webp`;
    const [cur, other]: ('evening' | 'day')[] = this.firstLight === 'evening' ? ['evening', 'day'] : ['day', 'evening'];
    const slot = (state: 'evening' | 'day') => (state === 'evening' ? 'lightA' : 'lightB');
    try {
      // the light on view first: each surface swaps once its colour and its light are both in
      const plate = load(`/textures/window_${cur}.webp`, true);
      const front = [...this.baked];
      const now = async (m: THREE.ShaderMaterial) => {
        const g = m.userData.atlas as string;
        const [albedo, light] = await Promise.all([load(sharp(g, 'albedo'), false), load(sharp(g, `light_${cur}`), false)]);
        if (this.disposed) return;
        this.swapTexture(m, 'albedoMap', albedo);
        this.swapTexture(m, slot(cur), light);
      };
      await Promise.all(front.map(now));
      this.windowView?.setTextures(cur, { plate: await plate });
      // the plaster's relief: a scan of a real wall, normals tiled over the walls and the ceiling
      if (this.surfaces) {
        const relief = await gate(() => loadTexture(asset('/textures/plaster_n.webp'), { srgb: false, flipY: true, aniso }));
        relief.wrapS = relief.wrapT = THREE.RepeatWrapping;
        this.surfaces.reliefMap.value = await this.upload(relief);
      }
      // then the other light, once its own previews are in place
      await this.otherState;
      if (this.disposed) return false;
      await Promise.all(this.baked.filter((m) => !front.includes(m)).map(now));
      if (this.disposed) return false;
      const [otherPlate, ...lights] = await Promise.all([load(`/textures/window_${other}.webp`, true), ...this.baked.map((m) => load(sharp(m.userData.atlas as string, `light_${other}`), false))]);
      if (this.disposed) return false;
      this.windowView?.setTextures(other, { plate: otherPlate });
      this.baked.forEach((m, i) => this.swapTexture(m, slot(other), lights[i]));
      return true;
    } catch {
      return false; // the previews stay; nothing else depends on this
    }
  }

  /** Hand a texture to WebGL in one of the next frames (at once while the room is not animating). */
  private upload(t: THREE.Texture): Promise<THREE.Texture> {
    if (!this.running || this.disposed) {
      if (!this.disposed) this.renderer.initTexture(t);
      return Promise.resolve(t);
    }
    return new Promise((res) => this.uploads.push([t, () => res(t)]));
  }

  /** One frame's share of the waiting textures: a big one on its own, or a few small ones together. */
  private uploadSome(): void {
    let room = UPLOAD_SHARE;
    while (this.uploads.length && room > 0) {
      const [t, done] = this.uploads[0];
      const { width = 0, height = 0 } = (t.image ?? {}) as { width?: number; height?: number };
      if (width * height > room && room < UPLOAD_SHARE) return;
      this.uploads.shift();
      this.renderer.initTexture(t);
      done();
      // (however small, each costs the browser a little: no more than six at once)
      room -= Math.max(width * height, UPLOAD_SHARE / 6);
    }
  }

  private swapTexture(m: THREE.ShaderMaterial, uniform: string, tex: THREE.Texture): void {
    const old = m.uniforms[uniform].value as THREE.Texture | null;
    m.uniforms[uniform].value = tex;
    // (a preview can stand in for both lights at first: let it go only once nothing shows it)
    if (old && old !== tex && !Object.values(m.uniforms).some((u) => u.value === old)) old.dispose();
  }

  // ------------------------------------------------------------------ lifecycle

  start(): void {
    const canvas = this.renderer.domElement;
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Window | Document, type: K | string, fn: EventListener, opts?: AddEventListenerOptions) => {
      el.addEventListener(type, fn, opts);
      this.cleanups.push(() => el.removeEventListener(type, fn, opts));
    };
    on(window, 'resize', () => this.resize());
    on(canvas, 'pointermove', (e) => this.onPointerMove(e as PointerEvent));
    on(canvas, 'pointerdown', (e) => this.onPointerDown(e as PointerEvent));
    on(canvas, 'pointerup', (e) => this.onPointerUp(e as PointerEvent));
    on(canvas, 'touchmove', ownSwipe, { passive: false });
    // (a phone reports a lifted finger as leaving too: then the view stays where it was swiped to)
    on(canvas, 'pointerleave', (e) => {
      this.pointer.set(2, 2);
      this.hud.showTip(null);
      this.screen.pointer(0, 0, 'leave');
      if ((e as PointerEvent).pointerType === 'mouse') this.rig.setPointer(0, 0);
    });
    // the system took the finger over (a call, a gesture at the edge): the swipe ends where it is
    on(canvas, 'pointercancel', () => {
      this.down = null;
      this.dragLook = false;
      if (!this.rig.roams) this.rig.setPointer(0, 0);
    });
    on(canvas, 'wheel', (e) => this.onWheel(e as WheelEvent), { passive: false });
    on(window, 'keydown', (e) => this.onKey(e as KeyboardEvent));
    on(window, 'keyup', (e) => {
      if (this.focus === 'desk' && this.screen.keyUp(e as KeyboardEvent)) e.preventDefault();
      if (this.focus === 'crt') this.arcade?.key(e as KeyboardEvent, false);
    });
    on(document, 'visibilitychange', () => (document.hidden ? this.pause() : this.resume()));
    on(canvas, 'webglcontextlost', (e) => {
      e.preventDefault();
      this.pause();
      this.contextLostTimer = window.setTimeout(() => this.opts.onFatal('graphics context lost'), 4000);
    });
    on(canvas, 'webglcontextrestored', () => {
      window.clearTimeout(this.contextLostTimer);
      // the decoded images were let go once uploaded: read them again before drawing
      void redecodeAll().then(() => this.resume());
    });
    this.host.classList.add('is-ready');
    this.hud.announce('Studio loaded. The dots mark what you can use. Press 0 to 7 to take a chapter dossier from the shelf, L for light, M for music.');
    this.exposeHooks();
    if (!this.capture) window.setTimeout(() => this.nudge(), 9000);
    void this.screen.prefetch();
    const quietly = (job?: () => Promise<void>) => (job?.() ?? Promise.resolve()).catch(() => undefined);
    // (each on its own: should the wall behind fail to arrive, the other light still does)
    this.otherState = quietly(this.loadRear)
      .then(() => quietly(this.loadOther))
      .then(() => void (this.otherSettled = true));
    this.sharpening = this.sharpen();
    void this.sharpening.then(() => (this.settled = true));
    if (!this.capture) this.resume();
    canvas.focus({ preventScroll: true });
  }

  /** Let a baked mesh fade in over half a second. */
  private arrive(mesh: THREE.Mesh): void {
    if (this.capture) return;
    // Three.js compiles a shader once more for a see-through material. So the first frame draws the
    // mesh solid, but none of its triangles: it gets the shader the room already uses, and keeps it.
    mesh.geometry.setDrawRange(0, 0);
    this.arriving = { mesh, drawn: false };
  }

  private fadeIn(dt: number): void {
    const a = this.arriving!;
    if (!a.drawn) {
      a.drawn = true;
      return;
    }
    const m = a.mesh.material as THREE.ShaderMaterial;
    if (!m.transparent) {
      a.mesh.geometry.setDrawRange(0, Infinity);
      m.transparent = true;
      m.uniforms.seen.value = 0;
    }
    m.uniforms.seen.value = Math.min(1, m.uniforms.seen.value + dt / 0.5);
    if (m.uniforms.seen.value < 1) return;
    m.transparent = false;
    this.arriving = undefined;
  }

  /** Once per browser: point at the side-quest wall, which is behind the visitor. */
  private nudge(): void {
    if (this.disposed || this.focus !== 'home' || this.inHand || this.screen.introPlaying) return;
    try {
      if (localStorage.getItem('gb.studio.nudge.quests') === '1') return;
      localStorage.setItem('gb.studio.nudge.quests', '1');
    } catch {
      /* private mode: nudge anyway */
    }
    this.hud.showToast('There is a wall behind you', 'Side quests, a cork board of them. Press Q, or use the button at the top.');
  }

  /** Test and capture hooks: window.__studio (always) and manual stepping with ?capture. */
  private exposeHooks(): void {
    const api = {
      ready: true,
      info: () => ({ focus: this.focus, arriving: this.arriving ? ((this.arriving.mesh.material as THREE.ShaderMaterial).uniforms.seen.value as number) : null, module: this.screen.current, screenReady: this.screen.ready, night: this.night, dpr: this.dpr, size: [this.renderer.domElement.width, this.renderer.domElement.height] }),
      prefetched: () => this.screen.prefetch().then(() => true),
      sharpened: () => this.sharpening ?? Promise.resolve(false),
      window: (state: 'evening' | 'day', v: { hfov?: number; yaw?: number; pitch?: number; gain?: number }) => this.windowView?.frame(state, v),
      rain: (v: number) => this.windowView && (this.windowView.rain = this.windowView['wet'] = v),
      post: (on: boolean) => this.post && (this.post.enabled = on),
      exposure: (v: number) => (this.exposure = v),
      // (pictures and tests only) the shared uniforms, for tuning the look on screen
      tune: this.capture ? { air: this.air, surfaces: this.surfaces, reflect: this.reflect, motion: this.motion, baked: this.baked, scene: this.scene, camera: this.rig.camera, view: this.windowView, state: (t: number) => this.applyState(t) } : undefined,
      open: (id: FolioId, page = 0) => this.openDossier(id, page),
      use: (id: string) => this.use(id),
      turn: (dir: number) => this.turnPage(dir),
      putDown: () => this.putDown(),
      hand: () => {
        const h = this.inHand;
        if (!h) return null;
        if (h.kind === 'book') return { id: h.id, open: h.book.openness, travel: h.book.flight.value, ...h.book.pageInfo };
        return { id: h.id, travel: h.held.flight.value, flip: h.held.flip.value, zoom: h.held.zoom.value };
      },
      spots: () => [...this.host.querySelectorAll<HTMLElement>('.spot:not(.is-hidden)')].map((el) => el.getAttribute('aria-label')),
      showOnScreen: (id: FolioId) => this.showOnScreen(id),
      legend: () => this.playLegend(),
      arcade: () => (this.arcade ? { discIn: this.arcade.discIn, phase: this.arcade.phase, collected: this.arcade.collected } : null),
      arcadePng: () => this.arcade?.canvas.toDataURL('image/png') ?? null,
      xg: () => (this.xg?.isOpen ? this.xg.debug() : null),
      hub: () => (this.hub?.isOpen ? this.hub.debug() : null),
      intro: () => this.screen.introPlaying,
      adoption: () => ({ percent: this.adoption.percent, done: this.adoption.list().filter((x) => x.done).map((x) => x.a.id) }),
      debugBook: (id: FolioId) => {
        const book = this.shelf?.get(id);
        if (!book) return null;
        const cam = this.rig.camera;
        cam.updateMatrixWorld();
        book.node.updateMatrixWorld(true);
        const proj = (o: THREE.Object3D) => {
          const p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
          const q = p.clone().project(cam);
          return { world: p.toArray().map((x) => +x.toFixed(3)), screen: [+((q.x * 0.5 + 0.5) * 1280).toFixed(0), +((-q.y * 0.5 + 0.5) * 720).toFixed(0)] };
        };
        const out: Record<string, unknown> = { node: proj(book.node), frame: proj(book.frame) };
        book.frame.children.forEach((c, i) => (out[`frameChild${i}_${c.type}_${c.visible}`] = proj(c)));
        const cover = book.node.getObjectByName(`${book.node.name}_cover`);
        if (cover) {
          out.cover = proj(cover);
          out.coverQuat = cover.quaternion.toArray().map((x) => +x.toFixed(3));
          cover.children.forEach((c, i) => (out[`coverChild${i}`] = proj(c)));
        }
        out.frameQuat = book.frame.quaternion.toArray().map((x) => +x.toFixed(3));
        out.nodeQuat = book.node.quaternion.toArray().map((x) => +x.toFixed(3));
        out.camQuat = cam.quaternion.toArray().map((x) => +x.toFixed(3));
        out.open = book.openness;
        return out;
      },
      focus: (f: Focus) => this.setFocus(f),
      // try a camera pose without a rebuild (three.js coordinates)
      pose: (pos: number[], target: number[], fit: [number, number]) =>
        this.rig.goTo({ pos: new THREE.Vector3(...pos), target: new THREE.Vector3(...target), fit }, 0.1, true),
      night: (n: boolean) => this.setNight(n),
      lookAt: (x: number, y: number) => this.rig.setPointer(x, y),
      drift: (on: boolean) => (this.drift = on ? 1 : 0),
      // advance the simulation n steps but only draw the last one (software WebGL is slow)
      step: (dt: number, n = 1) => {
        for (let i = 0; i < n; i++) this.frame(dt, i === n - 1);
      },
      screenPng: () => this.screen.canvas.toDataURL('image/png'),
      game: () => this.screen.debug(),
      screenMaterial: () => {
        const m = this.screenMesh?.material as THREE.MeshBasicMaterial | undefined;
        const uv = this.screenMesh?.geometry.getAttribute('uv');
        return { has: !!this.screenMesh, type: m?.type, map: !!m?.map, uvCount: uv?.count ?? 0, uv0: uv ? [uv.getX(0), uv.getY(0), uv.getX(2), uv.getY(2)] : null, normalized: (uv as THREE.BufferAttribute | undefined)?.normalized };
      },
      // QA: render the soundtrack's opening offline and report its levels per second
      music: async (seconds = 40, wav = false) => {
        const buf = await Lounge.render(seconds);
        if (wav) {
          // 16-bit stereo WAV, base64, for a listenable preview
          const n = buf.length;
          const data = new DataView(new ArrayBuffer(44 + n * 4));
          const str = (o: number, t: string) => [...t].forEach((c, i) => data.setUint8(o + i, c.charCodeAt(0)));
          str(0, 'RIFF');
          data.setUint32(4, 36 + n * 4, true);
          str(8, 'WAVEfmt ');
          data.setUint32(16, 16, true);
          data.setUint16(20, 1, true);
          data.setUint16(22, 2, true);
          data.setUint32(24, buf.sampleRate, true);
          data.setUint32(28, buf.sampleRate * 4, true);
          data.setUint16(32, 4, true);
          data.setUint16(34, 16, true);
          str(36, 'data');
          data.setUint32(40, n * 4, true);
          const L = buf.getChannelData(0);
          const R = buf.getChannelData(1);
          for (let i = 0; i < n; i++) {
            data.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true);
            data.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true);
          }
          let bin = '';
          const bytes = new Uint8Array(data.buffer);
          for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          return btoa(bin);
        }
        const per: { peak: number; rms: number }[] = [];
        const sr = buf.sampleRate;
        for (let s = 0; s < Math.floor(buf.duration); s++) {
          let peak = 0;
          let sum = 0;
          for (let ch = 0; ch < buf.numberOfChannels; ch++) {
            const d = buf.getChannelData(ch).subarray(s * sr, (s + 1) * sr);
            for (let i = 0; i < d.length; i++) {
              const v = Math.abs(d[i]);
              if (v > peak) peak = v;
              sum += v * v;
            }
          }
          per.push({ peak: Math.round(peak * 1000) / 1000, rms: Math.round(Math.sqrt(sum / (sr * buf.numberOfChannels)) * 1000) / 1000 });
        }
        return per;
      },
      loseContext: () => (this.renderer.getContext().getExtension('WEBGL_lose_context') as { loseContext(): void } | null)?.loseContext(),
    };
    (window as unknown as { __studio: typeof api }).__studio = api;
  }

  private pause(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.screen?.holdIntro(true);
  }

  private resume(): void {
    if (this.running || this.disposed) return;
    this.running = true;
    this.screen?.holdIntro(false);
    this.timer.update();
    const loop = () => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      // behind an open game dialog the room is frosted glass: it holds its last frame, so the
      // backdrop blur is not recomputed every frame
      // (a resize clears the canvas, so it is drawn once more)
      const draw = this.stale || !(this.xg?.isOpen || this.hub?.isOpen);
      this.stale = false;
      this.frame(undefined, draw);
    };
    this.raf = requestAnimationFrame(loop);
  }

  dispose(): void {
    this.disposed = true;
    this.pause();
    window.clearTimeout(this.contextLostTimer);
    this.cleanups.forEach((f) => f());
    this.music.dispose();
    this.screen?.dispose();
    this.arcade?.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (mat) (Array.isArray(mat) ? mat : [mat]).forEach((x) => x.dispose());
    });
    this.post?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.hud.dispose();
    this.host.classList.remove('is-ready');
    this.host.replaceChildren();
  }

  // ------------------------------------------------------------------ frame

  private frame(fixedDt?: number, draw = true): void {
    if (fixedDt === undefined) this.timer.update();
    const dt = fixedDt ?? Math.min(this.timer.getDelta(), 1 / 20);
    this.time += dt;
    if (this.drift) {
      // a slow, looping glance around the room for the page's hero video (period 12 s)
      const a = (this.time / 12) * Math.PI * 2;
      this.rig.setPointer(Math.sin(a) * 0.55, Math.sin(a * 2) * 0.18);
    }
    // physics at a fixed 120 Hz: camera, folios, record player
    this.stepper.advance(dt, (h) => this.physics(h));
    this.rig.apply();
    const portrait = this.rig.camera.aspect < 0.95;
    this.shelf?.update(this.rig.camera, portrait);
    this.desk?.update(this.rig.camera, portrait, this.time);
    this.syncReader();
    this.turntable?.update();
    this.pendant?.apply();
    // day/evening cross-fade
    if (this.dayT !== this.dayGoal) {
      const step = this.reduceMotion ? 1 : dt / 1.6;
      this.dayT = this.dayGoal > this.dayT ? Math.min(this.dayGoal, this.dayT + step) : Math.max(this.dayGoal, this.dayT - step);
      this.applyState(this.dayT);
    }
    this.windowView?.update(dt, this.time, this.rig.camera, this.reduceMotion, this.renderer.domElement.height);
    this.screen.update(dt);
    this.arcade?.update(dt);
    // the room recedes a little while something is held up to read
    const reading = this.inHand ? 1 : 0;
    this.motion.dim.value += (reading - this.motion.dim.value) * Math.min(1, dt * 4);
    this.desk?.setLight(this.dayT, this.motion.dim.value);
    this.shelf?.setLight(this.dayT, this.motion.dim.value);
    if (this.hotspots) {
      const r = this.renderer.domElement;
      // names wait until the camera is there: shown on the way, they would sit on the wrong things
      this.hotspots.update(this.rig.camera, this.focus, !this.inHand && !this.rig.underway && this.rig.speed < 0.3, r.clientWidth, r.clientHeight, this.hud.clear);
      this.hotspots.nameAll(this.time < this.namedUntil && !this.inHand);
    }
    for (const f of this.flames) f.set(1 - this.dayT);
    this.clock?.update();
    if (this.arriving) this.fadeIn(dt);
    this.uploadSome();
    if (!draw) return;
    this.renderer.toneMappingExposure = this.exposure * 2 ** THREE.MathUtils.lerp(this.iris[0].value, this.iris[1].value, this.dayT);
    this.renderer.render(this.scene, this.rig.camera);
    this.post?.render(this.renderer, this.scene, this.rig.camera, this.reduceMotion ? 0 : this.time, 1 - this.dayT);
    if (!this.capture) this.adapt(dt);
  }

  private physics(h: number): void {
    this.rig.step(h);
    for (const g of this.iris) g.step(h);
    this.windowView?.step(h);
    this.shelf?.step(h);
    this.desk?.step(h);
    this.turntable?.step(h);
  }

  /** As sharp and as rich as this machine can draw without dropping frames (core/pace.ts). */
  private adapt(dt: number): void {
    const to = this.pace.frame(dt, this.time, this.settled);
    if (!to) return;
    if (this.post) this.post.enabled = to.glow;
    if (this.surfaces) this.surfaces.fine.value = to.relief ? 1 : 0;
    if (to.dpr === this.dpr) return;
    this.dpr = to.dpr;
    this.renderer.setPixelRatio(this.dpr);
    this.resize();
  }

  private resize(): void {
    const w = this.host.clientWidth || window.innerWidth;
    const h = this.host.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.stale = true;
    if (this.rig) {
      const roamed = this.rig.roams;
      this.rig.setAspect(w / h);
      this.hangWindow();
      // a phone turned on its side may show the whole view after all, or no longer
      // (the television and the film have hints of their own)
      if (this.rig.roams !== roamed && this.focus !== 'crt' && !this.screen.introPlaying) this.hud.setHint(this.hintFor(this.focus));
    }
    this.hud?.resized();
    this.post?.setSize(w * this.dpr, h * this.dpr);
  }

  /**
   * Hang the photographs outside for the view at hand: none of it looks past their edges, and at
   * the window and the telescope they are seen from exactly where they were taken.
   */
  private hangWindow(duration = 0): void {
    const sees = (f: Focus) => this.rig.extremes(this.poses[f] ?? this.poses.home, LOOKS[f] ?? LOOKS.home);
    this.windowView?.aim(sees(this.focus), sees(this.focus === 'scope' ? 'scope' : 'window')[0].position, duration);
  }

  // ------------------------------------------------------------------ state

  private applyState(t: number): void {
    for (const m of this.baked) m.uniforms.mixT.value = t;
    this.glassMix.value = t;
    this.windowView?.setState(t);
    for (const m of this.emitters) m.emissiveIntensity = (m.userData.glowStrength as number) * (1 - t);
    this.scene.environment = (t < 0.5 ? (this.envs.evening ?? this.envs.day) : (this.envs.day ?? this.envs.evening)) ?? null;
    this.scene.environmentIntensity = 1;
    this.warmLight.intensity = 1.2 * (1 - t);
    this.sunLight.intensity = 1.4 * t;
    this.air.airLight.value.setRGB(1.0, 0.84, 0.62).multiplyScalar(0.012 * t);
    this.screen?.setNight(t < 0.5);
    // paper under a reading lamp in the evening, in daylight by day
    this.paperTint.setRGB(0.95 + 0.05 * t, 0.91 + 0.09 * t, 0.83 + 0.15 * t);
    for (const e of this.shelf?.list ?? []) e.book.setTint(this.paperTint);
    this.desk?.setTint(this.paperTint);
    this.turntable?.setLight(t);
  }

  private setNight(night: boolean): void {
    if (night !== this.night) this.adoption.mark('lights');
    this.night = night;
    // the HUD's glass is tinted for the light in the room
    this.host.classList.toggle('is-evening', night);
    this.hubScreen?.setNight(night);
    this.pendant?.nudge(0.8);
    // the other light's files arrive just after the first frame; the fade waits for them
    // (a moment at most), else it would cross-fade into the same light
    const fade = () => {
      if (this.night === night) this.dayGoal = night ? 0 : 1;
    };
    if (this.otherSettled || !this.otherState) fade();
    else void this.otherState.then(fade);
    this.hud.setNight(night);
    this.hud.announce(night ? 'Evening. The lamps are on.' : 'Daylight.');
  }

  private async toggleMusic(force?: boolean): Promise<void> {
    const on = force ?? !this.music.playing;
    if (on) await this.music.start();
    else this.music.stop();
    if (on) {
      this.adoption.mark('music');
      if (this.screen.introPlaying) this.music.hush(true);
    }
    this.turntable?.setPlaying(on);
    this.hud.setSound(on);
  }

  /** On a narrow touch screen a view is wider than the picture: its hint starts with how to see the rest. */
  private hintFor(f: Focus): string {
    return this.touch && this.rig.roams ? `Swipe to see the rest · ${HINTS[f]}` : HINTS[f];
  }

  private setFocus(f: Focus): void {
    if (f !== 'desk' && this.screen.introPlaying) this.screen.skipIntro();
    const arriving = f !== this.focus;
    this.focus = f;
    const pose = this.poses[f] ?? this.poses.home;
    const time = f === 'home' ? 1.5 : 1.25;
    this.rig.goTo(pose, time);
    if (!this.inHand) this.rig.setLook(LOOKS[f] ?? LOOKS.home);
    // (a mouse keeps its place; a finger has left the screen)
    if (this.finger) this.rig.setPointer(0, 0);
    this.hangWindow(time);
    this.iris.forEach((g, i) => {
      g.freq = 1 / time;
      g.to(IRIS[f]?.[i] ?? 0);
    });
    this.screen.attention(f === 'desk');
    this.hud.setFocused(f !== 'home');
    this.hud.atWall(atWall(f));
    this.hud.setHint(this.hintFor(f));
    this.hud.showCaption(null);
    if (f === 'home' || f === 'objects' || f === 'quests' || f === 'board' || f === 'run' || f === 'console') this.namedUntil = this.time + 1.6 + 3.5;
    if (f === 'window') this.windowView?.hurry();
    this.host.classList.toggle('is-scope', f === 'scope');
    if (f === 'desk') this.adoption.mark('desk');
    if (f === 'window') this.adoption.mark('window');
    if (atWall(f)) this.adoption.mark('quests');
    // the game runs only while someone is at the console; it waits, paused, at the television
    this.arcade?.setActive(f === 'console' || f === 'crt');
    if (f !== 'crt') this.arcade?.pause();
    if (f === 'crt') this.hud.setHint(this.crtHint());
    // the first time anyone sits down at the desk, the display tells the legend
    if (f === 'desk' && arriving && !this.capture && !this.reduceMotion && !Adoption.legendSeen()) void this.playLegend();
    if (f !== 'desk') this.renderer.domElement.style.cursor = 'default';
    this.shelf?.setHover(null);
  }

  /** Step up to the console corner. With the disc already in, on to the television. */
  private atConsole(): void {
    const a = this.arcade;
    if (!a) return;
    if (a.discIn && this.focus === 'console') return this.setFocus('crt');
    if (this.focus !== 'console') this.setFocus('console');
    this.hud.showCaption({
      ...(a.discIn ? captions.consoleOn : captions.console),
      actions: a.discIn
        ? [{ label: 'Play', act: 'arcade:play' }, { label: 'Take the disc out', act: 'arcade:eject', quiet: true }]
        : [{ label: 'Put the disc in', act: 'arcade:insert' }, { label: 'The portfolio page ↗', href: '/page/', quiet: true }],
    });
  }

  /** The disc goes in, the lid shuts, the television warms up; then the visitor sits in front of it. */
  private async insertDisc(): Promise<void> {
    const a = this.arcade;
    if (!a) return;
    if (a.discIn) return this.focus === 'crt' ? a.play() : this.setFocus('crt');
    if (this.focus !== 'console') this.setFocus('console');
    this.hud.showCaption(null);
    // the keys go to the room (and from there to the game), not to the button that was pressed
    this.renderer.domElement.focus({ preventScroll: true });
    this.hud.announce('The disc goes into the console. The television warms up.');
    if (!(await a.insert())) return;
    if (this.focus === 'console') this.setFocus('crt');
  }

  private crtHint(): string {
    const a = this.arcade;
    if (!a?.discIn) return HINTS.console;
    if (a.playing) return 'A day in the role · <kbd>←</kbd> <kbd>→</kbd> move · <kbd>Space</kbd> jump · <kbd>Shift</kbd> run · <kbd>P</kbd> or <kbd>Esc</kbd> pause';
    return HINTS.crt;
  }

  private onGamePhase(p: GamePhase): void {
    if (p === 'playing') this.adoption.mark('console');
    if (this.focus === 'crt') this.hud.setHint(this.crtHint());
    const got = this.arcade?.collected ?? 0;
    const say: Partial<Record<GamePhase, string>> = {
      ready: 'The game from the portfolio page is ready. Press Enter to start.',
      paused: 'Paused. Press Enter to carry on.',
      over: `Game over. ${got} of 5 deliverables collected; they stay collected for the next run. Press Enter to try again.`,
      won: 'Level complete: you reached HQ. Press Enter to play again.',
      error: 'The disc could not be read. The game is still on the portfolio page.',
    };
    if (say[p]) this.hud.announce(say[p]!);
  }

  /**
   * The intro film, on the display. It plays by itself the first time the visitor sits down
   * (that click is the gesture browsers want before sound), and again from the dock or the menu.
   */
  private async playLegend(): Promise<void> {
    if (this.legendBusy || this.inHand) return;
    this.legendBusy = true;
    Adoption.setLegendSeen();
    if (this.focus !== 'desk') this.setFocus('desk');
    this.hud.showCaption(null);
    this.music.hush(true);
    this.hud.setHint('The Legend of the AI Program Manager · <kbd>Esc</kbd> to skip');
    const how = await this.screen.playIntro();
    this.music.hush(false);
    this.legendBusy = false;
    if (how === 'ended') this.adoption.mark('legend');
    if (this.focus === 'desk') this.hud.setHint(HINTS.desk);
  }

  /** The display's dock: switch the chapter on screen, nothing else moves. */
  private showOnScreen(id: FolioId): void {
    void this.screen.show(id);
    this.hud.setCurrent(id);
  }

  // ------------------------------------------------------------------ things in hand

  /** Take a dossier down from the shelf and open it in front of the reader. */
  private openDossier(id: FolioId, page = 0): void {
    const book = this.shelf?.get(id);
    if (!book) return;
    if (this.inHand?.kind === 'book' && this.inHand.book === book) {
      book.goToPage(page);
      return;
    }
    this.putDown(true);
    this.hud.setCurrent(id);
    this.hud.showCaption(null);
    this.openingLine = openingLines[Math.floor(Math.random() * openingLines.length)];
    book.open(this.printScale(book), page);
    this.take({ kind: 'book', book, id });
    this.adoption.mark('dossier');
    const f = folios.find((x) => x.id === id)!;
    this.hud.announce(`Folio ${f.n}, ${f.title}, opened. ${book.pageInfo.total} pages. Use the arrow keys to turn the pages, Escape to put it back.`);
  }

  private openNotebook(): void {
    const book = this.desk?.notebook;
    if (!book) return;
    this.putDown(true);
    this.openingLine = 'Opening… mind the coffee';
    book.open(this.printScale(book));
    this.take({ kind: 'book', book, id: 'notebook' });
    this.hud.announce('The notebook: notes on building the studio. Use the arrow keys to turn the pages.');
  }

  /** The training log on the window sill: the marathon plan, written up like a programme. */
  private openRunlog(toc?: string): void {
    const book = this.desk?.runlog;
    if (!book) return;
    if (!(this.inHand?.kind === 'book' && this.inHand.book === book)) {
      this.putDown(true);
      this.hud.showCaption(null);
      this.openingLine = 'Opening… at an easy pace';
      book.open(this.printScale(book));
      this.take({ kind: 'book', book, id: 'runlog' });
      this.adoption.mark('runlog');
      this.hud.announce('The training log: Project Sub-2:55, a marathon plan written up like a programme. Use the arrow keys to turn the pages.');
    }
    const page = toc ? book.tocPage(toc) : null;
    if (page) book.goToPage(page);
    this.syncReader(true);
  }

  private pickUp(id: 'cards' | 'cv' | 'phone'): void {
    const held = id === 'cards' ? this.desk?.card : id === 'cv' ? this.desk?.cv : this.desk?.phone;
    if (!held) return;
    if (this.inHand?.kind === 'held' && this.inHand.held === held) return;
    this.putDown(true);
    held.open(this.reduceMotion);
    this.take({ kind: 'held', held, id });
    this.adoption.mark('hands');
    const say = { cards: 'A business card. Click it to turn it over.', cv: 'The one-page CV. Click to read it closer.', phone: 'The phone. Its screen has links to LinkedIn and email.' }[id];
    this.hud.announce(say);
  }

  /** Looking straight down at a book open on the desk (a few degrees off, so the top of the page
   *  is the top of the screen). The book sits a little above centre, clear of the reading bar. */
  private readingPose(book: Book): Pose {
    const g = book.geom;
    const r = this.renderer.domElement;
    const portrait = (r.clientWidth || window.innerWidth) / (r.clientHeight || window.innerHeight) < 0.95;
    // close in: the pages fill most of the height (the toolbar steps aside while reading, the
    // reading bar along the bottom stays, so the book sits a touch above the middle)
    const w = portrait ? g.boardW + 0.016 : 2 * g.boardW + 0.03;
    const h = g.boardH + 0.085;
    const s = this.readingSpot;
    const target = new THREE.Vector3(s.x, s.y + 0.03, s.z + h * 0.06);
    const H = 0.9;
    return { pos: target.clone().add(new THREE.Vector3(0, H, H * Math.tan(THREE.MathUtils.degToRad(4)))), target, fit: [w, h] };
  }

  private take(h: Exclude<InHand, null>): void {
    this.inHand = h;
    this.hud.setText(h.kind === 'book' ? h.book.html : null);
    if (h.kind === 'book') this.rig.goTo(this.readingPose(h.book), 1.1);
    this.rig.setLook(LOOKS.read);
    this.rig.setPointer(0, 0);
    this.renderer.domElement.style.cursor = 'default';
    this.hud.showTip(null);
    this.syncReader(true);
  }

  /** Put whatever is held back where it came from. */
  private putDown(quiet = false): void {
    const h = this.inHand;
    if (!h) return;
    this.inHand = null;
    if (h.kind === 'book') {
      h.book.close();
      // back to wherever the visitor was standing
      this.rig.goTo(this.poses[this.focus] ?? this.poses.home, 1.1);
    } else h.held.close(this.reduceMotion);
    this.rig.setLook(LOOKS[this.focus] ?? LOOKS.home);
    this.hud.setReader(null);
    this.hud.setText(null);
    this.hud.showTip(null);
    this.renderer.domElement.style.cursor = 'default';
    if (!quiet) this.hud.announce('Put back.');
  }

  /** Type size for print: phones get larger type (and more pages). */
  private printScale(book: Book): number {
    const r = this.renderer.domElement;
    const w = r.clientWidth || window.innerWidth;
    const portrait = w / (r.clientHeight || window.innerHeight) < 0.95;
    const g = book.geom;
    // share of the screen width one page will take
    const pageShare = portrait ? (g.pageW / (g.boardW + 0.012)) * 0.9 : (g.pageW / (2 * (g.pageU + g.pageW) + 0.012)) * 0.9;
    const css = w * pageShare;
    return THREE.MathUtils.clamp(580 / css, 1, 1.9);
  }

  private turnPage(dir: number): void {
    const h = this.inHand;
    if (h?.kind !== 'book') return;
    if (dir > 0 ? h.book.next() : h.book.prev()) this.syncReader(true);
  }

  private lastReader = '';

  /** Keep the HUD's reading bar in step with what is held. */
  private syncReader(force = false): void {
    const h = this.inHand;
    if (!h) return;
    let state: Parameters<Hud['setReader']>[0];
    if (h.kind === 'book') {
      const { left, right, total } = h.book.pageInfo;
      const f = folios.find((x) => x.id === h.id);
      const title = f ? `Folio ${f.n} · ${f.title}` : h.id === 'runlog' ? 'Training log · Sub-2:55' : 'Notebook · Building the studio';
      let sub: string;
      if (!h.book.canNext && h.book.openness > 0.9 && total > 1) this.adoption.mark('finisher');
      if (h.book.openness < 0.5) sub = this.openingLine;
      else if (left && right) sub = `Pages ${left}–${right} of ${total}`;
      else if (right || left) sub = `Page ${right || left} of ${total}`;
      else sub = h.book.showingLeft ? `Contents · ${total} pages` : 'The end';
      state = { title, sub, pager: true, canPrev: h.book.canPrev, canNext: h.book.canNext };
    } else if (h.id === 'cards') {
      state = { title: 'Business card', sub: 'Click it to turn it over', pager: false, actions: [{ label: 'Email', href: `mailto:${profile.email}` }, { label: 'LinkedIn ↗', href: profile.linkedin, quiet: true }] };
    } else if (h.id === 'cv') {
      state = { title: 'CV · one page', sub: 'Click the sheet to read closer', pager: false, actions: [{ label: 'Open the CV ↗', href: '/page/cv/' }, { label: 'Full CV ↗', href: '/page/cv-long/', quiet: true }] };
    } else {
      state = { title: 'Phone', sub: 'Tap a button on the screen', pager: false, actions: [{ label: 'LinkedIn ↗', href: profile.linkedin }] };
    }
    const key = JSON.stringify(state);
    if (!force && key === this.lastReader) return;
    this.lastReader = key;
    this.hud.setReader(state);
  }

  // ------------------------------------------------------------------ using things

  /** What happens when a thing in the room (or its dot) is used. */
  private use(id: string): void {
    if (id.startsWith('folio:')) return this.openDossier(id.slice(6) as FolioId);
    if (id.startsWith('quest:')) {
      // a card on the cork board: step up to the board first, then read it
      if (this.focus !== 'board') return this.setFocus('board');
      const key = id.slice(6);
      const c = questCards[key];
      if (!c) return;
      this.adoption.card(key);
      const actions = key === 'matchday' ? [{ label: 'Play the matchday game', act: 'xg' }] : key === 'hub' ? [{ label: 'Sort the morning', act: 'hub' }] : undefined;
      return this.hud.showCaption({ ...c, snap: key, actions });
    }
    switch (id) {
      case 'shelf':
        return this.setFocus('shelf');
      case 'objects':
        return this.setFocus('objects');
      case 'display':
      case 'desk':
        return this.setFocus('desk');
      case 'window':
        return this.setFocus(this.focus === 'window' ? 'home' : 'window');
      case 'telescope':
        return this.setFocus(this.focus === 'scope' ? 'window' : 'scope');
      case 'clock':
        if (this.focus !== 'quests' && this.focus !== 'board') this.setFocus('quests');
        return this.hud.showCaption({ title: `${captions.clock.title}: ${WallClock.now().label}`, text: captions.clock.text });
      case 'garden': {
        const wet = (this.windowView?.rain ?? 0) > 0;
        return this.hud.showCaption({ ...captions.garden, actions: this.night ? [{ label: wet ? 'Stop the rain' : 'Let it rain', act: 'rain', quiet: wet }] : undefined });
      }
      case 'basket':
        if (this.focus !== 'quests') this.setFocus('quests');
        return this.hud.showCaption(captions.basket);
      case 'lights':
        return this.setNight(!this.night);
      case 'record':
        if (this.focus !== 'record' && !this.music.playing) this.setFocus('record');
        void this.toggleMusic();
        return;
      case 'cards':
      case 'cv':
      case 'phone':
        return this.pickUp(id);
      case 'notebook':
        return this.openNotebook();
      case 'runlog':
        return this.openRunlog();
      case 'globe':
        this.desk?.spinGlobe(1);
        this.adoption.mark('sphere');
        return this.hud.showCaption({ ...captions.globe, actions: [{ label: 'Read the case', act: 'case:4' }, { label: 'Spin', act: 'spin', quiet: true }] });
      case 'coffee':
        this.desk?.pour();
        return this.hud.showCaption({ ...captions.coffee, actions: [{ label: 'Email', href: `mailto:${profile.email}` }, { label: 'LinkedIn ↗', href: profile.linkedin, quiet: true }] });
      // ---- the warm layer
      case 'throw':
        return this.hud.showCaption(captions.throw);
      case 'pouf':
        return this.hud.showCaption(captions.pouf);
      case 'drawing':
        return this.hud.showCaption(captions.drawing);
      // ---- the runner's corner
      case 'run':
        return this.setFocus('run');
      case 'shoes':
      case 'bib':
      case 'medal': {
        // the shoes are worth crouching for
        const view = id === 'shoes' && this.poses.shoes ? 'shoes' : 'run';
        if (this.focus !== view) this.setFocus(view);
        const c = captions[id];
        return this.hud.showCaption({
          ...c,
          actions: id === 'medal' ? [{ label: 'Lessons learned', act: 'runlog:Lessons learned' }, { label: 'Open the log', act: 'runlog', quiet: true }] : [{ label: 'Open the training log', act: 'runlog' }],
        });
      }
      // ---- the side-quest wall
      case 'quests':
        return this.setFocus('quests');
      case 'turn-back':
        return this.setFocus('home');
      case 'board':
        return this.setFocus(this.focus === 'board' ? 'quests' : 'board');
      case 'poster':
        if (this.focus !== 'quests' && this.focus !== 'board') this.setFocus('quests');
        return this.hud.showCaption({ ...captions.poster, actions: [{ label: 'Watch the legend', act: 'legend' }] });
      // ---- the console corner
      case 'console':
        return this.atConsole();
      case 'disc':
        return void this.insertDisc();
      case 'crt':
        if (!this.arcade?.discIn) return this.atConsole();
        if (this.focus !== 'crt') return this.setFocus('crt');
        return this.arcade.play();
      case 'ball':
        // the football is the Matchday Lab's kick-off: straight into the game
        this.hud.showCaption(null);
        return this.xg?.open();
      case 'hub':
        this.hud.showCaption(null);
        return this.hub?.open();
      case 'kettlebell':
      case 'padel':
        if (this.focus !== 'quests' && this.focus !== 'board') this.setFocus('quests');
        return this.hud.showCaption({ ...captions[id], snap: id === 'padel' ? 'padel' : undefined });
      case 'music':
        void this.toggleMusic().then(() => this.hud.showCaption({ ...(this.music.playing ? captions.musicOn : captions.musicOff), actions: [{ label: this.music.playing ? 'Stop' : 'Play', act: 'music' }] }));
        return;
      case 'print':
        return this.hud.showCaption(captions.print);
      case 'screen':
        return this.setFocus('desk');
    }
  }

  /** Buttons on the HUD's cards and reading bar. */
  private act(id: string): void {
    if (id.startsWith('open:')) {
      this.hud.showCaption(null);
      return this.openDossier(id.slice(5) as FolioId);
    }
    if (id === 'rain') {
      if (!this.windowView) return;
      this.windowView.rain = this.windowView.rain > 0 ? 0 : 0.45;
      this.hud.announce(this.windowView.rain ? 'It starts to rain over the balcony.' : 'The rain stops.');
      return this.use('garden');
    }
    if (id.startsWith('case:')) {
      this.hud.showCaption(null);
      const n = cases[Number(id.slice(5))]?.n;
      const book = this.shelf?.get('work');
      if (!book) return;
      this.openDossier('work');
      // the case's page, from the dossier's contents
      const page = n ? book.tocPage(`${n} `) : null;
      if (page) book.goToPage(page);
      this.syncReader(true);
      return;
    }
    if (id === 'spin') {
      this.adoption.mark('sphere');
      return this.desk?.spinGlobe(1);
    }
    if (id === 'music') return this.use('music');
    if (id === 'xg') {
      this.hud.showCaption(null);
      return this.xg?.open();
    }
    if (id === 'hub') {
      this.hud.showCaption(null);
      return this.hub?.open();
    }
    if (id === 'arcade:insert') {
      this.hud.showCaption(null);
      return void this.insertDisc();
    }
    if (id === 'arcade:play') {
      this.hud.showCaption(null);
      this.renderer.domElement.focus({ preventScroll: true });
      return this.setFocus('crt');
    }
    if (id === 'arcade:eject') {
      this.hud.showCaption(null);
      void this.arcade?.eject().then(() => this.focus === 'console' && this.atConsole());
      return;
    }
    if (id === 'legend') {
      this.hud.showCaption(null);
      return void this.playLegend();
    }
    if (id === 'runlog' || id.startsWith('runlog:')) {
      this.hud.showCaption(null);
      return this.openRunlog(id.slice(7) || undefined);
    }
    if (id === 'quests') {
      this.putDown(true);
      // at the wall, the same button turns you back to the desk
      return this.setFocus(atWall(this.focus) ? 'home' : 'quests');
    }
    if (id === 'home') {
      this.putDown(true);
      return this.setFocus('home');
    }
  }

  // ------------------------------------------------------------------ input

  private ndc(e: PointerEvent): void {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  private pick(): THREE.Intersection | null {
    this.raycaster.setFromCamera(this.pointer, this.rig.camera);
    const hits = this.raycaster.intersectObjects([...this.hitTargets, ...(this.screenMesh ? [this.screenMesh] : [])], true);
    return hits.find((h) => !h.object.userData.page) ?? null;
  }

  private targetOf(o: THREE.Object3D | null): THREE.Object3D | null {
    let cur = o;
    while (cur && !cur.userData?.hit) cur = cur.parent;
    return cur;
  }

  /** What the pointer is over on the thing held: a link, a page side, a face. */
  private handTarget(): { label: string; href?: string; run?: () => void } | null {
    const h = this.inHand;
    if (!h) return null;
    this.raycaster.setFromCamera(this.pointer, this.rig.camera);
    if (h.kind === 'book') {
      const hit = this.raycaster.intersectObjects(h.book.pageMeshes, false)[0];
      if (!hit?.uv) return null;
      const link = h.book.linkAt(hit.object, hit.uv);
      if (link) return { label: link.label, href: link.href };
      const side = h.book.sideOf(hit.object);
      if (side === 'right') return { label: 'Next page', run: () => this.turnPage(1) };
      if (side === 'left') return { label: 'Previous page', run: () => this.turnPage(-1) };
      return null;
    }
    const held = h.held;
    const hit = this.raycaster.intersectObjects(held.faces, false)[0];
    if (!hit?.uv) return null;
    if (h.id === 'phone') {
      const r = held.regionAt(hit.uv, PHONE_PX[0], PHONE_PX[1]);
      return r ? { label: r.label, href: r.href } : { label: 'Phone' };
    }
    if (h.id === 'cards') {
      const front = held.flip.target < Math.PI / 2 && hit.object.userData.face === 'front';
      const r = front ? held.regionAt(hit.uv, CARD_PX[0], CARD_PX[1]) : null;
      return r ? { label: r.label, href: r.href } : { label: 'Turn it over', run: () => held.turnOver() };
    }
    // the CV: click to read closer, again to see the whole page
    return {
      label: held.zoom.target > 0.5 ? 'See the whole page' : 'Read closer',
      run: () => {
        if (held.zoom.target > 0.5) held.zoom.target = 0;
        else {
          held.focus.set(THREE.MathUtils.clamp(hit.uv!.x - 0.5, -0.3, 0.3), THREE.MathUtils.clamp(hit.uv!.y - 0.5, -0.32, 0.32));
          held.zoom.target = 1;
        }
      },
    };
  }

  private follow(href: string): void {
    if (/^https?:/.test(href)) window.open(href, '_blank', 'noopener');
    else window.location.href = href;
  }

  private onPointerMove(e: PointerEvent): void {
    this.ndc(e);
    this.finger = e.pointerType !== 'mouse';
    if (this.inHand) {
      if (this.down && e.pointerType !== 'mouse') return;
      const t = this.handTarget();
      this.renderer.domElement.style.cursor = t && (t.href || t.run) ? 'pointer' : 'default';
      this.hud.showTip(t && e.pointerType === 'mouse' ? t.label : null, e.clientX, e.clientY);
      return;
    }
    if (this.down && e.pointerType !== 'mouse') {
      const dx = e.clientX - this.down.x;
      const dy = e.clientY - this.down.y;
      if (Math.hypot(dx, dy) > 8) this.dragLook = true;
      if (this.dragLook) this.rig.setPointer(THREE.MathUtils.clamp(this.down.aside - dx / this.rig.swipe(this.renderer.domElement.clientWidth), -1, 1), THREE.MathUtils.clamp(dy / 200, -1, 1), true);
      return;
    }
    if (e.pointerType === 'mouse') this.rig.setPointer(this.pointer.x, this.pointer.y);
    const hit = this.pick();
    const target = this.targetOf(hit?.object ?? null);
    const hitId = (target?.userData.hit as string | undefined) ?? '';
    // pointer on the display while sitting at the desk goes to the screen UI
    if (hitId === 'screen' && this.focus === 'desk' && hit?.uv) {
      this.screen.pointer(hit.uv.x * 1600, hit.uv.y * 1000, 'move');
      this.hud.showTip(null);
      this.shelf?.setHover(null);
      return;
    }
    this.screen.pointer(0, 0, 'leave');
    this.hovered = target;
    const folioId = hitId.startsWith('folio:') ? (hitId.slice(6) as FolioId) : null;
    this.shelf?.setHover(folioId);
    let label = (target?.userData.label as string | undefined) ?? '';
    if (folioId) {
      const f = folios.find((x) => x.id === folioId)!;
      label = `Folio ${f.n} · ${f.title} · open`;
    } else if (hitId === 'lights') label = this.night ? `${label} · switch to day` : `${label} · switch to evening`;
    else if (hitId === 'record' || hitId === 'music') label = this.music.playing ? `${label} · stop the music` : `${label} · play a record`;
    else if (hitId === 'screen') label = 'Sit at the desk';
    else if (hitId === 'cards') label = 'Business cards · take one';
    else if (hitId === 'cv' || hitId === 'phone' || hitId === 'notebook' || hitId === 'runlog') label = `${label} · pick up`;
    else if (hitId.startsWith('quest:')) label = this.focus === 'board' ? `${label} · read` : 'Side quests · step closer';
    else if (hitId === 'board') label = this.focus === 'board' ? 'Step back' : 'Side quests · step closer';
    else if (hitId === 'shoes' && this.focus === 'run') label = `${label} · step closer`;
    else if (hitId === 'shoes' || hitId === 'bib' || hitId === 'medal') label = this.focus === 'run' || this.focus === 'shoes' ? label : `${label} · the runner’s corner`;
    else if (hitId === 'console') label = this.arcade?.discIn ? 'Retro console · to the television' : this.focus === 'console' ? 'Retro console · put the disc in' : 'Retro console · step closer';
    else if (hitId === 'disc') label = this.arcade?.discIn ? 'The disc is in · play' : 'Yellow disc · put it in';
    else if (hitId === 'crt') label = !this.arcade?.discIn ? 'The television · put the disc in first' : this.focus !== 'crt' ? 'The television · play' : this.arcade.playing ? '' : 'Press start';
    else if (hitId === 'ball') label = 'Football · kick off Matchday Lab';
    else if (hitId === 'hub') label = 'Family Hub · sort the morning';
    this.renderer.domElement.style.cursor = target ? 'pointer' : 'default';
    this.hud.showTip(target && label && e.pointerType === 'mouse' ? label : null, e.clientX, e.clientY);
  }

  private onPointerDown(e: PointerEvent): void {
    this.down = { x: e.clientX, y: e.clientY, t: performance.now(), aside: this.rig.roams ? this.rig.aside : 0 };
    this.dragLook = false;
    this.finger = e.pointerType !== 'mouse';
    this.ndc(e);
    if (this.inHand) return;
    const hit = this.pick();
    if (this.targetOf(hit?.object ?? null)?.userData.hit === 'screen' && this.focus === 'desk' && hit?.uv) this.screen.pointer(hit.uv.x * 1600, hit.uv.y * 1000, 'down');
  }

  private onPointerUp(e: PointerEvent): void {
    const down = this.down;
    this.down = null;
    if (!down) return;
    if (this.inHand) {
      const dx = e.clientX - down.x;
      const dy = e.clientY - down.y;
      // a swipe turns the page
      if (this.inHand.kind === 'book' && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) return this.turnPage(dx < 0 ? 1 : -1);
      if (Math.hypot(dx, dy) > 8) return;
      this.ndc(e);
      const t = this.handTarget();
      if (!t) return this.putDown();
      if (t.href) return this.follow(t.href);
      t.run?.();
      return;
    }
    if (this.dragLook) {
      this.dragLook = false;
      // a view wider than the screen stays where the finger left it, so what it uncovered can be tapped
      this.rig.setPointer(this.rig.roams ? this.rig.aside : 0, 0, this.rig.roams);
      return;
    }
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return;
    this.ndc(e);
    const hit = this.pick();
    const target = this.targetOf(hit?.object ?? null);
    const id = (target?.userData.hit as string | undefined) ?? '';
    if (id === 'screen') {
      if (this.focus === 'desk' && hit?.uv) this.screen.pointer(hit.uv.x * 1600, hit.uv.y * 1000, 'up');
      else this.setFocus('desk');
      return;
    }
    if (id) return this.use(id);
    if (this.hud.captionOpen) return this.hud.showCaption(null);
    if (this.hud.panelOpen) {
      this.hud.toggleMenu(false);
      return this.hud.toggleAdoption(false);
    }
    // a stray click beside the television does not end a game in progress
    if (this.focus === 'crt' && this.arcade?.playing) return;
    if (this.focus !== 'home') this.setFocus(PARENT[this.focus] ?? 'home');
  }

  private onWheel(e: WheelEvent): void {
    if (this.inHand?.kind !== 'book') return;
    e.preventDefault();
    const now = performance.now();
    if (now - this.wheelAt > 400) this.wheelAcc = 0;
    this.wheelAcc += Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(this.wheelAcc) > 80 && now - this.wheelAt > 380) {
      this.turnPage(this.wheelAcc > 0 ? 1 : -1);
      this.wheelAcc = 0;
      this.wheelAt = now;
    }
  }

  private onKey(e: KeyboardEvent): void {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target as HTMLElement;
    if (target && target.closest('.hud, .spots') && (e.key === 'Enter' || e.key === ' ')) return;
    if (this.screen.introPlaying && (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      return this.screen.skipIntro();
    }
    if (this.xg?.isOpen) {
      // the xG game is a dialog: its own controls take the keys, Escape closes it
      if (e.key === 'Escape') {
        e.preventDefault();
        this.xg.close();
      }
      return;
    }
    if (this.hub?.isOpen) {
      // so is the Family Hub's deck (its arrow keys sort the cards)
      if (e.key === 'Escape') {
        e.preventDefault();
        this.hub.close();
      }
      return;
    }
    if (this.focus === 'crt' && this.arcade?.discIn && !this.inHand && !this.hud.captionOpen) {
      const a = this.arcade;
      if (e.key === 'Escape' && a.playing) {
        e.preventDefault();
        return a.pause();
      }
      if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        if (a.playing) a.pause();
        else if (a.phase === 'paused') a.play();
        return;
      }
      if (e.key === 'Enter' || (e.key === ' ' && !a.playing)) {
        e.preventDefault();
        return a.play();
      }
      if (a.key(e, true)) return;
      // while the game runs, the studio's own shortcuts wait
      if (a.playing) return;
    }
    if (this.inHand) {
      if (e.key === 'Escape') return this.putDown();
      if (this.inHand.kind === 'book' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'PageDown' || e.key === 'PageUp')) {
        e.preventDefault();
        return this.turnPage(e.key === 'ArrowRight' || e.key === 'PageDown' ? 1 : -1);
      }
      if (this.inHand.kind === 'held' && this.inHand.id === 'cards' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        return this.inHand.held.turnOver();
      }
    }
    if (e.key === 'Escape') {
      if (this.hud.captionOpen) return this.hud.showCaption(null);
      if (this.hud.panelOpen) {
        this.hud.toggleMenu(false);
        return this.hud.toggleAdoption(false);
      }
      // one step back: from the cork board or the console to the wall, from the television to the console
      if (this.focus !== 'home') this.setFocus(PARENT[this.focus] ?? 'home');
      return;
    }
    if (/^[0-7]$/.test(e.key)) {
      this.openDossier(folios[Number(e.key)].id);
      return;
    }
    if (e.key === 'l' || e.key === 'L') return this.setNight(!this.night);
    if (e.key === 'q' || e.key === 'Q') return this.act(atWall(this.focus) ? 'home' : 'quests');
    if (e.key === 'm' || e.key === 'M') return void this.toggleMusic();
    if (this.inHand) return;
    if (this.focus === 'desk' && this.screen.key(e)) {
      e.preventDefault();
      return;
    }
    if (this.focus === 'desk' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      const i = folios.findIndex((f) => f.id === this.screen.current);
      const next = (i + (e.key === 'ArrowRight' ? 1 : folios.length - 1)) % folios.length;
      this.showOnScreen(folios[next].id);
    }
  }

  // ------------------------------------------------------------------ hotspots

  private spotList(meta: StudioMeta, root: THREE.Object3D): Spot[] {
    const o = meta.objects ?? {};
    const at = (k: string, dy = 0) => (o[k] ? v3(o[k]).add(new THREE.Vector3(0, dy, 0)) : null);
    const centre = (name: string, dy = 0) => {
      const n = root.getObjectByName(name);
      if (!n) return null;
      const b = new THREE.Box3().setFromObject(n);
      return b.getCenter(new THREE.Vector3()).add(new THREE.Vector3(0, dy, 0));
    };
    const shelfAt = (() => {
      const a = root.getObjectByName('folio_00');
      const b = root.getObjectByName('folio_07');
      if (!a || !b) return null;
      return a.position.clone().lerp(b.position, 0.5).add(new THREE.Vector3(0.02, 0.33, 0));
    })();
    const list: (Spot | null)[] = [
      shelfAt && { id: 'shelf', label: 'Dossiers · one per chapter', at: shelfAt, focus: ['home'] },
      centre('tt_platter', 0.05) && { id: 'record', label: 'Record player', at: centre('tt_platter', 0.05)!, focus: ['home'] },
      this.screenMesh ? { id: 'display', label: 'Sit at the desk', at: centre('screen', 0.12)!, focus: ['home'] } : null,
      { id: 'objects', label: 'On the desk', at: v3([0.32, 0.86, -1.72]), focus: ['home'] },
      { id: 'window', label: 'Budapest, outside', at: v3([0.62, 2.05, -2.3]), focus: ['home'] },
      // on the upper end of the tube, the first of it to come into sight from the window
      at('telescope') && { id: 'telescope', label: 'Telescope · look closer', at: at('telescope')!.add(new THREE.Vector3(0.018, 0.05, -0.115)), focus: ['home', 'window'] },
      at('garden', 0.02) && { id: 'garden', label: 'Balcony flowers', at: at('garden', 0.02)!, focus: ['window'] },
      at('clock') && { id: 'clock', label: 'Budapest time', at: at('clock')!, focus: ['quests'] },
      at('cards', 0.03) && { id: 'cards', label: 'Business cards', at: at('cards', 0.03)!, focus: ['objects'] },
      at('phone', 0.02) && { id: 'phone', label: 'Phone', at: at('phone', 0.02)!, focus: ['objects'] },
      at('cv', 0.02) && { id: 'cv', label: 'CV', at: at('cv', 0.02)!, focus: ['objects'] },
      at('notebook', 0.02) && { id: 'notebook', label: 'Notebook · build notes', at: at('notebook', 0.02)!, focus: ['objects'] },
      at('globe', 0.1) && { id: 'globe', label: 'Global network', at: at('globe', 0.1)!, focus: ['objects'] },
      at('coffee', 0.03) && { id: 'coffee', label: 'Coffee?', at: at('coffee', 0.03)!, focus: ['objects'] },
      at('music', 0.04) && { id: 'music', label: 'Music', at: at('music', 0.04)!, focus: ['objects'] },
      // the warm layer and the side quests
      at('runlog', 0.03) && { id: 'runlog', label: 'Training log · Sub-2:55', at: at('runlog', 0.03)!, focus: ['home', 'run'] },
      at('bib') && { id: 'run', label: 'The runner’s corner', at: at('bib')!, focus: ['home'] },
      at('board') && { id: 'quests', label: 'Turn around · Side quests', at: at('board')!, focus: ['home', 'objects', 'run'], edge: 'right' as const },
      { id: 'turn-back', label: 'Turn around · Back to the desk', at: v3([0.32, 0.86, -1.72]), focus: ['quests', 'board'], edge: 'left' as const },
      at('shoes', 0.06) && { id: 'shoes', label: 'Megablasts · Ekiden green', at: at('shoes', 0.06)!, focus: ['run'] },
      at('bib') && { id: 'bib', label: '255', at: at('bib')!, focus: ['run'] },
      at('medal') && { id: 'medal', label: 'Finisher medal', at: at('medal')!, focus: ['run'] },
      // between the board's two rows, so it sits on cork rather than on a card
      at('board') && { id: 'board', label: 'The cork board · step closer', at: at('board', -0.03)!, focus: ['quests'] },
      at('poster') && { id: 'poster', label: 'Film poster · The roadmap, unrolled', at: at('poster')!, focus: ['quests'] },
      at('kettlebell') && { id: 'kettlebell', label: 'Kettlebell', at: at('kettlebell')!, focus: ['quests'] },
      at('padel') && { id: 'padel', label: 'Padel', at: at('padel')!, focus: ['quests'] },
      at('hub') && { id: 'hub', label: 'Family Hub · sort the morning', at: at('hub', 0.1)!, focus: ['quests'] },
      at('console') && { id: 'console', label: 'Retro console', at: at('console', 0.05)!, focus: ['quests'] },
      at('ball') && { id: 'ball', label: 'Football · kick off Matchday Lab', at: at('ball', 0.02)!, focus: ['quests'] },
      at('disc') && { id: 'disc', label: 'Yellow disc · put it in', at: at('disc', 0.02)!, focus: ['console'], when: () => !this.arcade?.discIn },
      at('crt') && { id: 'crt', label: 'The television · play', at: at('crt', 0.02)!, focus: ['console'], when: () => !!this.arcade?.discIn },
      // a card's dot sits on its bottom edge and its name hangs below, clear of the cards beside it
      ...Object.entries(meta.quests ?? {}).map(([key, pos]) => {
        const h = meta.questSize?.[key]?.[1] ?? 0;
        return { id: `quest:${key}`, label: questCards[key]?.title ?? key, at: v3(pos).add(new THREE.Vector3(0, -h / 2 + 0.012, 0)), focus: ['board'] as Focus[], place: 'below' as const };
      }),
    ];
    return list.filter((x): x is Spot => !!x);
  }
}

export function describeStudio(): string {
  return `${profile.name}'s studio`;
}
