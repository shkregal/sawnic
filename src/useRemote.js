import { useEffect, useRef, useState } from "react";
import { usePreference } from "./usePreference.js";
import { desktopAction } from "./connect.js";

export function useRemote(profile, context) {
	const [enabled, setEnabled] = usePreference("remote." + profile, false);
	const [status, setStatus] = useState("server_checking");
	const [code, setCode] = useState("");
	const { playback, playing, speed, repeat, total, previousMode, audio } = context;
	const latest = useRef(), publish = useRef(null);
	const version = (latest.current?.version || 0) +
		(latest.current?.playback.entries !== playback.entries ? 1 : 0);
	latest.current = { ...context, version };

	useEffect(() => {
		if (!enabled) return;
		const device = Array.from(crypto.getRandomValues(new Uint8Array(16)),
			(n) => n.toString(16).padStart(2, "0")).join("");
		setCode(device.slice(-4).toUpperCase());
		setStatus("server_checking");
		let stopped = false, timer, updateTimer, sequence = 0, ack = "", result = {}, retry = 2000;
		function snapshot() {
			const c = latest.current;
			const a = c.audio.current;
			const { entries, index, random } = c.playback;
			const track = entries[index].id;
			const loaded = a?.hasAttribute("src") && !a.error;
			const ready = !!(loaded && !a.paused && !a.seeking && a.readyState >= 3);
			const state = {
				id: c.library[track].remote, playing: c.playing, ready,
				position: Math.round(1000 * (loaded ? a.currentTime : c.elapsed)),
				duration: Math.round(1000 * (c.total || 0)),
				speed: c.speed, repeat: c.repeat, shuffle: !!random,
				queueIndex: index, queueVersion: c.version, previousMode: c.previousMode,
				occurrence: entries.slice(0, index).filter((entry) => entry.id === track).length,
			};
			return { device, state, sequence: ++sequence };
		}
		// Publish changes even while the command request is waiting on the server.
		publish.current = () => {
			clearTimeout(updateTimer);
			updateTimer = setTimeout(() => {
				if (!stopped && retry === 2000)
					window.sawnic.remote({ ...snapshot(), op: "publish" }).catch(() => {});
			}, 80);
		};
		async function poll() {
			const start = Date.now();
			try {
				const response = await window.sawnic.remote({ ...snapshot(), op: "poll", ack, result });
				if (stopped) return;
				setStatus("server_online");
				retry = 2000;
				if (response.serial && response.serial !== ack) {
					ack = response.serial;
					result = { failed: true };
					if (Date.now() - start < 11000 && /^[0-9a-f]{24}$/.test(ack))
						result = desktopAction(response.command, response.args || {}, latest.current);
				} else if (!response.serial) {
					ack = "";
					result = {};
				}
				timer = setTimeout(poll, 50);
			} catch {
				if (stopped) return;
				setStatus("remoteUnavailable");
				timer = setTimeout(poll, retry);
				retry = Math.min(30000, retry * 2);
			}
		}
		poll();
		return () => {
			stopped = true;
			publish.current = null;
			clearTimeout(timer);
			clearTimeout(updateTimer);
			window.sawnic.remote({ device, op: "leave" }).catch(() => {});
		};
	}, [enabled, profile]);

	useEffect(() => {
		if (!enabled) return;
		const a = audio.current;
		const changed = () => publish.current?.();
		const events = ["playing", "pause", "waiting", "seeked", "ratechange", "canplay"];
		events.forEach((name) => a.addEventListener(name, changed));
		changed();
		return () => events.forEach((name) => a.removeEventListener(name, changed));
	}, [enabled, audio, playback, playing, speed, repeat, total, previousMode, context.deck,
		playing ? null : context.elapsed]);
	return { enabled, setEnabled, status, code };
}
