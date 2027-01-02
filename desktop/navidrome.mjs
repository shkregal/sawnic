import { playlistInfo } from "./actions.mjs";
import { normalizeLyrics } from "./lyrics.mjs";
import { createHash, randomBytes } from "node:crypto";

export function normalize({ server, user, password }) {
	const url = new URL(server.trim());
	if (
		url.protocol !== "https:" &&
		!(
			url.protocol === "http:" &&
			["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
		)
	)
		throw new Error("address");
	if (
		!user.trim() ||
		!password ||
		url.username ||
		url.password ||
		url.search ||
		url.hash
	)
		throw new Error("address");
	return { server: url.href.replace(/\/+$/, ""), user: user.trim(), password };
}

function credits(artists) {
	if (!Array.isArray(artists)) return;
	const items = artists
		.filter((a) => typeof a?.name === "string" && a.name.trim())
		.map(({ name, id }) => ({
			name: name.trim(),
			id: typeof id === "string" ? id : undefined,
		}));
	return items.length ? items : undefined;
}

export class Navidrome {
	constructor(account, request = fetch) {
		this.account = normalize(account);
		this.request = request;
		this.clearPortraits();
	}
	params(args) {
		const { user, password } = this.account;
		const s = randomBytes(16).toString("hex");
		const t = createHash("md5")
			.update(password + s)
			.digest("hex");
		const params = new URLSearchParams({
			u: user,
			v: "1.16.1",
			c: "Sawnic",
			s,
			t,
		});
		for (const [key, value] of Object.entries(args)) {
			for (const v of Array.isArray(value) ? value : [value])
				params.append(key, v);
		}
		return params;
	}
	endpoint(name) {
		return this.account.server + "/rest/" + name + ".view";
	}
	async call(name, args = {}, timeout = 30000) {
		if (name === "scrobble") timeout = 8000;
		const r = await this.request(this.endpoint(name), {
			method: "POST",
			body: this.params({ f: "json", ...args }),
			redirect: "error",
			signal: AbortSignal.timeout(timeout),
		});
		if (!r.ok) {
			if (
				name === "getSonicSimilarTracks" &&
				[404, 405, 501].includes(r.status)
			)
				this.noSonic = true;
			if ([401, 403].includes(r.status)) throw new Error("login");
			throw new Error("offline");
		}
		const data = (await r.json())["subsonic-response"];
		if (name === "scrobble" && data?.error?.code === 70)
			throw new Error("missingTrack");
		if (data?.status !== "ok")
			throw new Error(
				[40, 41, 44].includes(data?.error?.code) ? "login" : "api",
			);
		return data;
	}
	clearPortraits() {
		this.portraits = new Map();
	}
	async remote({ device, op, sequence, state, ack = "", result = {} }) {
		if (typeof device !== "string" || !/^[0-9a-f]{32}$/.test(device) ||
			!["poll", "publish", "leave"].includes(op)) throw Error("api");
		const args = { device, op };
		if (op !== "leave") {
			if (!Number.isSafeInteger(sequence) || sequence < 1 ||
				typeof state?.id !== "string" || !state.id || state.id.length > 512 ||
				typeof state.playing !== "boolean" || typeof ack !== "string" ||
				(ack && !/^[0-9a-f]{24}$/.test(ack))) throw Error("api");
			const platform = { win32: "Windows", darwin: "macOS" }[process.platform] || "Linux";
			Object.assign(args, { platform, sequence, state: JSON.stringify(state) });
			if (ack && op === "poll") Object.assign(args, { ack, result: JSON.stringify(result) });
		}
		const { remote } = await this.call("sawnicConnect", args, 11000);
		if (!remote || typeof remote !== "object" || Array.isArray(remote)) throw Error("api");
		return remote;
	}
	async charts(ids, period) {
		if (!Array.isArray(ids) || ids.length > 250 ||
			ids.some(id => typeof id !== "string" || !id || id.length > 512)) return null;
		if (period != null && (ids.length || !["7d", "30d", "all"].includes(period))) return null;
		const { charts } = await this.call("getSawnicCharts", period ? { period } : { id: ids }, 5000);
		return (period ? charts : charts?.songs) ?? null;
	}
	async artistImages() {
		const { artists } = await this.call("getArtists");
		const pairs = [];
		for (const group of artists?.index ?? []) {
			for (const { id, coverArt } of group.artist ?? []) {
				if (id && coverArt) pairs.push([id, coverArt]);
			}
		}
		return pairs;
	}
	// Navidrome's AudioMuse plugin can serve the OpenSubsonic extension
	// or Instant Mix on older versions. Both requests use a SONG id.
	async discover(id) {
		if (typeof id !== "string" || !id || id.length > 512) return [];
		const args = { id, count: 60 };
		if (!this.noSonic && !(this.retrySonicAt > Date.now()))
			try {
				const result = await this.call("getSonicSimilarTracks", args, 3500);
				const ids = result.sonicMatch?.map((m) => m.entry?.id).filter(Boolean);
				if (ids?.length) return ids.slice(0, 60);
			} catch (e) {
				if (e.message === "login") return [];
				// Avoid repeating a failing extension on every new seed.
				if (!this.noSonic) this.retrySonicAt = Date.now() + 60000;
			}
		const result = await this.call("getSimilarSongs2", args, 12000);
		return (result.similarSongs2?.song ?? []).slice(0, 60).map((t) => t.id);
	}
	async serverStatus() {
		try {
			await this.call("ping", {}, 5000);
			return "online";
		} catch (error) {
			return error.message === "login" ? "unauthorized" : "offline";
		}
	}
	async songs(progress) {
		const songs = new Map();
		for (let offset = 0; ; ) {
			const page =
				(
					await this.call("search3", {
						query: "",
						artistCount: 0,
						albumCount: 0,
						songCount: 500,
						songOffset: offset,
					})
				).searchResult3?.song || [];
			if (!page.length) break;
			const size = songs.size;
			for (const t of page) songs.set(t.id, t);
			if (songs.size === size) throw new Error("pages");
			progress(songs.size);
			offset += page.length;
		}
		return [...songs.values()];
	}
	async lyrics(id, artist, title) {
		let unsupported = false;
		const structured = await this.call("getLyricsBySongId", { id }).catch(
			(e) => {
				if (e.message !== "api") throw e;
				unsupported = true;
			},
		);
		const result = normalizeLyrics(structured?.lyricsList?.structuredLyrics);
		if (result || !artist || !title) return result;
		try {
			const plain = (await this.call("getLyrics", { artist, title })).lyrics
				?.value;
			return plain ? normalizeLyrics([{ line: [{ value: plain }] }]) : null;
		} catch (error) {
			if (unsupported || error.message === "api") return null;
			throw error;
		}
	}
	async revision() {
		const [newest, scan] = await Promise.all([
			this.call("getAlbumList2", { type: "newest", size: 3 }),
			this.call("getScanStatus").catch(() => null),
		]);
		const info = scan?.scanStatus;
		if (info?.scanning) return null;
		return JSON.stringify([
			info?.count,
			info?.lastScan,
			"track-quality-v1", // Refresh old snapshots once, after rendering cached tracks.
			(newest.albumList2?.album || []).map((a) => [
				a.id,
				a.created,
				a.songCount,
			]),
		]);
	}
	restore({ revision, savedAt, tracks, meta }) {
		this.lastRevision = revision;
		this.catalogTime = savedAt;
		this.playlists = meta.playlists;
		this.metadata = meta;
		this.lastLoad = 0;
		return { ...meta, tracks };
	}
	async sync(tracks) {
		const rev = await this.revision();
		if (rev === null) return null;
		// If scan details are unavailable, eventually reconcile older edits too.
		const weak = JSON.parse(rev)[1] == null;
		if (
			rev !== this.lastRevision ||
			(weak && Date.now() - this.catalogTime >= 86400000)
		)
			return this.load(() => {}, rev);
		if (Date.now() - this.lastLoad < 15 * 60 * 1000) return null;
		if (!tracks) return this.load(() => {}, rev);
		const before = this.metadata;
		const meta = await this.userData(before);
		this.lastLoad = Date.now();
		if (JSON.stringify(before) === JSON.stringify(meta)) return null;
		this.metadata = meta;
		return { ...meta, tracks };
	}
	async load(progress = () => {}, knownRevision) {
		const [tracks, meta, revision] = await Promise.all([
			this.songs(progress),
			this.userData(this.metadata),
			knownRevision ?? this.revision().catch(() => null),
		]);
		if (!tracks.length) throw new Error("empty");
		this.lastRevision = revision;
		this.catalogTime = this.lastLoad = Date.now();
		this.metadata = meta;
		return { ...meta, tracks: this.normalizeTracks(tracks) };
	}
	normalizeTracks(tracks) {
		return tracks.map((t) => ({
			remote: t.id,
			name: t.title,
			album: t.album,
			artist: t.artist,
			albumKey: t.albumId,
			artistKey: t.artistId,
			artists: credits(t.artists),
			albumArtists: credits(t.albumArtists),
			albumArtistId: t.albumArtistId,
			artistId: t.artistId,
			replayGain: t.replayGain,
			cover: t.coverArt || t.albumId,
			seconds: t.duration,
			year: t.year,
			genre: t.genre,
			moods: Array.isArray(t.moods) && t.moods.length ? t.moods : undefined,
			bpm: t.bpm > 0 ? t.bpm : undefined,
			genres: t.genres?.map((g) => g.name).filter(Boolean),
			albumArtist: t.albumArtist,
			plays: t.playCount,
			played: t.played,
			added: t.created,
			liked: t.starred,
			number: t.track,
			disc: t.discNumber,
			format: t.suffix,
			bitRate: t.bitRate,
		}));
	}
	async userData(previous) {
		const [starred, lists, recent] = await Promise.all([
			this.call("getStarred2").catch(() => null),
			this.call("getPlaylists").catch(() => null),
			this.call("getAlbumList2", { type: "recent", size: 500 }).catch(
				() => null,
			),
		]);
		if (lists)
			this.playlists = (lists.playlists?.playlist || []).map((l) =>
				playlistInfo(l, this.account.user),
			);
		return {
			starredAlbums: starred
				? (starred.starred2?.album || []).map((a) => a.id)
				: (previous?.starredAlbums ?? []),
			favIds: starred
				? (starred.starred2?.song || [])
						.slice()
						.sort(
							(a, b) =>
								(Date.parse(b.starred) || 0) - (Date.parse(a.starred) || 0),
						)
						.map((t) => t.id)
				: previous?.favIds,
			playlists: this.playlists ?? [],
			playlistsUnavailable: lists === null,
			recentAlbums: recent
				? (recent.albumList2?.album || []).map((a) => a.id)
				: (previous?.recentAlbums ?? []),
		};
	}
	async media(req) {
		const url = new URL(req.url);
		const id = url.searchParams.get("id");
		if (!id || !["cover", "stream"].includes(url.hostname))
			return new Response(null, { status: 404 });
		const stream = url.hostname === "stream";
		const headers = {};
		if (stream && req.headers.has("range"))
			headers.Range = req.headers.get("range");
		const size = Number(url.searchParams.get("size"));
		const portrait = !stream && (size === 320 || size === 1024);
		const key = size + ":" + id;
		const cache = this.portraits;
		if (portrait && cache.has(key)) {
			const image = cache.get(key);
			cache.delete(key);
			if (image.expires > Date.now()) {
				cache.set(key, image);
				return new Response(image.bytes, { headers: image.headers });
			}
		}
		const args = stream
			? { id }
			: { id, size: size === 96 || portrait ? size : 440 };
		if (stream && url.searchParams.get("format") === "mp3") {
			args.format = "mp3";
			args.maxBitRate = "320";
		}
		const dest =
			this.endpoint(stream ? "stream" : "getCoverArt") +
			"?" +
			this.params(args);
		const r = await this.request(dest, {
			headers,
			redirect: "error",
			signal: req.signal,
		});
		const mime = r.headers.get("content-type") || "";
		if (
			!r.ok ||
			!(
				stream
					? /^(audio\/|application\/(octet-stream|ogg)|video\/mp4)/i
					: /^image\/(png|jpeg|webp|gif|avif)/i
			).test(mime)
		) {
			await r.body?.cancel();
			return new Response(null, { status: r.status === 416 ? 416 : 404 });
		}
		const out = new Headers({
			...(stream ? { "Access-Control-Allow-Origin": "file://" } : {}),
			"Cache-Control": stream ? "no-store" : "private, max-age=900",
		});
		for (const name of [
			"Content-Type",
			"Content-Range",
			"Accept-Ranges",
			"Content-Length",
		]) {
			if (
				r.headers.has(name) &&
				!(name === "Content-Length" && r.headers.has("content-encoding"))
			)
				out.set(name, r.headers.get(name));
		}
		// Electron's custom protocol bypasses the normal HTTP image cache.
		// Keep at most 16 MiB per client, with separate thumbnails and banners.
		if (portrait && r.status === 200 && r.body) {
			const chunks = [];
			let length = 0;
			const body = r.body.pipeThrough(
				new TransformStream({
					transform(chunk, controller) {
						length += chunk.byteLength;
						if (length <= 4 * 1024 * 1024) chunks.push(chunk);
						controller.enqueue(chunk);
					},
					flush() {
						if (!length || length > 4 * 1024 * 1024) return;
						cache.set(key, {
							bytes: Buffer.concat(chunks),
							headers: out,
							expires: Date.now() + 15 * 60 * 1000,
						});
						let total = 0;
						for (const image of cache.values()) total += image.bytes.length;
						while (total > 16 * 1024 * 1024 || cache.size > 256) {
							const oldest = cache.keys().next().value;
							total -= cache.get(oldest).bytes.length;
							cache.delete(oldest);
						}
					},
				}),
			);
			return new Response(body, { headers: out });
		}
		return new Response(r.body, { status: r.status, headers: out });
	}
}
