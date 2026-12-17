async function req(path: string, opts: RequestInit = {}, token?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(opts.headers as any) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const r = await fetch(path, { ...opts, headers });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Fehler ${r.status}`);
  return data;
}

export const api = {
  validate: (spielerNummer: string) => req('/api/kunden/validate', { method: 'POST', body: JSON.stringify({ spielerNummer }) }),
  sperre: (spielerNummer: string, dauer: string, bestaetigtUnbefristet: boolean) =>
    req('/api/kunden/sperre', { method: 'POST', body: JSON.stringify({ spielerNummer, dauer, bestaetigtUnbefristet }) }),
  limit: (spielerNummer: string, schluessel: string, wert: number | null) =>
    req('/api/kunden/limits', { method: 'POST', body: JSON.stringify({ spielerNummer, schluessel, wert }) }),
  registerLogin: (name: string, code: string) => req('/api/registerstelle/login', { method: 'POST', body: JSON.stringify({ name, code }) }),
  registerKunden: (token: string, spielerNummer = '') => req(`/api/registerstelle/kunden?spielerNummer=${encodeURIComponent(spielerNummer)}`, {}, token),
  registerAkte: (token: string, nr: string) => req(`/api/registerstelle/akte/${encodeURIComponent(nr)}`, {}, token),
  registerNachweis: (token: string, sperreId: number, datum: string, fachstelle: string, art: string) =>
    req('/api/registerstelle/beratungsnachweis', { method: 'POST', body: JSON.stringify({ sperreId, datum, fachstelle, art }) }, token),
  registerAufheben: (token: string, sperreId: number) =>
    req('/api/registerstelle/sperre-aufheben', { method: 'POST', body: JSON.stringify({ sperreId }) }, token),
  registerProtokoll: (token: string, q: Record<string, string> = {}) =>
    req('/api/registerstelle/protokoll?' + new URLSearchParams(q), {}, token),
  betriebLogin: (betriebKey: string, code: string) => req('/api/betrieb/login', { method: 'POST', body: JSON.stringify({ betriebKey, code }) }),
  betriebSyncs: (token: string) => req('/api/betrieb/syncs', {}, token),
};

export const LIMITS = [
  { kategorie: 'Intensität', werte: [{ key: 'spielzeit_pro_tag_stunden', label: 'Spielzeit (Stunden pro Tag)', einheit: 'h/Tag' }] },
  { kategorie: 'Häufigkeit', werte: [
    { key: 'spieltage_pro_woche', label: 'Spieltage pro Woche', einheit: 'Tage/Woche' },
    { key: 'spieltage_pro_monat', label: 'Spieltage pro Monat', einheit: 'Tage/Monat' }] },
  { kategorie: 'Verlust', werte: [
    { key: 'verlust_pro_woche_eur', label: 'Verlust pro Woche', einheit: 'EUR/Woche' },
    { key: 'verlust_pro_monat_eur', label: 'Verlust pro Monat', einheit: 'EUR/Monat' }] },
  { kategorie: 'Einsatz', werte: [
    { key: 'einsatz_pro_stunde_eur', label: 'Einsatz pro Stunde', einheit: 'EUR/Stunde' },
    { key: 'einsatz_pro_tag_eur', label: 'Einsatz pro Tag', einheit: 'EUR/Tag' }] },
];

export function fmtDe(iso: string | null): string {
  if (!iso) return '–';
  return new Date(iso).toLocaleString('de-AT', { timeZone: 'Europe/Vienna' });
}
