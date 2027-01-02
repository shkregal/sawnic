import { useEffect, useMemo, useRef, useState } from "react";
import { makeMix, mixCard } from "./library.js";
import { discoverBatch } from "./discover.js";
import { focused, tuning } from "./mixTuning.js";

// Lookups are scoped to one library. Share simultaneous seed requests across
// both banners, but never retain recommendations between accounts.
export function useDiscover(data, lookup, fav, history, profile, localMixes) {
	const session = useMemo(() => {
		const pending = new Map();
		return (id) => {
			if (!pending.has(id)) {
				const result = Promise.resolve().then(() => lookup(id))
					.finally(() => pending.delete(id));
				pending.set(id, result);
			}
			return pending.get(id);
		};
	}, [data, profile]);
	const personal = useStation(0, data, session, fav, history, profile, localMixes);
	const wave = useStation(1, data, session, fav, history, profile, localMixes);
	// A fully heard library has no local discovery card. Keep the dedicated
	// destination usable offline and while waiting for server suggestions.
	const fallbackWave = useMemo(() => {
		if (!data || localMixes.some(m => m.kind === 1)) return null;
		const known = localMixes.find(m => m.kind === 0);
		return known ? mixCard(data, 1, known.ids.slice(0, 14)) : null;
	}, [data, localMixes]);
	return {
		mix: wave.mix ?? fallbackWave, personal: personal.mix, lookup: session,
		pending: (kind) => (kind === 1 ? wave : personal).pending,
		settings: (kind) => (kind === 1 ? wave : personal).settings,
		refresh: (kind, args) => (kind === 1 ? wave : personal).refresh(args),
		commit: (mix) => (mix.kind === 1 ? wave : personal).commit(mix),
		tune: (kind, next, options) => (kind === 1 ? wave : personal).tune(next, options),
	};
}

function useStation(kind, data, lookup, fav, history, profile, localMixes) {
	const key = "sawn.tuning." + profile + "." + kind;
	const stored = useMemo(() => {
		try { return tuning(JSON.parse(localStorage.getItem(key))); }
		catch { return tuning(); }
	}, [key]);
	const [station, setStation] = useState(null);
	const revision = useRef(0);
	const [pending, setPending] = useState(null);
	const settings = station?.key === key ? station.settings : stored;
	const current = useMemo(() => {
		if (!data || !station || station.key !== key || station.offline !== data.offline) return null;
		const ids = data.toIds(station.remotes);
		return station.mix.ids.every((id, i) => ids[i] === id) ? station.mix : null;
	}, [data, station, key]);
	async function build(value, options = {}, local = makeMix(data, kind, fav, history, value, options.skipped)) {
		const ids = await discoverBatch(data, lookup, {
			fav, history, kind, settings: value, count: kind === 1 ? 14 : 35,
			sources: 3, supplement: local?.ids, ...options,
		});
		if (!ids.length) return local;
		return { ...mixCard(data, kind, ids, kind === 1 ? "discoverStream" : null), serverMix: true };
	}
	function remember(mix, value = settings) {
		setStation({ key, mix, settings: value, offline: data.offline,
			remotes: mix.ids.map((i) => data.library[i].remote) });
	}
	useEffect(() => {
		const request = ++revision.current;
		setPending(null);
		if (!data) { setStation(null); return; }
		if (current) return;
		const tuned = focused(settings) || settings.balance !== "balanced";
		const local = tuned ? makeMix(data, kind, fav, history, settings)
			: localMixes.find(m => m.kind === kind) ?? null;
		if (tuned && local) remember(local);
		if (data.offline) return;
		build(settings, {}, local).then((mix) => {
			if (mix && mix !== local && request === revision.current) remember(mix);
		});
		return () => { revision.current++; };
	}, [data, key]);
	return {
		mix: current, settings, pending,
		async refresh(options) {
			setPending(null);
			const request = ++revision.current;
			const result = await build(settings, { ...options, waitMs: 2500 });
			return revision.current === request ? result : null;
		},
		commit(mix) {
			setPending(null);
			revision.current++;
			remember(mix);
		},
		async tune(next, options = {}) {
			const request = ++revision.current;
			const value = tuning(next);
			setPending(value.mood);
			try {
				// Android reads recent skips asynchronously. Claim this request before
				// waiting so an older tap can never overtake a more recent selection.
				const skipped = await options.skipped;
				if (request !== revision.current) return null;
				const mix = await build(value, { ...options, skipped, waitMs: 2500 });
				if (!mix || request !== revision.current) return null;
				localStorage.setItem(key, JSON.stringify(value));
				remember(mix, value);
				return mix;
			} finally {
				if (request === revision.current) setPending(null);
			}
		},
	};
}
