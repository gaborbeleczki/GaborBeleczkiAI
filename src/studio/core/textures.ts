import * as THREE from 'three';
import { configureTexture } from './materials.ts';

// Images for the room, decoded off the main thread.
//
// three's TextureLoader hands WebGL an <img>; the browser then decodes it on the main thread the
// moment it is uploaded, and a 4K atlas held a frame for a few hundred milliseconds. Here the
// image is decoded by createImageBitmap (a background thread) before it ever reaches WebGL, so an
// upload is a copy and nothing more. Same pixels: no colour conversion, no premultiplying, and the
// vertical flip done while decoding rather than by WebGL.
//
// A decoded bitmap is the size of the texture in memory (64 MB for a 4K atlas), so it is released
// once WebGL has its copy. If the graphics context is lost and restored, `redecodeAll` reads the
// images again (from the browser's cache) before the next frame needs them.

const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
const safari = /^((?!chrome|android).)*safari/i.test(ua);
const safariVersion = safari ? Number(/version\/(\d+)/i.exec(ua)?.[1] ?? 0) : 0;
const firefox = /firefox\/(\d+)/i.exec(ua);
// the same browsers three's GLTFLoader trusts with ImageBitmap options
const bitmaps = typeof createImageBitmap !== 'undefined' && !(safari && safariVersion < 17) && !(firefox && Number(firefox[1]) < 98);

export interface TextureOptions {
  srgb: boolean;
  flipY: boolean;
  /** one channel is all there is: a quarter of the video memory */
  grey?: boolean;
  aniso?: number;
}

/** The server has no such file: asking again is no use. */
class Missing extends Error {}

/** A moment, or until the connection is back. */
const pause = (ms: number): Promise<void> =>
  new Promise((res) => {
    if (navigator.onLine !== false) return void setTimeout(res, ms);
    addEventListener('online', () => res(), { once: true });
    setTimeout(res, 30000);
  });

/**
 * Run a download, and again if the connection drops or the server is busy: after half a second,
 * two seconds and six. Half of the room arrives after the first frame, and none of it may stay
 * away, or stay blurred, because a phone lost its signal for a moment.
 */
async function persist<T>(job: () => Promise<T>): Promise<T> {
  for (const wait of [500, 2000, 6000]) {
    try {
      return await job();
    } catch (e) {
      if (e instanceof Missing) throw e;
    }
    await pause(wait);
  }
  return job();
}

interface Answer {
  ok: boolean;
  status: number;
  blob: Blob;
}

/** What the page asked for before the scripts were here (the head of index.html). */
const early = (globalThis as { __early?: Record<string, Promise<Answer>> }).__early ?? {};

const ask = async (url: string): Promise<Answer> => {
  const res = await fetch(url);
  return { ok: res.ok, status: res.status, blob: await res.blob() };
};

/** A file of the room, whole. */
export const download = (url: string): Promise<Blob> =>
  persist(async () => {
    const begun = early[url];
    delete early[url];
    const { ok, status, blob } = await (begun ?? ask(url));
    if (ok) return blob;
    const busy = status >= 500 || status === 429 || status === 408;
    throw new (busy ? Error : Missing)(`${status} ${url}`);
  });

const live = new Map<THREE.Texture, { url: string; flipY: boolean }>();

async function decode(url: string, flipY: boolean): Promise<ImageBitmap | HTMLImageElement> {
  if (bitmaps) {
    const blob = await download(url);
    return createImageBitmap(blob, flipY ? { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' } : { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  }
  // older Safari and Firefox: an <img>, decoded ahead of the upload where the browser can
  return persist(async () => {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    if (img.decode) await img.decode();
    else await new Promise<void>((res, rej) => ((img.onload = () => res()), (img.onerror = () => rej(new Error(url)))));
    return img;
  });
}

function adopt(tex: THREE.Texture, image: ImageBitmap | HTMLImageElement, flipY: boolean): void {
  tex.image = image;
  if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) {
    // already the right way up; WebGL ignores the flag for bitmaps anyway
    tex.flipY = false;
    tex.onUpdate = () => {
      if (tex.image === image) image.close();
    };
  } else {
    tex.flipY = flipY;
    tex.onUpdate = null;
  }
  tex.needsUpdate = true;
}

/** A texture whose image is decoded before it reaches WebGL. */
export async function loadTexture(url: string, opts: TextureOptions): Promise<THREE.Texture> {
  const tex = configureTexture(new THREE.Texture(), opts);
  await loadInto(tex, url, opts.flipY);
  return tex;
}

/** Fill a texture that is already in use (it draws nothing until its image arrives). */
export async function loadInto(tex: THREE.Texture, url: string, flipY: boolean): Promise<void> {
  const image = await decode(url, flipY);
  adopt(tex, image, flipY);
  if (!live.has(tex)) tex.addEventListener('dispose', () => live.delete(tex));
  live.set(tex, { url, flipY });
}

/** After a lost graphics context comes back: read every image again for its next upload. */
export async function redecodeAll(): Promise<void> {
  await Promise.all(
    [...live].map(async ([tex, { url, flipY }]) => {
      try {
        adopt(tex, await decode(url, flipY), flipY);
      } catch {
        /* this one stays blank; the rest of the room is drawn */
      }
    }),
  );
}

/** The next animation frame (or a short wait, in a background tab). */
export const nextFrame = (): Promise<void> => new Promise((res) => (document.hidden ? setTimeout(res, 16) : requestAnimationFrame(() => res())));

/**
 * Fetch a file that is also published gzipped (`<url>.gz` beside it, made at build time because
 * the host does not compress models or HDR images) and return a blob URL of the original bytes.
 * Browsers without DecompressionStream, or a missing .gz, get the plain file.
 */
export async function fetchGzipped(url: string): Promise<string> {
  if (typeof DecompressionStream !== 'undefined') {
    const q = url.indexOf('?');
    const gz = q < 0 ? `${url}.gz` : `${url.slice(0, q)}.gz${url.slice(q)}`;
    // (only a .gz that is not there is worth a second request: a lost connection would lose both)
    const packed = await download(gz).catch((e) => (e instanceof Missing ? null : Promise.reject(e)));
    try {
      if (packed) {
        const head = new Uint8Array(await packed.slice(0, 2).arrayBuffer());
        // (should a host ever decompress it in transit, the bytes arrive ready to use)
        const gzipped = head[0] === 0x1f && head[1] === 0x8b;
        return URL.createObjectURL(gzipped ? await new Response(packed.stream().pipeThrough(new DecompressionStream('gzip'))).blob() : packed);
      }
    } catch {
      /* it would not unpack: the plain file */
    }
  }
  return URL.createObjectURL(await download(url));
}
