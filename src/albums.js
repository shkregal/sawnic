import { matchesTerms, normalizeSearch, searchTerms } from "./search.js";

export const albumOrders = [
	"new",
	"recent",
	"top",
	"fav",
	"byName",
	"byArtist",
	"byGenre",
	"releaseYear",
	"random",
];
export function albumIndex(data) {
	const rows = new Map();
	for (const id of data.newest) {
		const t = data.library[id];
		rows.set(t.albumKey, {
			id,
			key: t.albumKey,
			title: t.album || "",
			artist: t.albumArtist || t.artist || "",
			year: Number(t.year) || 0,
			genres: new Set(),
			plays: 0,
		});
	}
	const genres = new Set();
	for (const id of data.ids) {
		const t = data.library[id],
			row = rows.get(t.albumKey);
		row.plays += t.plays;
		for (const g of t.genres?.length ? t.genres : [t.genre])
			if (g) {
				row.genres.add(g);
				genres.add(g);
			}
	}
	return { rows, genres: [...genres].sort((a, b) => a.localeCompare(b)) };
}
export function albumResults(
	data,
	index,
	{ order, genre, ascending, search },
	recent,
	random,
) {
	const { rows } = index;
	let albums = [...rows.values()];
	const compare = new Intl.Collator(undefined, {
		numeric: true,
		sensitivity: "base",
	}).compare;
	const byName = (a, b) => compare(a.title, b.title);
	switch (order) {
		case "byArtist":
			albums.sort((a, b) => compare(a.artist, b.artist) || byName(a, b));
			break;
		case "byName":
			albums.sort(byName);
			break;
		case "fav":
			albums = albums.filter((r) => data.starredAlbums.has(r.key));
			break;
		case "byGenre":
			if (genre) albums = albums.filter((r) => r.genres.has(genre));
			break;
		case "releaseYear":
			albums.sort((a, b) =>
				!a.year || !b.year
					? Number(!a.year) - Number(!b.year)
					: (ascending ? a.year - b.year : b.year - a.year) || byName(a, b),
			);
			break;
		case "top":
			albums = albums.filter((a) => a.plays).sort((a, b) => b.plays - a.plays);
			break;
		case "recent":
			albums = [
				...new Set(
					[...recent, ...data.recentRecords].map(
						(id) => data.library[id]?.albumKey,
					),
				),
			]
				.map((key) => rows.get(key))
				.filter(Boolean);
			break;
		case "random":
			albums.sort((a, b) => (random.get(a.id) || 0) - (random.get(b.id) || 0));
			break;
	}
	const terms = searchTerms(search);
	if (terms.length)
		albums = albums.filter((a) =>
			matchesTerms(normalizeSearch(a.title + " " + a.artist), terms),
		);
	return albums.map((a) => a.id);
}
