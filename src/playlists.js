import { searchTracks } from "./search.js";

// The desktop and Android clients send the initial selection in one request.
export const playlistLimit = 50;

export function duplicateName(lists, name, except) {
	const title = name.trim().toLowerCase();
	return lists.some((list) =>
		!list.hidden && list.key !== except && list.title.trim().toLowerCase() === title,
	);
}

export function playlistMatches(db, ids, query, limit) {
	return searchTracks(db.library, ids, query, limit);
}

export function toggleTrack(ids, id) {
	if (ids.includes(id)) return ids.filter((i) => i !== id);
	return ids.length >= playlistLimit ? ids : [...ids, id];
}
