import React, { useState } from 'react';
import { api, LIMITS, fmtDe } from '../api';
import { Hilfsangebote, DatenschutzHinweis } from '../components/Pflicht';

const NUMMER_REGEX = /^LUMO-\d{4}-\d$/;

function pruefzifferOk(nummer: string): boolean {
  if (!NUMMER_REGEX.test(nummer)) return false;
  const digits = nummer.slice(5, 9).split('').map(Number);
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let n = digits[i];
    if ((digits.length - i) % 2 === 0) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return (10 - (sum % 10)) % 10 === Number(nummer.slice(10, 11));
}

export function KundenView() {
  const [nummer, setNummer] = useState('');
  const [status, setStatus] = useState<any>(null);
  const [fehler, setFehler] = useState('');
  const [meldung, setMeldung] = useState('');
  const [dauer, setDauer] = useState('1m');
  const [unbefristetBestaetigt, setUnbefristetBestaetigt] = useState(false);
  const [limitWerte, setLimitWerte] = useState<Record<string, string>>({});

  async function laden(nr: string) {
    setFehler(''); setMeldung('');
    try {
      const r = await api.validate(nr);
      setStatus(r.status);
    } catch (e: any) { setFehler(e.message); setStatus(null); }
  }

  async function sperreAbschicken() {
    setFehler(''); setMeldung('');
    if (dauer === 'unbestimmt' && !unbefristetBestaetigt) {
      setFehler('Bitte bestätigen Sie ausdrücklich, dass eine Sperre für unbestimmte Zeit endgültig und unwiderruflich ist.');
      return;
    }
    try {
      const r = await api.sperre(nummer, dauer, dauer === 'unbestimmt' ? unbefristetBestaetigt : false);
      setMeldung(
        `Die Sperre ist ab sofort wirksam – in allen angeschlossenen Betrieben. Sie können von keinem Betrieb abgewandt werden. ` +
        `Automatisch wurde die Marketing-Abmeldung vorgenommen und das Restguthaben zur Auszahlung freigegeben. ` +
        (r.bis ? `Die Sperre endet am ${fmtDe(r.bis)}.` : 'Die Sperre für unbestimmte Zeit ist endgültig.')
      );
      setUnbefristetBestaetigt(false);
      await laden(nummer);
    } catch (e: any) { setFehler(e.message); }
  }

  async function limitSpeichern(key: string) {
    setFehler(''); setMeldung('');
    const roh = limitWerte[key]?.trim();
    const wert = roh === '' ? null : Number(roh);
    try {
      const r = await api.limit(nummer, key, wert);
      setMeldung(
        r.sofort
          ? 'Die Senkung ist ab sofort wirksam – in allen angeschlossenen Betrieben.'
          : `Die Erhöhung ist vorgemerkt und wird automatisch nach Ablauf der 24-stündigen Bedenkfrist am ${fmtDe(r.wirksamAb)} wirksam.`
      );
      await laden(nummer);
    } catch (e: any) { setFehler(e.message); }
  }

  const aktiveSperre = status?.sperren?.find((s: any) => s.status === 'aktiv');

  return (
    <div>
      <div className="karte">
        <h1>Lumo</h1>
        <p className="serif">
          Wenn Sie das Gefühl haben, dass das Spielen Sie belastet: Viele Menschen nutzen Spielerschutzmaßnahmen;
          das ist ein üblicher Schritt. Sie können hier ohne Login eine zentrale Sperre oder Limits auslösen –
          beides gilt automatisch in allen angeschlossenen Betrieben.
        </p>
        <label htmlFor="nr">Ihre zentrale Spielernummer (Format LUMO-XXXX-X)</label>
        <input
          id="nr"
          value={nummer}
          placeholder="LUMO-1234-6"
          onChange={(e) => setNummer(e.target.value.toUpperCase())}
          onBlur={() => nummer && pruefzifferOk(nummer) && laden(nummer)}
        />
        {nummer && !pruefzifferOk(nummer) && (
          <p className="fehler">Die Prüfziffer stimmt nicht. Format: LUMO-XXXX-X.</p>
        )}
        <button onClick={() => laden(nummer)} disabled={!pruefzifferOk(nummer)}>
          Status anzeigen
        </button>
        {fehler && <p className="fehler">{fehler}</p>}
        {meldung && <p className="erfolg">{meldung}</p>}
      </div>

      {status && (
        <>
          <div className="karte">
            <h2>Zentrale Sperre auslösen</h2>
            <p>
              Eine Spielersperre (Selbstausschluss) setzt eine Pause, die automatisch in allen angeschlossenen
              Betrieben gilt. Die Sperre wird sofort wirksam.
            </p>
            <label htmlFor="dauer">Dauer der Sperre</label>
            <select id="dauer" value={dauer} onChange={(e) => { setDauer(e.target.value); setUnbefristetBestaetigt(false); }}>
              <option value="1m">1 Monat</option>
              <option value="3m">3 Monate</option>
              <option value="unbestimmt">Unbestimmte Zeit (endgültig)</option>
            </select>
            {dauer === 'unbestimmt' && (
              <label>
                <input
                  type="checkbox"
                  checked={unbefristetBestaetigt}
                  onChange={(e) => setUnbefristetBestaetigt(e.target.checked)}
                  style={{ width: 'auto', marginRight: '0.5rem' }}
                />
                Ich bestätige ausdrücklich, dass eine Sperre für unbestimmte Zeit endgültig und unwiderruflich ist.
              </label>
            )}
            <button onClick={sperreAbschicken}>Sperre jetzt auslösen</button>
          </div>

          <div className="karte">
            <h2>Limits setzen oder ändern</h2>
            <p>
              Senkungen sind sofort wirksam. Erhöhungen werden erst nach einer Bedenkfrist von 24 Stunden
              automatisch wirksam.
            </p>
            {LIMITS.map((kat) => (
              <div key={kat.kategorie}>
                <h3>{kat.kategorie}</h3>
                {kat.werte.map((w) => {
                  const akt = status.limits?.find((l: any) => l.schluessel === w.key);
                  return (
                    <div key={w.key} style={{ marginBottom: '0.75rem' }}>
                      <label htmlFor={w.key}>
                        {w.label} ({w.einheit}) – aktuell: {akt?.wert ?? 'kein Limit'}
                        {akt?.wert_ausstehend != null && (
                          <span className="hinweis"> · Erhöhung auf {akt.wert_ausstehend} ausstehend, wirksam am {fmtDe(akt.ausstehend_wirksam_ab)}</span>
                        )}
                      </label>
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <input
                          id={w.key}
                          type="number"
                          min="0"
                          placeholder="Neuer Wert (leer = kein Limit)"
                          value={limitWerte[w.key] ?? ''}
                          onChange={(e) => setLimitWerte({ ...limitWerte, [w.key]: e.target.value })}
                        />
                        <button className="sekundaer" onClick={() => limitSpeichern(w.key)}>Speichern</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="karte">
            <h2>Ihr Status</h2>
            <p>Status: <span className="status-badge">{status.status}</span></p>
            {aktiveSperre && (
              <p>
                Aktive Sperre ({aktiveSperre.dauer === '1m' ? '1 Monat' : aktiveSperre.dauer === '3m' ? '3 Monate' : 'unbestimmt, endgültig'})
                {' '}vom {fmtDe(aktiveSperre.von)}
                {aktiveSperre.bis ? ` bis ${fmtDe(aktiveSperre.bis)}` : ' – endgültig, nicht aufhebbar'}.
              </p>
            )}
            <h3>Verlauf Ihrer Aktionen</h3>
            <table>
              <thead><tr><th>Zeitpunkt (UTC)</th><th>Aktion</th><th>Auslöser</th></tr></thead>
              <tbody>
                {status.verlauf?.map((v: any) => (
                  <tr key={v.vorgangs_nummer}><td>{fmtDe(v.zeitstempel)}</td><td>{v.aktion}</td><td>{v.ausloeser}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="karte">
        <Hilfsangebote />
        <DatenschutzHinweis />
      </div>
    </div>
  );
}
