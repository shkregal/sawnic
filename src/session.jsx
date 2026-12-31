import { ClosePrompt } from "./ClosePrompt";
import { offlineLibrary } from "./useDownloads";
import { LanguageSelect, useLocale } from "./locale";
import { useEffect, useState } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { catalog } from "./library";
const api = window.sawnic;
export function Brand() {
	return (
		<svg className="brandDisc" role="img" aria-label="Sawnic">
			<use href="#sawnic-disc" />
		</svg>
	);
}
export function Session({ Player }) {
	const { ui, format, number } = useLocale();
	const [account, setAccount] = useState({}),
		[data, setData] = useState(null),
		[busy, setBusy] = useState(true),
		[count, setCount] = useState(0),
		[error, setError] = useState("");
	function fail(e) {
		setError(e.message.split(" ").at(-1) + "Error");
		setBusy(false);
	}
	async function open(session) {
		setAccount(session);
		if (session.restoreFailed) setError("restoreFailed");
		if (session.user) {
			const result = await api.load();
			setData({
				...catalog(offlineLibrary(session, result)),
				cached: result.cached,
			});
		}
		setBusy(false);
	}
	async function start(action) {
		setBusy(true);
		setError("");
		setCount(0);
		try {
			await open(await action());
		} catch (e) {
			fail(e);
		}
	}
	useEffect(() => {
		const unsubscribe = api.progress(setCount);
		start(api.restore);
		return unsubscribe;
	}, []);
	function login(e) {
		e.preventDefault();
		const form = new FormData(e.target);
		const input = {
			server: form.get("server"),
			user: form.get("user"),
			password: form.get("password"),
			remember: form.has("remember"),
		};
		e.target.elements.password.value = "";
		start(() => api.connect(input));
	}
	async function logout() {
		try {
			const session = await api.disconnect();
			setAccount(session);
			setData(null);
			setBusy(false);
			setError("");
		} catch (e) {
			fail(e);
		}
	}
	if (data)
		return (
			<Player
				data={data}
				account={account}
				logout={logout}
				setAccount={setAccount}
			/>
		);
	return (
		<div className={busy ? "signin restoring" : "signin"}>
			<ClosePrompt />
			<div className="login">
				<LanguageSelect />
				<div className="brand">
					<Brand />
				</div>
				{busy ? (
					<div className="wait">
						<LoaderCircle className="spin" />
						<h1>{count ? ui.loadingMusic : ui.connecting}</h1>
						<p>
							{count ? format("loaded", { count: number(count) }) : "Navidrome"}
						</p>
					</div>
				) : account.user ? (
					<>
						<h1>{ui.library}</h1>
						<p role="alert">{ui[error] || ui.offlineError}</p>
						<button className="primary" onClick={() => start(api.restore)}>
							{ui.retry}
						</button>
						<button className="link" onClick={logout}>
							{ui.switchAccount}
						</button>
					</>
				) : (
					<form onSubmit={login}>
						<h1>{ui.signInTitle}</h1>
						<label>
							{ui.server}
							<input
								required
								name="server"
								type="url"
								defaultValue="https://music.sawn.space"
								autoComplete="url"
							/>
						</label>
						<label>
							{ui.username}
							<input
								required
								name="user"
								autoFocus
								autoComplete="username"
								spellCheck={false}
							/>
						</label>
						<label>
							{ui.password}
							<input
								required
								name="password"
								type="password"
								autoComplete="current-password"
							/>
						</label>
						{!account.canSave ? (
							<small>{ui.sessionOnly}</small>
						) : (
							<label className="remember">
								<input name="remember" type="checkbox" defaultChecked />
								{ui.remember}
							</label>
						)}
						{error && <p role="alert">{ui[error] || ui.offlineError}</p>}
						<button className="primary" type="submit">
							{ui.signIn} <ArrowRight size={18} />
						</button>
					</form>
				)}
			</div>
		</div>
	);
}
