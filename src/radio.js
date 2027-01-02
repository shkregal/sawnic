import { affinity } from "./mixTuning.js";

const genres = (t) =>
	(t.genres?.length ? t.genres : [t.genre])
		.filter(Boolean)
		.map((g) => g.toLowerCase());

// Score only tracks in the active library. Server results are hints, never stream URLs.
export function recommend(
	data,
	seed,
	{
		fav = data.favs,
		history = data.recent,
		similar = [],
		settings,
		skipped = [],
		exclude = [],
		count = 39,
		random = Math.random,
	} = {},
) {
	const { library, ids } = data,
		origin = library[seed];
	const styles = new Set(genres(origin)),
		liked = new Set(fav),
		related = new Map(similar.map((id, rank) => [id, Math.max(42, 84 - rank)])),
		avoid = new Set(skipped);
	const recent = new Set(history.slice(0, 20)),
		blocked = new Set([seed, ...exclude]);
	const artists = new Set(
		[...fav, ...history.slice(0, 40)].map((i) => library[i]?.artistKey),
	);
	const pool = [];
	for (const id of ids) {
		if (blocked.has(id) || avoid.has(id)) continue;
		const t = library[id];
		const score =
			(genres(t).some((g) => styles.has(g)) ? 35 : 0) +
			(related.get(id) || 0) +
			affinity(t, settings) * 13 +
			(settings?.balance === "familiar" && (liked.has(id) || t.plays || recent.has(id)) ? 35 : 0) +
			(settings?.balance === "explore" && !(liked.has(id) || t.plays || recent.has(id)) ? 35 : 0) +
			(t.artistKey === origin.artistKey ? 22 : 0) +
			(artists.has(t.artistKey) ? 10 : 0) +
			(liked.has(id) ? 10 : 0) +
			(!t.plays ? 8 : Math.min(t.plays, 6)) -
			(recent.has(id) ? 25 : 0) +
			random() * 20;
		pool.push({ id, score });
	}
	pool.sort((a, b) => b.score - a.score);
	const chosen = [],
		recentArtists = [origin.artistKey];
	let lastAlbum = origin.albumKey;
	while (pool.length && chosen.length < count) {
		// Look for variety among the best matches without drifting to unrelated music.
		let best = 0,
			high = -Infinity;
		for (let i = 0; i < Math.min(pool.length, 60); i++) {
			const { id, score } = pool[i],
				t = library[id];
			const adjusted =
				score -
				(recentArtists.includes(t.artistKey) ? 32 : 0) -
				(lastAlbum === t.albumKey ? 15 : 0);
			if (adjusted > high) {
				high = adjusted;
				best = i;
			}
		}
		const [{ id }] = pool.splice(best, 1);
		chosen.push(id);
		lastAlbum = library[id].albumKey;
		recentArtists.unshift(library[id].artistKey);
		recentArtists.length = Math.min(3, recentArtists.length);
	}
	return chosen;
}

export function extendQueue(queue, data, preferences) {
	const { entries, index } = queue;
	if (queue.autoStopped || entries.length - index > 3) return queue;
	const recent = Math.min(60, Math.floor(data.ids.length / 2));
	const exclude = entries
		.slice(Math.max(0, index - recent + 1))
		.map((t) => t.id);
	const seed = entries.at(-1).id;
	const tracks = recommend(data, seed, { ...preferences, exclude, count: 15 });
	if (!tracks.length) return queue;
	// Bound generated history without dropping the original playlist.
	const trim = Math.max(0, index - 100);
	const kept = entries.filter((e, i) => !e.auto || i >= trim);
	return {
		...queue,
		index: index - (entries.length - kept.length),
		entries: kept.concat(tracks.map((id) => ({ id, slot: null, auto: true }))),
	};
}

export function stopAutoplay(queue) {
	const entries = queue.entries.filter((e, i) => i <= queue.index || !e.auto);
	if (entries.length === queue.entries.length && !queue.autoStopped)
		return queue;
	return { ...queue, entries, autoStopped: false };
}
