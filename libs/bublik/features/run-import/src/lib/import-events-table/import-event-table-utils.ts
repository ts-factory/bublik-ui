/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { config } from '@/bublik/config';
import { Severity } from '@/shared/types';

export const getSeverityBgColor = (severity: Severity) => {
	const colorMap = new Map<Severity, string>([
		[Severity.DEBUG, 'bg-badge-6'],
		[Severity.ERROR, 'bg-badge-5 text-text-unexpected'],
		[Severity.WARNING, 'bg-bg-warning text-white']
	]);

	return colorMap.get(severity) ?? 'bg-badge-0';
};

/**
 * The URL a browser can open for a run source.
 *
 * Runs uploaded to S3 have `s3://bucket/key` sources, which Bublik serves
 * (as a directory listing for a run's folder) at `api/v2/logs/s3/bucket/key`.
 * Runs in a directory Bublik owns have `file:///path` sources, served at
 * `api/v2/logs/local/path`. Both are the mapping the backend's `browser_url`
 * makes. Other URLs are returned as they are.
 */
export const getSourceBrowserUrl = (url: string): string => {
	const s3 = /^s3:\/\/([^/]+)\/(.*)$/.exec(url);
	if (s3) {
		const [, bucket, key] = s3;
		const path = [bucket, ...key.split('/')].map(encodeURIComponent).join('/');

		return `${config.baseUrlApi}/logs/s3/${path}`;
	}

	const local = /^file:\/\/\/(.*)$/.exec(url);
	if (local) {
		const path = local[1].split('/').map(encodeLocalSegment).join('/');

		return `${config.baseUrlApi}/logs/local/${path}`;
	}

	return url;
};

/** A path segment of a `file://` URL may be percent-encoded already */
const encodeLocalSegment = (segment: string): string => {
	try {
		return encodeURIComponent(decodeURIComponent(segment));
	} catch {
		return encodeURIComponent(segment);
	}
};

/**
 * A run source without its query and fragment, as it is shown.
 *
 * It is cut as text: `new URL(url).origin` is "null" for `s3://` and
 * `file://` URLs, so a URL put together from its parts loses the bucket.
 */
export const getSourceWithoutQuery = (url: string): string =>
	url.replace(/[?#].*$/, '');

const UPLOAD_SOURCE_PREFIX = 'upload:';

/**
 * The name of the uploaded file an import was started with.
 *
 * An upload refused by the server's checks is listed with the source
 * `upload:<file name>`: nothing was stored, so there is no URL to open.
 * `null` for any other source.
 */
export const getUploadedFileName = (url: string): string | null =>
	url.startsWith(UPLOAD_SOURCE_PREFIX)
		? url.slice(UPLOAD_SOURCE_PREFIX.length)
		: null;
