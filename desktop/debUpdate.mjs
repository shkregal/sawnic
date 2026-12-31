import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

// Only use a file returned by the updater for the offered release. A package
// may have sat in the user-writable cache between download, retry and quit.
async function verify({ path: file, version, sha512 }) {
	if (
		!path.isAbsolute(file) ||
		path.basename(file) !== `Sawnic-${version}-amd64.deb` ||
		!(await lstat(file)).isFile()
	)
		throw Error("DEB_INVALID");
	const hash = createHash("sha512");
	for await (const chunk of createReadStream(file)) hash.update(chunk);
	if (hash.digest("base64") !== sha512) throw Error("DEB_INVALID");
}

export function debianInstaller(app, shell, run = promisify(execFile)) {
	return {
		async reveal(pkg) {
			await verify(pkg);
			shell.showItemInFolder(pkg.path);
		},
		async install(pkg) {
			await verify(pkg);
			const info = await run("/usr/bin/dpkg-deb", [
				"--show",
				"--showformat=${Package} ${Version} ${Architecture}",
				pkg.path,
			]);
			if (info.stdout.trim() !== `sawnic ${pkg.version} amd64`)
				throw Error("DEB_INVALID");

			// One graphical authorization for this file, without a shell or a
			// package-manager repair that could succeed without installing Sawnic.
			try {
				await run(
					"/usr/bin/pkexec",
					["--disable-internal-agent", "/usr/bin/dpkg", "--install", pkg.path],
					{ env: { ...process.env, LC_ALL: "C" } },
				);
			} catch (error) {
				if ([126, 127, "ENOENT", "EACCES"].includes(error.code))
					throw Error("DEB_AUTH");
				if (/lock.*(?:locked|another process)|could not get lock/i.test(error.stderr))
					throw Error("DEB_LOCK");
				if (/no space left on device/i.test(error.stderr))
					throw Error("ENOSPC");
				throw Error("DEB_INSTALL");
			}
			const { stdout } = await run("/usr/bin/dpkg-query", [
				"--show",
				"--showformat=${Status} ${Version}",
				"sawnic",
			]);
			if (stdout.trim() !== `install ok installed ${pkg.version}`)
				throw Error("DEB_VERSION");
		},
		finish(restart) {
			if (restart) app.relaunch();
			app.quit();
		},
	};
}
