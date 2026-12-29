// Pick real track IDs from the current account. Use several starting points so
// the station can explore more than the most recently played artist.
export function discoverSeeds(
	data,
	{
		fav = data.favs,
		history = data.recent,
		skipped = [],
		anchor,
		random = Math.random,
	} = {},
) {
	const avoid = new Set(skipped);
	const seeds = [],
		artists = new Set();
	function add(id) {
		const t = data.library[id];
		if (
			!t ||
			!t.remote ||
			avoid.has(id) ||
			artists.has(t.artistKey) ||
			seeds.length >= 3
		)
			return;
		artists.add(t.artistKey);
		seeds.push(id);
	}
	if (anchor != null) add(anchor);
	for (const group of [
		fav.slice(0, 40),
		history.slice(0, 12),
		data.top.slice(0, 25),
		fav.slice(0, 100),
	]) {
		if (seeds.length === 3) break;
		const start = Math.floor(random() * group.length);
		for (let i = 0; i < group.length; i++) {
			const before = seeds.length;
			add(group[(i + start) % group.length]);
			if (seeds.length > before) break;
		}
	}
	if (!seeds.length && data.ids.length)
		add(data.ids[Math.floor(random() * data.ids.length)]);
	return seeds;
}

// Interleave the server's ranked lists. Only accept IDs in this catalog.
// Every seventh place is reserved for a favorite when one is available.
export function chooseDiscover(
	data,
	lists,
	{
		fav = data.favs,
		history = data.recent,
		skipped = [],
		exclude = [],
		count = 14,
		offset = 0,
		random = Math.random,
	} = {},
) {
	const liked = new Set(fav),
		heard = new Set(history);
	const blocked = new Set([...exclude, ...skipped]);
	const pools = [[], [], []];
	const ids = new Set();
	for (
		let rank = 0;
		rank < Math.max(0, ...lists.map((l) => l.length));
		rank++
	) {
		for (const list of lists) {
			const id = list[rank];
			if (id == null || blocked.has(id) || ids.has(id)) continue;
			const t = data.library[id];
			if (!t) continue;
			ids.add(id);
			const pool = liked.has(id)
				? 1
				: heard.has(id) || t.plays || t.played
					? 2
					: 0;
			pools[pool].push(id);
		}
	}
	if (!ids.size) return [];
	const [newSongs, favorites, known] = pools;
	const extra = fav
		.slice(0, 100)
		.filter((id) => !ids.has(id) && !blocked.has(id) && data.library[id]);
	const picks = [];
	const recent = exclude.slice(-2).map((i) => data.library[i]?.artistKey);
	function pick(pool) {
		if (!pool.length) return;
		// Prefer a different artist, keeping the server's strongest matches first.
		const indices = [];
		for (let i = 0; i < pool.length && indices.length < 3; i++) {
			if (!recent.includes(data.library[pool[i]].artistKey)) indices.push(i);
		}
		const index = indices[Math.floor(random() * indices.length)] ?? 0;
		const [id] = pool.splice(index, 1);
		recent.push(data.library[id].artistKey);
		if (recent.length > 2) recent.shift();
		return id;
	}
	while (picks.length < count) {
		const wantsFavorite = (offset + picks.length + 1) % 7 === 0;
		const id =
			(wantsFavorite ? (pick(favorites) ?? pick(extra)) : undefined) ??
			pick(newSongs) ??
			pick(known) ??
			pick(favorites);
		if (id == null) break;
		picks.push(id);
	}
	return picks;
}

export async function discoverBatch(data, lookup, options = {}) {
	if (!data || data.offline) return [];
	const seeds = discoverSeeds(data, options).slice(0, options.sources ?? 3);
	const matches = await Promise.all(
		seeds.map(async (id) => {
			try {
				const remote = data.library[id].remote;
				const result = await lookup(remote);
				return data.toIds(
					result.filter((item) => item !== remote).slice(0, 60),
				);
			} catch {
				return [];
			}
		}),
	);
	return chooseDiscover(data, matches, options);
}

export function withDiscover(mixes, discover) {
	if (!discover) return mixes;
	return [discover, ...mixes.filter((m) => m.kind !== 1)];
}

// Keep listener edits and the currently playing item. Limit generated history
// while retaining explicit selections (including "Play next").
export function appendDiscover(queue, ids) {
	if (!ids.length) return queue;
	const trim = Math.max(0, queue.index - 100);
	const kept = queue.entries.filter((e, i) => !e.auto || i >= trim);
	return {
		...queue,
		index: queue.index - (queue.entries.length - kept.length),
		discoverTrim:
			(queue.discoverTrim || 0) + queue.entries.length - kept.length,
		entries: kept.concat(ids.map((id) => ({ id, slot: null, auto: true }))),
	};
}
