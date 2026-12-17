import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { totp } from '../src/services/totp.js';

const PORT = 3000 + Math.floor(Math.random() * 2000);
const BASE = `http://127.0.0.1:${PORT}`;
let child: ChildProcess;
let tmp: string;

async function api(path: string, opts: RequestInit = {}, token?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(opts.headers as any) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const r = await fetch(BASE + path, { ...opts, headers });
  const data = await r.json().catch(() => ({}));
  return { status: r.status, data };
}

beforeAll(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'lumo-e2e-'));
  child = spawn('npx', ['tsx', 'server/src/index.ts'], {
    cwd: join(__dirname, '../..'),
    env: { ...process.env, PORT: String(PORT), LUMO_DB_PATH: join(tmp, 'e2e.db'), LUMO_TEST_SECRETS: '1' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + '/api/kunden/validate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"spielerNummer":"LUMO-1234-6"}' });
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Server startet nicht');
}, 30_000);

afterAll(() => {
  child?.kill();
  if (tmp) rmSync(tmp, { recursive: true, force: true });
});

describe('E2E: Kernabläufe über HTTP', () => {
  const nr = 'LUMO-1234-6';

  it('Kunde: Validierung, Sperre, Limits, Status', async () => {
    let r = await api('/api/kunden/validate', { method: 'POST', body: JSON.stringify({ spielerNummer: 'LUMO-1234-0' }) });
    expect(r.status).toBe(400);
    r = await api('/api/kunden/validate', { method: 'POST', body: JSON.stringify({ spielerNummer: nr }) });
    expect(r.status).toBe(200);
    expect(r.data.valid).toBe(true);

    // Unbefristet ohne Bestätigung -> abgelehnt
    r = await api('/api/kunden/sperre', { method: 'POST', body: JSON.stringify({ spielerNummer: nr, dauer: 'unbestimmt', bestaetigtUnbefristet: false }) });
    expect(r.status).toBe(400);

    // Befristete Sperre 1 Monat
    r = await api('/api/kunden/sperre', { method: 'POST', body: JSON.stringify({ spielerNummer: nr, dauer: '1m', bestaetigtUnbefristet: false }) });
    expect(r.status).toBe(200);
    expect(r.data.bis).toBeTruthy();

    // Limit-Senkung sofort, Erhöhung ausstehend
    r = await api('/api/kunden/limits', { method: 'POST', body: JSON.stringify({ spielerNummer: nr, schluessel: 'einsatz_pro_tag_eur', wert: 20 }) });
    expect(r.data.sofort).toBe(true);
    r = await api('/api/kunden/limits', { method: 'POST', body: JSON.stringify({ spielerNummer: nr, schluessel: 'einsatz_pro_tag_eur', wert: 100 }) });
    expect(r.data.sofort).toBe(false);

    r = await api('/api/kunden/validate', { method: 'POST', body: JSON.stringify({ spielerNummer: nr }) });
    expect(r.data.status.status).toBe('befristet_gesperrt');
  });

  it('Registerstelle: 2FA-Login, Akte, Protokoll, CSV-Export', async () => {
    let r = await api('/api/registerstelle/login', { method: 'POST', body: JSON.stringify({ name: 'registerstelle-demo', code: '000000' }) });
    expect(r.status).toBe(401);
    const code = totp('JBSWY3DPEHPK3PXP');
    r = await api('/api/registerstelle/login', { method: 'POST', body: JSON.stringify({ name: 'registerstelle-demo', code }) });
    expect(r.status).toBe(200);
    const token = r.data.token;

    r = await api('/api/registerstelle/kunden', {}, token);
    expect(r.data.kunden.length).toBe(2);
    r = await api('/api/registerstelle/akte/' + nr, {}, token);
    expect(r.data.sperren.length).toBe(1);
    expect(r.data.synchronisationen.length).toBeGreaterThan(0);
    r = await api('/api/registerstelle/protokoll', {}, token);
    expect(r.data.protokoll.length).toBeGreaterThan(0);
    const csv = await fetch(BASE + '/api/registerstelle/protokoll/export.csv', { headers: { Authorization: `Bearer ${token}` } });
    expect(await csv.text()).toContain('vorgangs_nummer');
  });

  it('Betrieb: 2FA-Login, Sync-Ansicht (keine Aufhebungsfunktion vorhanden)', async () => {
    const code = totp('JBSWY3DPEHPK3PXP');
    let r = await api('/api/betrieb/login', { method: 'POST', body: JSON.stringify({ betriebKey: 'casino-01', code }) });
    expect(r.status).toBe(200);
    const token = r.data.token;
    r = await api('/api/betrieb/syncs', {}, token);
    expect(r.data.syncs.length).toBeGreaterThan(0);
    expect(r.data.syncs.every((s: any) => s.status === 'bestaetigt')).toBe(true);
    // Es existiert keine betriebliche Aufhebungs-Route
    r = await api('/api/betrieb/sperre-aufheben', { method: 'POST', body: '{}' }, token);
    expect(r.status).toBe(404);
  });
});
