import { useState } from "react";
import { useNavigate } from "react-router";
import { useBestWindow } from "../../api/queries";
import { ApiError } from "../../api/client";
import { formatUkRange } from "../../lib/time";

const DURATION_OPTIONS = [1, 2, 3, 4, 5, 6] as const;

export function WindowPage() {
    const [hours, setHours] = useState<number>(2);
    const navigate = useNavigate();
    const { data, isPending, isError, error, isPlaceholderData } = useBestWindow(hours);

    const isNotEnoughData = isError && error instanceof ApiError && error.code === "NOT_ENOUGH_DATA";

    function handleBookWindow() {
        if (!data) { return; }
        const params = new URLSearchParams({
            start: data.start,
            hours: String(data.hours),
        });
        navigate(`/reservations?${params.toString()}`);
    }

    return (
        <section className="space-y-6">
            <div>
                <h1 className="text-2xl font-bold">Find Cleanest Charging Window</h1>
                <p className="text-sm text-slate-600">
                    Pick how long you need to charge to find the lowest-carbon window in the forecast.
                </p>
            </div>

            <div>
                <span className="mb-2 block text-sm font-medium text-slate-700">
                    Charging duration
                </span>
                <div
                    role="group"
                    aria-label="Charging duration in hours"
                    className="inline-flex rounded-lg border border-slate-300 bg-white p-1"
                >
                    {DURATION_OPTIONS.map((opt) => (
                        <button
                            key={opt}
                            type="button"
                            aria-pressed={hours === opt}
                            onClick={() => setHours(opt)}
                            className={`rounded-md px-4 py-1.5 text-sm font-medium transition ${
                                hours === opt
                                ? 'bg-emerald-600 text-white'
                                : 'text-slate-700 hover:bg-slate-100'
                            }`}
                        >
                            {opt} h
                        </button>
                    ))}
                </div>
            </div>

            {isPending && <p className="text-slate-600">Calculating best window...</p>}

            {isNotEnoughData && (
                <div className="rounded-lg border border-slate-200 bg-slate-100 p-4 text-sm text-slate-700">
                    Not enough forecast data is available right now to cover a {hours}-hour window. Try a
                    shorter duration or check back when the next grid forecast publishes.
                </div>
            )}

            {isError && !isNotEnoughData && (
                <p className="text-sm text-red-600">{error.message}</p>
            )}

            {data && (
                <div className={`space-y-4 rounded-lg border border-emerald-200 bg-emerald-50 p-5 transition-opacity ${
                    isPlaceholderData ? 'opacity-50' : ''
                }`}>
                    <p className="text-lg font-medium text-slate-900">
                        Charge on <strong>{formatUkRange(data.start, data.end)}</strong> (UK time){' - '}
                        <strong className="text-emerald-700">{data.cleanPerc.toFixed(1)}%</strong> clean energy
                    </p>

                    <button
                        disabled={isPlaceholderData}
                        type="button"
                        onClick={handleBookWindow}
                        className="rounded-md bg-emerald-600 px-4 py-2 text-sm 
                            font-semibold text-white hover:bg-emerald-700 
                            disabled:cursor-not-allowed disabled:opacity-60 
                            disabled:hover:bg-emerald-600"
                    >
                        Book this window
                    </button>
                </div>
            )}
        </section>
    )

}