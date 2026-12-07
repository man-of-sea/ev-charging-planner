import { useQuery } from "@tanstack/react-query";
import type { Charger } from "../../api/types";
import { apiFetch } from "../../api/client";

export function ChargerList() {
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