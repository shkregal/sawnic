// Count media time actually traversed while playing. Seeking resets the baseline.
export function listenState(saved) {
	return {
		heard: saved?.heard || 0,
		submitted: saved?.submitted || false,
		announced: false,
		last: null,
	};
}

export function reachedPlayThreshold(played, duration) {
	return Number.isFinite(duration) && duration > 0 && played * 100 >= duration * 33;
}

export function recordProgress(state, audio, duration) {
	const position = audio.currentTime;
	if (audio.seeking || !Number.isFinite(position)) {
		state.last = null;
		return false;
	}
	if (state.last !== null && position > state.last)
		state.heard += position - state.last;
	state.last = position;
	if (state.submitted || !reachedPlayThreshold(state.heard, duration))
		return false;
	state.submitted = true;
	return true;
}
