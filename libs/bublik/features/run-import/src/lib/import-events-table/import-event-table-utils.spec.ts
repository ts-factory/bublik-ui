/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it } from 'vitest';

import {
	getSourceBrowserUrl,
	getSourceWithoutQuery,
	getUploadedFileName
} from './import-event-table-utils';

describe('getSourceBrowserUrl', () => {
	it('opens an S3 source through Bublik', () => {
		expect(
			getSourceBrowserUrl(
				's3://bublik-logs/uploads/ts/2026/09/23/cfg-10:00:00/'
			)
		).toBe(
			'/api/v2/logs/s3/bublik-logs/uploads/ts/2026/09/23/cfg-10%3A00%3A00/'
		);
	});

	it('opens a source in a local logs base through Bublik', () => {
		expect(
			getSourceBrowserUrl('file:///srv/bublik/logs/ts/2026/09/23/cfg-10:00:00/')
		).toBe(
			'/api/v2/logs/local/srv/bublik/logs/ts/2026/09/23/cfg-10%3A00%3A00/'
		);
	});

	it('does not encode a local source twice', () => {
		expect(getSourceBrowserUrl('file:///srv/my%20logs/run/')).toBe(
			'/api/v2/logs/local/srv/my%20logs/run/'
		);
	});

	it('keeps other URLs as they are', () => {
		const url = 'https://logs.example/run/1/';
		expect(getSourceBrowserUrl(url)).toBe(url);
	});
});

describe('getSourceWithoutQuery', () => {
	it('keeps the bucket of an S3 source', () => {
		expect(
			getSourceWithoutQuery('s3://bublik-logs/uploads/ts/cfg-10:00:00/')
		).toBe('s3://bublik-logs/uploads/ts/cfg-10:00:00/');
	});

	it('keeps a source in a local logs base', () => {
		expect(getSourceWithoutQuery('file:///srv/bublik/logs/ts/run/')).toBe(
			'file:///srv/bublik/logs/ts/run/'
		);
	});

	it('drops the query and the fragment', () => {
		expect(
			getSourceWithoutQuery('https://logs.example/run/1/?force=true#top')
		).toBe('https://logs.example/run/1/');
	});
});

describe('getUploadedFileName', () => {
	it('gives the file name of a refused upload', () => {
		expect(getUploadedFileName('upload:te_logs.tar')).toBe('te_logs.tar');
	});

	it('gives nothing for a URL', () => {
		expect(getUploadedFileName('https://logs.example/run/1/')).toBeNull();
		expect(getUploadedFileName('s3://bublik-logs/uploads/run/')).toBeNull();
	});
});
