import { Bar, BarChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useMix } from "../../api/queries";
import { formatDayLabel } from "../../lib/time";

const FUEL_CONFIG: Array<{ key: string; label: string; color: string }> = [
    { key: 'wind', label: 'Wind', color: '#15803d'},
    { key: 'solar', label: 'Solar', color: '#22c55e'},
    { key: 'hydro', label: 'Hydro', color: '#10b981'},
    { key: 'nuclear', label: 'Nuclear', color: '#4ade80'},
    { key: 'biomass', label: 'Biomass', color: '#84cc16'},
    { key: 'gas', label: 'Gas', color: '#78716c'},
    { key: 'coal', label: 'Coal', color: '#44403c'},
    { key: 'imports', label: 'Imports', color: '#a8a29e'},
    { key: 'other', label: 'Other', color: '#d6d3d1'},
];

export function MixPage() {
    const { data, isPending, isError, error } = useMix();

    if (isPending) {
        return <p>Loading energy mix...</p>
    }

    if (isError) {
        return <p className="text-red-600">{error.message}</p>
    }

    const days = data.days ?? [];
    // A day with only a few forecast hours (e.g. just the windy night) is not
    // comparable with full days, so it only competes when no day is complete.
    const completeDays = days.filter((d) => d.complete && d.cleanPerc !== null);
    const candidates = completeDays.length > 0 ? completeDays : days;
    const maxCleanPct = Math.max(...candidates.map((d) => d.cleanPerc ?? -1), -1);

    const rows = days.map((day) => {
        const label = formatDayLabel(day.date);
        const flatMix: Record<string, number | string> = { label };
        for (const fuel of FUEL_CONFIG) {
            flatMix[fuel.key] = day.mix ? Number((day.mix[fuel.key] ?? 0).toFixed(1)) : 0;
        }
        return flatMix;
    });

    return (
        <section className="space-y-6">
            <div className="flex items-baseline justify-between">
                <h1 className="text-2xl font-bold">UK Grid Energy Mix</h1>
                <span className="text-xs text-slate-500">All dates in UK time</span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {days.map((day) => {
                    const isCleanest = candidates.includes(day) && day.cleanPerc === maxCleanPct && maxCleanPct > 0;
                    const isPartial = !day.complete;
                    const coveredHours = day.slotCount / 2;
                    const totalHours = day.expectedSlotCount / 2

                    return (
                        <div
                            key={day.date}
                            className={`rounded-lg border p-4 bg-white ${
                                isCleanest ? 'border-emerald-600 ring-1 ring-emerald-600' : 'border-slate-200'
                            }`} 
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-sm font-medium text-slate-600">
                                    {formatDayLabel(day.date)}
                                </span>
                                {isCleanest && (
                                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                                        Cleanest
                                    </span>
                                )}
                            </div>

                            <p className="mt-2 text-3xl font-bold text-emerald-700">
                                {(day.cleanPerc !== null ? `${day.cleanPerc.toFixed(1)}%` : "No data yet")}
                            </p>
                            <p className="text-xs text-slate-500">clean energy</p>

                            {isPartial && (
                                <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">
                                    Forecast covers {coveredHours} of {totalHours} hours
                                </p>
                            )}
                        </div>
                    );
                })}
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
                <h2 className="mb-3 text-sm font-semibold text-slate-700">
                    Generation Breakdown (Clean vs. Fossil)
                </h2>
                <ResponsiveContainer width="100%" height={180}>
                    <BarChart layout="vertical" data={rows} margin={{ left: 16, right: 16 }}>
                        <XAxis type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit="%" allowDataOverflow />
                        <YAxis type="category" dataKey="label" width={90}/>
                        <Tooltip 
                            formatter={(value: unknown, name: unknown) => [
                                `${Number(value).toFixed(1)}%`,
                                String(name),
                            ]}
                        />
                        <Legend />
                        {FUEL_CONFIG.map((fuel) => (
                            <Bar
                                key={fuel.key}
                                dataKey={fuel.key}
                                name={fuel.label}
                                stackId="mix"
                                fill={fuel.color}
                            />
                        ))}
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </section>
    )
}