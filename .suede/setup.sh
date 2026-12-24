#!/bin/sh
# Prepares a clean runner for suede-ci, ubuntu-latest on GitHub or almalinux10
# on Tangled: Node 24.x, the pnpm that package.json#packageManager names, the
# locked dependencies, and the headless Chromium that the client Vitest project
# launches.
set -eu

# almalinux10 lacks the libraries Chromium links to, and Playwright's
# --with-deps knows only apt. The tests measure text, so they need a font too.
if command -v dnf > /dev/null; then
    sudo -n dnf install -y -q --setopt=install_weak_deps=False \
        alsa-lib at-spi2-atk libXcomposite libXdamage libXrandr libxkbcommon \
        mesa-libgbm nss fontconfig dejavu-sans-fonts
fi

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
