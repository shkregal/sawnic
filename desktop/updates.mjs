// Only these transient failures merit a single retry. Never retry a bad
// signature, checksum, release version, permissions error or installation.
export async function retryNetwork(task, active = () => true) {
	try {
		return await task();
	} catch (error) {
		const code = error?.cause?.code || error?.code || error?.message;
		if (
			!/^(?:EAI_AGAIN|ECONNRESET|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|(?:net::)?ERR_(?:NETWORK_CHANGED|TIMED_OUT|CONNECTION_RESET|CONNECTION_CLOSED))$/.test(
				code,
			)
		)
			throw error;
		await new Promise((resolve) => setTimeout(resolve, 700));
		if (!active()) throw error;
		return task();
	}
}

const repo = "shkregal/sawnic";
const releases = "https://api.github.com/repos/" + repo + "/releases";
const stable = /^v?(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;

export function newer(tag, installed) {
	const a = stable.exec(tag);
	const b = stable.exec(installed);
	if (!a || !b) return false;
	for (let i = 1; i <= 3; i++) {
		if (a[i] !== b[i]) return Number(a[i]) > Number(b[i]);
	}
	return false;
}

// Read only the short list for the in-app notice, never installation
// instructions, attachments or HTML. The notes are rendered as plain text.
function releaseSummary(body) {
	if (typeof body !== "string") return;
	const notes = {};
	let language;
	for (const source of body.slice(0, 16384).split("\n")) {
		const line = source.trim();
		if (!line) continue;
		if (/^#{1,3} +what['’]s new$/i.test(line)) language = "en";
		else if (line === "<!-- sawnic:ru" || /^#{1,3} +Что нового$/i.test(line))
			language = "ru";
		else if (language && /^[-*] +/.test(line)) {
			if (line.length > 512) continue;
			const text = line.slice(2)
				.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
				.replace(/\*\*|`/g, "").trim();
			if (!text || text.length > 240 || /[<>]/.test(text)) continue;
			const items = notes[language] ??= [];
			if (items.length < 4) items.push(text);
		} else language = undefined;
	}
	if (notes.en || notes.ru) return notes;
}

export function selectRelease(items, installed) {
	if (!Array.isArray(items) || !stable.test(installed)) throw new Error("api");
	let tag = "", body;
	for (const item of items) {
		const value = item?.tag_name;
		if (
			item?.draft ||
			item?.prerelease ||
			typeof value !== "string" ||
			!stable.test(value)
		)
			continue;
		if (!tag || newer(value, tag)) {
			tag = value;
			body = item.body;
		}
	}
	if (!tag) return { status: "empty" };
	if (!newer(tag, installed)) return { status: "current" };
	const notes = releaseSummary(body);
	return notes ? { status: "available", tag, notes } : { status: "available", tag };
}

export function releaseChecker(installed, openExternal, request = fetch) {
	let pending, latest;
	async function check() {
		const response = await request(releases + "?per_page=50", {
			headers: {
				Accept: "application/vnd.github+json",
				"User-Agent": "Sawnic/" + installed,
			},
			redirect: "error",
			signal: AbortSignal.timeout(10000),
		});
		if (!response.ok) throw new Error("offline");
		const result = selectRelease(await response.json(), installed);
		latest = result.tag;
		return result;
	}
	return {
		check() {
			pending ??= retryNetwork(check).finally(() => {
				pending = undefined;
			});
			return pending;
		},
		open() {
			// Only navigate to a validated release we obtained from this repository.
			if (!latest) throw new Error("api");
			return openExternal(
				"https://github.com/" + repo + "/releases/tag/" + latest,
			);
		},
	};
}

// Pin the native package download to the release our checker already selected.
// An extra Atom feed and /latest lookup can fail or select a different tag.
export function releaseFeed(tag) {
	if (!stable.test(tag)) throw Error("metadata");
	return {
		provider: "generic",
		url: `https://github.com/${repo}/releases/download/${tag}/`,
		useMultipleRangeRequest: false,
	};
}
