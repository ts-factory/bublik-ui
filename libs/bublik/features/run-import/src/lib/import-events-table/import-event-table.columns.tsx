/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { ComponentProps, ComponentType } from 'react';
import { createColumnHelper } from '@tanstack/react-table';
import { z } from 'zod';
import { RocketIcon } from '@radix-ui/react-icons';

import { ImportTaskRow } from '@/shared/types';
import { config } from '@/bublik/config';
import { LinkWithProject } from '@/bublik/features/projects';
import { DESTRUCTIVE_FILL_CLASS } from '@/bublik/features/result-classification';
import {
	getErrorMessage,
	useImportRunsMutation,
	useRevokeImportTaskMutation
} from '@/services/bublik-api';
import { useConfirm, useCopyToClipboard } from '@/shared/hooks';
import {
	ButtonTw,
	cn,
	ConfirmDialog,
	Icon,
	toast,
	Tooltip
} from '@/shared/tailwind-ui';
import { parseDetailDate } from '@/shared/utils';
import { routes } from '@/router';

import { useImportLog } from './import-log.component';
import { StatusBadge } from './import-event-table.component';
import {
	getSourceBrowserUrl,
	getUploadedFileName
} from './import-event-table-utils';

export function getBgByStatus(status: string): string {
	const statusMap: Record<string, string> = {
		SUCCESS: 'bg-bg-ok',
		FAILURE: 'bg-bg-error',
		RUNNING: 'bg-bg-running',
		RECEIVED: 'bg-gray-400',
		REVOKED: 'bg-bg-stopped'
	};

	return statusMap[status] ?? '';
}

type StatusIcon = ComponentType<Omit<ComponentProps<typeof Icon>, 'name'>>;

const UnknownStatusIcon: StatusIcon = (props) => (
	<Icon name="InformationCircleExclamationMark" {...props} />
);

export function getIconByStatus(status: string): StatusIcon {
	const statusMap: Record<string, StatusIcon> = {
		SUCCESS: (props) => <Icon name="InformationCircleCheckmark" {...props} />,
		FAILURE: (props) => <Icon name="InformationCircleCrossMark" {...props} />,
		RUNNING: (props) => <Icon name="Play" {...props} />,
		RECEIVED: (props) => <Icon name="Download" {...props} />,
		REVOKED: (props) => <Icon name="InformationCircleForbidden" {...props} />
	};

	return statusMap[status] ?? UnknownStatusIcon;
}

const columnHelper = createColumnHelper<ImportTaskRow>();

const IMPORT_RETRY_ERROR_FALLBACK = 'Failed to trigger re-import';

export function getImportRetryErrorMessage(error: unknown): string {
	return getErrorMessage(error).description || IMPORT_RETRY_ERROR_FALLBACK;
}

const IMPORT_REVOKE_ERROR_FALLBACK = 'Failed to revoke the import task';

const REVOCABLE_STATUSES = new Set(['RECEIVED', 'RUNNING']);

interface RevokeImportTaskButtonProps {
	taskId: string;
	status?: string;
}

function RevokeImportTaskButton(props: RevokeImportTaskButtonProps) {
	const { taskId, status } = props;
	const [revokeImportTask, { isLoading }] = useRevokeImportTaskMutation();
	const { confirmation, isVisible, confirm, decline } = useConfirm();

	const handleClick = async () => {
		if (!(await confirmation())) return;

		const promise = revokeImportTask(taskId).unwrap();

		toast.promise(promise, {
			success: 'Revoked the import task',
			error: (error: unknown) =>
				getErrorMessage(error).description || IMPORT_REVOKE_ERROR_FALLBACK
		});

		await promise.catch(() => undefined);
	};

	return (
		<>
			<ConfirmDialog
				open={isVisible}
				title="Revoke this import task?"
				description={
					status === 'RUNNING'
						? 'The running import is terminated. If it already saved the run, the run is left without part of its post-processing (categorization, cache).'
						: 'The queued import will not be started.'
				}
				confirmLabel="Revoke"
				onCancelClick={decline}
				onConfirmClick={confirm}
			/>
			<ButtonTw
				variant="destruction-secondary"
				size="xss"
				className={cn('justify-start', DESTRUCTIVE_FILL_CLASS)}
				onClick={handleClick}
				disabled={isLoading}
			>
				<Icon name="CrossSimple" size={20} className="mr-1.5" />
				<span>Revoke</span>
			</ButtonTw>
		</>
	);
}

interface ActionCellProps {
	taskId?: string | null;
	runId?: number | null;
	status?: string;
}

function ActionsCell(props: ActionCellProps) {
	const { runId, taskId, status } = props;
	const { toggle } = useImportLog();

	if (!taskId) {
		return (
			<div className="flex items-center gap-2 px-2">
				<Tooltip content="Failed before an import task was started, so there is no task log. Expand the row for its events.">
					<Icon
						name="TriangleExclamationMark"
						size={20}
						className="text-text-unexpected"
					/>
				</Tooltip>
			</div>
		);
	}

	return (
		<div className="flex flex-col justify-center gap-1 w-fit">
			{runId && (
				<LinkWithProject to={routes.run({ runId })}>
					<ButtonTw variant="secondary" size="xss" className="justify-start">
						<Icon name="BoxArrowRight" size={20} className="mr-1.5" />
						<span>Run</span>
					</ButtonTw>
				</LinkWithProject>
			)}
			<ButtonTw
				variant="secondary"
				size="xss"
				className="justify-start"
				onClick={toggle(taskId, status === 'RUNNING')}
			>
				<Icon name="Paper" size={20} className="mr-1.5" />
				<span>Log</span>
			</ButtonTw>
			<ButtonTw
				variant="secondary"
				size="xss"
				className="justify-start"
				asChild
			>
				<a
					href={`${config.oldBaseUrl}/flower/task/${taskId}`}
					target="_blank"
					rel="noreferrer"
				>
					<RocketIcon className="mr-1.5 size-4" />
					<span>Task</span>
				</a>
			</ButtonTw>
		</div>
	);
}

function formatRuntime(seconds: number): string {
	if (!Number.isFinite(seconds) || seconds < 0) return '-';

	const totalCentiseconds = Math.round(seconds * 100);
	const hrs = Math.floor(totalCentiseconds / 360000);
	const mins = Math.floor((totalCentiseconds % 360000) / 6000);
	const secs = Math.floor((totalCentiseconds % 6000) / 100);
	const centiseconds = totalCentiseconds % 100;

	return [
		hrs.toString().padStart(2, '0'),
		mins.toString().padStart(2, '0'),
		`${secs.toString().padStart(2, '0')}.${centiseconds
			.toString()
			.padStart(2, '0')}`
	].join(':');
}

interface CopyableValueProps {
	value?: string | number | null;
	label: string;
}

function CopyableValue({ value, label }: CopyableValueProps) {
	const [, copy] = useCopyToClipboard();
	const canCopy = value !== null && value !== undefined;

	const handleCopy = () => {
		if (!canCopy) return;

		copy(String(value)).then((success) => {
			if (success) {
				toast.success(`Copied ${label.toLowerCase()} to clipboard`);
			} else {
				toast.error(`Failed to copy ${label.toLowerCase()}`);
			}
		});
	};

	return (
		<span
			className={cn(
				'relative inline-flex items-center font-medium',
				canCopy && 'cursor-pointer hover:text-primary group'
			)}
			onClick={(event) => {
				event.stopPropagation();
				handleCopy();
			}}
		>
			{value ?? '-'}
			{canCopy ? (
				<Icon
					name="PaperStack"
					size={14}
					className="absolute left-full ml-1 opacity-0 group-hover:opacity-100 transition-opacity text-primary"
				/>
			) : null}
		</span>
	);
}

export const columns = [
	columnHelper.accessor('status', {
		id: 'EVENT_TYPE',
		header: '',
		cell: (cell) => {
			const status = cell.getValue();
			const Icon = getIconByStatus(status);

			return (
				<Tooltip content={status} side="right" align="start">
					<div
						className={cn(
							'h-[calc(100%+2px)] w-[24px] flex flex-col items-center',
							cell.row.getIsExpanded() ? 'rounded-tl' : 'rounded-l',
							getBgByStatus(status)
						)}
					>
						<Icon className="mt-3.5 text-white" size={18} />
					</div>
				</Tooltip>
			);
		},
		meta: { className: 'p-0', width: '24px' }
	}),
	columnHelper.accessor('celery_task', {
		id: 'ACTIONS',
		header: () => <span className="pl-2">Actions</span>,
		cell: (cell) => (
			<ActionsCell
				taskId={cell.getValue()}
				runId={cell.row.original.run_id ?? undefined}
				status={cell.row.original.status}
			/>
		),
		meta: { width: 'min-content' }
	}),
	columnHelper.accessor('job_id', {
		header: 'Job Id',
		cell: (cell) => <CopyableValue label="Job ID" value={cell.getValue()} />,
		meta: { width: 'max-content', className: 'justify-end px-4 text-right' }
	}),
	columnHelper.accessor('status', {
		header: () => <span className="pl-2.5">Status</span>,
		cell: (cell) => {
			const status = cell.getValue();
			const row = cell.row.original;
			return (
				<StatusBadge
					status={status}
					data-testid="import-event-status"
					data-job-id={row.job_id}
					data-run-id={row.run_id ?? ''}
					data-run-source-url={row.run_source_url}
					data-status={status}
				/>
			);
		},
		meta: { width: 'min-content' }
	}),
	columnHelper.accessor('started_at', {
		header: 'Started At',
		cell: (cell) => {
			const date = cell.getValue();
			if (!date) return null;
			return parseDetailDate(date);
		},
		meta: { width: 'max-content' }
	}),
	columnHelper.accessor('run_source_url', {
		header: 'URL',
		cell: (cell) => {
			const url = cell.getValue();
			const uploadedFile = getUploadedFileName(url);
			// A refused upload was not stored, so there is nothing to link to.
			if (uploadedFile !== null) {
				return (
					<div className="flex flex-col" data-testid="import-event-upload">
						<span className="whitespace-pre-wrap">{uploadedFile}</span>
						<span className="text-xs text-text-menu">uploaded file</span>
					</div>
				);
			}
			if (!z.string().url().safeParse(url).success) return null;
			return (
				<a
					href={getSourceBrowserUrl(url)}
					className="hover:underline whitespace-pre-wrap text-primary"
					target="_blank"
					rel="noreferrer"
				>
					{url}
				</a>
			);
		},
		meta: { width: 'minmax(280px, max-content)' }
	}),
	columnHelper.accessor('runtime', {
		header: 'Runtime',
		cell: (cell) => {
			const value = cell.getValue();
			if (value == null) return null;
			return <span>{formatRuntime(value)}</span>;
		},
		meta: {
			className: 'justify-start text-left tabular-nums',
			width: 'minmax(6.75rem, max-content)'
		}
	}),
	columnHelper.accessor('error_msg', {
		header: 'Error',
		cell: (cell) => {
			const value = cell.getValue();
			if (!value) return null;
			return (
				<span className="whitespace-pre-wrap font-mono text-xs text-text-unexpected">
					{value}
				</span>
			);
		},
		meta: { width: 'minmax(220px, 1.35fr)' }
	}),
	columnHelper.display({
		id: 'expand',
		cell: ({ row }) => {
			const { status, celery_task: taskId } = row.original;
			// Without a task there is no run to import again: an upload was
			// not stored, and a path that failed may hold many runs.
			const canRetry =
				!!taskId && (status === 'FAILURE' || status === 'REVOKED');

			// eslint-disable-next-line react-hooks/rules-of-hooks
			const [importRuns] = useImportRunsMutation();

			return (
				<div className="flex items-center gap-2 w-full justify-end">
					{canRetry ? (
						<ButtonTw
							variant="secondary"
							size="xss"
							onClick={async () => {
								const promise = importRuns([
									{
										force: true,
										url: row.original.run_source_url,
										range: null
									}
								]).unwrap();

								toast.promise(promise, {
									success: 'Triggered re-import successfully',
									error: getImportRetryErrorMessage
								});

								await promise;
							}}
						>
							<Icon name="Refresh" size={20} className="mr-1.5" />
							<span>Try Again</span>
						</ButtonTw>
					) : null}
					{taskId && REVOCABLE_STATUSES.has(status) ? (
						<RevokeImportTaskButton taskId={taskId} status={status} />
					) : null}
					<Tooltip content="Expand/Collapse">
						<button
							className={cn(
								'grid place-items-center p-1 rounded-md hover:bg-primary-wash text-primary',
								row.getIsExpanded() &&
									'bg-primary text-white hover:text-white hover:bg-primary',
								!row.getCanExpand() && 'hidden'
							)}
							onClick={() => row.toggleExpanded()}
						>
							<Icon
								name="ArrowShortTop"
								className={cn(
									'size-5',
									'rotate-90',
									row.getIsExpanded() && 'rotate-180'
								)}
							/>
						</button>
					</Tooltip>
				</div>
			);
		},
		meta: { width: 'min-content' }
	})
];
