export const cleanQuery = (text) => text.trim().replace(/\s+/gu, " ");
export const normalizeSearch = (text) => text.toLowerCase().replaceAll("ё", "е");

export function searchTerms(query) {
	return normalizeSearch(cleanQuery(query)).split(" ").filter(Boolean);
}

export function matchesTerms(text, terms) {
	return terms.every((term) => text.includes(term));
}

// Catalog refreshes replace track objects. Cache only the rows actually searched.
const searchable = new WeakMap();
export function trackText(track) {
	let text = searchable.get(track);
	if (text === undefined) {
		text = normalizeSearch([
			track.name, track.artist, track.album, track.albumArtist,
			...(track.artists || []).map((a) => a.name),
		].join(" "));
		searchable.set(track, text);
	}
	return text;
}

export function searchTracks(tracks, ids, query, limit = Infinity) {
	const terms = searchTerms(query);
	if (!terms.length) return limit >= ids.length ? ids : ids.slice(0, limit);
	const result = [];
	for (const id of ids) {
		if (!matchesTerms(trackText(tracks[id]), terms)) continue;
		result.push(id);
		if (result.length >= limit) break;
	}
	return result;
}

export function rememberQuery(history, query) {
	const text = cleanQuery(query);
	if (!text || text.length > 200) return history;
	return [text, ...history.filter((q) => normalizeSearch(q) !== normalizeSearch(text))].slice(0, 5);
}

// Keep library order within each relevance band, including duplicate titles.
// Matching just an album or credit should never outrank a matching song title.
function rank(label, phrase, terms, inContext = false) {
	const text = normalizeSearch(cleanQuery(label || ""));
	if (text && matchesTerms(text, terms)) {
		if (text === phrase) return 6;
		if (terms.length > 1) {
			const words = text.split(" ");
			if (words.length === terms.length && terms.every((word) => words.includes(word)))
				return 5;
		}
		if (text.startsWith(phrase)) return 4;
		return 3;
	}
	if (!inContext) return 0;
	return text && terms.some((word) => text.includes(word)) ? 2 : 1;
}

export function searchLibrary(db, lists, query) {
	const phrase = normalizeSearch(cleanQuery(query || ""));
	if (!phrase) return null;
	const terms = phrase.split(" ");
	let best = null;
	function collect(kind, ids, score) {
		const groups = [[], [], [], [], [], [], []];
		for (const id of ids) {
			const weight = score(id);
			if (!weight) continue;
			groups[weight].push(id);
			if (!best || weight > best.weight) best = { kind, id, weight };
		}
		return [].concat(...groups.reverse());
	}
	const artists = collect("artists", db.artists, (key) =>
		rank(db.artistByKey.get(key).artist, phrase, terms));
	const songs = collect("songs", db.ids, (id) => {
		const t = db.library[id];
		const text = trackText(t);
		return matchesTerms(text, terms) ? rank(t.name, phrase, terms, true) : 0;
	});
	const albums = collect("albums", db.albums, (id) => {
		const t = db.library[id];
		if (!t.album) return 0;
		const text = normalizeSearch([t.album, t.albumArtist || t.artist].join(" "));
		return matchesTerms(text, terms) ? rank(t.album, phrase, terms, true) : 0;
	});
	const playlists = collect("playlists", lists.keys(), (i) =>
		lists[i].hidden ? 0 : rank(lists[i].title, phrase, terms));
	return { best, songs, albums, artists, playlists };
}
