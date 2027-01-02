import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Scrobbles } from "./scrobbles.mjs";
import { Navidrome } from "./navidrome.mjs";
import { Downloads } from "./offline.mjs";

async function setup(t) {
	const root = await mkdtemp(join(tmpdir(), "sawnic-scrobble-"));
	t.after(() => rm(root, { recursive: true, force: true }));
	const requests = [];
	const profile = (user, server = "https://music.example.com") => {
		const account = { server, user, password: "example" };
		return new Downloads(root, new Navidrome(account, async (url, { body }) => {
			assert.equal(url, server + "/rest/scrobble.view");
			const { id, submission, time, u } = Object.fromEntries(body);
			assert.equal(u, user);
			assert.equal(submission, "true");
			const result = await profile.send(id);
			if (result === 200) requests.push([id, Number(time), u]);
			const response = result === 70 ? { status: "failed", error: { code: 70 } } : { status: "ok" };
			return Response.json({ "subsonic-response": response }, { status: result === 70 ? 200 : result });
		}));
	};
	profile.send = () => 503;
	const queue = new Scrobbles();
	t.after(() => queue.attach(null));
	return { queue, profile, requests };
}

test("offline plays survive restart, retain timestamps and stay with their server and user", async (t) => {
	const { queue, profile, requests } = await setup(t);
	const account = profile("one");
	await queue.attach(account);
	await queue.count("a", 1700000000000);
	await queue.count("a", 1700000000001);
	await queue.flush();
	assert.equal(requests.length, 0);
	queue.attach(null);
	profile.send = () => 200;
	const restart = new Scrobbles();
	await restart.attach(profile("two"));
	await restart.attach(profile("one", "https://another.example.com"));
	assert.equal(requests.length, 0);
	await restart.attach(profile("one"));
	await restart.flush();
	assert.deepEqual(requests, [["a", 1700000000000, "one"], ["a", 1700000000001, "one"]]);
	assert.deepEqual(await readdir(join(account.folder, "plays")), []);
});

test("a missing track cannot block subsequent plays and a reconnect does not double-send", async (t) => {
	const { queue, profile, requests } = await setup(t);
	await queue.attach(profile("one"));
	await queue.count("deleted", 1700000001000);
	await queue.count("ok", 1700000002000);
	await queue.flush();
	profile.send = (id) => id === "deleted" ? 70 : 200;
	await Promise.all([queue.flush(), queue.flush(), queue.flush()]);
	assert.deepEqual(requests, [["ok", 1700000002000, "one"]]);
	await assert.rejects(queue.count(""));
});

test("signing out stops a backlog mid-flight and resumes only unacknowledged plays", async (t) => {
	const { queue, profile, requests } = await setup(t);
	await queue.attach(profile("one"));
	await queue.count("x", 1700000000000);
	await queue.count("y", 1700000000001);
	await queue.flush();
	profile.send = () => {
		queue.attach(null);
		return 200;
	};
	await queue.flush();
	assert.deepEqual(requests, [["x", 1700000000000, "one"]]);
	profile.send = () => 200;
	await queue.attach(profile("one"));
	assert.deepEqual(requests, [["x", 1700000000000, "one"], ["y", 1700000000001, "one"]]);
});
