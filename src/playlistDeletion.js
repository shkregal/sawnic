// Only send the server request after the undo window. Recreating a playlist
// would lose its ID, sharing settings and download subscription.
export const undoDelay = 8000;

export function playlistDeletions(publish) {
	const hidden = new Set();
	let waiting = [];
	let timer;
	let disposed = false;

	function update() {
		publish({ hidden: new Set(hidden), count: waiting.length });
	}

	async function commit({ key, send, settled }) {
		let failure;
		try {
			await send();
		} catch (error) {
			failure = error || new Error("delete");
		}
		if (disposed) return;
		settled(failure);
		hidden.delete(key);
		update();
	}

	function expire() {
		const batch = waiting;
		waiting = [];
		// In-flight requests stay hidden, but can no longer be undone.
		update();
		for (const item of batch) commit(item);
	}

	return {
		schedule(key, send, settled) {
			if (disposed || hidden.has(key)) return;
			hidden.add(key);
			waiting.push({ key, send, settled });
			clearTimeout(timer);
			timer = setTimeout(expire, undoDelay);
			update();
		},
		undo() {
			if (disposed || !waiting.length) return;
			clearTimeout(timer);
			for (const { key } of waiting) hidden.delete(key);
			waiting = [];
			update();
		},
		dispose() {
			disposed = true;
			clearTimeout(timer);
			waiting = [];
		},
	};
}
