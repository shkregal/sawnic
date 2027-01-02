import { matchesTerms, normalizeSearch, searchTerms, trackText } from "./search.js";
import { allCredits } from "./artists.js";
const tracks = [
	"trackTitle",
	"byArtist",
	"byName",
	"addedDate",
	"top",
	"durationSort",
	"releaseYear",
];
export const orders = {
	list: [
		"playlistOrder",
		"trackTitle",
		"byArtist",
		"byName",
		"durationSort",
		"top",
	],
	fav: ["favoriteOrder", ...tracks],
	songs: ["libraryOrder", ...tracks],
	artists: ["libraryOrder", "byArtist", "top", "trackTotal", "addedDate"],
	new: ["addedDate", "byName", "byArtist", "releaseYear", "top"],
};
const date = (v) => Date.parse(v) || 0;
const text = new Intl.Collator(undefined, {
	numeric: true,
	sensitivity: "base",
}).compare;
export const descending = (order) =>
	["top", "trackTotal", "addedDate", "releaseYear", "favoriteOrder"].includes(
		order,
	);

// Navidrome removes tracks by position, including unavailable tracks omitted from the view.
export function playlistItems(data, remoteIds) {
	const ids = data.toIds(remoteIds);
	const positions = [];
	for (let i = 0; i < remoteIds.length && positions.length < ids.length; i++) {
		if (data.library[ids[positions.length]].remote === remoteIds[i])
			positions.push(i);
	}
	return { ids, positions };
}

export function browseIndex(data, page, ids) {
	const grouped = page === "new" || page === "artists";
	const groupKey = page === "new" ? "albumKey" : "artistKey";
	const groups = new Map(),
		genres = new Set();
	if (grouped)
		for (const i of data.ids) {
			const t = data.library[i];
			const people = page === "artists" ? allCredits(t) : [t];
			for (const item of people) {
				const key = item[groupKey];
				let g = groups.get(key);
				if (!g) {
					g = { plays: 0, count: 0, added: 0, genres: new Set() };
					groups.set(key, g);
				}
				g.plays += t.plays;
				g.count++;
				g.added = Math.max(g.added, date(t.added));
				if (page === "new")
					for (const name of t.genres?.length ? t.genres : [t.genre])
						if (name) {
							g.genres.add(name);
							genres.add(name);
						}
			}
		}
	const rows = ids.map((id, position) => {
		const t = page === "artists" ? data.artistByKey.get(id) : data.library[id],
			g = groups.get(t[groupKey]);
		const artist = page === "new" ? t.albumArtist || t.artist : t.artist;
		const search = grouped
			? normalizeSearch(page === "artists" ? artist || "" : [artist, t.album].join(" "))
			: trackText(t);
		return {
			id,
			position,
			artist,
			album: t.album,
			name: t.name,
			year: Number(t.year) || 0,
			seconds: t.seconds,
			added: g?.added ?? date(t.added),
			plays: g?.plays ?? t.plays,
			count: g?.count,
			genres: g?.genres,
			search,
		};
	});
	return { rows, genres: [...genres].sort(text) };
}

export function browseRows(
	index,
	{ order, reverse, search = "", days = 0, genre = "" },
	now = Date.now(),
) {
	const from = now - days * 86400000,
		terms = searchTerms(search);
	const result = index.rows.filter(
		(r) =>
			(!days || r.added >= from) &&
			(!genre || r.genres?.has(genre)) &&
			(!terms.length || matchesTerms(r.search, terms)),
	);
	const direction = reverse ? -1 : 1;
	const field = {
		trackTitle: "name",
		byArtist: "artist",
		byName: "album",
		top: "plays",
		releaseYear: "year",
		addedDate: "added",
		durationSort: "seconds",
		trackTotal: "count",
	}[order];
	if (!field) {
		if (reverse) result.reverse();
	} else {
		const sign = direction * (descending(order) ? -1 : 1);
		result.sort((a, b) => {
			const x = a[field],
				y = b[field];
			if (field !== "plays" && (!x || !y)) return Number(!x) - Number(!y);
			return (
				sign *
					(["name", "artist", "album"].includes(field) ? text(x, y) : x - y) ||
				a.position - b.position
			);
		});
	}
	return result;
}
export function browseResults(...args) {
	return browseRows(...args).map((r) => r.id);
}
