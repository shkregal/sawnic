// One automatic queue per account. A transfer may be requested by multiple
// playlists and Favorites, but its audio is stored only once.
export const favoritesKey = "sawnic-fav:";

export function automaticTracks(settings) {
	const wanted = new Set(settings.auto ? settings.likes : []);
	for (const list of settings.lists || []) {
		if (!list.kind && list.auto)
			for (const id of list.items) wanted.add(id);
	}
	return wanted;
}

export function setAutomatic(settings, list, enabled) {
	const favorite = list.kind === "fav";
	const lists = (settings.lists || []).filter((l) => l.key !== list.key);
	// A paused list keeps its snapshot. Existing one-off downloads from older
	// clients never become automatic until the user actually opts in.
	if (!favorite)
		lists.push({ key: list.key, title: list.title, items: list.items, auto: enabled });
	else if (!enabled && list.items.length)
		lists.push({ key: favoritesKey, kind: "fav", items: list.items });

	const next = { ...settings, lists };
	if (favorite) next.auto = enabled;
	if (enabled && settings.ignored?.length) {
		const restore = new Set(list.items);
		next.ignored = settings.ignored.filter((id) => !restore.has(id));
	}
	return next;
}

export function updatedPlaylist(settings, key, title, items) {
	const previous = settings.lists?.find((l) => !l.kind && l.key === key);
	if (!previous?.auto || !Array.isArray(items)) return settings;
	if (
		previous.title === title &&
		items.length === previous.items.length &&
		items.every((id, i) => previous.items[i] === id)
	) return settings;
	return {
		...settings,
		lists: settings.lists.map((l) => l === previous ? { ...l, title, items } : l),
	};
}

// The timestamp catches reorders and replacements with the same song count.
// Servers without it still get a periodic check. Never fan out to unsaved lists.
export async function refreshSubscriptions(state, playlists, fetchItems, apply, current) {
	if (!state.settings.lists?.some((l) => l.auto && !l.kind)) return;
	const byKey = new Map(playlists.map((list) => [list.key, list]));
	for (const list of state.settings.lists || []) {
		if (!current()) return;
		if (list.kind || !list.auto) continue;
		const meta = byKey.get(list.key);
		if (!meta || meta.hidden) continue;
		const stamp = JSON.stringify([meta.changed, meta.count, meta.title]);
		const last = state.checked.get(list.key);
		if (last?.stamp === stamp && (meta.changed || Date.now() - last.time < 900000))
			continue;
		let items;
		try {
			items = await fetchItems(list.key);
		} catch {
			// Keep the last working offline list. Retry on the next sync or reconnect.
			continue;
		}
		// A local edit, pause, deletion or account switch wins over a late read.
		if (!current() || !state.settings.lists.includes(list)) continue;
		if (!Array.isArray(items) || items.some((id) => typeof id !== "string" || !id))
			continue;
		apply(meta, items);
		state.checked.set(list.key, { stamp, time: Date.now() });
	}
}
