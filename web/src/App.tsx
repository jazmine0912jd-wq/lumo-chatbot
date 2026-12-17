import React, { useState } from 'react';
import { Warnleiste, DemoKennzeichnung } from './components/Pflicht';
import { KundenView } from './views/KundenView';
import { RegisterstelleView } from './views/RegisterstelleView';
import { BetriebView } from './views/BetriebView';

type Bereich = 'kunde' | 'registerstelle' | 'betrieb';

export default function App() {
  const [bereich, setBereich] = useState<Bereich>('kunde');
  return (
    <>
      <Warnleiste />
      <nav className="bereiche" aria-label="Bereiche">
        <button className={bereich === 'kunde' ? 'aktiv' : ''} onClick={() => setBereich('kunde')}>Lumo-Kundenansicht</button>
        <button className={bereich === 'registerstelle' ? 'aktiv' : ''} onClick={() => setBereich('registerstelle')}>Registerstelle</button>
        <button className={bereich === 'betrieb' ? 'aktiv' : ''} onClick={() => setBereich('betrieb')}>Betrieb</button>
      </nav>
      <main>
        {bereich === 'kunde' && <KundenView />}
        {bereich === 'registerstelle' && <RegisterstelleView />}
        {bereich === 'betrieb' && <BetriebView />}
      </main>
      <DemoKennzeichnung />
    </>
  );
}
