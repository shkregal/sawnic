export const trackBatch = 100;
export const trackBuffer = 40;

// Visible row numbers are one-based. The returned range is for Array.slice.
export function trackRange(count, first, last, previous) {
	const page = (i) => Math.floor(i / trackBatch) * trackBatch;
	const start = Math.max(0, page(Math.min(count, first) - 1 - trackBuffer));
	const end = Math.min(count, page(Math.max(0, last) + trackBuffer) + trackBatch);
	// Don't destroy and recreate the next batch if the user hovers around
	// the threshold. Drop old rows when another batch needs their space.
	if (previous && previous.start <= start && previous.end >= end &&
		previous.end <= count && previous.end - previous.start <= 2 * trackBatch)
		return { start: previous.start, end: previous.end };
	return { start, end };
}

// Within the mounted batches the row boundaries are exact, even if credits
// wrap. Only estimate the destination of a jump outside the current window.
export function rowAt(offsets, y, estimate) {
	if (y < 0) return Math.floor(y / estimate);
	let lo = 0, hi = offsets.length - 1;
	if (y >= offsets[hi]) return hi + Math.floor((y - offsets[hi]) / estimate);
	while (lo + 1 < hi) {
		const mid = (lo + hi) >> 1;
		if (offsets[mid] <= y) lo = mid;
		else hi = mid;
	}
	return lo;
}
