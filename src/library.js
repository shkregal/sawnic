import { indexArtists, allCredits } from "./artists.js";
import { affinity } from "./mixTuning.js";
import { chooseDiscover } from "./discover.js";

function unique(ids, key) {
	const seen = new Set();
	return ids.filter((id) => {
		const k = key(id);
		if (seen.has(k)) return false;
		seen.add(k);
		return true;
	});
}
const date = (value) => Date.parse(value) || 0;
// Keep slot IDs stable across Navidrome reordering. Removed songs stay out
// of browse results but their metadata survives for a currently playing track.
export function catalog(
	{
		tracks,
		favIds,
		offline = false,
		playlists = [],
		recentAlbums = [],
		starredAlbums = [],
	},
	previous,
) {
	const library = previous ? previous.library.slice() : [];
	const old = new Map(library.map((t) => [t.remote, t.id]));
	const remote = new Map();
	for (const t of tracks) {
		const id = old.get(t.remote) ?? library.length;
		remote.set(t.remote, id);
		library[id] = {
			...t,
			id,
			artistKey: t.artistKey || t.artist || "?",
			albumKey: t.albumKey || JSON.stringify([t.artist, t.album]),
			plays: t.plays || 0,
			seconds: t.seconds || 0,
			year: t.year || "",
			url: "sawnic://stream/?id=" + encodeURIComponent(t.remote),
			art: t.cover,
		};
	}
	const ids = [...remote.values()];
	const toIds = (arr) => arr.map((x) => remote.get(x)).filter((x) => x != null);
	// Parse each timestamp once, rather than twice per sort comparison.
	const dates = new Float64Array(library.length);
	function newestFirst(field, selection) {
		for (const i of selection) dates[i] = date(library[i][field]);
		return selection.sort((a, b) => dates[b] - dates[a]);
	}
	const favs = favIds
		? toIds(favIds)
		: newestFirst(
				"liked",
				ids.filter((i) => library[i].liked),
			);
	const recent = newestFirst(
		"played",
		ids.filter((i) => library[i].played),
	)
		.filter((i) => dates[i])
		.slice(0, 100);
	const newest = unique(
		newestFirst("added", [...ids]),
		(i) => library[i].albumKey,
	);
	const byAlbum = new Map(newest.map((i) => [library[i].albumKey, i]));
	const top = ids
		.filter((i) => library[i].plays > 0)
		.sort((a, b) => library[b].plays - library[a].plays);
	const recentRecords = recentAlbums
		.map((key) => byAlbum.get(key))
		.filter((i) => i != null);
	const priority = [
		...new Set([
			...favs,
			...recent,
			...recentRecords,
			...top,
			...newest,
			...ids,
		]),
	];
	const albums = unique(priority, (i) => library[i].albumKey);
	const artistByKey = indexArtists(library, priority);
	const artists = [...artistByKey.keys()];
	const initialLists = playlists.map((l) => ({
		...l,
		ids: l.items ? toIds(l.items) : [],
		loaded: !!l.items,
	}));
	const artistTracks = (key) =>
		ids
			.filter((i) =>
				allCredits(library[i]).some((person) => person.artistKey === key),
			)
			.sort((a, b) => library[b].plays - library[a].plays || trackOrder(a, b));
	const trackOrder = (a, b) =>
		(library[a].disc || 1) - (library[b].disc || 1) ||
		(library[a].number || 0) - (library[b].number || 0);
	const group = (id, people = false) => {
		if (people) return artistTracks(library[id].artistKey);
		const key = "albumKey";
		return ids
			.filter((i) => library[i][key] === library[id][key])
			.sort(trackOrder);
	};
	const genres = unique(ids, (i) => library[i].genre).map((i) => library[i]);
	return {
		starredAlbums: new Set(starredAlbums),
		genres,
		library,
		ids,
		favs,
		recent,
		top,
		albums,
		artists,
		artistByKey,
		artistTracks,
		newest,
		initialLists,
		offline,
		group,
		toIds,
		recentRecords,
	};
}

// A mix owns its background and controls on both platforms. Keep the
// application accent outside the banner, including during a mix refresh.
const presets = [
	["yourMix", "yourMixDesc", "#b94e18", "#ff803c"],
	["discover", "discoverDesc", "#7045a5", "#c7a6ff"],
	["onRepeat", "onRepeatDesc", "#a53a5d", "#ff9bb5"],
	["fresh", "freshDesc", "#176e68", "#70e1cf"],
	["weeklyTop", "weeklyTopDesc", "#235ec4", "#8acaff"],
];
// Retain the best 35 artists and, for smaller collections, the best
// 35 tracks overall. Equal scores keep their original library order.
function addCandidate(best, id, score, artist) {
	if (best.length === 35 && score <= best[34].score) return;
	if (artist !== undefined) {
		const old = best.findIndex((entry) => entry.artist === artist);
		if (old !== -1) {
			if (best[old].score >= score) return;
			best.splice(old, 1);
		}
	}
	let pos = best.length;
	while (pos && best[pos - 1].score < score) pos--;
	best.splice(pos, 0, { id, score, artist });
	if (best.length > 35) best.pop();
}

export function makeMix(data, kind, fav, history, settings, skipped = []) {
	const { library, ids, top, newest } = data;
	const liked = new Set(fav),
		seen = new Set(history),
		avoid = new Set(skipped);
	const artists = new Map(),
		genres = new Map();
	for (const i of [
		...fav.slice(0, 200),
		...history.slice(0, 40),
		...top.slice(0, 25),
	]) {
		const t = library[i];
		if (!t) continue;
		for (const [map, k] of [
			[artists, t.artistKey],
			[genres, t.genre],
		])
			map.set(k, (map.get(k) || 0) + 1);
	}
	let choices;
	if (kind === 2) choices = top.slice(0, 50);
	else if (kind === 3) choices = newest.slice(0, 35);
	else {
		const distinct = [],
			fallback = [];
		for (const i of ids) {
			if (avoid.has(i)) continue;
			const t = library[i];
			const familiar = liked.has(i) || seen.has(i) || t.plays || t.played;
			if (kind === 1 && settings?.balance !== "familiar" && familiar)
				continue;
			const score =
				Math.random() * 13 +
				affinity(t, settings) * 9 +
				(familiar && settings?.balance === "familiar" ? 22 : 0) +
				(!familiar && settings?.balance === "explore" ? 22 : 0) +
				Math.min(5, genres.get(t.genre) || 0) +
				Math.min(7, (artists.get(t.artistKey) || 0) * 2) +
				(liked.has(i) ? 4 : 0) -
				(seen.has(i) ? 5 : 0);
			addCandidate(distinct, i, score, t.artistKey);
			if (distinct.length < 35) addCandidate(fallback, i, score);
		}
		choices = [...new Set([...distinct, ...fallback].map((t) => t.id))].slice(
			0,
			35,
		);
	}
	// Explicit tuning must also work if every track has been heard.
	if (!choices.length && kind === 1 && settings && settings.balance !== "familiar") {
		const known = makeMix(data, 0, fav, history, settings, skipped);
		choices = known?.ids ?? [];
	}
	if (!choices.length) return null;
	// Keep the same cadence while connecting or if the provider is unavailable.
	if (kind === 1) choices = chooseDiscover(data, [choices], { fav, history, settings, skipped });
	return mixCard(
		data,
		kind,
		choices,
		kind === 0 && !artists.size ? "libraryMix" : null,
	);
}

export function mixCard({ library }, kind, choices, description = null) {
	let [nameKey, descKey, tone, accent] = presets[kind];
	if (description) descKey = description;
	// A cover is a shortcut to a real position in this mix. Never pad it with
	// unrelated albums or let repeated artwork hide another available cover.
	const slots = [];
	const covers = new Set();
	for (const [slot, id] of choices.entries()) {
		const art = library[id].art;
		if (!art || covers.has(art)) continue;
		covers.add(art);
		slots.push(slot);
		if (slots.length === 3) break;
	}
	if (!slots.length) slots.push(0);
	return {
		nameKey,
		descKey,
		palette: { "--tone": tone, "--accent": accent },
		kind,
		ids: choices,
		slots,
	};
}

// Keep the persisted mix kinds independent of carousel position. A chart
// is already ranked by the server, so don't run it through makeMix.
export function withWeeklyChart(data, mixes, weekly) {
	if (!weekly?.ids.length) return mixes;
	const chart = { ...mixCard(data, 4, weekly.ids), counts: weekly.counts };
	return [...mixes.slice(0, 2), chart, ...mixes.slice(2)];
}

export function homeMixes(data, previous = []) {
	const active = previous.length ? new Set(data.ids) : null;
	const liked = new Set(data.favs);
	const seen = new Set(data.recent);
	return [1, 0, 2, 3]
		.map((kind) => {
			const prior = previous.find((mix) => mix.kind === kind);
			if (
				prior &&
				kind < 2 &&
				prior.ids.every((id, slot) => {
					if (!active.has(id)) return false;
					if (!kind) return true;
					if (liked.has(id)) return (slot + 1) % 7 === 0;
					return (
						!seen.has(id) && !data.library[id].plays && !data.library[id].played
					);
				})
			)
				return prior;
			return makeMix(data, kind, data.favs, data.recent);
		})
		.filter(Boolean);
}

export function recentTracks(db, localHistory) {
	return [...new Set([...db.toIds(localHistory), ...db.recent])].slice(0, 100);
}

export function recentAlbums(db, localHistory) {
	const seen = new Set();
	return [...db.toIds(localHistory), ...db.recentRecords, ...db.recent].filter(
		(id) => {
			const album = db.library[id].albumKey;
			if (seen.has(album)) return false;
			seen.add(album);
			return true;
		},
	);
}
