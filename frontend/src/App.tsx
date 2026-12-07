import { useQuery } from '@tanstack/react-query'
import { NavLink, Route, Routes } from 'react-router'
import { apiFetch } from './api/client'
import type { Charger } from './api/types'

function ChargerList() {
    const { data, isPending, isError, error } = useQuery({
    queryKey: ['chargers'],
    queryFn: () => apiFetch<Charger[]>('/api/chargers'),
  });

  if (isPending) {
    return <p>Loading...</p>;
  }

  if (isError) {
    return <p>{error.message}</p>
  }

  return (
    <ul>
      {data.map((charger) => (
        <li key={charger.id}>
          <strong>{charger.name}</strong> ({charger.code}) - {charger.location}, {charger.powerKw} kW
        </li>
      ))}
    </ul>
  );
}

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
        <Route path="/" element={<ChargerList />} />
        <Route path="/window" element={<p>Coming Soon!</p>} />
        <Route path="/reservations" element={<p>Coming Soon!</p>} />
      </Routes>
    </div>
  );
}
