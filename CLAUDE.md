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

### What actually works today: a web login, then a web-authenticated publish

Verified on 0.38.0 (2026-09-24). The Actions route below is the intended one and
**does not work yet** — see why under it — so this is the release procedure until
the trusted publisher has been configured once on npmjs.com.

Three facts decide the shape of it:

- `~/.npmrc` on the release Mac holds a **dead token** (`npm whoami` → 401) and
  `auth-type=legacy`. With that file in play `npm publish` uses the dead token, gets a
  `404 PUT` (npm's "no permission" on a scoped package) and never offers a web login.
  Don't edit that file — other tools read it. Point npm at an empty config instead.
- **npm 11 runs the browser login only for `npm login`**, not inside `publish`. With no
  token at all, `publish --auth-type=web` just says `ENEEDAUTH`. So log in first.
- Both commands print a URL and then **wait** for the approval. Run them under a pty
  (`script`), in the background, logging to a file, and watch the file for the URL — a
  foreground call blocks with nothing on screen, and the person you need to open the
  link sees you doing nothing.

```sh
pnpm install --frozen-lockfile
pnpm typecheck && pnpm build
pnpm pack --out ./package.tgz          # pnpm, NOT npm — only pnpm applies publishConfig

CFG=$(mktemp)                          # an empty userconfig: the dead ~/.npmrc token stays out of it
NPM_CONFIG_USERCONFIG=$CFG script -q /dev/null npm login --auth-type=web --registry=https://registry.npmjs.org/
#   → prints  https://www.npmjs.com/login?next=/login/cli/<id>  and waits.
#     Hand it to the owner; they sign in as `hellomomentum` (passkey). Then `npm whoami` names them.
NPM_CONFIG_USERCONFIG=$CFG script -q /dev/null npm publish ./package.tgz --access public --auth-type=web
#   → prints  https://www.npmjs.com/auth/cli/<id>  (the 2FA step) and waits. Same person approves.
#     Success line:  + @momentumworld/agent-react@<version>
rm package.tgz                         # untracked and NOT gitignored here
```

If you are an agent: start each of the two commands with `run_in_background`
redirecting to a log, and a second background `until grep -q 'npmjs.com/' <log>`
that prints the URL when it lands; give the user the URL; wait for the completion
notification; then check the registry. **Never** hide the URL behind a filter that
does not match `Authenticate your account at` / `Login at`.

`pnpm pack` matters: `publishConfig` repoints `main`/`module`/`types`/`exports`
at `dist/`, and **npm does not apply those overrides — only pnpm does**. Packing
with npm would publish a tarball resolving to `src/`.

After `+ @momentumworld/agent-react@<version>` the registry 404s that version for a
few minutes (`registry.npmjs.org/@momentumworld%2fagent-react/<version>`); poll it
until 200 before bumping a consumer. `dist-tags.latest` flips at the same time.

In a consuming app, `pnpm add @momentumworld/agent-react@<version>` adds a
`minimumReleaseAgeExclude` line to `pnpm-workspace.yaml` for a version this young
— commit it (the office already carries one per release).

### The intended release: GitHub Actions, no credentials anywhere — once it is set up

1. Bump `version` in `package.json`, commit, push to `main`.
2. Actions → **Publish to npm** (`.github/workflows/publish.yml`) → Run workflow.
   (Dispatchable from a shell with `POST /repos/Momentumos/DashboardsCountryClub-AIAgent/actions/workflows/publish.yml/dispatches {"ref":"main"}`
   and the GitHub token `git credential fill` returns — it has the `workflow` scope.)

npm **Trusted Publishing (OIDC)** is meant to authenticate the run: `permissions:
id-token: write` on a GitHub-hosted runner, no secret of any kind. Provenance is
off on purpose — npm cannot attest it from a private repository.

**It fails with `ENEEDAUTH` today** because no trusted publisher is configured for
this package on npmjs.com — 0.37.0 and 0.38.0 were both published by hand. To make
this route work, the owner configures it once: npmjs.com → package → Settings →
**Trusted Publisher**: org `Momentumos`, repo `DashboardsCountryClub-AIAgent`,
workflow `publish.yml`, environment blank. From then on step 2 is the whole release
and no link needs approving.

**Never** create an npm access token, put `NPM_TOKEN` in a `.env`, use
`NODE_AUTH_TOKEN`, run `npm login` inside Actions, or spend a 2FA recovery code.
Granular tokens cannot publish at all, whatever their bypass-2FA setting — that
is what the old `403`s were. 2FA on `hellomomentum` is a **passkey**, so there is
no 6-digit code to type anywhere in either route.

### Releasing alongside the kit

This package peer-depends on `@momentumworld/ui-react`. When both change, the
kit ships first — `pnpm install` here cannot resolve a kit version that is not
on npm yet, so the lockfile (and therefore CI) stays broken until it is.

## Repo

- `github.com/Momentumos/DashboardsCountryClub-AIAgent`, branch `main`, private.
- `publish.sh` is a deprecated local fallback, kept for reference only.
- Commit trailer: `Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>`.
