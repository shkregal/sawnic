import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { debianInstaller } from "./debUpdate.mjs";

async function setup(t, outcome) {
	const folder = await mkdtemp(join(tmpdir(), "sawnic deb-"));
	t.after(() => rm(folder, { recursive: true, force: true }));
	const pkg = {
		path: join(folder, "Sawnic-0.6.5-amd64.deb"),
		version: "0.6.5",
		sha512: createHash("sha512").update("test").digest("base64"),
	};
	await writeFile(pkg.path, "test");
	const calls = [];
	const deb = debianInstaller({}, {}, async (bin, args) => {
		calls.push(bin);
		if (bin === "/usr/bin/dpkg-deb") return { stdout: "sawnic 0.6.5 amd64" };
		if (bin === "/usr/bin/pkexec") {
			assert.deepEqual(args, [
				"--disable-internal-agent",
				"/usr/bin/dpkg",
				"--install",
				pkg.path,
			]);
			if (outcome instanceof Error) throw outcome;
			return;
		}
		assert.equal(bin, "/usr/bin/dpkg-query");
		return { stdout: outcome };
	});
	return { deb, calls, pkg };
}

test("A Linux package manager success must also match the installed version", async (t) => {
	for (const outcome of ["install ok installed 0.6.4", "install ok unpacked 0.6.5"]) {
		const { deb, pkg } = await setup(t, outcome);
		await assert.rejects(deb.install(pkg), /DEB_VERSION/);
	}
	const { deb, calls, pkg } = await setup(t, "install ok installed 0.6.5");
	await deb.install(pkg);
	assert.equal(calls.length, 3);
});

test("An authorization or dpkg failure never starts another system command", async (t) => {
	for (const [code, stderr, reason] of [
		[126, "", /DEB_AUTH/],
		[127, "", /DEB_AUTH/],
		["ENOENT", "", /DEB_AUTH/],
		[2, "dpkg frontend lock was locked by another process", /DEB_LOCK/],
		[2, "No space left on device", /ENOSPC/],
		[1, "dependency problems", /DEB_INSTALL/],
	]) {
		const { deb, calls, pkg } = await setup(t, Object.assign(Error(), { code, stderr }));
		await assert.rejects(deb.install(pkg), reason);
		assert.deepEqual(calls, ["/usr/bin/dpkg-deb", "/usr/bin/pkexec"]);
	}
});

test("A cached DEB changed after download cannot be installed or revealed", async (t) => {
	const { deb, calls, pkg } = await setup(t);
	await writeFile(pkg.path, "changed");
	await assert.rejects(deb.install(pkg), /DEB_INVALID/);
	await assert.rejects(deb.reveal(pkg), /DEB_INVALID/);
	assert.deepEqual(calls, []);
});
