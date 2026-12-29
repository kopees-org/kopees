// Turns the rendered PNGs into the files in packages/mcp/art. node save.mjs <folder with the PNGs>
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const from = process.argv[2] ?? join(import.meta.dirname, 'out');
const to = join(import.meta.dirname, '../../packages/mcp/art');
mkdirSync(to, { recursive: true });
/** Our name: the scene's name. */
const PHOTOS = { 'valley-sky': 'valley_sky', 'valley-sky-night': 'valley_sky_night', room: 'home', 'room-night': 'home_night', glass: 'glass_day', 'glass-night': 'glass', valley: 'valley', 'valley-night': 'valley_night', temple: 'stoa', 'temple-night': 'stoa_night', silk: 'silk', 'silk-night': 'silk_night' };
const CUTOUTS = { ridge: 'ridge', 'ridge-night': 'ridge_night', lamp: 'lamp', speaker: 'speaker', dial: 'dial', blinds: 'blinds', column: 'column', urn: 'urn', books: 'book', hourglass: 'hourglass' };
/** Soft edges and long gradients: these show bands in a PNG of a reasonable size. */
const LAYERS = { 'valley-sun': 'valley_sun', 'valley-sun-night': 'valley_sun_night', 'valley-hills': 'valley_hills', 'valley-hills-night': 'valley_hills_night' };
await Promise.all([
  ...Object.entries(PHOTOS).map(([name, scene]) => sharp(join(from, `${scene}.png`)).flatten().jpeg({ quality: 82, mozjpeg: true }).toFile(join(to, `${name}.jpg`))),
  ...Object.entries(CUTOUTS).map(([name, scene]) => sharp(join(from, `${scene}.png`)).png({ palette: true, quality: 90, effort: 9 }).toFile(join(to, `${name}.png`))),
  ...Object.entries(LAYERS).map(([name, scene]) => sharp(join(from, `${scene}.png`)).webp({ quality: 88, alphaQuality: 95 }).toFile(join(to, `${name}.webp`))),
]);
