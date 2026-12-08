import fs from 'fs';
import path from 'path';
import { BRAND } from './brand.js';

const DIR = 'logo';
const NAMES = ['logo.svg', 'logo.png', 'logo.webp', 'logo.jpg', 'logo.jpeg'];

export const staticHeaders = res => res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");

const findLogo = () => {
  const files = fs.existsSync(DIR) ? fs.readdirSync(DIR) : [];
  return NAMES.map(n => files.find(f => f.toLowerCase() === n)).find(Boolean);
};

export function logoRoutes(app) {
  app.get('/api/brand', (req, res) => {
    const f = findLogo();
    res.json({ name: BRAND, logo: f ? `/brand/${encodeURIComponent(f)}?v=${Math.round(fs.statSync(path.join(DIR, f)).mtimeMs)}` : null });
  });
}
