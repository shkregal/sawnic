// The desktop and Android clients send the initial selection in one request.
export const playlistLimit = 50;

export function duplicateName(lists, name, except) {
	const title = name.trim().toLowerCase();
	return lists.some((list) =>
		!list.hidden && list.key !== except && list.title.trim().toLowerCase() === title,
	);
}

export function playlistMatches(db, ids, query, limit) {
	const words = query.trim().toLowerCase().split(/\s+/);
	const result = [];
	for (const id of ids) {
		if (words[0]) {
			const t = db.library[id];
			const text = [t.name, t.artist, t.album].join(" ").toLowerCase();
			if (!words.every((word) => text.includes(word))) continue;
		}
		result.push(id);
		if (result.length === limit) break;
	}
	return result;
}

export function toggleTrack(ids, id) {
	if (ids.includes(id)) return ids.filter((i) => i !== id);
	return ids.length >= playlistLimit ? ids : [...ids, id];
}
