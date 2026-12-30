/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */

/**
 * What a comparison of two reports has to show, counted here apart from the
 * app: the records of the two reports matched by the test, the argument
 * values, the measurement and the name of the record, their points by the
 * series and the x value.
 */

interface ReportSeries {
	series?: string | null;
	points: {
		x_value: string | number;
		y_value?: number | string | null;
		metadata?: unknown;
	}[];
}

interface ReportRecord {
	label?: string | null;
	chart?: { data: ReportSeries[] } | null;
	table?: {
		formatters?: Record<string, string> | null;
		data: ReportSeries[];
	} | null;
}

interface ReportBlock<T> {
	id: string;
	label: string;
	content: T[];
}

interface ReportTest
	extends ReportBlock<ReportBlock<ReportBlock<ReportRecord>>> {
	enable_chart_view: boolean;
	enable_table_view: boolean;
}

interface Report {
	content: ReportTest[];
}

interface ReportComparePoint {
	base: unknown;
	target: unknown;
	delta: number | null;
	delta_percent: number | null;
}

interface ReportCompareRecord {
	id: string;
	presence: 'both' | 'base' | 'target';
	data: { points: ReportComparePoint[] }[];
}

interface ReportCompareTest {
	id: string;
	enable_chart_view: boolean;
	enable_table_view: boolean;
	records: ReportCompareRecord[];
}

type Side = 'base' | 'target';

/** Values of the points of a record, by series and x value. */
function recordValues(record: ReportRecord): Map<string, unknown> {
	const gains = Object.keys(record.table?.formatters ?? {});
	const values = new Map<string, unknown>();

	for (const series of (record.table ?? record.chart)?.data ?? []) {
		if (gains.includes(series.series ?? '')) continue;

		for (const point of series.points) {
			// A report fills the x values a series has no result at
			if (point.metadata === undefined && point.y_value == null) continue;

			values.set(
				`${series.series ?? ''}\n${point.x_value}`,
				point.y_value ?? null
			);
		}
	}

	return values;
}

function delta(base: unknown, target: unknown) {
	if (typeof base !== 'number' || typeof target !== 'number') {
		return { delta: null, delta_percent: null };
	}

	const change = target - base;
	if (base === 0) {
		return { delta: change, delta_percent: target === 0 ? 0 : null };
	}

	return {
		delta: change,
		delta_percent: Number(((100 * change) / Math.abs(base)).toFixed(2))
	};
}

function withoutSpaces(label: string): string {
	return label.replace(/\s+/g, '');
}

/** Records of a test by the ID the comparison gives them. */
function testRecords(test: ReportTest): Map<string, ReportRecord> {
	const records = new Map<string, ReportRecord>();

	for (const argsVal of test.content) {
		for (const measurement of argsVal.content) {
			for (const record of measurement.content) {
				const id = [
					`${test.id}_${argsVal.label.replace(/ /g, '')}`,
					withoutSpaces(measurement.label),
					withoutSpaces(record.label ?? '')
				].join('_');

				if (records.has(id)) {
					throw new Error(`Two records of a report would be compared as ${id}`);
				}

				records.set(id, record);
			}
		}
	}

	return records;
}

/**
 * Compare two reports of one config: the tests and the records of the target
 * run come first, as the page shows them.
 */
function compareReports(base: Report, target: Report): ReportCompareTest[] {
	const tests = new Map<string, Partial<Record<Side, ReportTest>>>();

	for (const test of target.content) tests.set(test.id, { target: test });
	for (const test of base.content) {
		tests.set(test.id, { ...tests.get(test.id), base: test });
	}

	return Array.from(tests.values(), (test) => {
		const shown = (test.target ?? test.base) as ReportTest;
		const records = {
			base: test.base ? testRecords(test.base) : new Map(),
			target: test.target ? testRecords(test.target) : new Map()
		};
		const ids = new Set([...records.target.keys(), ...records.base.keys()]);

		return {
			id: shown.id,
			enable_chart_view: shown.enable_chart_view,
			enable_table_view: shown.enable_table_view,
			records: Array.from(ids, (id): ReportCompareRecord => {
				const values = {
					base: recordValues(records.base.get(id) ?? {}),
					target: recordValues(records.target.get(id) ?? {})
				};
				const keys = new Set([...values.target.keys(), ...values.base.keys()]);
				const points = Array.from(keys, (key): ReportComparePoint => {
					const hasBase = values.base.has(key);
					const hasTarget = values.target.has(key);
					const pointBase = values.base.get(key) ?? null;
					const pointTarget = values.target.get(key) ?? null;

					return {
						base: hasBase ? { y_value: pointBase } : null,
						target: hasTarget ? { y_value: pointTarget } : null,
						...(hasBase && hasTarget
							? delta(pointBase, pointTarget)
							: { delta: null, delta_percent: null })
					};
				});

				return {
					id,
					presence:
						values.base.size && values.target.size
							? 'both'
							: values.base.size
							? 'base'
							: 'target',
					data: [{ points }]
				};
			}).filter((record) => record.data[0].points.length > 0)
		};
	});
}

interface CompareTags {
	/** Names of the tags both runs have once, with another value in each. */
	changed: string[];
	onlyBase: string[];
	onlyTarget: string[];
	shared: string[];
}

/**
 * The tags of two runs, as the page sorts them: a `name=value` tag both runs
 * have once is one tag whose value changed, anything else is told apart as a
 * whole.
 */
function compareTags(base: string[], target: string[]): CompareTags {
	const name = (tag: string) => tag.split('=')[0];
	/** The `name=value` tag a run has under a name, if it has just the one. */
	const single = (tags: string[], wanted: string) => {
		const same = tags.filter((tag) => name(tag) === wanted);

		return same.length === 1 && same[0].includes('=') ? same[0] : null;
	};
	const isChanged = (tag: string) => {
		const inBase = single(base, name(tag));
		const inTarget = single(target, name(tag));

		return inBase !== null && inTarget !== null && inBase !== inTarget;
	};
	const unique = (tags: string[]) => [...new Set(tags)];

	return {
		changed: unique(base.filter(isChanged).map(name)),
		onlyBase: unique(
			base.filter((tag) => !target.includes(tag) && !isChanged(tag))
		),
		onlyTarget: unique(
			target.filter((tag) => !base.includes(tag) && !isChanged(tag))
		),
		shared: unique(base.filter((tag) => target.includes(tag)))
	};
}

export { compareReports, compareTags };
export type { CompareTags, Report, ReportCompareRecord, ReportCompareTest };
