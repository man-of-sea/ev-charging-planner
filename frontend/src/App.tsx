import { NavLink, Route, Routes } from 'react-router'
import { MixPage } from './features/mix/MixPage';

export default function App() {
  return (
    <div>
      <nav style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem' }}>
        <NavLink to="/" end>
          Chargers / Mix
        </NavLink>
        <NavLink to="/window">Best Window</NavLink>
        <NavLink to="/reservations">Reservations</NavLink>
      </nav>

      <Routes>
        <Route path="/" element={<MixPage />} />
        <Route path="/window" element={<p>Coming Soon!</p>} />
        <Route path="/reservations" element={<p>Coming Soon!</p>} />
      </Routes>
    </div>
  );
}
