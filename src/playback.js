export const minSpeed = 0.5;
export const maxSpeed = 2;

export const trackTime = (n) =>
	Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");

export function shouldRestartTrack(playing, positionSeconds, mode = "auto") {
	if (mode === "restart") return true;
	if (mode === "previous") return false;
	return playing && positionSeconds >= 3;
}

export function safeSpeed(rate) {
	return Number.isFinite(rate) && rate >= minSpeed && rate <= maxSpeed
		? rate
		: 1;
}

export function shiftSpeed(rate, semitones) {
	const next = rate * 2 ** (semitones / 12);
	if (Math.abs(next - 1) < 1e-10) return 1;
	return Math.min(maxSpeed, Math.max(minSpeed, next));
}

export function pitchShift(rate, preserve) {
	return preserve ? 0 : Math.round(1200 * Math.log2(rate)) / 100;
}

export function playbackTiming(audio, seconds, now = Date.now()) {
	const duration = Number.isFinite(audio.duration) ? audio.duration : seconds;
	return {
		start: now - (audio.currentTime * 1000) / audio.playbackRate,
		duration: duration / audio.playbackRate,
	};
}

export function playbackSettings(saved, enabled = true) {
	return {
		speed: enabled ? safeSpeed(saved?.speed) : 1,
		preservePitch: enabled && saved?.preservePitch === true,
	};
}

export function readPlaybackSettings(profile, storage) {
	try {
		storage ??= globalThis.localStorage;
		const value = storage.getItem("sawn.playback." + profile);
		if (value !== null) return playbackSettings(JSON.parse(value));

		// 0.6.5 stored per-song and shared values together. Only carry over
		// an active account-wide preference, never a single song's speed.
		if (storage.getItem("sawn.sameSpeed.sawn.queue." + profile) === "true") {
			const rates = JSON.parse(storage.getItem("sawn.trackRates"));
			return playbackSettings(rates?.find((item) => item?.key === profile));
		}
	} catch {}
	return playbackSettings();
}
