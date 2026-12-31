import { useLayoutEffect, useRef, useState } from "react";
import { rowAt, trackBatch, trackBuffer, trackRange } from "./trackRange.js";

// The catalog already contains the IDs. Mount only the nearby batches and
// keep the measured space of older ones, including wrapped artist credits.
export function TrackWindow({ count, center, setLimit, children }) {
	const list = useRef(null);
	const pages = useRef(new Map());
	const [view, setView] = useState({
		start: 0, end: trackBatch, before: 0, after: 0,
	});
	const start = view.start < count ? view.start : 0;
	const end = Math.min(count, start === view.start ? Math.max(view.end, trackBatch) : trackBatch);
	const ready = end - start === count || view.before + view.after > 0;
	const centered = useRef(null);

	useLayoutEffect(() => {
		pages.current.clear();
	}, [count]);

	// Android opens its queue at the current song, once per track change.
	useLayoutEffect(() => {
		if (!ready || center == null || center < 0 || centered.current === center) return;
		const el = list.current;
		const root = el.parentElement;
		const height = el.firstElementChild?.getBoundingClientRect().height;
		if (!height) return;
		root.scrollTop = (center + 0.5) * height - root.clientHeight / 2;
		centered.current = center;
	}, [center, ready]);

	useLayoutEffect(() => {
		if (!count || (count <= trackBatch && !setLimit && center == null)) return;
		const el = list.current;
		const root = el.closest("main, .playlistRows, .queueLines");
		if (!root) return;
		const rows = el.querySelector(".tracks")?.children ?? el.children;
		const sizes = pages.current;
		let height, offsets;
		function measure() {
			if (!rows.length) return;
			const top = rows[0].getBoundingClientRect().top;
			const bottom = rows[rows.length - 1].getBoundingClientRect().bottom;
			if (bottom <= top) return;
			offsets = Array.from(rows, (row) => row.getBoundingClientRect().top - top);
			offsets.push(bottom - top);
			for (let i = 0; i + trackBatch <= rows.length; i += trackBatch)
				sizes.set(start + i, offsets[i + trackBatch] - offsets[i]);
			height = sizes.has(0) ? sizes.get(0) / trackBatch : (bottom - top) / rows.length;
			update(true);
		}
		function space(from, to) {
			let pixels = (to - from) * height;
			for (const [at, size] of sizes)
				if (at >= from && at < to) pixels += size - trackBatch * height;
			return pixels;
		}
		function update(resized) {
			if (!height || !rows.length) return;
			const top = root.getBoundingClientRect().top + root.clientTop -
				rows[0].getBoundingClientRect().top;
			const first = start + rowAt(offsets, top, height) + 1;
			const last = start + rowAt(offsets, top + root.clientHeight - 0.01, height) + 1;
			if (setLimit && last + trackBuffer >= count)
				setLimit((n) => n === count ? n + trackBatch : n);
			const next = trackRange(count, first, last, view);
			if (!resized && next.start === start && next.end === end) return;
			const before = space(0, next.start);
			const after = space(next.end, count);
			if (next.start !== view.start || next.end !== view.end ||
				before !== view.before || after !== view.after)
				setView({ ...next, before, after });
		}
		const scroll = () => update(false);
		measure();
		const resize = new ResizeObserver(measure);
		resize.observe(root);
		resize.observe(el);
		root.addEventListener("scroll", scroll, { passive: true });
		return () => {
			resize.disconnect();
			root.removeEventListener("scroll", scroll);
		};
	}, [count, start, end, view, center, setLimit]);

	return (
		<div
			ref={list}
			style={{
				paddingTop: start ? view.before : 0,
				paddingBottom: end < count ? view.after : 0,
			}}
		>
			{children(start, end)}
		</div>
	);
}

// Grids and the desktop queue (which includes section headers) have variable
// line heights. Measure the actual tail instead of guessing its pixel size.
export function PageEnd({ limit, setLimit }) {
	const marker = useRef(null);
	useLayoutEffect(() => {
		const el = marker.current;
		const root = el.closest("main, .drawer");
		const rows = el.previousElementSibling.children;
		const tail = rows[Math.max(0, rows.length - trackBuffer - 1)];
		if (!tail) return;
		const distance = Math.ceil(
			el.getBoundingClientRect().top - tail.getBoundingClientRect().top,
		);
		const observer = new IntersectionObserver(([entry]) => {
			if (entry.isIntersecting)
				setLimit((n) => n === limit ? n + trackBatch : n);
		}, { root, rootMargin: "0px 0px " + distance + "px" });
		observer.observe(el);
		return () => observer.disconnect();
	}, [limit, setLimit]);
	return <div ref={marker} aria-hidden="true" />;
}
