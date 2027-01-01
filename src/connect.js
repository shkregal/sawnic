import { enqueueNext, makeQueue, moveUpcoming, toggleShuffle } from "./queue.js";

export function playerPosition(state, deltaMs) {
	const advance = state.playing && state.ready ? deltaMs * state.speed : 0;
	return Math.max(0, Math.min(state.duration || Infinity, Math.round(state.position + advance)));
}

export function desktopAction(command, args, context) {
	const { playback, library, data, version, repeat, total, transport, seek,
		playQueue, setPlayback, setRepeat } = context;
	const { entries, index } = playback;
	const failed = { failed: true };
	const inQueue = (n) => Number.isInteger(n) && n >= 0 && n < entries.length;
	const matches = args.version === version && args.index === index;
	switch (command) {
		case "play": transport.play(); break;
		case "pause": transport.pause(); break;
		case "prev": transport.previoustrack(); break;
		case "next": transport.nexttrack(); break;
		case "repeat": setRepeat((repeat + 1) % 3); break;
		case "shuffle": setPlayback(toggleShuffle(playback)); break;
		case "seek":
			if (!matches || !Number.isFinite(args.ms) || !total) return failed;
			seek(Math.max(0, Math.min(total, args.ms / 1000)));
			break;
		case "queueIds":
			if (args.version !== version || entries.length > 30000) return failed;
			return { ids: entries.map(({ id }) => library[id].remote) };
		case "playAt":
			if (args.version !== version || !inQueue(args.index)) return failed;
			playQueue({ ...playback, index: args.index });
			break;
		case "queue": {
			if (!Array.isArray(args.ids) || args.ids.length > 30000 ||
				!Number.isInteger(args.index) || args.index < 0 || args.index >= args.ids.length)
				return failed;
			const ids = data.toIds(args.ids);
			if (ids.length !== args.ids.length) return failed;
			playQueue(makeQueue(ids, args.shuffle ? null : args.index, !!args.shuffle));
			break;
		}
		case "editQueue": {
			if (!matches) return failed;
			const { edit, from, to } = args;
			if (edit === "next") {
				const id = data.toIds([args.id])[0];
				if (id == null) return failed;
				setPlayback(enqueueNext(playback, id));
			} else if (edit === "clear") {
				setPlayback({ ...playback, entries: entries.slice(0, index + 1), autoStopped: true });
			} else if (inQueue(from) && from > index && edit === "remove") {
				setPlayback({ ...playback, entries: entries.filter((_, n) => n !== from),
					autoStopped: playback.autoStopped || entries.length === index + 2 });
			} else if (edit === "move" && inQueue(from) && from > index && inQueue(to) && to > index) {
				setPlayback(moveUpcoming(playback, from, to));
			} else return failed;
			break;
		}
		default: return failed;
	}
	return {};
}
