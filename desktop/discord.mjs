import { createConnection } from "node:net";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

export const SAWNIC_ID = "1587177258987163794";
export function socketPaths(platform = process.platform, env = process.env) {
	const names = Array.from({ length: 10 }, (_, i) => "discord-ipc-" + i);
	if (platform === "win32") return names.map((name) => "\\\\.\\pipe\\" + name);
	const dir =
		env.XDG_RUNTIME_DIR || env.TMPDIR || env.TMP || env.TEMP || "/tmp";
	const dirs =
		platform === "linux"
			? [
					dir,
					join(dir, "app/com.discordapp.Discord"),
					join(dir, "app/dev.vencord.Vesktop"),
				]
			: [dir];
	return dirs.flatMap((root) => names.map((name) => join(root, name)));
}

export function frame(op, payload) {
	const data = Buffer.from(JSON.stringify(payload));
	const header = Buffer.alloc(8);
	header.writeUInt32LE(op);
	header.writeUInt32LE(data.length, 4);
	return Buffer.concat([header, data]);
}

export function activity(track) {
	if (!track) return null;
	const text = (s) =>
		Array.from((s || "").trim())
			.slice(0, 128)
			.join("");
	const title = text(track.title),
		artist = text(track.artist);
	if (!title) return null;
	return {
		type: 2,
		assets: { large_image: "sawnic", large_text: "Sawnic" },
		details: title.length === 1 ? "♫ " + title : title,
		...(artist ? { state: artist.length === 1 ? "♫ " + artist : artist } : {}),
		...(Number.isFinite(track.start)
			? {
					timestamps: {
						start: Math.floor(track.start / 1000),
						...(track.duration > 0
							? { end: Math.ceil(track.start / 1000 + track.duration) }
							: {}),
					},
				}
			: {}),
	};
}

const command = (value) => ({
	cmd: "SET_ACTIVITY",
	args: { pid: process.pid, activity: value },
	nonce: randomUUID(),
});
export class DiscordPresence {
	constructor(notify, paths = socketPaths()) {
		this.notify = notify;
		this.paths = paths;
		this.status = "off";
		this.enabled = false;
		this.track = null;
	}
	statusChange(next) {
		if (next !== this.status) {
			this.status = next;
			this.notify(next);
		}
	}
	configure(enabled) {
		if (enabled === this.enabled && this.status !== "rejected") return;
		this.disconnect();
		if (enabled !== true) return;
		this.enabled = true;
		this.statusChange("connecting");
		this.connect(0);
	}
	disconnect() {
		clearTimeout(this.retry);
		const socket = this.socket;
		this.socket = null;
		this.enabled = false;
		if (socket) {
			if (this.ready && socket.writable) socket.end(frame(1, command(null)));
			else socket.destroy();
		}
		this.ready = false;
		this.statusChange("off");
	}
	update(track) {
		this.track = track;
		if (this.ready) this.publish();
	}
	publish() {
		if (!this.socket?.writable) return;
		const packet = command(activity(this.track));
		this.nonce = packet.nonce;
		this.socket.write(frame(1, packet));
	}
	connect(index) {
		if (!this.enabled) return;
		if (index >= this.paths.length) {
			this.statusChange("waiting");
			this.retry = setTimeout(() => this.connect(0), 15000);
			this.retry.unref();
			return;
		}
		const socket = createConnection(this.paths[index]);
		this.socket = socket;
		let buffer = Buffer.alloc(0);
		socket.setTimeout(5000, () => socket.destroy());
		socket.on("error", () => socket.destroy());
		socket.on("connect", () => {
			if (socket === this.socket)
				socket.write(frame(0, { v: 1, client_id: SAWNIC_ID }));
		});
		socket.on("data", (data) => {
			buffer = Buffer.concat([buffer, data]);
			while (buffer.length >= 8 && this.socket === socket) {
				const size = buffer.readUInt32LE(4),
					op = buffer.readUInt32LE(0);
				if (size > 1024 * 1024) return socket.destroy();
				if (buffer.length < 8 + size) return;
				let event;
				try {
					event = JSON.parse(buffer.toString("utf8", 8, 8 + size));
				} catch {
					return socket.destroy();
				}
				buffer = buffer.subarray(8 + size);
				if (op === 3) {
					socket.write(frame(4, event));
					continue;
				}
				if (op === 2 || event?.evt === "ERROR") {
					if (op === 2 && event?.code !== 4000 && event?.code !== 4004)
						return socket.destroy();
					this.statusChange("rejected");
					socket.destroy();
					return;
				}
				if (op !== 1) continue;
				if (event?.evt === "READY") {
					socket.setTimeout(0);
					this.ready = true;
					this.statusChange("ready");
					if (this.track) this.publish();
				} else if (
					event?.cmd === "SET_ACTIVITY" &&
					event.nonce === this.nonce
				) {
					this.statusChange(this.track ? "sharing" : "ready");
				}
			}
		});
		socket.on("close", () => {
			if (socket !== this.socket) return;
			this.socket = null;
			const wasReady = this.ready;
			this.ready = false;
			if (this.status !== "rejected")
				this.connect(wasReady ? this.paths.length : index + 1);
		});
	}
}
