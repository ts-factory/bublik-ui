/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { it, describe, expect } from 'vitest';
import { constructUrl, resolveBasePath } from './utils';
describe('constructUrl', () => {
	it('should return correct url', () => {
		const subdirectory = '/prefix';
		expect(constructUrl(subdirectory)).toEqual({
			baseUrl: '/prefix/v2',
			baseUrlApi: '/prefix/api/v2',
			oldBaseUrl: 'http://localhost:3000/prefix',
			rootUrl: '/prefix'
		});
	});
	it('should throw error if subdirectory does not starts with /', () => {
		const subdirectory = 'prj/test/net/bublik';
		expect(() => constructUrl(subdirectory)).toThrow();
	});
	it('should throw error if subdirectory ends with /', () => {
		const subdirectory = '/prefix/';
		expect(() => constructUrl(subdirectory)).toThrow();
	});
	it('should return correct url if subdirectory is empty', () => {
		const subdirectory = '';
		expect(constructUrl(subdirectory)).toEqual({
			baseUrl: '/v2',
			baseUrlApi: '/api/v2',
			oldBaseUrl: 'http://localhost:3000',
			rootUrl: ''
		});
	});
	it('should handle `/` subdirectory', () => {
		const subdirectory = '/';
		expect(constructUrl(subdirectory)).toEqual({
			baseUrl: '/v2',
			baseUrlApi: '/api/v2',
			oldBaseUrl: 'http://localhost:3000',
			rootUrl: ''
		});
	});
	it('should handle `/v2` subdirectory', () => {
		const subdirectory = '/v2';
		expect(constructUrl(subdirectory)).toEqual({
			baseUrl: '/v2',
			baseUrlApi: '/api/v2',
			oldBaseUrl: 'http://localhost:3000',
			rootUrl: ''
		});
	});
	it('should handle `/test/v2` subdirectory', () => {
		const subdirectory = '/test/v2';
		expect(constructUrl(subdirectory)).toEqual({
			baseUrl: '/test/v2',
			baseUrlApi: '/test/api/v2',
			oldBaseUrl: 'http://localhost:3000/test',
			rootUrl: '/test'
		});
	});
});

describe('resolveBasePath', () => {
	it('should keep the path a build was made for', () => {
		expect(resolveBasePath('/prefix/v2', 'http://localhost/other/v2/')).toBe(
			'/prefix/v2'
		);
		expect(resolveBasePath('/prefix/v2/', 'http://localhost/')).toBe(
			'/prefix/v2'
		);
	});
	it('should take the path of a relative build from the document base', () => {
		expect(resolveBasePath('./', 'http://localhost/v2/')).toBe('/v2');
		expect(resolveBasePath('./', 'http://localhost/bublik/test/v2/')).toBe(
			'/bublik/test/v2'
		);
		expect(resolveBasePath('', 'http://localhost/bublik/v2')).toBe(
			'/bublik/v2'
		);
	});
	it('should return an empty path for the root', () => {
		expect(resolveBasePath('/', 'http://localhost/')).toBe('');
		expect(resolveBasePath('./', 'http://localhost/')).toBe('');
	});
	it('should give a path constructUrl accepts', () => {
		const basePath = resolveBasePath('./', 'http://localhost:3000/prefix/v2/');

		expect(constructUrl(basePath).rootUrl).toBe('/prefix');
		expect(constructUrl(basePath).baseUrl).toBe('/prefix/v2');
	});
});
