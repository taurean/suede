#!/bin/sh
# Prepares a clean ubuntu-latest runner for suede-ci: Node 24.x, the pnpm that
# package.json#packageManager names, the locked dependencies, and the headless
# Chromium that the client Vitest project launches.
set -eu

NODE_VERSION=24.22.0
PNPM_VERSION=10.6.0

if ! command -v node > /dev/null || ! node --version | grep -q '^v24\.'; then
    name="node-v${NODE_VERSION}-linux-x64"
    url="https://nodejs.org/dist/v${NODE_VERSION}/${name}.tar.xz"
    echo "Installing Node ${NODE_VERSION} from ${url}"
    curl -fsSL "$url" | tar -xJ -C "$RUNNER_TEMP"
    bin="$RUNNER_TEMP/$name/bin"
    echo "$bin" >> "$GITHUB_PATH"
    PATH="$bin:$PATH"
fi

prefix="$RUNNER_TEMP/pnpm"
npm install --global --prefix "$prefix" "pnpm@${PNPM_VERSION}"
echo "$prefix/bin" >> "$GITHUB_PATH"
PATH="$prefix/bin:$PATH"

pnpm install --frozen-lockfile
node_modules/.bin/playwright install --only-shell chromium

node --version
pnpm --version
