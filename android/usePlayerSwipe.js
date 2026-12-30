import { useLayoutEffect, useRef } from "react";

// Only take over a deliberate pull from the top of the player. The lyrics,
// queue, seek bar, and an already-scrolled short screen keep native scrolling.
export function usePlayerSwipe(expanded, minimize) {
	const ref = useRef(null);
	useLayoutEffect(() => {
		const el = ref.current;
		if (!el || !expanded) return;
		const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
		let pull;
		function cancel() {
			if (pull?.moving) {
				delete el.dataset.dragging;
				el.style.transition = motion.matches ? "transform 150ms ease-out" : "";
				el.style.transform = "";
			}
			pull = null;
		}
		function start(e) {
			cancel();
			if (e.touches.length !== 1 || el.scrollTop > 0) return;
			const t = e.touches[0];
			const top = el.querySelector(".playerHeading").getBoundingClientRect();
			if (t.clientY > top.bottom && !e.target.closest(".full > .art")) return;
			pull = { x: t.clientX, y: t.clientY, time: e.timeStamp };
		}
		function move(e) {
			if (!pull) return;
			if (e.touches.length !== 1 || !e.cancelable) return cancel();
			const dx = e.touches[0].clientX - pull.x;
			const dy = e.touches[0].clientY - pull.y;
			if (!pull.moving) {
				if (Math.hypot(dx, dy) < 7) return;
				if (dy <= Math.abs(dx) || el.scrollTop > 0) return cancel();
				pull.moving = true;
				el.dataset.dragging = "";
				el.style.transition = "";
			}
			e.preventDefault();
			if (motion.matches)
				el.style.transform = "translateY(" + Math.max(0, dy) + "px)";
		}
		function end(e) {
			if (!pull?.moving) return cancel();
			const dy = e.changedTouches[0].clientY - pull.y;
			const speed = dy / Math.max(1, e.timeStamp - pull.time);
			if (
				dy < Math.min(95, el.clientHeight * 0.14) &&
				!(dy > 40 && speed > 0.55)
			)
				return cancel();
			pull = null;
			delete el.dataset.dragging;
			el.dataset.dismiss = "";
			el.style.transform = "";
			minimize();
		}
		el.addEventListener("touchstart", start, { passive: true });
		el.addEventListener("touchmove", move, { passive: false });
		el.addEventListener("touchend", end);
		el.addEventListener("touchcancel", cancel);
		return () => {
			el.removeEventListener("touchstart", start);
			el.removeEventListener("touchmove", move);
			el.removeEventListener("touchend", end);
			el.removeEventListener("touchcancel", cancel);
		};
	}, [expanded]);
	return ref;
}
