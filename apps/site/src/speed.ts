import { startSpeedReport } from '../../studio/src/speed';
import { pageName } from './pageName';

// Only in builds with VITE_SPEED_REPORTS=1 (scripts/speed.mjs adds it to the pages).
const page = pageName(window.location.pathname);
if (page) startSpeedReport(page, import.meta.env.VITE_API_URL?.replace(/\/+$/, '') ?? '');
