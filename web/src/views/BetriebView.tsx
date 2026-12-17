import React, { useState } from 'react';
import { api, fmtDe } from '../api';
import { Hilfsangebote } from '../components/Pflicht';

export function BetriebView() {
  const [token, setToken] = useState('');
  const [key, setKey] = useState('');
  const [code, setCode] = useState('');
  const [fehler, setFehler] = useState('');
  const [syncs, setSyncs] = useState<any[]>([]);
  const [betrieb, setBetrieb] = useState('');

  async function login() {
    setFehler('');
    try {
      const r = await api.betriebLogin(key, code);
      setToken(r.token);
      const s = await api.betriebSyncs(r.token);
      setSyncs(s.syncs); setBetrieb(s.betriebe);
    } catch (e: any) { setFehler(e.message); }
  }

  async function aktualisieren() {
    const s = await api.betriebSyncs(token);
    setSyncs(s.syncs); setBetrieb(s.betriebe);
  }

  if (!token) {
    return (
      <div className="karte">
        <h1>Betriebs-Datenbank</h1>
        <p>Anmeldung mit Zwei-Faktor-Absicherung (TOTP). Demo-Betriebe: casino-01, automaten-01, online-01.</p>
        <label>Betriebsschlüssel</label>
        <input value={key} onChange={(e) => setKey(e.target.value)} />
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
        <h1>Betrieb: {betrieb}</h1>
        <p>
          Die hier angezeigten zentralen Maßnahmen sind verbindliche Vorgaben des zentralen Registers.
          Eine Aufhebung, Abänderung oder Abwendung ist in dieser Ansicht nicht möglich.
        </p>
        <button className="sekundaer" onClick={aktualisieren}>Aktualisieren</button>
        <table>
          <thead><tr><th>Spielernummer</th><th>Maßnahme</th><th>Empfangen (UTC)</th><th>Status</th><th>Bestätigt</th></tr></thead>
          <tbody>
            {syncs.map((s, i) => (
              <tr key={i}>
                <td>{s.spieler_nummer ?? '–'}</td>
                <td>{s.aktion}</td>
                <td>{fmtDe(s.zeitstempel)}</td>
                <td><span className="status-badge">{s.status}</span></td>
                <td>{fmtDe(s.bestaetigt_am)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="karte"><Hilfsangebote /></div>
    </div>
  );
}
