export const chartPeriods = ["7d", "30d", "all"];
export const chartTTL = 10 * 60 * 1000;

export function chartPeriod(saved) {
	return chartPeriods.includes(saved) ? saved : "7d";
}

// Keep the incoming rows in the same keyed list. Only stage new tracks that
// may be on screen, never a full second chart or entries already mounted.
export function incomingChartIds(visible, incoming) {
	return incoming.filter((id) => !visible.includes(id));
}

// Decode the actual row images. A failed or slow cover must not block a ranking.
export function prepareChartCovers(images, commit, timeout = 350) {
	let active = true;
	const timer = setTimeout(finish, timeout);
	function cancel() {
		active = false;
		clearTimeout(timer);
	}
	function finish() {
		if (!active) return;
		cancel();
		commit();
	}
	Promise.allSettled(images.map(async (image) => {
		image.loading = "eager";
		await image.decode();
	})).then(finish);
	return cancel;
}

function readSongs(songs, limit, entries, scope) {
	if (!Array.isArray(songs) || songs.length > limit) return false;
	for (const item of songs) {
		if (!Array.isArray(item)) continue;
		const [remote, count] = item;
		if (typeof remote !== "string" || (scope && !scope.has(remote))) continue;
		if (Number.isSafeInteger(count) && count > 0) entries.set(remote, count);
	}
	return true;
}

// Keep at most three rankings per catalog. Switching away and back also
// shares an in-flight request. Never fall back to another period on error.
export function topChartCache(load) {
	const requests = new Map();
	async function fetchPeriod(period) {
		const reply = await load([], period);
		// Pre-1.1 companions ignore "period" and only serve lifetime totals.
		const legacy = reply?.period === undefined;
		if (!legacy && reply.period !== period) throw Error("chart period");
		const entries = new Map();
		if (!readSongs(reply?.songs, 50, entries)) throw Error("chart data");
		return { entries, legacy };
	}
	return (period) => {
		const now = Date.now();
		const hit = requests.get(period);
		if (hit && now < hit.expires) return hit;
		const request = { expires: now + chartTTL, result: fetchPeriod(period) };
		requests.set(period, request);
		request.result.catch(() => {
			if (requests.get(period) === request) requests.delete(period);
		});
		return request;
	};
}

// Artist profiles include collaborations and songs outside the Top 50.
export async function fetchChart(load, remoteIds, cancelled = () => false) {
	const entries = new Map();
	const scope = remoteIds && new Set(remoteIds);
	const ids = scope && [...scope];
	for (let i = 0; i < (ids?.length ?? 1); i += 250) {
		if (cancelled()) return null;
		const batch = ids ? ids.slice(i, i + 250) : [];
		if (!readSongs(await load(batch), ids ? batch.length : 50, entries, scope))
			return null;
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
