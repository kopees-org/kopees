// Turns the rendered PNGs into the files in packages/mcp/art. node save.mjs <folder with the PNGs>
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const from = process.argv[2] ?? join(import.meta.dirname, 'out');
const to = join(import.meta.dirname, '../../packages/mcp/art');
mkdirSync(to, { recursive: true });
/** Our name: the scene's name. */
const PHOTOS = { room: 'home', 'room-night': 'home_night', glass: 'glass_day', 'glass-night': 'glass', valley: 'valley', 'valley-night': 'valley_night', temple: 'stoa', 'temple-night': 'stoa_night', silk: 'silk', 'silk-night': 'silk_night' };
const CUTOUTS = { ridge: 'ridge', 'ridge-night': 'ridge_night', lamp: 'lamp', speaker: 'speaker', dial: 'dial', blinds: 'blinds', column: 'column', urn: 'urn', books: 'book', hourglass: 'hourglass' };
await Promise.all([
  ...Object.entries(PHOTOS).map(([name, scene]) => sharp(join(from, `${scene}.png`)).flatten().jpeg({ quality: 82, mozjpeg: true }).toFile(join(to, `${name}.jpg`))),
  ...Object.entries(CUTOUTS).map(([name, scene]) => sharp(join(from, `${scene}.png`)).png({ palette: true, quality: 90, effort: 9 }).toFile(join(to, `${name}.png`))),
]);
