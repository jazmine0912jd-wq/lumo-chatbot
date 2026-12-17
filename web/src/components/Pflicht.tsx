import React from 'react';

export function Warnleiste() {
  return (
    <div className="warnleiste" role="alert">
      Glücksspiel kann süchtig machen. Spielteilnahme ab 18 Jahren. Glücksspielsucht-Hotline: 0800 / 20 52 42
    </div>
  );
}

export function Hilfsangebote() {
  return (
    <div className="hilfe">
      <strong>Hilfe ist kostenlos und vertraulich:</strong>
      <ul>
        <li>Glücksspielsucht-Hotline: 0800 / 20 52 42 (MedUni Wien)</li>
        <li>Telefonseelsorge: 142</li>
        <li>Spielsuchthilfe Wien: 01 / 544 13 57</li>
        <li><a href="https://gesundheit.gv.at">gesundheit.gv.at</a></li>
        <li>Bei Krisen zusätzlich: <a href="https://suizid-praevention.gv.at">suizid-praevention.gv.at</a></li>
      </ul>
    </div>
  );
}

export function DemoKennzeichnung() {
  return <div className="demo-kennzeichnung">Fiktive Demonstration ohne Echtgeld.</div>;
}

export function DatenschutzHinweis() {
  return (
    <div className="hilfe">
      <strong>Ihre Rechte (Art. 15 bis 21 DSGVO):</strong> Auskunft, Berichtigung, Löschung, Einschränkung,
      Datenübertragbarkeit und Widerspruch. Beschwerderecht bei der Datenschutzbehörde. Lumo speichert nur
      Ihre zentrale Spielernummer, Ihre Maßnahmen und das Protokoll – keine Spiel- oder Zahlungsdaten.
    </div>
  );
}
