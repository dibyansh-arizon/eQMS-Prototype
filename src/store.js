import { buildSeed, SCHEMA_VERSION } from './seed.js';

const KEY = 'arizon_eqms_prototype_db';
const ok = (d) => d && d.schema === SCHEMA_VERSION && Array.isArray(d.records);

// Persistence: data/eqms-db.json via the Vite dev/preview-server middleware and
// browser localStorage. The newest copy wins; a schema mismatch re-seeds.
export async function loadDB() {
  let server = null; let local = null;
  try {
    const res = await fetch('/api/db', { cache: 'no-store' });
    if (res.ok) { const d = await res.json(); if (ok(d)) server = d; }
  } catch (e) { /* server persistence unavailable */ }
  try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (ok(d)) local = d; } catch (e) { /* ignore */ }
  const pick = [server, local].filter(Boolean).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))[0];
  return pick || buildSeed(new Date());
}

let timer = null;
export function saveDB(db) {
  const d = { ...db, savedAt: Date.now() };
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* ignore */ }
  clearTimeout(timer);
  timer = setTimeout(() => {
    fetch('/api/db', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }).catch(() => {});
  }, 300);
}
export function resetDB() {
  try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  return buildSeed(new Date());
}
