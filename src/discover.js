import { moodSeeds, rankByMood, focused, affinity } from "./mixTuning.js";

// Pick real track IDs from the current account. Use several starting points so
// the station can explore more than the most recently played artist.
export function discoverSeeds(
	data,
	{
		fav = data.favs,
		history = data.recent,
		skipped = [],
		anchor,
		settings,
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
	for (const id of moodSeeds(data, settings, { fav, history, skipped, random })) add(id);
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
// Balanced My Wave reserves every seventh place for a favorite.
export function chooseDiscover(
	data,
	lists,
	{
		fav = data.favs,
		history = data.recent,
		skipped = [],
		exclude = [],
		count = 14,
		settings,
		kind = 1,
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
	const extra = fav
		.slice(0, 100)
		.filter((id) => !ids.has(id) && !blocked.has(id) && data.library[id]);
	const tuned = focused(settings);
	// Rank other favorites too, so one liked artist from the server
	// cannot crowd out better mood matches from the library.
	if (tuned) pools[1].push(...extra);
	const [unheard, likedTracks, previous] = pools.map(pool => rankByMood(data, pool, settings));
	const likedExtras = tuned ? [] : extra;
	const picks = [];
	const recent = exclude.slice(-2).map((i) => data.library[i]?.artistKey);
	const maxPerArtist = Math.max(2, Math.ceil(count / 12));
	const plays = new Map(), versions = new Set();
	function versionKey(t) {
		const name = t.name?.toLowerCase().replace(/\s*(?:[-–—]|[(\[])\s*[^()\[\]]*\b(?:remix|edit|version|remaster(?:ed)?|slowed|sped up|live|instrumental)\b.*$/u, "").trim();
		return name ? t.artistKey + "\n" + name : t.id;
	}
	function pick(pool) {
		if (!pool.length) return;
		// Prefer a new recording and a varied set of artists. Relax these
		// preferences in a small pool rather than cutting the mix short.
		const indices = [];
		let best, penalty = Infinity;
		for (let i = 0; i < pool.length; i++) {
			const track = data.library[pool[i]], artist = track.artistKey;
			if (!tuned && recent.includes(artist)) continue;
			const cost = tuned
				? (recent.includes(artist) ? 1 : 0) +
					(plays.get(artist) >= maxPerArtist ? 2 : 0) +
					(artist === recent.at(-1) ? 4 : 0) +
					(versions.has(versionKey(track)) ? 8 : 0)
				: 0;
			if (cost > penalty) continue;
			if (cost < penalty) {
				penalty = cost;
				indices.length = 0;
				best = tuned ? affinity(track, settings) : 0;
			}
			if (tuned && affinity(track, settings) < best - 1) {
				if (!penalty) break;
				continue;
			}
			if (indices.length < 3) indices.push(i);
			if (!penalty && indices.length === 3) break;
		}
		const index = indices[Math.floor(random() * indices.length)] ?? 0;
		const [id] = pool.splice(index, 1);
		const track = data.library[id];
		if (tuned) {
			plays.set(track.artistKey, (plays.get(track.artistKey) || 0) + 1);
			versions.add(versionKey(track));
		}
		recent.push(track.artistKey);
		if (recent.length > 2) recent.shift();
		return id;
	}
	while (picks.length < count) {
		const n = offset + picks.length + 1;
		const familiar = settings?.balance === "familiar";
		const explore = settings?.balance === "explore";
		const wantsFavorite = !explore && (familiar ? n % 3 !== 0 : n % (kind === 1 ? 7 : 2) === 0);
		const id =
			(wantsFavorite ? (pick(likedTracks) ?? pick(likedExtras) ?? (familiar || kind === 0 ? pick(previous) : undefined)) : undefined) ??
			pick(unheard) ??
			pick(previous) ??
			pick(likedTracks);
		if (id == null) break;
		picks.push(id);
	}
	return picks;
}

export async function discoverBatch(data, lookup, options = {}) {
	if (!data || data.offline) return [];
	const seeds = discoverSeeds(data, options).slice(0, options.sources ?? 3);
	// Only explicit user actions impose a short deadline. Slow seeds may
	// finish for another caller, but cannot replace the user's new mix.
	const ready = seeds.map(() => []);
	const pending = Promise.all(seeds.map(async (id, index) => {
		const remote = data.library[id].remote;
		try {
			const result = await lookup(remote);
			ready[index] = data.toIds(result.filter(item => item !== remote).slice(0, 60));
		} catch { /* Missing providers and offline requests have no matches. */ }
	}));
	if (options.waitMs != null) {
		let timer;
		try {
			await Promise.race([pending, new Promise(resolve => {
				timer = setTimeout(resolve, options.waitMs);
			})]);
		} finally { clearTimeout(timer); }
	} else await pending;
	const matches = ready.slice();
	// A server can return an empty or very short list for a rare song.
	// Use a local supplement after the server candidates, never a new network fan-out.
	if (matches.some(list => list.length) && options.supplement?.length) {
		const blocked = new Set([...(options.skipped || []), ...(options.exclude || [])]);
		const combined = [...new Set(matches.flat())].filter(id => !blocked.has(id));
		if (combined.length < (options.count ?? 14) || focused(options.settings)) {
			const matching = focused(options.settings)
				? options.supplement.filter(i => affinity(data.library[i], options.settings) > 0) : [];
			const local = combined.length < (options.count ?? 14) ? options.supplement : matching;
			if (local.length) matches.push(local);
		}
	}
	return chooseDiscover(data, matches, options);
}

export function withDiscover(mixes, discover, personal) {
	if (personal) mixes = mixes.map(m => m.kind === 0 ? personal : m);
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
