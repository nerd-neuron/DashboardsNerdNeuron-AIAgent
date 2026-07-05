#!/usr/bin/env bash
# Publish @cntyclub/agent-react to the public npm registry.
#
# Usage:
#   ./publish.sh [otp]
#
# Auth: set NPM_TOKEN in a local .env (gitignored) or pass an OTP argument.
set -euo pipefail

cd "$(dirname "$0")"

if [ -f .env ]; then
  # shellcheck disable=SC1091
  source .env
fi

if [ -n "${NPM_TOKEN:-}" ]; then
  export npm_config_//registry.npmjs.org/:_authToken="$NPM_TOKEN"
fi

OTP_ARG=""
if [ -n "${1:-}" ]; then
  OTP_ARG="--otp=$1"
fi

# pnpm (not npm) — npm publish ignores the publishConfig main/types/exports
# overrides, shipping src/ entry points that aren't in the tarball.
npm run build
# shellcheck disable=SC2086
pnpm publish --no-git-checks --access public $OTP_ARG

echo "Published $(node -p "require('./package.json').name")@$(node -p "require('./package.json').version")"
