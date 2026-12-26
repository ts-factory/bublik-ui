/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */

/** A tag both runs have, with a value that differs between them. */
interface CompareTagChange {
	key: string;
	base: string;
	target: string;
}

interface CompareTagsDiff {
	changed: CompareTagChange[];
	/** Tags only the base run has. */
	onlyBase: string[];
	/** Tags only the target run has. */
	onlyTarget: string[];
	/** Tags that are the same in both runs. */
	shared: string[];
}

/** `name=value` split at its first `=`; a tag without one has no value. */
function splitTag(tag: string): { key: string; value: string | null } {
	const idx = tag.indexOf('=');

	return idx < 0
		? { key: tag, value: null }
		: { key: tag.slice(0, idx), value: tag.slice(idx + 1) };
}

/**
 * Sorts the tags of two runs by what a comparison asks of them: which have
 * another value, which only one run has and which are the same. Tags are
 * paired by name; a name a run has more than once, or has without a value,
 * cannot be paired, so those tags are compared as a whole.
 */
function getCompareTagsDiff(base: string[], target: string[]): CompareTagsDiff {
	const diff: CompareTagsDiff = {
		changed: [],
		onlyBase: [],
		onlyTarget: [],
		shared: []
	};
	const count = (tags: string[]) => {
		const counts = new Map<string, number>();
		for (const tag of tags) {
			const { key } = splitTag(tag);
			counts.set(key, (counts.get(key) ?? 0) + 1);
		}
		return counts;
	};
	const baseCounts = count(base);
	const targetCounts = count(target);
	const targetTags = new Set(target);
	const targetValues = new Map(
		target.map((tag) => {
			const { key, value } = splitTag(tag);
			return [key, value] as const;
		})
	);
	const baseTags = new Set(base);
	const paired = new Set<string>();

	for (const tag of new Set(base)) {
		const { key, value } = splitTag(tag);
		const other = targetValues.get(key);
		const isPair =
			baseCounts.get(key) === 1 &&
			targetCounts.get(key) === 1 &&
			value !== null &&
			other !== null &&
			other !== undefined;

		if (targetTags.has(tag)) {
			diff.shared.push(tag);
		} else if (isPair) {
			diff.changed.push({ key, base: value, target: other });
			paired.add(key);
		} else {
			diff.onlyBase.push(tag);
		}
	}

	for (const tag of new Set(target)) {
		if (baseTags.has(tag) || paired.has(splitTag(tag).key)) continue;

		diff.onlyTarget.push(tag);
	}

	return diff;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * How far the start of the target run is from the start of the base one, in
 * the largest unit that fits: `3 min later`, `5 h earlier`, `14 days later`.
 */
function getRunsDistance(baseStart?: string, targetStart?: string) {
	if (!baseStart || !targetStart) return null;

	const distance =
		new Date(targetStart).getTime() - new Date(baseStart).getTime();
	if (Number.isNaN(distance)) return null;

	const abs = Math.abs(distance);
	if (abs < MINUTE) return 'at the same time';

	const plural = (amount: number, unit: string) =>
		`${amount} ${unit}${amount === 1 ? '' : 's'}`;
	const amount =
		abs < HOUR
			? `${Math.round(abs / MINUTE)} min`
			: abs < 2 * DAY
			? `${Math.round(abs / HOUR)} h`
			: plural(Math.round(abs / DAY), 'day');

	return `${amount} ${distance > 0 ? 'later' : 'earlier'}`;
}

export { getCompareTagsDiff, getRunsDistance, splitTag };
export type { CompareTagChange, CompareTagsDiff };
