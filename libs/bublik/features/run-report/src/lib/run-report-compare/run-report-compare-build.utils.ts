/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import type {
	ArgsValBlock,
	RecordBlock,
	ReportCompareArgsValBlock,
	ReportCompareMeasurementBlock,
	ReportComparePoint,
	ReportComparePresence,
	ReportCompareRecordBlock,
	ReportCompareRoot,
	ReportCompareRunPoint,
	ReportCompareSeries,
	ReportCompareTestBlock,
	ReportRoot,
	TestBlock
} from '@/shared/types';

/**
 * The comparison of two runs is built here, out of the report of each: the
 * results are matched by test, argument values, measurement, series and x
 * value. Blocks are matched by what they show, never by their IDs, which
 * differ between runs.
 */

type Side = 'base' | 'target';

/**
 * The target run is the one the page is opened for: its blocks come first and
 * in its order, the blocks only the base run has follow.
 */
const SIDES: Side[] = ['target', 'base'];

type ArgValue = string | number;
type Args = Record<string, ArgValue>;

/** An argument of a block, with its value as the label of the block has it. */
interface BlockArg {
	name: string;
	value: ArgValue;
	text: string;
}

interface SidePoint {
	x: string | number;
	point: ReportCompareRunPoint;
}

interface SideSeries {
	name: string;
	points: SidePoint[];
}

interface SideRecord {
	label: string;
	/** What the report tells the records of one measurement apart by. */
	measurementId: string;
	xLabel: string;
	yLabel: string;
	/**
	 * `undefined` when the report has folded the only series of the block into
	 * its arguments, and with it the name of the series.
	 */
	seriesLabel?: string;
	series: SideSeries[];
}

interface SideMeasurement {
	label: string;
	records: SideRecord[];
}

interface SideBlock {
	label: string;
	args: BlockArg[];
	measurements: SideMeasurement[];
}

function getPresence(sides: Set<Side>): ReportComparePresence {
	if (sides.size > 1) return 'both';

	return sides.has('base') ? 'base' : 'target';
}

function addPresence(sides: Set<Side>, presence: ReportComparePresence) {
	for (const side of presence === 'both' ? SIDES : [presence]) sides.add(side);
}

function getIdPart(label: string): string {
	return label.replace(/\s+/g, '');
}

/** A number the way the report writes the value of an argument. */
function parseArgValue(value: ArgValue): { value: ArgValue; text: string } {
	if (typeof value !== 'string') return { value, text: String(value) };

	const trimmed = value.trim();

	if (/^[+-]?\d+$/.test(trimmed)) {
		const numeric = Number(trimmed);

		return Number.isSafeInteger(numeric)
			? { value: numeric, text: String(numeric) }
			: { value, text: value };
	}

	const numeric = trimmed === '' ? NaN : Number(trimmed);

	if (Number.isFinite(numeric) && !/^[+-]?0[xob]/i.test(trimmed)) {
		const text = Number.isInteger(numeric) ? `${numeric}.0` : String(numeric);

		return { value: numeric, text };
	}

	return { value, text: value };
}

/** The values of a label like `burst: 32 | queues: 4`, as written in it. */
function getLabelValues(label: string, names: string[]): string[] | null {
	const values: string[] = [];
	let rest = label;

	for (let idx = 0; idx < names.length; idx++) {
		const prefix = `${names[idx]}: `;
		if (!rest.startsWith(prefix)) return null;

		rest = rest.slice(prefix.length);

		const isLast = idx === names.length - 1;
		const end = isLast ? rest.length : rest.indexOf(` | ${names[idx + 1]}: `);
		if (end < 0) return null;

		values.push(rest.slice(0, end));
		rest = rest.slice(end + (isLast ? 0 : 3));
	}

	return values;
}

function getBlockLabel(args: BlockArg[]): string {
	return args.map((arg) => `${arg.name}: ${arg.text}`).join(' | ');
}

function getSideRecord(record: RecordBlock): SideRecord | null {
	const { chart, table } = record;
	const source = table ?? chart;

	if (!source) return null;

	// The gain columns of a table are counted from its series: they are no
	// results of the run
	const gainNames = new Set(Object.keys(table?.formatters ?? {}));
	// A table puts the series its gains are counted against first: the chart
	// keeps the order of the report
	const order = chart?.data.map((series) => series.series ?? '') ?? [];
	const getOrder = (name: string) => {
		const idx = order.indexOf(name);

		return idx < 0 ? order.length : idx;
	};
	const data = source.data
		.filter((series) => !gainNames.has(series.series ?? ''))
		.map((series, idx) => ({ series, idx }))
		.sort(
			(a, b) =>
				getOrder(a.series.series ?? '') - getOrder(b.series.series ?? '') ||
				a.idx - b.idx
		)
		.map((item) => item.series);

	const isFolded = source.data.length > 0 && !('series' in source.data[0]);
	const seriesLabel = chart ? chart.series_label : table?.labels?.['series'];
	const yLabel =
		chart?.axis_y.label ?? table?.labels?.['y_value'] ?? record.label ?? '';

	return {
		label: record.label ?? yLabel,
		measurementId: record.id.slice(record.id.lastIndexOf('_') + 1),
		xLabel: chart?.axis_x.label ?? table?.labels?.['x_value'] ?? '',
		yLabel,
		seriesLabel: isFolded ? undefined : seriesLabel ?? '',
		series: data.map((series) => ({
			name: series.series ?? '',
			points: series.points
				// A report fills the x values a series has no result at
				.filter(
					(point) =>
						point.metadata !== undefined ||
						(point.y_value !== null && point.y_value !== undefined)
				)
				.map((point) => {
					const value = point.y_value as ReportCompareRunPoint['y_value'];

					return {
						x: point.x_value as string | number,
						point: {
							y_value: value ?? null,
							...(point.metadata ? { metadata: point.metadata } : {})
						}
					};
				})
		}))
	};
}

function getSideBlock(block: ArgsValBlock): SideBlock {
	const names = Object.keys(block.args_vals);
	const texts = getLabelValues(block.label, names);

	return {
		label: block.label,
		args: names.map((name, idx) => ({
			name,
			value: block.args_vals[name],
			text: texts?.[idx] ?? String(block.args_vals[name])
		})),
		measurements: block.content.map((measurement) => ({
			label: measurement.label,
			records: measurement.content.flatMap(
				(record) => getSideRecord(record) ?? []
			)
		}))
	};
}

function getBlockRecords(block: SideBlock): SideRecord[] {
	return block.measurements.flatMap((measurement) => measurement.records);
}

function isFoldedBlock(block: SideBlock): boolean {
	const records = getBlockRecords(block);

	return (
		records.length > 0 &&
		records.every((record) => record.seriesLabel === undefined)
	);
}

/**
 * Split the arguments that are constant within each run into the ones with
 * the same value in both runs and the ones whose value differs between them.
 *
 * An argument that is constant in one run only is in neither group: it stays
 * among the argument values, where it tells the results apart.
 */
function splitCommonArgs(base?: Args, target?: Args) {
	const common: Args = {};
	const differing: ReportCompareTestBlock['differing_args'] = {};

	if (!base || !target) {
		return { common: { ...(base ?? target ?? {}) }, differing };
	}

	for (const [name, baseValue] of Object.entries(base)) {
		if (!(name in target)) continue;

		if (baseValue === target[name]) common[name] = baseValue;
		else differing[name] = { base: baseValue, target: target[name] };
	}

	return { common, differing };
}

/**
 * A report folds the series of a block into its arguments when the block has
 * one series only. The other run may have more, so the series is put back:
 * its arguments are the last ones of the block, named like no argument of a
 * block that kept its series.
 */
function unfoldSeries(
	blocks: Record<Side, SideBlock[]>,
	commonArgs: Array<Args | undefined>
) {
	const allBlocks = SIDES.flatMap((side) => blocks[side]);
	const seriesLabel = allBlocks
		.flatMap(getBlockRecords)
		.find((record) => record.seriesLabel)?.seriesLabel;

	if (!seriesLabel) return;

	const seriesArgsCount = seriesLabel.split(', ').length;
	const knownNames = new Set([
		...commonArgs.flatMap((args) => Object.keys(args ?? {})),
		...allBlocks
			.filter((block) => !isFoldedBlock(block))
			.flatMap((block) => block.args.map((arg) => arg.name))
	]);

	for (const block of allBlocks.filter(isFoldedBlock)) {
		const seriesArgs = block.args.slice(-seriesArgsCount);
		const isSeries =
			seriesArgs.length === seriesArgsCount &&
			seriesArgs.every((arg) => !knownNames.has(arg.name));

		// An argument of the series that is constant in the run is not among
		// the arguments of the block: the series cannot be named
		if (!isSeries) continue;

		block.args = block.args.slice(0, -seriesArgsCount);
		block.label = getBlockLabel(block.args);

		for (const record of getBlockRecords(block)) {
			record.seriesLabel = seriesLabel;
			for (const series of record.series) {
				series.name = seriesArgs.map((arg) => arg.text).join(', ');
			}
		}
	}
}

/**
 * An argument that is constant in one run only is among the arguments of the
 * blocks of the other run, so it has to be among the ones of this run too.
 */
function restoreArgs(blocks: SideBlock[], args: Args, other: SideBlock[]) {
	const order = Array.from(
		new Set(other.flatMap((block) => block.args.map((arg) => arg.name)))
	);
	const restored = Object.entries(args)
		.filter(([name]) => order.includes(name))
		.map(([name, value]) => ({ name, ...parseArgValue(value) }));

	if (!restored.length) return;

	const getRank = (arg: BlockArg, idx: number) => {
		const rank = order.indexOf(arg.name);

		return rank < 0 ? order.length + idx : rank;
	};

	for (const block of blocks) {
		block.args = [...block.args, ...restored]
			.map((arg, idx) => ({ arg, rank: getRank(arg, idx) }))
			.sort((a, b) => a.rank - b.rank)
			.map((item) => item.arg);
		block.label = getBlockLabel(block.args);
	}
}

/** The change from the base run to the target one, `null` when there is none. */
function getDelta(base: unknown, target: unknown) {
	if (typeof base !== 'number' || typeof target !== 'number') {
		return { delta: null, delta_percent: null };
	}

	const delta = Number((target - base).toPrecision(12));

	if (base === 0) return { delta, delta_percent: target === 0 ? 0 : null };

	return {
		delta,
		delta_percent: Number(((100 * (target - base)) / Math.abs(base)).toFixed(2))
	};
}

/** Numbers in ascending order, texts in theirs: a mix stays as it was met. */
function sortXValues(values: Array<string | number>) {
	if (values.every((value) => typeof value === 'number')) {
		return [...values].sort((a, b) => Number(a) - Number(b));
	}

	if (values.every((value) => typeof value === 'string')) {
		return [...values].sort();
	}

	return values;
}

type Sided<T> = Partial<Record<Side, T>>;

/** Pair the items of the two runs by a key: the target ones come first. */
function pairByKey<T>(
	items: Sided<T[]>,
	getKey: (item: T) => string
): Array<Sided<T>> {
	const pairs = new Map<string, Sided<T>>();

	for (const side of SIDES) {
		for (const item of items[side] ?? []) {
			const key = getKey(item);

			pairs.set(key, { ...pairs.get(key), [side]: item });
		}
	}

	return Array.from(pairs.values());
}

function buildSeries(series: Sided<SideSeries>): ReportCompareSeries {
	const points = new Map<string, Sided<SidePoint>>();
	const sides = new Set<Side>();

	for (const side of SIDES) {
		for (const point of series[side]?.points ?? []) {
			const key = String(point.x);

			points.set(key, { ...points.get(key), [side]: point });
			sides.add(side);
		}
	}

	const xValues = sortXValues(
		Array.from(points.values()).map(
			(point) => (point.target ?? point.base)?.x as string | number
		)
	);

	return {
		series: (series.target ?? series.base)?.name ?? '',
		presence: getPresence(sides),
		points: xValues.map((x): ReportComparePoint => {
			const point = points.get(String(x));
			const base = point?.base?.point ?? null;
			const target = point?.target?.point ?? null;
			const delta =
				base && target
					? getDelta(base.y_value, target.y_value)
					: { delta: null, delta_percent: null };

			return { x_value: x, base, target, ...delta };
		})
	};
}

function buildRecord(
	id: string,
	record: Sided<SideRecord>
): ReportCompareRecordBlock {
	const shown = (record.target ?? record.base) as SideRecord;
	const data = pairByKey(
		{ base: record.base?.series, target: record.target?.series },
		(series) => series.name
	)
		.map(buildSeries)
		.filter((series) => series.points.length > 0);
	const sides = new Set<Side>();

	for (const series of data) addPresence(sides, series.presence);

	return {
		type: 'record-block',
		id,
		label: shown.label,
		presence: getPresence(sides),
		axis_x: { label: shown.xLabel, key: 'x_value' },
		axis_y: { label: shown.yLabel, key: 'y_value' },
		series_label: record.target?.seriesLabel ?? record.base?.seriesLabel ?? '',
		data
	};
}

/**
 * Records of the same name are the ones of the same measurement in both runs;
 * the ones left are paired by their name, in the order of the reports.
 */
function pairRecords(
	base: SideRecord[],
	target: SideRecord[]
): Array<Sided<SideRecord>> {
	const pairs: Array<Sided<SideRecord>> = target.map((record) => ({
		target: record
	}));
	const left = base.filter((record) => {
		const pair = pairs.find(
			(item) =>
				!item.base &&
				item.target?.label === record.label &&
				item.target.measurementId === record.measurementId
		);
		if (pair) pair.base = record;

		return !pair;
	});

	for (const record of left) {
		const pair = pairs.find(
			(item) => !item.base && item.target?.label === record.label
		);

		if (pair) pair.base = record;
		else pairs.push({ base: record });
	}

	return pairs;
}

function buildMeasurement(
	blockId: string,
	measurement: Sided<SideMeasurement>
): ReportCompareMeasurementBlock {
	const label = (measurement.target ?? measurement.base)?.label ?? '';
	const id = `${blockId}_${getIdPart(label)}`;
	const ids = new Set<string>();
	const sides = new Set<Side>();

	const content = pairRecords(
		measurement.base?.records ?? [],
		measurement.target?.records ?? []
	)
		.map((record) => {
			const label = (record.target ?? record.base)?.label ?? '';
			let recordId = `${id}_${getIdPart(label)}`;
			if (ids.has(recordId)) recordId = `${recordId}_${ids.size}`;
			ids.add(recordId);

			return buildRecord(recordId, record);
		})
		.filter((record) => record.data.length > 0);

	for (const record of content) addPresence(sides, record.presence);

	return {
		type: 'measurement-block',
		id,
		label,
		presence: getPresence(sides),
		content
	};
}

function buildBlock(
	testId: string,
	block: Sided<SideBlock>
): ReportCompareArgsValBlock {
	const shown = (block.target ?? block.base) as SideBlock;
	const id = `${testId}_${shown.label.replace(/ /g, '')}`;
	const sides = new Set<Side>();
	const content = pairByKey(
		{
			base: block.base?.measurements,
			target: block.target?.measurements
		},
		(measurement) => measurement.label
	)
		.map((measurement) => buildMeasurement(id, measurement))
		.filter((measurement) => measurement.content.length > 0);

	for (const measurement of content) addPresence(sides, measurement.presence);

	return {
		type: 'arg-val-block',
		id,
		label: shown.label,
		args_vals: Object.fromEntries(
			shown.args.map((arg) => [arg.name, arg.value])
		),
		presence: getPresence(sides),
		content
	};
}

function buildTest(test: Sided<TestBlock>): ReportCompareTestBlock {
	const shown = (test.target ?? test.base) as TestBlock;
	const { common, differing } = splitCommonArgs(
		test.base?.common_args,
		test.target?.common_args
	);
	const blocks: Record<Side, SideBlock[]> = {
		base: test.base?.content.map(getSideBlock) ?? [],
		target: test.target?.content.map(getSideBlock) ?? []
	};

	unfoldSeries(blocks, [test.base?.common_args, test.target?.common_args]);

	if (test.base && test.target) {
		for (const side of SIDES) {
			const other = side === 'base' ? 'target' : 'base';
			const ownArgs = Object.fromEntries(
				Object.entries(test[side]?.common_args ?? {}).filter(
					([name]) => !(name in common) && !(name in differing)
				)
			);

			restoreArgs(blocks[side], ownArgs, blocks[other]);
		}
	}

	const sides = new Set<Side>();
	const content = pairByKey(blocks, (block) => block.label)
		.map((block) => buildBlock(shown.id, block))
		.filter((block) => block.content.length > 0);

	for (const block of content) addPresence(sides, block.presence);

	return {
		type: 'test-block',
		id: shown.id,
		label: shown.label,
		enable_table_view: shown.enable_table_view,
		enable_chart_view: shown.enable_chart_view,
		common_args: common,
		differing_args: differing,
		presence: sides.size ? getPresence(sides) : test.target ? 'target' : 'base',
		content
	};
}

/**
 * The tests of both runs in the order of their reports: a test only the base
 * run has goes after the test it follows there.
 */
function pairTests(base: TestBlock[], target: TestBlock[]) {
	const pairs: Array<Sided<TestBlock>> = target.map((test) => ({
		target: test,
		base: base.find((item) => item.id === test.id)
	}));

	base.forEach((test, idx) => {
		if (pairs.some((pair) => pair.base === test)) return;

		const previous = base[idx - 1];
		const position = previous
			? pairs.findIndex((pair) => pair.base === previous) + 1
			: 0;

		pairs.splice(position, 0, { base: test });
	});

	return pairs;
}

interface BuildReportCompareOptions {
	/** The report of the run the changes are counted from. */
	base: ReportRoot;
	/** The report of the run the page is opened for. */
	target: ReportRoot;
	baseRunId: number;
	targetRunId: number;
}

function buildReportCompare(
	options: BuildReportCompareOptions
): ReportCompareRoot {
	const { base, target, baseRunId, targetRunId } = options;

	return {
		warnings: Array.from(new Set([...base.warnings, ...target.warnings])),
		config: target.config,
		base_run_id: baseRunId,
		target_run_id: targetRunId,
		content: pairTests(base.content, target.content).map(buildTest),
		unprocessed_iters: {
			base: base.unprocessed_iters,
			target: target.unprocessed_iters
		}
	};
}

export { buildReportCompare, getDelta, splitCommonArgs };
export type { BuildReportCompareOptions };
