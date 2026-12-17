import React, { useState } from 'react';
import { api, fmtDe } from '../api';
import { Hilfsangebote } from '../components/Pflicht';

export function RegisterstelleView() {
  const [token, setToken] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [fehler, setFehler] = useState('');
  const [kunden, setKunden] = useState<any[]>([]);
  const [akte, setAkte] = useState<any>(null);
  const [suche, setSuche] = useState('');
  const [nachweis, setNachweis] = useState({ sperreId: '', datum: '', fachstelle: '', art: '' });
  const [meldung, setMeldung] = useState('');

  async function login() {
    setFehler('');
    try {
      const r = await api.registerLogin(name, code);
      setToken(r.token);
      const k = await api.registerKunden(r.token);
      setKunden(k.kunden);
    } catch (e: any) { setFehler(e.message); }
  }

  async function akteLaden(nr: string) {
    setFehler(''); setMeldung('');
    try { setAkte(await api.registerAkte(token, nr)); } catch (e: any) { setFehler(e.message); }
  }

  async function nachweisSpeichern() {
    setFehler(''); setMeldung('');
    try {
      await api.registerNachweis(token, Number(nachweis.sperreId), nachweis.datum, nachweis.fachstelle, nachweis.art);
      setMeldung('Beratungsnachweis erfasst.');
    } catch (e: any) { setFehler(e.message); }
  }

  async function aufheben(sperreId: number) {
    setFehler(''); setMeldung('');
    try {
      await api.registerAufheben(token, sperreId);
      setMeldung('Befristete Sperre aufgehoben.');
      if (akte) await akteLaden(akte.spieler_nummer);
    } catch (e: any) { setFehler(e.message); }
  }

  if (!token) {
    return (
      <div className="karte">
        <h1>Registerstelle</h1>
        <p>Anmeldung mit Zwei-Faktor-Absicherung (TOTP). Demo-Benutzer: registerstelle-demo.</p>
        <label>Benutzername</label>
        <input value={name} onChange={(e) => setName(e.target.value)} />
        <label>TOTP-Code (6 Stellen)</label>
        <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} />
        <button onClick={login}>Anmelden</button>
        {fehler && <p className="fehler">{fehler}</p>}
        <Hilfsangebote />
      </div>
    );
  }

  return (
    <div>
      <div className="karte">
        <h1>Registerstelle – Kundenübersicht</h1>
        <input placeholder="Suche nach Spielernummer…" value={suche} onChange={async (e) => {
          setSuche(e.target.value);
          const k = await api.registerKunden(token, e.target.value);
          setKunden(k.kunden);
        }} />
        <table>
          <thead><tr><th>Spielernummer</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {kunden.map((k) => (
              <tr key={k.spieler_nummer}>
                <td>{k.spieler_nummer}</td>
                <td><span className="status-badge">{k.status}</span></td>
                <td><button className="sekundaer" onClick={() => akteLaden(k.spieler_nummer)}>Akte</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {akte && (
        <div className="karte">
          <h2>Akte {akte.spieler_nummer}</h2>
          <p>Status: <span className="status-badge">{akte.status}</span></p>
          <h3>Maßnahmen</h3>
          <table>
            <thead><tr><th>Art</th><th>Details</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {akte.sperren.map((s: any) => (
                <tr key={s.id}>
                  <td>Sperre ({s.dauer})</td>
                  <td>von {fmtDe(s.von)}{s.bis ? ` bis ${fmtDe(s.bis)}` : ' – endgültig'}</td>
                  <td>{s.status}</td>
                  <td>
                    {s.status === 'abgelaufen' && s.dauer !== 'unbestimmt' && (
                      <button className="sekundaer" onClick={() => aufheben(s.id)}>Aufheben</button>
                    )}
                    {s.dauer === 'unbestimmt' && <span className="hinweis">endgültig – nicht aufhebbar</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Beratungsnachweis erfassen (nur befristete Sperren)</h3>
          <input placeholder="Sperre-ID" value={nachweis.sperreId} onChange={(e) => setNachweis({ ...nachweis, sperreId: e.target.value })} />
          <input type="date" value={nachweis.datum} onChange={(e) => setNachweis({ ...nachweis, datum: e.target.value })} />
          <input placeholder="Fachstelle" value={nachweis.fachstelle} onChange={(e) => setNachweis({ ...nachweis, fachstelle: e.target.value })} />
          <input placeholder="Nachweisart" value={nachweis.art} onChange={(e) => setNachweis({ ...nachweis, art: e.target.value })} />
          <button onClick={nachweisSpeichern}>Nachweis speichern</button>
          <h3>Synchronisationsstatus je Betrieb</h3>
          <table>
            <thead><tr><th>Betrieb</th><th>Vorgang</th><th>Status</th><th>Bestätigt</th></tr></thead>
            <tbody>
              {akte.synchronisationen?.map((s: any, i: number) => (
                <tr key={i}><td>{s.betrieb_name}</td><td>{s.aktion}</td><td>{s.status}</td><td>{fmtDe(s.bestaetigt_am)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {fehler && <p className="fehler">{fehler}</p>}
      {meldung && <p className="erfolg">{meldung}</p>}
      <div className="karte"><Hilfsangebote /></div>
    </div>
  );
}
