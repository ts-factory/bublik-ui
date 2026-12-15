/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */

import { randomUUID } from 'node:crypto';

import { defineConfig, HttpProxy, loadEnv, Plugin, ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import svgr from 'vite-plugin-svgr';

const createRequestLogger =
	(domain: string) => (proxy: HttpProxy.Server, _options: ProxyOptions) => {
		proxy.on('error', (err, _req, _res) => {
			console.log(`[${domain}] Error:`, err);
		});
		proxy.on('proxyReq', (proxyReq, req, _res) => {
			console.log(`[${domain}] Request:`, req.method, req.url);
		});
		proxy.on('proxyRes', (proxyRes, req, _res) => {
			console.log(`[${domain}] Response:`, proxyRes.statusCode, req.url);
		});
	};

/**
 * Gives every build an id, compiled into the bundle as `__BUILD_ID__` and
 * written to `version.json` next to `index.html`, so that an open tab can
 * tell when a newer build has been deployed.
 */
function buildVersion(): Plugin {
	const buildId = randomUUID();

	return {
		name: 'bublik-build-version',
		config(_config, { command }) {
			return {
				define: {
					__BUILD_ID__: JSON.stringify(command === 'build' ? buildId : 'dev')
				}
			};
		},
		generateBundle() {
			this.emitFile({
				type: 'asset',
				fileName: 'version.json',
				source: `${JSON.stringify({ buildId })}\n`
			});
		}
	};
}

/** `<base>` as `index.html` has it in the sources */
const SOURCE_BASE_TAG = '<base href="/" />';

/**
 * `<base>` of a build that is not tied to a path. It names the path of a
 * deployment at the site root, so such a deployment needs nothing more. Any
 * other deployment replaces this exact tag with its own path when it serves
 * `index.html`, so web server configs depend on its spelling.
 */
const RELOCATABLE_BASE_TAG = '<base href="/v2/" />';

/**
 * Lets one build be served at any path.
 *
 * With a relative `base` every file refers to the others relative to itself,
 * and only `index.html` has to know where the app is: its relative links are
 * resolved against `<base href>`, and the app reads its path from there too
 * (see `resolveBasePath`).
 */
function relocatableBase(): Plugin {
	let isRelative = false;

	return {
		name: 'bublik-relocatable-base',
		configResolved(config) {
			isRelative = config.command === 'build' && !config.base.startsWith('/');
		},
		transformIndexHtml(html) {
			if (!isRelative) return html;

			if (!html.includes(SOURCE_BASE_TAG)) {
				throw new Error(`index.html must contain ${SOURCE_BASE_TAG}`);
			}

			return html.replace(SOURCE_BASE_TAG, RELOCATABLE_BASE_TAG);
		}
	};
}

export default defineConfig(({ mode, command }) => {
	let env: Record<string, string> = {};
	if (mode === 'development') {
		// You need to run `pnpm start again if you change env to load it correctly`
		env = loadEnv(mode, process.cwd(), '');
	}

	const URL_PREFIX = env.URL_PREFIX?.replace('/v2', '') ?? '';
	const DJANGO_TARGET = env.BUBLIK_UI_DEV_BACKEND_TARGET;
	const LOGS_TARGET = env.BUBLIK_UI_DEV_LOGS_TARGET;

	// Derived
	const API_PATHNAME = `${URL_PREFIX}/api/v2`;
	const AUTH_PATHNAME = `${URL_PREFIX}/auth`;
	const PERFORMANCE_CHECK_PATHNAME = `${URL_PREFIX}/url_shortner`;
	const URL_SHORT_PATHNAME = `${URL_PREFIX}/performance_check`;
	const EXTERNAL_PATHNAME = `${URL_PREFIX}/external`;

	return {
		root: __dirname,
		// A build is relative unless `--base` names the path to build for
		...(command === 'build' ? { base: './' } : {}),
		server: {
			port: 4200,
			host: 'localhost',
			proxy: {
				[API_PATHNAME]: {
					target: DJANGO_TARGET,
					changeOrigin: true,
					secure: false,
					configure: createRequestLogger('API')
				},
				[AUTH_PATHNAME]: {
					target: DJANGO_TARGET,
					changeOrigin: true,
					secure: false,
					configure: createRequestLogger('AUTH')
				},
				[URL_SHORT_PATHNAME]: {
					target: DJANGO_TARGET,
					changeOrigin: true,
					secure: false,
					configure: createRequestLogger('URL_SHORT')
				},
				[PERFORMANCE_CHECK_PATHNAME]: {
					target: DJANGO_TARGET,
					changeOrigin: true,
					secure: false,
					configure: createRequestLogger('PERFORMANCE')
				},
				[EXTERNAL_PATHNAME]: {
					target: LOGS_TARGET,
					changeOrigin: true,
					secure: false,
					followRedirects: true,
					rewrite: (path: string) => {
						const externalUrl = new URL(
							path,
							'http://localhost'
						).searchParams.get('url');

						if (!externalUrl) {
							throw new Error(`[PROXY] externalUrl not found: ${path}`);
						}

						console.log(`[PROXY] Rewrite path: ${path}`);
						console.log(`[PROXY] External URL: ${externalUrl}`);

						const { pathname, search } = new URL(externalUrl);

						return `${pathname}${search}`;
					}
				}
			}
		},
		optimizeDeps: { include: ['react/jsx-runtime'] },
		plugins: [
			react(),
			nxViteTsPaths(),
			svgr({ svgrOptions: { ref: true } }),
			buildVersion(),
			relocatableBase()
		],
		publicDir: './src/public',

		build: {
			outDir: '../../dist/apps/bublik',
			reportCompressedSize: true,
			commonjsOptions: { transformMixedEsModules: true },
			rollupOptions: {
				output: {
					manualChunks: {
						echarts: ['echarts'],
						react: ['react', 'react-dom', 'react-router-dom'],
						monaco: ['monaco-editor', '@monaco-editor/react'],
						shiki: ['react-shiki'],
						prettier: ['prettier', 'prettier/parser-babel'],
						reactJsonView: ['react-json-view']
					}
				}
			}
		},

		// Uncomment this if you are using workers.
		// worker: {
		//  plugins: [
		//    viteTsConfigPaths({
		//      root: '../../',
		//    }),
		//  ],
		// },

		test: {
			reporters: ['default'],
			coverage: {
				reportsDirectory: '../../coverage/apps/bublik',
				provider: 'v8'
			},
			globals: true,
			environment: 'jsdom',
			include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}']
		}
	};
});
