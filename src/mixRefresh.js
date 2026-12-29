// Keep the old mix playable until its replacement has artwork. A late
// response must never replace a different slide or reorder visible cards.
export function prepareMix(mix, decode, commit, timeout = 4500) {
	const ready = new Set();
	let active = true;
	const timer = setTimeout(finish, timeout);
	function cancel() {
		active = false;
		clearTimeout(timer);
	}
	function finish() {
		if (!active) return;
		cancel();
		const slots = mix.slots.filter((slot) => ready.has(slot));
		commit(slots.length ? { ...mix, slots } : null);
	}
	const images = mix.slots.map(async (slot, i) => {
		if (await decode(slot, i)) ready.add(slot);
	});
	Promise.allSettled(images).then(finish);
	return cancel;
}
