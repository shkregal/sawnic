function shuffled(entries) {
	const copy = entries.slice();
	for (let i = copy.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[copy[i], copy[j]] = [copy[j], copy[i]];
	}
	return copy;
}

// A slot identifies an occurrence, even if a playlist repeats the same song.
export function makeQueue(source, start = 0, random = false) {
	const entries = source.map((id, slot) => ({ id, slot }));
	if (!random) return { source, entries, index: start, random };
	if (start === null)
		return { source, entries: shuffled(entries), index: 0, random };
	const [selected] = entries.splice(start, 1);
	return {
		source,
		entries: [selected, ...shuffled(entries)],
		index: 0,
		random,
	};
}

export function toggleShuffle(queue) {
	const { entries, index, random } = queue;
	const ahead = entries.slice(index + 1);
	// Manually queued tracks keep priority over the automatic order.
	const pinned = ahead.filter((item) => item.slot === null && !item.auto);
	const rest = ahead.filter((item) => item.slot !== null);
	const ordered = random
		? rest.sort((a, b) => a.slot - b.slot)
		: shuffled(rest);
	return {
		...queue,
		random: !random,
		entries: entries.slice(0, index + 1).concat(
			pinned,
			ordered,
			ahead.filter((item) => item.auto),
		),
	};
}

export function enqueueNext(queue, id) {
	const entries = queue.entries.slice();
	entries.splice(queue.index + 1, 0, { id, slot: null });
	return { ...queue, entries };
}

export function advance(queue, direction, ended, repeat) {
	if (ended && repeat === 2) return queue;
	const size = queue.entries.length;
	if (ended && !repeat && queue.index === size - 1) return null;
	return { ...queue, index: (queue.index + direction + size) % size };
}

export function pruneQueue(queue, active) {
	let index = queue.index;
	const entries = queue.entries.filter(({ id }, i) => {
		if (i === queue.index || active.has(id)) return true;
		if (i < queue.index) index--;
		return false;
	});
	return entries.length === queue.entries.length
		? queue
		: { ...queue, entries, index };
}

export function moveUpcoming(queue, from, to) {
	const entries = queue.entries.slice();
	if (
		![from, to].every(
			(i) => Number.isInteger(i) && i > queue.index && i < entries.length,
		) ||
		from === to
	)
		return queue;
	const [moved] = entries.splice(from, 1);
	entries.splice(to, 0, moved);
	return { ...queue, entries };
}

export function saveOrder(queue, library, repeat) {
	return {
		items: queue.entries.map(({ id, slot, auto }) =>
			auto ? [library[id].remote, slot, true] : [library[id].remote, slot],
		),
		...([0,1].includes(queue.mixKind) ? { mixKind: queue.mixKind } : {}),
		...(queue.discover
			? { discover: true, discoverTrim: queue.discoverTrim || 0 }
			: {}),
		...(queue.autoStopped ? { autoStopped: true } : {}),
		index: queue.index,
		random: queue.random,
		repeat,
	};
}

export function restoreOrder(order, point, data) {
	if (
		!Array.isArray(order?.items) ||
		!Number.isInteger(order.index) ||
		order.index < 0 ||
		order.index >= order.items.length
	)
		return null;
	const ids = new Map(data.ids.map((i) => [data.library[i].remote, i]));
	const entries = [];
	let index = 0;
	for (const [i, item] of order.items.entries()) {
		if (!Array.isArray(item)) continue;
		const [remote, slot] = item;
		if (!ids.has(remote)) continue;
		if (i < order.index) index++;
		entries.push({
			id: ids.get(remote),
			...(item[2] === true ? { auto: true } : {}),
			slot: Number.isInteger(slot) ? slot : null,
		});
	}
	if (!entries.length) return null;
	if (index === entries.length) index = 0;
	const current = data.library[entries[index].id];
	const same =
		current.remote === point?.remote &&
		order.items[order.index]?.[0] === point?.remote;
	const elapsed =
		same &&
		Number.isFinite(point.elapsed) &&
		point.elapsed > 0 &&
		(!current.seconds || point.elapsed < current.seconds)
			? point.elapsed
			: 0;
	return {
		queue: {
			...([0,1].includes(order.mixKind) ? { mixKind: order.mixKind } : {}),
			...(order.discover === true
				? {
						discover: true,
						discoverTrim: Number.isSafeInteger(order.discoverTrim)
							? order.discoverTrim
							: 0,
					}
				: {}),
			...(order.autoStopped === true ? { autoStopped: true } : {}),
			entries,
			index,
			random: order.random === true,
			source: null,
		},
		elapsed,
		repeat: [1, 2].includes(order.repeat) ? order.repeat : 0,
		submitted: same && point.submitted === true,
		heard:
			same && Number.isFinite(point.heard) && point.heard > 0 ? point.heard : 0,
	};
}

// Keep original slots for repeated songs and preserve the source so a banner
// can resume the same queue. If the requested slot is missing, try the next.
export function downloadedQueue(queue, library, saved, direction = 1) {
	let index = 0;
	const entries = queue.entries.filter(({ id }, i) => {
		if (!saved.has(library[id].remote)) return false;
		if (i < queue.index) index++;
		return true;
	});
	if (!entries.length) return null;
	if (
		direction < 0 &&
		!saved.has(library[queue.entries[queue.index].id].remote)
	)
		index = (index + entries.length - 1) % entries.length;
	return {
		...queue,
		entries,
		index: index % entries.length,
		autoStopped: true,
	};
}
