import { useEffect, useMemo, useRef, useState } from "react";
import { Headphones } from "lucide-react";
import {
	chartPeriod, chartPeriods, chartTTL, fetchChart, incomingChartIds,
	localChart, prepareChartCovers, topChartCache,
} from "./charts.js";
import { usePreference } from "./usePreference";

function useChartData(load, db, ids, period, attempt, sharedCache) {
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
		() => enabled ? sharedCache ?? topChartCache(load) : null,
		[enabled, catalog, load, sharedCache],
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
		cache,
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
	const [saved, save] = usePreference("chartPeriod", chartPeriod());
	const period = chartPeriod(saved);
	const [attempt, setAttempt] = useState(0);
	const { cache, ...result } = useChartData(load, db, null, period, attempt);
	// Keep the banner on seven days, regardless of the period selected below.
	// Wait for chart support and share both the cached and in-flight requests.
	const week = useChartData(
		result.available && !result.legacy ? load : null,
		db, null, "7d", attempt, cache,
	);
	const weekly = !week.legacy && !week.failed ? week.chart : null;
	const [swap, setSwap] = useState(null);
	const staged = useRef(new Map());
	// Keep the visible period and its playable rows together until the next
	// ranking is ready. Never carry them across a catalog change or an error.
	const previous =
		swap && swap.catalog === db?.toIds && result.available &&
		!result.failed && !result.legacy && result.chart?.ids.length !== 0
			? swap
			: null;
	useEffect(() => {
		if (!swap) return;
		if (!previous) {
			setSwap(null);
			return;
		}
		if (!result.chart) return;
		const images = [...staged.current.values()]
			.map((row) => row.querySelector(".art img"))
			.filter(Boolean);
		return prepareChartCovers(images, () => {
			setSwap((active) => active === swap ? null : active);
		});
	}, [swap, previous, result.chart]);
	const shown = previous?.period ?? period;
	const chart = previous?.chart ?? result.chart ?? (period === "7d" && !result.failed ? weekly : null);
	function openWeek() {
		setSwap(null);
		save("7d");
	}
	function select(next) {
		if (next === period) return;
		setSwap(chart?.ids.length ? { chart, period: shown, catalog: db.toIds } : null);
		save(next);
	}
	function renderRows(visible, counts, full, render) {
		if (!previous || !result.chart || counts !== previous.chart.counts)
			return visible.map((id, i) => render(id, i));

		// Promote existing rows (including lazy covers further down the chart)
		// and mount only the missing ones, without adding them to the queue.
		const next = result.chart.ids.slice(0, full ? 12 : 5);
		const rows = visible.concat(incomingChartIds(visible, next));
		return rows.map((id, i) => {
			if (!next.includes(id)) return render(id, i);
			return render(id, i, {
				hidden: i >= visible.length,
				ref: (node) => {
					if (node) staged.current.set(id, node);
					else staged.current.delete(id);
				},
			});
		});
	}
	return {
		...result, chart, period: shown, pending: shown === period ? null : period,
		weekly, openWeek, select, renderRows, retry: () => setAttempt((n) => n + 1),
	};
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
					aria-busy={period === state.pending || undefined}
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

export function PlayCount({ count, topCount, quantity, number }) {
	const label = quantity("playCount", count);
	// Reserve room for 9,999, or the largest formatted count in a bigger chart.
	const width = Math.max(5, number(topCount).length);
	return (
		<small className="serverPlays" title={label} aria-label={label}>
			<Headphones size={14} aria-hidden="true" />
			<span style={{ minWidth: `${width}ch` }}>{number(count)}</span>
		</small>
	);
}
