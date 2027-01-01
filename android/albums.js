import { playlistItems } from "../src/browse.js";

export function moreAlbums(db, record) {
	const artist = record.albumArtist || record.artist;
	return db.albums.filter((id) => {
		const t = db.library[id];
		return (
			t.albumKey !== record.albumKey && (t.albumArtist || t.artist) === artist
		);
	});
}

export function shuffled(ids) {
	const order = ids.slice();
	for (let i = order.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[order[j], order[i]] = [order[i], order[j]];
	}
	return order;
}

export function duration(ids, tracks, lang) {
	const seconds = ids.reduce((n, id) => n + tracks[id].seconds, 0);
	if (!seconds) return "";
	const minutes = Math.floor(seconds / 60);
	return new Intl.NumberFormat(lang, {
		style: "unit",
		unit: minutes ? "minute" : "second",
		unitDisplay: "long",
	}).format(minutes || Math.round(seconds));
}

// A stream may still be playing after a scan removes its library entry.
export function playingTrack(db, remote, retained) {
	if (!db || !remote) return;
	const id = db.toIds([remote])[0];
	if (id != null) return db.library[id];
	const song = retained || db.library.find((t) => t.remote === remote);
	return song && { ...song, removed: true };
}

export function refreshPages(pages, db) {
	const active = new Set(db.ids);
	return pages.map((page) => {
		if (page.listKey && page.entries)
			return { ...page, ...playlistItems(db, page.entries) };
		if (page.kind === "genre")
			return { ...page, ids: db.ids.filter((i) => db.library[i].genre === page.groupId) };
		if (page.kind === "radio" && !db.toIds([page.groupId]).length)
			return { key: "library" };
		if (page.kind === "artist") {
			const ids = db.artistTracks(page.groupId);
			return ids.length ? { ...page, ids } : { key: "artists" };
		}
		if (page.key === "album") {
			const ids = db.group(page.record);
			return ids.length ? { ...page, ids, record: ids[0] } : { key: "albums" };
		}
		return page.ids
			? { ...page, ids: page.ids.filter((id) => active.has(id)) }
			: page;
	});
}
