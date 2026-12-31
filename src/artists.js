// Album tiles resolve to the original track IDs, just like the library grid.
export function artistAlbums(ids, tracks) {
	const seen = new Set();
	return ids
		.filter((id) => {
			const t = tracks[id];
			if (!t.album || seen.has(t.albumKey)) return false;
			seen.add(t.albumKey);
			return true;
		})
		.sort((a, b) => (tracks[b].year || 0) - (tracks[a].year || 0));
}

export function monogram(name) {
	const words = (name || "").match(/[\p{L}\p{N}]+/gu);
	if (!words) return "♪";
	const first = [...words[0]][0];
	const last = words.length > 1 ? [...words[words.length - 1]][0] : "";
	return (first + last).toUpperCase();
}

// Older Navidrome snapshots store a display label and a single ID, which
// can be an album credit. Use a unique majority only for missing guest IDs.
// Structured credits always retain their own IDs, even for namesakes.
const legacySeparator = /\s+•\s+/;
const normalized = (name) => name.trim().normalize().toLowerCase();
export function indexArtists(tracks, priority) {
	const keys = new Map(),
		artistByKey = new Map(),
		legacy = new Map();
	function identify(name, id) {
		if (!name || !id) return;
		const key = normalized(name);
		keys.set(key, keys.has(key) && keys.get(key) !== id ? null : id);
	}
	for (const i of priority) {
		const t = tracks[i];
		if (t.artists?.length) {
			for (const a of t.artists) identify(a.name, a.id);
		} else if (t.artist && t.artistKey !== t.artist) {
			const name = normalized(t.artist.split(legacySeparator, 1)[0]);
			if (!legacy.has(name)) legacy.set(name, new Map());
			const counts = legacy.get(name);
			counts.set(t.artistKey, (counts.get(t.artistKey) || 0) + 1);
		}
		for (const a of t.albumArtists || []) identify(a.name, a.id);
	}
	for (const [name, counts] of legacy) {
		if (keys.has(name)) continue;
		let total = 0,
			best = 0,
			key;
		for (const [id, count] of counts) {
			total += count;
			if (count > best) {
				best = count;
				key = id;
			}
		}
		if (best * 2 > total) keys.set(name, key);
	}
	function resolve(entries, label, firstId) {
		const list = [];
		const add = (name, id) => {
			if (!name) return;
			let artistKey =
				id || keys.get(normalized(name)) || "name:" + normalized(name);
			// Old entries sometimes reuse one album artist's ID for different names.
			const existing = artistByKey.get(artistKey);
			if (
				!entries?.length &&
				existing?.artist &&
				normalized(existing.artist) !== normalized(name)
			)
				artistKey = "name:" + normalized(name);
			if (list.some((a) => a.artistKey === artistKey)) return;
			if (!artistByKey.has(artistKey))
				artistByKey.set(artistKey, { artistKey, artist: name });
			list.push(artistByKey.get(artistKey));
		};
		for (const a of entries || []) add(a.name, a.id);
		if (!list.length && label) {
			const parts = label.split(legacySeparator);
			parts.forEach((name, i) =>
				add(name.trim(), i === 0 && firstId !== label ? firstId : null),
			);
		}
		return list;
	}
	for (const i of priority) {
		const t = tracks[i];
		const credits = resolve(t.artists, t.artist, t.artistKey);
		if (!credits.length) {
			const person = { artistKey: t.artistKey, artist: t.artist };
			if (!artistByKey.has(t.artistKey)) artistByKey.set(t.artistKey, person);
			credits.push(artistByKey.get(t.artistKey));
		}
		t.credits = credits;
		t.artistKey = credits[0].artistKey;
		if (credits[0].artist) t.artist = credits.map((a) => a.artist).join(", ");
		const album =
			t.albumArtists?.length || (t.albumArtist && t.albumArtist !== t.artist)
				? resolve(t.albumArtists, t.albumArtist, t.albumArtistId)
				: [];
		if (album.length) {
			t.albumArtist = album.map((a) => a.artist).join(", ");
			t.albumCredits = album;
		}
	}
	return artistByKey;
}

export function allCredits(track) {
	if (!track.albumCredits) return track.credits;
	return [...new Set([...track.credits, ...track.albumCredits])];
}
