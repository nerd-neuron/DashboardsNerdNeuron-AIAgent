#!/usr/bin/env bash
#
# DEPRECATED — publishing now runs on GitHub Actions via npm Trusted
# Publishing (OIDC): Actions tab -> "publish.yml" -> Run workflow.
# No npm token is involved there, and none should be created for this.
# This script is kept only as a local fallback and still needs a one-time
# code or a token, neither of which the new account is set up to use.
#
# Publish @momentumworld/agent-react to the public npm registry.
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

# Pack with pnpm (applies the publishConfig main/types/exports overrides so the
# tarball points at dist/), then publish the tarball with npm — npm's classic
# --otp flag also accepts 2FA recovery codes and works non-interactively,
# unlike pnpm publish which insists on an interactive browser flow.
npm run build
TARBALL="$(mktemp -d)/package.tgz"
pnpm pack --out "$TARBALL" >/dev/null
# shellcheck disable=SC2086
npm publish "$TARBALL" --access public $OTP_ARG

echo "Published $(node -p "require('./package.json').name")@$(node -p "require('./package.json').version")"
