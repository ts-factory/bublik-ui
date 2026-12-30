/* SPDX-License-Identifier: Apache-2.0 */

/* SPDX-FileCopyrightText: 2024 OKTET LTD */

export interface ReportRoot {
	content: Block[];
	unprocessed_iters: NotProcessedPoint[];
	warnings: string[];
	config: {
		name: string;
		description: string;
		version: number;
	};
}

export interface ArgsValBlock {
	id: string;
	type: 'arg-val-block';
	label: string;
	args_vals: Record<string, string | number>;
	content: MeasurementBlock[];
}

type Block = TestBlock;

export interface NotProcessedPoint {
	test_name: string;
	args_vals: Record<string, string | number>;
	common_args: Record<string, string | number> | undefined | null;
	reasons: string[];
}

export type TestBlock = {
	type: 'test-block';
	id: string;
	label: string;
	enable_table_view: boolean;
	enable_chart_view: boolean;
	common_args: Record<string, string | number>;
	content: ArgsValBlock[];
};

export type RecordBlock = {
	type: 'record-block';
	id: string;
	label?: string;
	chart?: ReportChart;
	table?: ReportTable;
};

export type ReportTable = {
	warnings: string[];
	formatters?: Record<string, string>;
	labels?: Record<string, string>;
	data: ReportSeries[];
};

export type ReportChart = {
	warnings: string[];
	axis_x: Axis & { values: number[] };
	axis_y: Axis;
	series_label?: string;
	data: ReportSeries[];
};

export type ReportSeries = {
	series?: string;
	points: ReportPoint[];
};

export type ReportPoint = Record<string, string | number | null> & {
	series: 'Suricata Rules';
	x_value: string;
	/**
	 * null if the measurement value is undefined (NaN or infinity in TE) and,
	 * on a point without metadata, if the series has no point at this X value
	 */
	y_value: string | number | null;
	metadata?: {
		iteration_id?: number;
		result_id?: number;
		has_error?: boolean;
	};
};

type Axis = { label: string; key: string };

export type MeasurementBlock = {
	type: 'measurement-block';
	id: string;
	label: string;
	content: RecordBlock[];
};

/** Which of the two compared runs has the block, the series or the point. */
export type ReportComparePresence = 'both' | 'base' | 'target';

export interface ReportCompareRunPoint {
	y_value: number | string | null;
	metadata?: {
		iteration_id?: number;
		result_id?: number;
		has_error?: boolean;
	};
}

export interface ReportComparePoint {
	x_value: string | number;
	/** `null` when the run has no result for this point. */
	base: ReportCompareRunPoint | null;
	target: ReportCompareRunPoint | null;
	/** Change from the base run to the target one; `null` when it cannot be calculated. */
	delta: number | null;
	delta_percent: number | null;
}

export interface ReportCompareSeries {
	/** Empty for a record that is not split into series. */
	series: string;
	presence: ReportComparePresence;
	points: ReportComparePoint[];
}

export interface ReportCompareRecordBlock {
	type: 'record-block';
	id: string;
	label: string;
	presence: ReportComparePresence;
	axis_x: Axis;
	axis_y: Axis;
	/** Label of the arguments the series are made by; empty without series. */
	series_label: string;
	data: ReportCompareSeries[];
}

export interface ReportCompareMeasurementBlock {
	type: 'measurement-block';
	id: string;
	label: string;
	presence: ReportComparePresence;
	content: ReportCompareRecordBlock[];
}

export interface ReportCompareArgsValBlock {
	type: 'arg-val-block';
	id: string;
	label: string;
	args_vals: Record<string, string | number>;
	presence: ReportComparePresence;
	content: ReportCompareMeasurementBlock[];
}

export interface ReportCompareTestBlock {
	type: 'test-block';
	id: string;
	label: string;
	enable_table_view: boolean;
	enable_chart_view: boolean;
	common_args: Record<string, string | number>;
	/** Arguments constant within each run whose value differs between the runs. */
	differing_args: Record<
		string,
		{ base: string | number; target: string | number }
	>;
	presence: ReportComparePresence;
	content: ReportCompareArgsValBlock[];
}

export interface ReportCompareRoot {
	warnings: string[];
	config: ReportRoot['config'];
	base_run_id: number;
	target_run_id: number;
	content: ReportCompareTestBlock[];
	unprocessed_iters: {
		base: NotProcessedPoint[];
		target: NotProcessedPoint[];
	};
}
