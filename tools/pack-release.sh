#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 OKTET LTD
#
# Builds the UI once and packs it for a release:
#
#   dist/release/bublik-ui.tar.gz             the app, without source maps
#   dist/release/bublik-ui-sourcemaps.tar.gz  its source maps
#   dist/release/*.sha256                     checksums, for `sha256sum -c`
#
# Both archives hold one `bublik-ui/` directory, so the source maps land next
# to their files when unpacked into the same place. The build is not tied to
# a path: see `relocatableBase` in apps/bublik/vite.config.mts.
set -euo pipefail

cd "$(dirname "$0")/.."

VERSION="${1:-$(node -p "require('./package.json').version")}"
BUILD_DIR="dist/apps/bublik"
OUT_DIR="dist/release"
NAME="bublik-ui"

rm -rf "$BUILD_DIR" "$OUT_DIR"
mkdir -p "$OUT_DIR/app" "$OUT_DIR/maps/$NAME"

pnpm exec nx run bublik:build --sourcemap=true --skip-nx-cache

cp -R "$BUILD_DIR" "$OUT_DIR/app/$NAME"
echo "v${VERSION#v}" > "$OUT_DIR/app/$NAME/VERSION"

(
	cd "$OUT_DIR/app/$NAME"
	find . -name '*.map' -type f | while IFS= read -r map; do
		mkdir -p "../../maps/$NAME/$(dirname "$map")"
		mv "$map" "../../maps/$NAME/$map"
	done
)

tar -C "$OUT_DIR/app" -czf "$OUT_DIR/$NAME.tar.gz" "$NAME"
tar -C "$OUT_DIR/maps" -czf "$OUT_DIR/$NAME-sourcemaps.tar.gz" "$NAME"
rm -rf "$OUT_DIR/app" "$OUT_DIR/maps"

(
	cd "$OUT_DIR"
	for archive in *.tar.gz; do
		if command -v sha256sum >/dev/null; then
			sha256sum "$archive" > "$archive.sha256"
		else
			shasum -a 256 "$archive" > "$archive.sha256"
		fi
	done
	ls -lh
)
