# CLAUDE.md

## What this is

`@momentumworld/agent-react` — the embeddable AI agent chat widget for Country
Club dashboards: floating button, popup panel, fullscreen Agent Mode, MCP tool
approvals, paginated result tables, and the on-screen spotlight.

Built **exclusively** on `@momentumworld/ui-react`. Every visual comes from the
kit and from the host app's design tokens; this package ships no theme of its own.

- Build: `pnpm build` (tsup for the bundle, `tsc -p tsconfig.build.json` for the
  declarations — tsup's isolated DTS compile mis-resolves the kit's `@base-ui/react`
  subpath types).
- Check: `pnpm typecheck`. There is no test suite; typecheck + build is the gate.
- The kit is an `external` in `tsup.config.ts` and a `paths` entry in
  `tsconfig.json`. If the kit's package name ever changes again, both must move
  with it, along with every `src/` import.

## Publishing to npm

Published as **`@momentumworld/agent-react`** from the `@momentumworld` npm org.
The manifest name is already the published name — there is no scope swap here
(unlike the UI kit).

Releases up to 0.36.5 went to `@cntyclub/agent-react`. That package is still on
npm and **must not be unpublished** — apps that have not migrated still resolve
it. New releases go only to `@momentumworld`.

### The normal release: GitHub Actions, no credentials anywhere

1. Bump `version` in `package.json`, commit, push to `main`.
2. Actions → **Publish to npm** (`.github/workflows/publish.yml`) → Run workflow.

npm **Trusted Publishing (OIDC)** authenticates the run: `permissions: id-token:
write` on a GitHub-hosted runner, no secret of any kind. Provenance is off on
purpose — npm cannot attest it from a private repository.

**Never** create an npm access token, put `NPM_TOKEN` in a `.env`, use
`NODE_AUTH_TOKEN`, run `npm login` inside Actions, or spend a 2FA recovery code.
Granular tokens cannot publish at all, whatever their bypass-2FA setting — that
is what the old `403`s were.

### Manual publish — only to bootstrap a package name that does not exist yet

A trusted publisher cannot be configured for a package npm has never seen
(`npm trust`: *"The package you're configuring must already exist"*), so the very
first version of a new name is pushed by hand, once:

```sh
pnpm install --frozen-lockfile
pnpm typecheck && pnpm build
pnpm pack --out ./package.tgz     # pnpm, NOT npm — only pnpm applies publishConfig
npm publish ./package.tgz --access public --auth-type=web
rm package.tgz                    # untracked and NOT gitignored here
```

`pnpm pack` matters: `publishConfig` repoints `main`/`module`/`types`/`exports`
at `dist/`, and **npm does not apply those overrides — only pnpm does**. Packing
with npm would publish a tarball resolving to `src/`.

2FA on `hellomomentum` is a **passkey**, so there is no 6-digit code to type.
`--auth-type=web` makes npm print a `npmjs.com/auth/cli/<id>` URL and wait — open
it and approve with Touch ID.

**If you are an agent, or anything else without a TTY**, npm prints that URL and
exits `1` immediately, spending it. Run the publish under a pty so npm actually
waits:

```sh
script -q /dev/null npm publish ./package.tgz --access public --auth-type=web
```

Then give the URL to the user and poll
`registry.npmjs.org/@momentumworld%2fagent-react/<version>` until it returns 200.
The aggregate packument 404s for a few minutes after a first publish — that is
CDN lag, not a failure; `npm access get status` is authoritative meanwhile.

Afterwards, configure the trusted publisher once on npmjs.com (package →
Settings → Trusted Publisher): org `Momentumos`, repo
`DashboardsCountryClub-AIAgent`, workflow `publish.yml`, environment blank.
Every release after that goes through Actions.

### Releasing alongside the kit

This package peer-depends on `@momentumworld/ui-react`. When both change, the
kit ships first — `pnpm install` here cannot resolve a kit version that is not
on npm yet, so the lockfile (and therefore CI) stays broken until it is.

## Repo

- `github.com/Momentumos/DashboardsCountryClub-AIAgent`, branch `main`, private.
- `publish.sh` is a deprecated local fallback, kept for reference only.
- Commit trailer: `Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>`.
