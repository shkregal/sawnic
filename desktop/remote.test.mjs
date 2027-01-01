import test from "node:test";
import assert from "node:assert/strict";
import { Navidrome } from "./navidrome.mjs";

const account = { server: "https://music.example.org/base", user: "listener", password: "pass-test" };
const state = { device: "a".repeat(32), op: "poll", sequence: 1, state: { id: "track-9", playing: false }, ack: "" };

test("Remote uses only a signed POST on the configured server and limits fields", async () => {
	const forms = [];
	const client = new Navidrome(account, (url, opts) => {
		assert.equal(url, account.server + "/rest/sawnicConnect.view");
		assert.equal(opts.method, "POST");
		assert.equal(opts.redirect, "error");
		forms.push(Object.fromEntries(opts.body));
		return Response.json({ "subsonic-response": { status: "ok", remote: {} } });
	});
	await client.remote({ ...state, password: account.password, u: "someone", url: "file:///test" });
	await client.remote({ device: state.device, op: "leave" });
	assert.equal(forms[0].u, account.user);
	assert.notEqual(forms[0].s, forms[1].s);
	assert.equal(JSON.parse(forms[0].state).playing, false);
	assert.equal(forms[0].op, "poll");
	assert.equal(forms[1].op, "leave");
	assert.equal(forms[1].state, undefined);
	assert.equal(forms[0].url, undefined);
	assert.ok(!JSON.stringify(forms).includes(account.password));
});

test("Remote rejects invalid payloads before contacting Navidrome", async () => {
	const client = new Navidrome(account, () => assert.fail());
	for (const bad of [{ device: "1" }, { state: null }, { sequence: -1 }, { op: "send" }, { ack: "bad" }])
		await assert.rejects(client.remote({ ...state, ...bad }), /api/);
});
