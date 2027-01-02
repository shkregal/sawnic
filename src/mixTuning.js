export const choices = {
	mood: ["any", "sad", "aggressive", "happy", "relaxed", "danceable", "energy"],
	balance: ["familiar", "balanced", "explore"],
	pace: ["any", "slow", "medium", "fast"],
};
export function tuning(value) {
	const read = (key, fallback) => choices[key].includes(value?.[key]) ? value[key] : fallback;
	return { mood: read("mood", "any"), balance: read("balance", "balanced"), pace: read("pace", "any") };
}

export function focused(settings) {
	return settings && (settings.mood !== "any" || settings.pace !== "any");
}

// Prefer explicit tags. Genres are weak hints when the server has no mood
// or tempo data. Unknown tracks can still match by similarity to a seed.
const hints = {
	energy: /energy|energetic|high.energy|power.metal|drum.?(&|and|n).?bass|dnb|hardstyle|speedcore|breakbeat|eurobeat|happy hardcore|pop.punk|workout|энерги|драйв|бодр/,
	happy: /happy|uplift|joy|feel.good|funk|disco|sunshine|вес[её]л|радост/,
	sad: /sad|melancho|gloom|emo\b|slowcore|darkwave|doom|blues|sorrow|груст|тоск|печал|меланх/,
	relaxed: /relax|chill|ambient|calm|lo.fi|downtempo|acoustic|dream pop|lounge|спокой|эмбиент/,
	aggressive: /aggress|angry|hardcore|metal|industrial|punk|phonk|drift|rage|агресс|панк|метал|фонк/,
	danceable: /danc|party|club|electro|house|disco|techno|trance|edm|funk|танц|техно|хаус/,
};
// Weaker hints for untagged collections, used when stronger signals are missing.
const titleHints = {
	energy: /\b(energy|adrenaline|workout|power up|full speed|sped up|nightcore)\b|энерги|адреналин|ускоренн|драйв/,
	happy: /\b(happy|joy|sunshine|good vibes|cheerful|smile|sunny)\b|улыб|радост|счасть|вес[ёе]л/,
	sad: /\b(sad|cry|crying|tears|lonely|loneliness|heartbreak|melancholy|sorrow|grief|depression)\b|груст|меланх|тоск|одинок|одиночест|печал|сл[её]зы|плач[уеь]|депресс/,
	relaxed: /\b(chill|relax|sleep|serene|lullaby|ambient|calm|acoustic|lo.fi|peaceful)\b|уснуть|тишин|спокой|колыбельн|релакс|акустик/,
	aggressive: /\b(aggressive|rage|anger|angry|hardcore|fury|phonk|violent|scream|chaos)\b|агресс|ярост|злость|ненавист|фонк|бешен/,
	danceable: /\b(rave|dance|dancing|dancefloor|disco|dancehall|club|party|techno|tango)\b|танц|дискотек|рейв|техно|пляс/,
};
const paceHints = {
	slow: /ambient|slow|ballad|chill|lo.fi|downtempo|doom|lounge|эмбиент|медлен/,
	medium: /pop|rock|soul|hip.hop|indie|funk|поп|рок|рэп/,
	fast: /drum.?(&|and|n).?bass|dnb|hardcore|speed|metal|punk|techno|trance|drift|панк|техно|метал/,
};
export function affinity(track, settings) {
	if (!focused(settings)) return 0;
	const { mood, pace } = settings;
	const genre = [track.genre, ...(track.genres || [])].join(" ").toLowerCase();
	let score = 0;
	if (mood !== "any") {
		const tags = (Array.isArray(track.moods) ? track.moods.join(" ") : String(track.moods || "")).toLowerCase();
		if (hints[mood].test(tags)) score += 6;
		else if (hints[mood].test(genre)) score += 3;
		else if (tags && Object.values(hints).some(re => re.test(tags))) score -= 2;
		else if (titleHints[mood].test((track.name || "").toLowerCase())) score += 1;
	}
	if (mood === "energy" && pace === "any" && track.bpm >= 135 && track.bpm <= 240) score += 2;
	if (pace !== "any") {
		const bpm = +track.bpm;
		if (bpm >= 30 && bpm <= 300)
			score += (bpm < 90 ? "slow" : bpm < 125 ? "medium" : "fast") === pace ? 4 : -2;
		else if (paceHints[pace].test(genre)) score += 2;
		else if (pace === "slow" && /slowed|slow version|замедлен/i.test(track.name)) score++;
		else if (pace === "fast" && /sped up|nightcore|ускоренн/i.test(track.name)) score++;
	}
	return score;
}

export function rankByMood(data, ids, settings) {
	if (!focused(settings)) return ids;
	return ids.map(id => ({ id, score: affinity(data.library[id], settings) }))
		.sort((a,b) => b.score - a.score).map(row => row.id);
}

// Keep only a few candidates per artist, even for very large libraries.
export function moodSeeds(data, settings, options) {
	if (!focused(settings)) return [];
	const { fav = data.favs, history = data.recent, skipped = [], random = Math.random } = options;
	const likes = new Set(fav), heard = new Set(history), avoid = new Set(skipped);
	const best = [];
	for (const id of data.ids) {
		const t = data.library[id], match = affinity(t, settings);
		if (match <= 0 || avoid.has(id)) continue;
		const familiar = likes.has(id) || heard.has(id) || t.plays || t.played;
		const bias = settings.balance === "explore" ? !familiar : familiar;
		const score = match + (bias ? 1.5 : 0) + random() * 2;
		if (best.length === 12 && score <= best.at(-1).score) continue;
		const old = best.findIndex(row => row.artist === t.artistKey);
		if (old >= 0) {
			if (best[old].score >= score) continue;
			best.splice(old,1);
		}
		best.push({ id, score, artist:t.artistKey });
		best.sort((a,b) => b.score - a.score);
		if (best.length > 12) best.pop();
	}
	return best.map(t => t.id);
}

// Keep the playing slot, elapsed time, play history and explicit Play Next items.
export function retuneQueue(queue, kind, ids) {
	if (kind !== queue.mixKind && !(kind === 1 && queue.discover)) return queue;
	const past = queue.entries.slice(0, queue.index+1);
	const pinned = queue.entries.slice(queue.index+1).filter(t => t.slot === null && !t.auto);
	const avoid = new Set([past.at(-1).id, ...pinned.map(t => t.id)]);
	const next = ids.flatMap((id,slot) => avoid.has(id) ? [] : [{id,slot}]);
	return { ...queue, source: ids, entries: past.concat(pinned,next), autoStopped:false };
}
