import { useEffect, useRef, useState } from "react";
import { Check, Monitor, Smartphone, X } from "lucide-react";
import { playingTrack } from "./albums.js";
import { playerPosition } from "../src/connect.js";

export function deviceName(p) {
	return p.platform + " · " + p.device.slice(-4).toUpperCase();
}

// The Android service watches the computer even with the screen locked.
// WebView mirrors that same session without starting a second long poll.
export function useConnectedPlayer(call, local, notify, ui) {
	const [selected, setSelected] = useState(null);
	const [now, setNow] = useState(null);
	const session = useRef(null);
	const seekTimer = useRef();
	const timeline = useRef();
	const lost = useRef();
	lost.current = () => notify(ui.remoteLost);

	function select(player, age = 0) {
		clearTimeout(seekTimer.current);
		seekTimer.current = null;
		timeline.current = null;
		session.current = player ? { device: player.device, chain: Promise.resolve() } : null;
		setSelected(session.current);
		if (player) accept(player, age);
		else setNow(null);
	}
	function accept(player, age = 0) {
		if (!player || player.device !== session.current?.device ||
			player.sequence < (timeline.current?.sequence || 0)) return;
		timeline.current = { ...player, at: performance.now() - age };
		if (!seekTimer.current)
			setNow(age ? { ...player, position: playerPosition(player, age) } : player);
	}
	useEffect(() => {
		window.updateRemote = (player, age) => {
			if (!player) {
				if (session.current) {
					select(null);
					lost.current();
				}
				return;
			}
			if (session.current?.device !== player.device) select(player, age);
			else accept(player, age);
		};
		return () => { delete window.updateRemote; };
	}, []);
	useEffect(() => {
		if (!selected) return;
		const tick = setInterval(() => {
			const source = timeline.current;
			if (document.hidden || !source?.playing || !source.ready || seekTimer.current) return;
			setNow({ ...source, position: playerPosition(source, performance.now() - source.at) });
		}, 250);
		return () => {
			clearInterval(tick);
			clearTimeout(seekTimer.current);
		};
	}, [selected]);

	function command(action, args = {}) {
		const target = selected;
		if (!target) return call(action, args);
		const run = async () => {
			if (session.current !== target) throw Error("changed");
			const { player, result } = await call("remote", { device: target.device, command: action, args });
			if (session.current !== target) throw Error("changed");
			accept(player);
			return result;
		};
		const job = target.chain.then(run);
		target.chain = job.catch(() => {});
		return job;
	}
	function seek(ms) {
		if (!selected) return;
		setNow((state) => ({ ...state, position: ms }));
		clearTimeout(seekTimer.current);
		seekTimer.current = setTimeout(() => {
			seekTimer.current = null;
			command("seek", { ms, index: now.queueIndex, version: now.queueVersion })
				.catch(() => {
					if (selected === session.current) {
						setNow(timeline.current);
						notify(ui.remoteFailed);
					}
				});
		}, 135);
	}
	return { now: now || local, selected, select, command, seek };
}

export function Remote({ ui, call, db, close, selected, choose }) {
	const [devices, setDevices] = useState(null);
	const [failed, setFailed] = useState(false);
	const [retry, setRetry] = useState(0);
	useEffect(() => {
		let open = true, timer;
		async function refresh() {
			try {
				const { devices } = await call("remote");
				if (!open) return;
				setDevices(devices.filter((p) => p.id && p.sequence));
				setFailed(false);
				timer = setTimeout(refresh, 3000);
			} catch {
				if (open) setFailed(true);
			}
		}
		refresh();
		return () => { open = false; clearTimeout(timer); };
	}, [call, retry]);

	return (
		<section className="remoteSheet" role="dialog" aria-modal="true"
			aria-label={ui.remoteTitle} onClick={(event) => event.stopPropagation()}>
			<div className="row">
				<h2>{ui.remoteTitle}</h2>
				<button className="icon" aria-label={ui.close} onClick={close}><X /></button>
			</div>
			<button className="link" aria-pressed={!selected} onClick={() => choose(null)}>
				<Smartphone />
				<span className="meta"><strong>{ui.remoteLocal}</strong><small>{ui.remoteIndependent}</small></span>
				{!selected && <Check size={18} />}
			</button>
			{failed ? <>
				<p role="alert">{ui.remoteUnavailable}</p>
				<button className="link" onClick={() => { setFailed(false); setRetry(retry + 1); }}>
					{ui.retry}
				</button>
			</> : !devices ? <p role="status">{ui.server_checking}</p> :
				devices.length === 0 ? <p>{ui.remoteEmpty}</p> : <>
					{devices.map((p) => {
						const song = playingTrack(db, p.id);
						const active = selected?.device === p.device;
						return (
							<button key={p.device} className="link" aria-pressed={active}
								disabled={!song} onClick={() => choose(p)}>
								<Monitor />
								<span className="meta">
									<strong>{deviceName(p)}</strong>
									<small>{song ? song.name + " · " + song.artist : ui.remoteUnknown}</small>
								</span>
								{active && <Check size={18} />}
							</button>
						);
					})}
					<p>{ui.remoteExplanation}</p>
				</>}
		</section>
	);
}
