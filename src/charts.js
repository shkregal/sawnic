// The server ranks its whole catalog. For an artist, ask only for that
// profile's track IDs, including collaborations and legacy artist credits.
export async function fetchChart(load, remoteIds, cancelled = () => false) {
	const entries = new Map();
	const scope = remoteIds && new Set(remoteIds);
	const ids = scope && [...scope];
	for (let i = 0; i < (ids?.length ?? 1); i += 250) {
		if (cancelled()) return null;
		const batch = ids ? ids.slice(i, i + 250) : [];
		const result = await load(batch);
		if (!Array.isArray(result) || result.length > (ids ? batch.length : 50))
			return null;
		for (const item of result) {
			if (!Array.isArray(item)) continue;
			const [remote, count] = item;
			if (typeof remote !== "string" || (scope && !scope.has(remote))) continue;
			if (Number.isSafeInteger(count) && count > 0) entries.set(remote, count);
		}
	}
	return entries;
}

export function localChart(entries, db) {
	if (!entries || !db) return null;
	const ids = db.toIds([...entries.keys()]);
	const counts = new Map();
	let total = 0;
	for (const id of ids) {
		const plays = entries.get(db.library[id].remote);
		counts.set(id, plays);
		total += plays;
	}
	ids.sort((a, b) => counts.get(b) - counts.get(a));
	return { ids, counts, total };
}

// A connection can include a reverse-proxy path. Never put it or any
// credentials in an artist title.
export function serverName(url) {
	try {
		const { protocol, hostname } = new URL(url);
		return ["https:", "http:"].includes(protocol) ? hostname : "";
	} catch {
		return "";
	}
}
