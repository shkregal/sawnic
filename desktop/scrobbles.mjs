import { mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { reportPlay } from "./actions.mjs";

// A separate directory in each server/user profile. One atomic record per
// play, so two plays of the same track survive a restart and sync separately.
export class Scrobbles {
	attach(profile) {
		clearTimeout(this.retry);
		this.profile = profile;
		this.delay = 15000;
		if (profile) return this.flush();
	}

	async count(id, time = Date.now()) {
		const profile = this.profile;
		if (!profile || typeof id !== "string" || !id || id.length > 512)
			throw Error("api");
		const dir = path.join(profile.folder, "plays");
		const name = path.join(dir, time + "-" + randomUUID() + ".play");
		await mkdir(dir, { recursive: true, mode: 0o700 });
		await writeFile(name + ".tmp", id, { mode: 0o600, flush: true });
		await rename(name + ".tmp", name);
		if (profile === this.profile) this.flush();
	}

	flush() {
		if (!this.profile) return;
		clearTimeout(this.retry);
		this.requested = true;
		if (!this.running) this.running = this.drain();
		return this.running;
	}

	async drain() {
		try {
			while (this.requested && this.profile) {
				this.requested = false;
				const profile = this.profile;
				const dir = path.join(profile.folder, "plays");
				try {
					const names = await readdir(dir).catch((e) => {
						if (e.code === "ENOENT") return [];
						throw e;
					});
					for (const name of names.sort()) {
						if (!/^\d{13}-[\da-f-]{36}\.play$/.test(name)) continue;
						const file = path.join(dir, name);
						const id = await readFile(file, "utf8");
						if (profile !== this.profile) break;
						try {
							await reportPlay(profile.client, id, true, Number(name.slice(0, 13)));
						} catch (error) {
							// A deleted song must not block later plays.
							if (error.message !== "missingTrack") throw error;
						}
						await unlink(file);
						this.delay = 15000;
					}
				} catch {
					if (profile !== this.profile) continue;
					this.retry = setTimeout(() => this.flush(), this.delay);
					this.retry.unref();
					this.delay = Math.min(300000, this.delay * 2);
					return;
				}
			}
		} finally {
			this.running = null;
		}
	}
}
