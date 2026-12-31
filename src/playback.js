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

// Keep existing three-part track keys intact. A two-part key belongs to
// the whole account, even if a song ID happens to be called "shared".
export function playbackKey({ server, user }, remote, shared) {
	return JSON.stringify(shared ? [server, user] : [server, user, remote]);
}

export function trackPlayback(rates, key, enabled) {
	const entry = enabled && rates.find((item) => item?.key === key);
	return {
		speed: safeSpeed(entry?.speed),
		preservePitch: entry?.preservePitch === true,
	};
}

export function updateTrackPlayback(rates, key, patch) {
	const value = { ...trackPlayback(rates, key, true), ...patch };
	const next = rates.filter((item) => item?.key !== key);
	if (value.speed !== 1 || value.preservePitch) next.push({ key, ...value });
	return next;
}
