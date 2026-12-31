import { useEffect, useMemo, useState } from "react";
import { Headphones } from "lucide-react";
import { fetchChart, localChart } from "./charts.js";

export function useChart(load, db, ids) {
	const [snapshot, setSnapshot] = useState(null);
	const enabled = !!(db && !db.offline && load);
	const library = db?.library;
	const scope = useMemo(
		() => ids ? JSON.stringify(ids.map((id) => library[id].remote)) : null,
		[ids, library],
	);
	const catalog = db?.toIds;
	useEffect(() => {
		if (!enabled) return;
		let disposed = false;
		let busy = false;
		let nextAttempt = 0;
		async function refresh() {
			if (busy || document.hidden || Date.now() < nextAttempt) return;
			nextAttempt = Date.now() + 600000;
			busy = true;
			try {
				const entries = await fetchChart(
					load,
					scope && JSON.parse(scope),
					() => disposed,
				);
				if (!disposed) setSnapshot({ scope, catalog, entries });
			} catch {
				// Vanilla Navidrome has no chart extension. Keep personal lists separate.
				if (!disposed) setSnapshot(null);
			} finally {
				busy = false;
			}
		}
		refresh();
		const interval = setInterval(refresh, 600000);
		document.addEventListener("visibilitychange", refresh);
		window.addEventListener("online", refresh);
		return () => {
			disposed = true;
			clearInterval(interval);
			document.removeEventListener("visibilitychange", refresh);
			window.removeEventListener("online", refresh);
		};
	}, [enabled, scope, catalog, load]);
	return useMemo(
		() => enabled && snapshot?.scope === scope && snapshot.catalog === catalog
			? localChart(snapshot.entries, db) : null,
		[enabled, snapshot, scope, catalog, db],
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
