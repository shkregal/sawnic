import { useEffect, useMemo, useRef, useState } from "react";
import { mixCard } from "./library.js";
import { discoverBatch } from "./discover.js";

// A server response is useful only for the catalog that requested it. Keep
// listening and browsing available while an uncached station is being built.
export function useDiscover(data, lookup, fav, history) {
	const [station, setStation] = useState(null);
	const revision = useRef(0);
	async function build(options = {}) {
		const ids = await discoverBatch(data, lookup, { fav, history, ...options });
		return ids.length
			? { ...mixCard(data, 1, ids, "discoverStream"), serverMix: true }
			: null;
	}
	// Keep only the remote IDs, not an old copy of the full library.
	function remember(mix) {
		setStation({ mix, remotes: mix.ids.map((i) => data.library[i].remote) });
	}
	const current = useMemo(() => {
		if (!station || !data || data.offline) return null;
		const ids = data.toIds(station.remotes);
		return station.mix.ids.every((id, i) => ids[i] === id) ? station.mix : null;
	}, [data, station]);
	useEffect(() => {
		const request = ++revision.current;
		if (!data || data.offline) {
			setStation(null);
			return;
		}
		if (current) return;
		build().then((mix) => {
			if (mix && request === revision.current) remember(mix);
		});
		return () => {
			revision.current++;
		};
	}, [data]);
	return {
		mix: current,
		refresh(options) {
			revision.current++;
			return build(options);
		},
		commit(mix) {
			revision.current++;
			remember(mix);
		},
	};
}
