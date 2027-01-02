import { useRef, useState, useId } from "react";
import {
	SlidersHorizontal, X, RotateCcw, Check, LoaderCircle,
} from "lucide-react";
import { MixArtwork } from "./MixArtwork";
import { choices, tuning } from "./mixTuning";

export function MixControls({ ui, mix, value, onApply, pending, mobile = false }) {
	const modal = useRef(null);
	const titleId = useId();
	const [draft, setDraft] = useState(value);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(false);
	const open = () => {
		setDraft(value);
		setError(false);
		modal.current.showModal();
	};
	async function apply() {
		if (busy) return;
		setBusy(true);
		setError(false);
		try {
			if (await onApply(draft)) modal.current?.close();
			else setError(true);
		} catch { setError(true); }
		finally { setBusy(false); }
	}
	return (
		<>
			<button className="tuneMix" disabled={pending != null} aria-haspopup="dialog" onClick={open}>
				<SlidersHorizontal size={16} />{ui.tuneMix}
			</button>
			<dialog ref={modal} aria-labelledby={titleId}
				className={"mixDialog" + (mobile ? " onPhone" : "")}
				data-mix={mix.nameKey} style={mix.palette}
				onCancel={e => { if (busy) e.preventDefault(); }}
				onClick={e => { if (!busy && e.target === e.currentTarget) modal.current.close(); }}>
				<div className="tuneBody">
					<div className="tuneHeading">
						<MixArtwork name={mix.nameKey} mobile />
						<h2 id={titleId}>{ui.tuneTitle}</h2>
						<button disabled={busy} aria-label={ui.close} onClick={() => modal.current.close()}><X size={19}/></button>
					</div>
					<div className="tuneContent">
						{["balance", "pace"].map(field => (
							<fieldset disabled={busy} key={field}>
								<legend>{ui["tune_" + field]}</legend>
								<div className={"tuneChips " + field}>
									{choices[field].map(option => {
										const selected = draft[field] === option;
										return (
											<button key={option} aria-pressed={selected}
												onClick={() => setDraft(prev => ({ ...prev, [field]: option }))}>
												{ui["tune_" + (option === "any" ? field + "Any" : option)]}
											</button>
										);
									})}
								</div>
							</fieldset>
						))}
						<p role="status">{error ? ui.noMix : ui.tuneHint}</p>
						<div className="tuneFooter">
							<button disabled={busy} onClick={() => setDraft(tuning({ mood: value.mood }))}>
								<RotateCcw size={15}/>{ui.tuneReset}
							</button>
							<button disabled={busy} className="tuneApply" onClick={apply}>
								{busy ? <LoaderCircle size={17}/> : <Check size={17}/>}
								{busy ? ui.tuneBusy : ui.tuneApply}
							</button>
						</div>
					</div>
				</div>
			</dialog>
		</>
	);
}
