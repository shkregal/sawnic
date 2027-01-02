function id(value) {
	if (typeof value !== "string" || !value || value.length > 512)
		throw new Error("api");
	return value;
}
function title(value) {
	if (typeof value !== "string" || !value.trim() || value.length > 100)
		throw new Error("api");
	return value.trim();
}

export function playlistInfo(list, user) {
	return {
		key: list.id,
		title: list.name,
		count: list.songCount ?? list.entry?.length ?? 0,
		cover: list.coverArt,
		changed: list.changed,
		readonly: Boolean(
			list.readonly ||
				list.readOnly ||
				(list.owner && list.owner.toLowerCase() !== user.toLowerCase()),
		),
	};
}

export async function playlistChange(client, change) {
	const { action, key, track, name, position } = change;
	if (action === "create") {
		const args = { name: title(name) };
		if (Array.isArray(track)) {
			if (!track.length || track.length > 50) throw new Error("api");
			args.songId = track.map(id);
		} else if (track != null) args.songId = id(track);
		const { playlist } = await client.call("createPlaylist", args);
		id(playlist?.id);
		return playlistInfo(playlist, client.account.user);
	}
	const playlistId = id(key);
	if (action === "rename") {
		await client.call("updatePlaylist", { playlistId, name: title(name) });
		return;
	}
	if (action === "delete") {
		// Check the confirmed name and permissions without fetching the track list.
		const { playlists } = await client.call("getPlaylists");
		const current = playlists?.playlist?.find((list) => list.id === playlistId);
		if (
			!current ||
			typeof name !== "string" ||
			current.name !== name ||
			playlistInfo(current, client.account.user).readonly
		)
			throw new Error("changed");
		await client.call("deletePlaylist", { id: playlistId });
		return;
	}
	if (!["add", "remove"].includes(action)) throw new Error("api");
	const song = id(track);
	const { playlist } = await client.call("getPlaylist", { id: playlistId });
	if (!playlist || playlistInfo(playlist, client.account.user).readonly)
		throw new Error("api");
	const entries = (playlist.entry ?? []).map((t) => t.id);
	if (action === "add") {
		if (entries.includes(song)) return { entries, duplicate: true };
		await client.call("updatePlaylist", { playlistId, songIdToAdd: song });
		entries.push(song);
	} else {
		// Subsonic removes by position. Don't delete a different song if another client edited the list.
		if (!Number.isInteger(position) || entries[position] !== song)
			throw new Error("changed");
		await client.call("updatePlaylist", {
			playlistId,
			songIndexToRemove: position,
		});
		entries.splice(position, 1);
	}
	return { entries };
}

export async function copyTrackLink(
	client,
	track,
	clipboard,
	now = Date.now(),
) {
	const { shares } = await client.call("createShare", {
		id: id(track),
		expires: now + 7 * 86400000,
		downloadable: false,
	});
	const entry = shares?.share?.[0];
	if (!entry?.url) throw new Error("api");
	const url = new URL(entry.url);
	// Navidrome can publish shares on a separate domain. Only accept clean share links.
	const local =
		url.protocol === "http:" &&
		url.origin === new URL(client.account.server).origin;
	if (
		(!local && url.protocol !== "https:") ||
		url.username ||
		url.password ||
		url.search ||
		url.hash ||
		!url.pathname.endsWith("/" + id(entry.id))
	)
		throw new Error("api");
	clipboard.writeText(url.href);
}

export async function reportPlay(client, track, submission, time) {
	if (typeof submission !== "boolean") throw new Error("api");
	const args = { id: id(track), submission };
	if (submission && time !== undefined) args.time = time;
	await client.call("scrobble", args);
}
