/**
 * The pictures of icons people pick from the icon libraries (`@kopees/core/icons`). Phones can't
 * draw SVG without a library, so this server gets an icon's drawing from its open-source package on
 * jsDelivr and turns it into a PNG. An address holds the library's version, so its picture never
 * changes and can be cached forever. Phones load it without a key, like flows.
 */
import { Resvg, initWasm } from '@resvg/resvg-wasm';
import { iconSourceUrl, iconSvg, readIconAddress, type IconAddress } from '@kopees/core/icons';

/** A shape is shown at up to 56 points, so this is sharp on every phone. */
const SHAPE_PIXELS = 192;
/** Finished pictures are also used large, as stickers and media. */
const PICTURE_PIXELS = 512;
const SOURCE_TIMEOUT_MS = 6000;
const MAX_SOURCE_BYTES = 200_000;
const KEPT_IN_MEMORY = 500;

const HEADERS = {
  // Studio's preview colors the shape on its own address.
  'Access-Control-Allow-Origin': '*',
  'Cross-Origin-Resource-Policy': 'cross-origin',
  'X-Content-Type-Options': 'nosniff',
};

/** The program that draws: a file's bytes on Node, a compiled module on Cloudflare. */
type Renderer = Exclude<Parameters<typeof initWasm>[0], Promise<unknown>>;
export type LoadRenderer = () => Promise<Renderer>;

export class IconPictures {
  private ready: Promise<void> | undefined;
  private readonly kept = new Map<string, Uint8Array<ArrayBuffer>>();

  constructor(
    private readonly load: LoadRenderer,
    private readonly fetchSource: typeof fetch = (...args) => fetch(...args),
  ) {}

  /** The picture, or null when the library has no such icon. Throws when the drawing can't be reached. */
  async picture(icon: IconAddress): Promise<Uint8Array<ArrayBuffer> | null> {
    const key = JSON.stringify(icon);
    const known = this.kept.get(key);
    if (known) return known;
    const source = await this.fetchSource(iconSourceUrl(icon), { signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS) });
    if (source.status === 404 || source.status === 403) return null;
    if (!source.ok) throw new Error(`Icon source answered ${source.status}`);
    const file = await source.text();
    const svg = file.length > MAX_SOURCE_BYTES ? undefined : iconSvg(icon.library, file, `#${icon.color ?? '000000'}`);
    if (!svg) return null;
    await this.start();
    const drawing = new Resvg(svg, { fitTo: { mode: 'width', value: icon.color ? PICTURE_PIXELS : SHAPE_PIXELS }, font: { loadSystemFonts: false } });
    try {
      const image = drawing.render();
      const png = new Uint8Array(image.asPng());
      image.free();
      if (this.kept.size >= KEPT_IN_MEMORY) this.kept.delete(this.kept.keys().next().value!);
      this.kept.set(key, png);
      return png;
    } finally {
      drawing.free();
    }
  }

  private start(): Promise<void> {
    this.ready ??= this.load().then(startOnce).catch((err: unknown) => {
      this.ready = undefined;
      throw err;
    });
    return this.ready;
  }
}

let started: Promise<void> | undefined;
/** The renderer can only be started once in a process. */
const startOnce = (program: Renderer): Promise<void> => (started ??= initWasm(program));

/** `GET /v1/icons/<library>@<version>/<style>/<name>/<shape or color>.png` */
export async function respondWithIcon(request: Request, icons: IconPictures | undefined): Promise<Response> {
  const { pathname } = new URL(request.url);
  const icon = icons && readIconAddress(pathname);
  if (!icon) return Response.json({ error: 'Icon not found' }, { status: 404, headers: HEADERS });
  const etag = `"${pathname.slice('/v1/icons/'.length)}"`;
  const forever = { ...HEADERS, ETag: etag, 'Cache-Control': 'public, max-age=31536000, immutable' };
  if (request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers: forever });
  try {
    const png = await icons.picture(icon);
    if (!png) return Response.json({ error: 'Icon not found' }, { status: 404, headers: { ...HEADERS, 'Cache-Control': 'public, max-age=300' } });
    return new Response(png, { headers: { ...forever, 'Content-Type': 'image/png' } });
  } catch (err) {
    console.error('An icon could not be drawn', err);
    return Response.json({ error: 'The icon could not be loaded' }, { status: 502, headers: { ...HEADERS, 'Cache-Control': 'no-store' } });
  }
}
