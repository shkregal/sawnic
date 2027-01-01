import { useEffect, useMemo, useState } from "react";
import { Headphones } from "lucide-react";
import { chartPeriods, chartTTL, fetchChart, localChart, topChartCache } from "./charts.js";
import { usePreference } from "./usePreference";

function useChartData(load, db, ids, period, attempt) {
	const [snapshot, setSnapshot] = useState(null);
	const enabled = !!(db && !db.offline && load);
	const library = db?.library;
	const scope = useMemo(
		() => ids ? JSON.stringify(ids.map((id) => library[id].remote)) : null,
		[ids, library],
	);
	const catalog = db?.toIds;
	// A catalog change also invalidates cached IDs from the previous account.
	const cache = useMemo(
		() => enabled ? topChartCache(load) : null,
		[enabled, catalog, load],
	);
	useEffect(() => {
		if (!cache) return;
		let disposed = false;
		let busy = false;
		let nextAttempt = 0;
		let timer;
		async function refresh() {
			if (busy || document.hidden) return;
			clearTimeout(timer);
			const wait = nextAttempt - Date.now();
			if (wait > 0) {
				timer = setTimeout(refresh, wait);
				return;
			}
			nextAttempt = Date.now() + chartTTL;
			busy = true;
			try {
				let result;
				if (period) {
					const request = cache(period);
					nextAttempt = request.expires;
					result = await request.result;
				} else {
					result = { entries: await fetchChart(load, JSON.parse(scope), () => disposed) };
				}
				if (!disposed) setSnapshot({ cache, scope, period, available: true, ...result });
			} catch {
				// Vanilla Navidrome has no chart extension. Only offer retries
				// after this catalog has served a chart successfully.
				if (!disposed) {
					setSnapshot((prev) => ({
						cache, scope, period, failed: true, attempt,
						available: prev?.cache === cache && prev.available,
					}));
				}
			} finally {
				busy = false;
				if (!disposed) timer = setTimeout(refresh, nextAttempt - Date.now());
			}
		}
		refresh();
		document.addEventListener("visibilitychange", refresh);
		window.addEventListener("online", refresh);
		return () => {
			disposed = true;
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", refresh);
			window.removeEventListener("online", refresh);
		};
	}, [cache, scope, period, attempt, load]);
	const current = snapshot?.cache === cache && snapshot.scope === scope ? snapshot : null;
	const match = current?.period === period ? current : null;
	const chart = useMemo(() => localChart(match?.entries, db), [match, db]);
	return {
		chart,
		available: !!current?.available,
		legacy: !!match?.legacy,
		failed: !enabled || (!!match?.failed && match.attempt === attempt),
		offline: !enabled,
	};
}

// Artist requests use repeated track IDs and always retain their lifetime totals.
export function useChart(load, db, ids) {
	return useChartData(load, db, ids).chart;
}

export function useTopChart(load, db) {
	const [saved, select] = usePreference("chartPeriod", "30d");
	const period = chartPeriods.includes(saved) ? saved : "30d";
	const [attempt, setAttempt] = useState(0);
	const result = useChartData(load, db, null, period, attempt);
	return { ...result, period, select, retry: () => setAttempt((n) => n + 1) };
}

const labels = { "7d": "chartWeek", "30d": "chartMonth", all: "chartAll" };

export function ChartPeriods({ state, ui }) {
	if (state.legacy) return <small className="chartLegacy">{ui.allTime}</small>;
	return (
		<div className="chartPeriods" role="group" aria-label={ui.chartPeriod}>
			{chartPeriods.map((period) => (
				<button
					key={period}
					type="button"
					aria-pressed={period === state.period}
					onClick={() => state.select(period)}
				>
					{ui[labels[period]]}
				</button>
			))}
		</div>
	);
}

export function ChartStatus({ state, ui }) {
	return (
		<div className="chartStatus" role="status">
			{state.failed ? ui.chartFailed : state.chart ? ui.chartEmpty : ui.chartLoading}
			{state.failed && !state.offline && (
				<button type="button" onClick={state.retry}>{ui.retry}</button>
			)}
		</div>
	);
}

export function PlayCount({ count, quantity, number }) {
	const label = quantity("playCount", count);
	return (
		<small className="serverPlays" title={label} aria-label={label}>
			<Headphones size={14} aria-hidden="true" />
			{number(count)}
		</small>
	);
}
