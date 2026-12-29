import { readCatalog, writeCatalog } from "./catalogCache.mjs";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
	mkdir,
	readFile,
	writeFile,
	readdir,
	rename,
	rm,
	stat,
} from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import path from "node:path";

const hash = (value) => createHash("sha256").update(value).digest("hex");
export class Downloads {
	constructor(root, client, remember = false) {
		this.client = client;
		const { server, user } = client.account;
		this.folder = path.join(
			root,
			"downloads",
			hash(JSON.stringify([server, user])),
		);
		this.cacheFile = path.join(this.folder, "catalog-v1");
		this.cacheEnabled = remember;
		this.cacheJob = Promise.resolve();
		this.available = new Map();
		this.jobs = new Map();
		this.tracks = new Map();
	}
	file(id) {
		return path.join(this.folder, hash(id));
	}
	async open() {
		await mkdir(this.folder, { recursive: true, mode: 0o700 });
		for (const name of await readdir(this.folder)) {
			if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
			try {
				const item = JSON.parse(
					await readFile(path.join(this.folder, name), "utf8"),
				);
				const id = item.track.remote;
				if (
					name === hash(id) + ".json" &&
					(await stat(this.file(id))).size === item.size
				)
					this.available.set(id, item);
			} catch {}
		}
	}
	async remember(enabled) {
		this.cacheEnabled = enabled;
		this.cacheJob = this.cacheJob
			.then(async () => {
				if (!enabled) return rm(this.cacheFile, { force: true });
				if (this.catalog && this.cacheEnabled)
					await writeCatalog(
						this.cacheFile,
						this.catalog,
						this.client.lastRevision,
						this.client.catalogTime,
					);
			})
			.catch(() => {}); // A full disk must not prevent playback.
		await this.cacheJob;
	}
	async clearCache() {
		this.cacheEnabled = false;
		await this.cacheJob;
		// Audio and download metadata live alongside the catalog.
		await rm(this.cacheFile, { force: true });
	}
	async library(refresh = false, progress) {
		let data;
		try {
			if (!refresh && this.cacheEnabled) {
				const snapshot = await readCatalog(this.cacheFile).catch(() => null);
				if (snapshot) data = { ...this.client.restore(snapshot), cached: true };
			}
			if (!data)
				data = refresh
					? await this.client.sync(this.catalog?.tracks)
					: await this.client.load(progress);
		} catch (err) {
			if (refresh || !this.available.size || err.message === "login") throw err;
			return {
				tracks: [...this.available.values()].map((item) => item.track),
				offline: true,
			};
		}
		if (!data) return null;
		const { cached, ...catalog } = data;
		if (catalog.tracks !== this.catalog?.tracks) {
			this.tracks = new Map();
			for (const track of catalog.tracks) this.tracks.set(track.remote, track);
		}
		this.catalog = catalog;
		if (!cached && this.cacheEnabled) await this.remember(true);
		const extra = [];
		for (const [id, item] of this.available)
			if (!this.tracks.has(id)) extra.push(item.track);
		return extra.length ? { ...data, tracks: data.tracks.concat(extra) } : data;
	}
	downloadBytes() {
		let bytes = 0;
		for (const { size } of this.available.values()) bytes += size;
		return bytes;
	}
	async clearDownloads() {
		if (this.clearing) throw Error("api");
		this.clearing = true;
		try {
			const pending = [...this.jobs.values()];
			for (const job of pending) job.controller.abort();
			await Promise.allSettled(pending.map((job) => job.work));
			// Only audio pairs from this account. Keep the catalog and login intact.
			for (const id of this.available.keys()) await this.remove(id);
		} finally {
			this.clearing = false;
		}
	}
	async remove(id) {
		const file = this.file(id);
		await rm(file, { force: true });
		this.available.delete(id);
		await rm(file + ".json", { force: true });
	}
	async change(id, save, onProgress) {
		if (
			typeof id !== "string" ||
			typeof save !== "boolean" ||
			this.clearing ||
			this.jobs.has(id)
		)
			throw Error("api");
		const controller = new AbortController();
		const work = this.transfer(id, save, onProgress, controller.signal);
		this.jobs.set(id, { controller, work });
		try {
			await work;
		} finally {
			this.jobs.delete(id);
		}
	}
	async transfer(id, save, onProgress, signal) {
		const file = this.file(id);
		try {
			if (!save) {
				if (!this.available.has(id)) throw Error("api");
				return await this.remove(id);
			}
			if (this.available.has(id)) return;
			const track = this.tracks.get(id);
			if (!track) throw Error("api");
			// Store a playable copy for formats Chromium cannot decode directly.
			const mp3 = ["wma", "aiff", "aif", "ac3", "alac"].includes(
				track.format?.toLowerCase(),
			);
			const req = new Request(
				"sawnic://stream/?" +
					new URLSearchParams({ id, ...(mp3 ? { format: "mp3" } : {}) }),
				{ signal: AbortSignal.any([signal, AbortSignal.timeout(600000)]) },
			);
			const response = await this.client.media(req);
			if (response.status !== 200 || !response.body) throw Error("api");
			const expected = Number(response.headers.get("content-length"));
			const output = createWriteStream(file + ".part", { mode: 0o600 });
			// Sample disk writes rather than sending an IPC message for every chunk.
			let timer;
			if (onProgress && expected > 0) {
				let last = 0;
				timer = setInterval(() => {
					const bytes = output.bytesWritten;
					if (bytes > last && bytes < expected) {
						last = bytes;
						onProgress(bytes / expected);
					}
				}, 250);
			}
			try {
				await pipeline(response.body, output, { signal: req.signal });
			} finally {
				clearInterval(timer);
			}
			const size = (await stat(file + ".part")).size;
			if (!size || (expected && expected !== size)) throw Error("api");
			const item = {
				track,
				size,
				type: response.headers.get("content-type"),
				mp3,
			};
			await writeFile(file + ".json.part", JSON.stringify(item), {
				mode: 0o600,
			});
			await rename(file + ".part", file);
			await rename(file + ".json.part", file + ".json");
			this.available.set(id, item);
		} finally {
			await Promise.all(
				[".part", ".json.part"].map((s) =>
					rm(file + s, { force: true }).catch(() => {}),
				),
			);
		}
	}
	async media(req) {
		const url = new URL(req.url),
			id = url.searchParams.get("id"),
			item = this.available.get(id);
		if (
			!item ||
			url.hostname !== "stream" ||
			(url.searchParams.get("format") === "mp3" && !item.mp3)
		)
			return this.client.media(req);
		const { size, type } = item;
		const headers = {
			"Content-Type": type,
			"Accept-Ranges": "bytes",
			"Access-Control-Allow-Origin": "file://",
			"Cache-Control": "no-store",
		};
		const range = req.headers.get("range");
		let start = 0,
			end = size - 1;
		if (range) {
			const m = /^bytes=(\d*)-(\d*)$/.exec(range);
			if (m?.[1]) {
				start = +m[1];
				if (m[2]) end = Math.min(end, +m[2]);
			} else if (m?.[2]) start = Math.max(0, size - Number(m[2]));
			else start = size;
			if (start > end)
				return new Response(null, {
					status: 416,
					headers: { "Content-Range": "bytes */" + size },
				});
			headers["Content-Range"] = "bytes " + start + "-" + end + "/" + size;
		}
		headers["Content-Length"] = String(end - start + 1);
		return new Response(
			Readable.toWeb(
				createReadStream(this.file(id), { start, end, signal: req.signal }),
			),
			{ status: range ? 206 : 200, headers },
		);
	}
}
