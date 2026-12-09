/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { SingleMeasurementTable } from '@/services/bublik-api';

import { MeasurementsTable } from './measurements-table.component';

function createMeasurement(
	id: number,
	value: number | null
): SingleMeasurementTable {
	return {
		measurement_id: id,
		type: 'throughput',
		name: `Measurement ${id}`,
		tool: 'iperf',
		aggr: 'mean',
		units: 'Gbps',
		keys: [],
		comments: [],
		value
	};
}

function getValueCell(name: string) {
	const row = screen.getByText(name).closest('tr');
	if (!row) throw new Error(`No row for ${name}`);

	const cells = within(row).getAllByRole('cell');

	return cells[cells.length - 1];
}

afterEach(cleanup);

describe('MeasurementsTable', () => {
	it('shows a value with its units', () => {
		render(<MeasurementsTable data={[createMeasurement(1, 9.5)]} />);

		expect(getValueCell('Measurement 1').textContent).toBe('mean9.5 Gbps');
	});

	it('shows an undefined value as N/A, without units', () => {
		render(
			<MeasurementsTable
				data={[createMeasurement(1, 9.5), createMeasurement(2, null)]}
			/>
		);

		expect(getValueCell('Measurement 2').textContent).toBe('meanN/A');
	});

	it('shows a zero value as a number', () => {
		render(<MeasurementsTable data={[createMeasurement(1, 0)]} />);

		expect(getValueCell('Measurement 1').textContent).toBe('mean0 Gbps');
	});
});
