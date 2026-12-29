/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { useState } from 'react';
import { ExpandedState, PaginationState } from '@tanstack/react-table';
import { Provider } from 'react-redux';
import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { store } from '@/bublik/+state';
import { ImportTaskRow } from '@/shared/types';
import { TooltipProvider } from '@/shared/tailwind-ui';

import {
	ImportEventTable,
	ImportEventTableEmpty,
	ImportEventTableError,
	ImportEventTableLoading
} from './import-event-table.component';
import { getImportRetryErrorMessage } from './import-event-table.columns';

vi.mock('./import-log.component', () => ({
	useImportLog: () => ({
		toggle: () => () => undefined
	})
}));

function EventTableDemo() {
	const [pagination, setPagination] = useState<PaginationState>({
		pageIndex: 0,
		pageSize: 25
	});
	const [expanded, setExpanded] = useState<ExpandedState>({});

	return (
		<TooltipProvider>
			<Provider store={store}>
				<ImportEventTable
					data={[]}
					pagination={pagination}
					setPagination={setPagination}
					expanded={expanded}
					setExpanded={setExpanded}
					rowCount={0}
				/>
			</Provider>
		</TooltipProvider>
	);
}

function EventTableWithData({ data }: { data: ImportTaskRow[] }) {
	const [pagination, setPagination] = useState<PaginationState>({
		pageIndex: 0,
		pageSize: 25
	});
	const [expanded, setExpanded] = useState<ExpandedState>({});

	return (
		<TooltipProvider>
			<Provider store={store}>
				<ImportEventTable
					data={data}
					pagination={pagination}
					setPagination={setPagination}
					expanded={expanded}
					setExpanded={setExpanded}
					rowCount={data.length}
				/>
			</Provider>
		</TooltipProvider>
	);
}

function createImportTaskRow(
	runtime: number | null,
	jobId: number,
	status = 'SUCCESS'
): ImportTaskRow {
	return {
		status,
		run_source_url: `https://example.com/run/${jobId}`,
		celery_task: `task-${jobId}`,
		started_at: null,
		finished_at: null,
		runtime,
		job_id: jobId,
		run_id: null,
		event_logs: [],
		error_msg: null
	};
}

describe('ImportEventTableComponent', () => {
	it('should render successfully', () => {
		const { asFragment } = render(<EventTableDemo />);
		expect(asFragment()).toMatchSnapshot();
	});

	it('should render fixed-width runtime values', () => {
		const data: ImportTaskRow[] = [
			createImportTaskRow(0, 1),
			createImportTaskRow(0.42, 2),
			createImportTaskRow(1.355945, 3),
			createImportTaskRow(62.5, 4),
			createImportTaskRow(3600, 5),
			createImportTaskRow(59.995, 6),
			createImportTaskRow(-1, 7),
			createImportTaskRow(Number.NaN, 8)
		];

		render(<EventTableWithData data={data} />);

		expect(screen.getByText('00:00:00.00')).toBeTruthy();
		expect(screen.getByText('00:00:00.42')).toBeTruthy();
		expect(screen.getByText('00:00:01.36')).toBeTruthy();
		expect(screen.getByText('00:01:02.50')).toBeTruthy();
		expect(screen.getByText('01:00:00.00')).toBeTruthy();
		expect(screen.getByText('00:01:00.00')).toBeTruthy();
		expect(screen.getAllByText('-')).toHaveLength(2);
	});

	it('should render a revoked task with a retry action', () => {
		render(
			<EventTableWithData data={[createImportTaskRow(5, 1, 'REVOKED')]} />
		);

		expect(screen.getByTestId('import-event-status').textContent).toBe(
			'REVOKED'
		);
		expect(screen.getByText('Try Again')).toBeTruthy();
	});

	it('should render an upload refused before any task was started', () => {
		render(
			<EventTableWithData
				data={[
					{
						...createImportTaskRow(0.1, 1, 'FAILURE'),
						run_source_url: 'upload:te_logs.tar',
						celery_task: null,
						error_msg: 'invalid log tarball: missing meta CFG'
					}
				]}
			/>
		);

		const source = screen.getByTestId('import-event-upload');
		expect(source.textContent).toBe('te_logs.taruploaded file');
		expect(source.querySelector('a')).toBeNull();
		expect(
			screen.getByText('invalid log tarball: missing meta CFG')
		).toBeTruthy();
		// Nothing was stored, so there is neither a log nor a run to retry.
		expect(screen.queryByText('Try Again')).toBeNull();
		expect(screen.queryByText('Log')).toBeNull();
	});

	it('should offer revoking only unfinished tasks', () => {
		render(
			<EventTableWithData
				data={[
					createImportTaskRow(null, 1, 'RECEIVED'),
					createImportTaskRow(null, 2, 'RUNNING'),
					createImportTaskRow(1, 3, 'SUCCESS'),
					createImportTaskRow(1, 4, 'FAILURE'),
					createImportTaskRow(1, 5, 'REVOKED')
				]}
			/>
		);

		expect(screen.getAllByRole('button', { name: 'Revoke' })).toHaveLength(2);
	});

	it('should render loading state', () => {
		const { asFragment } = render(<ImportEventTableLoading />);
		expect(asFragment()).toMatchSnapshot();
	});

	it('should render error state', () => {
		const { asFragment } = render(
			<ImportEventTableError error={{ status: 404 }} />
		);
		expect(asFragment()).toMatchSnapshot();
	});

	it('should render empty state', () => {
		const { asFragment } = render(<ImportEventTableEmpty />);
		expect(asFragment()).toMatchSnapshot();
	});

	it('should format retry errors from backend messages', () => {
		expect(
			getImportRetryErrorMessage({
				status: 400,
				data: {
					messages: {
						url: ['URL does not match any allowed logs base URI']
					}
				}
			})
		).toBe('url: URL does not match any allowed logs base URI');

		expect(
			getImportRetryErrorMessage({
				status: 500,
				data: {
					messages: [
						'Unexpected server error. Try refreshing and let us know if it keeps happening.'
					]
				}
			})
		).toBe(
			'Unexpected server error. Try refreshing and let us know if it keeps happening.'
		);

		expect(
			getImportRetryErrorMessage({
				status: 400,
				data: { message: 'Import source is not available' }
			})
		).toBe('Import source is not available');
	});
});
