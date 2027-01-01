# brief

A weekly, Turkish-language digest of what changed in React, Next.js, React Native, Expo, TypeScript, Bun and Hono, for developers who build on them: [brief.ilkerbalcilar.com](https://brief.ilkerbalcilar.com).

## Architecture

```mermaid
flowchart LR
    cron[systemd timer on the droplet] -->|workflow_dispatch| weekly[weekly.yml]
    weekly --> gh[GitHub API commits]
    gh --> filter[Noise filter]
    filter --> triage[Triage model]
    triage --> draft[Draft model]
    draft --> spaces[(DigitalOcean Spaces JSON)]
    weekly -->|calls| deploy[deploy.yml]
    spaces -->|public HTTPS| build[next build static export]
    deploy --> build
    build --> tunnel[Cloudflare Tunnel to the droplet]
```

Every Tuesday `weekly.yml` reads the last seven days of commits, keeps the notable changes with two model calls and publishes them as JSON to Spaces. `deploy.yml` then builds the static site from that public JSON, so a design change is a rebuild, not a new inference bill. Both sides validate every week against `lib/domain/brief.ts`.

## Getting started

Requires Docker only.

```sh
docker compose up --watch
```

This installs the dependencies inside the container and previews the pages on http://localhost:3000 with hot reload; changing `package.json` or `bun.lock` restarts it. The first run also installs the lefthook hooks of [`@jubstaa/config`](https://github.com/Jubstaaa/configs), which run in the container: ESLint and Prettier on the staged files before each commit, and `verify`, `audit` and alint before each push. If they are missing, install them with `docker compose run --rm dev bunx lefthook install`.

Run the pipeline in the same container:

```sh
docker compose run --rm dev bun run weekly -- --dry-run    # fetch and filter only, no model calls
docker compose run --rm dev bun run weekly                 # full run for the current week, publishes to Spaces
```

Run the same checks as CI with `docker compose run --rm dev bun run verify`. To add a repository, add one entry to `REPOS` in `lib/domain/repos.ts`, then check the dry run: the noise filter in `pipeline/filter.ts` is tuned to each repository's commit conventions.

A backfill passes both `--since` and `--until` as ISO date-times with an offset (`2026-07-21T06:00:00Z`). The window is at most 14 days and cannot end in the future; the week label is the Istanbul date it ends on.

### Environment

Copy `.env.example` to `.env` and fill in the keys; Compose passes it to the container. `lib/env.ts` validates every setting once; an empty value means the default.

| Variable                    | Needed for  | Notes                                                                                            |
| --------------------------- | ----------- | ------------------------------------------------------------------------------------------------ |
| `DO_INFERENCE_API_KEY`      | model calls | DigitalOcean Gradient model access key                                                           |
| `DO_INFERENCE_BASE_URL`     | model calls | defaults to `https://inference.do-ai.run/v1`                                                     |
| `GITHUB_TOKEN`              | GitHub API  | optional locally; without it you get 60 requests/hour                                            |
| `BRIEF_TRIAGE_MODEL`        | model calls | defaults to `glm-5.3-flash`; must support structured outputs                                     |
| `BRIEF_DRAFT_MODEL`         | model calls | defaults to `glm-5.3-flash`; must support structured outputs                                     |
| `BRIEF_LANGUAGE`            | model calls | output language, defaults to `Turkish`                                                           |
| `BRIEF_INPUT_USD_PER_MTOK`  | model calls | optional input price per million tokens; with both prices set, each week records `usage.costUsd` |
| `BRIEF_OUTPUT_USD_PER_MTOK` | model calls | optional output price per million tokens                                                         |
| `SPACES_KEY`                | publishing  | Spaces access key, scoped to the bucket                                                          |
| `SPACES_SECRET`             | publishing  | Spaces secret key                                                                                |
| `SPACES_BUCKET`             | both        | defaults to `brief-weekly`                                                                       |
| `SPACES_REGION`             | both        | defaults to `fra1`                                                                               |
| `SPACES_ENDPOINT`           | both        | defaults to the region's `digitaloceanspaces.com`                                                |
| `SPACES_PUBLIC_BASE_URL`    | both        | defaults to the bucket's public Spaces URL                                                       |
| `BRIEF_SITE_URL`            | build       | canonical site URL, defaults to `https://brief.ilkerbalcilar.com`                                |

## Deployment

`deploy.yml` builds `main` against the published JSON into an image (`Dockerfile`: the static export in an unprivileged nginx, `nginx.conf` with hashed `/_next/static/` cached for a year, HTML revalidated, the security headers on every response, `/404.html` for missing pages, `/up` for health checks), scans, pushes and attests it under the release tag `<commit sha>-<run id>-<attempt>`, then deploys that verified image with [Kamal 2](https://kamal-deploy.org) (`config/deploy.yml`) through the `image-tag` and `kamal` actions of [deploy-actions](https://github.com/Jubstaaa/deploy-actions); the `kamal` action holds a host-wide lock, so it never deploys at the same moment as another app on the droplet. The image is built on every deploy, not once per pull request, because its pages come from the archive as well as the code. Kamal starts the new container next to the old one and moves kamal-proxy, which the Cloudflare Tunnel reaches, once `/up` answers. Cloudflare caches the HTML at the edge until the next release: after a healthy deploy the `kamal` action purges `brief.ilkerbalcilar.com`. It runs as the `deploy` job of `ci.yml` after `check` on a push to `main` that changes the site (not workflows, Markdown, tests, the pipeline or the dev environment), as a job of `weekly.yml` after a week is published, and on manual dispatch. To roll back, run it with an earlier release tag from a deploy summary as `version`. Pull requests run the quality gate, an image build and scan and a Playwright smoke test of the main pages in Chromium, Firefox and WebKit at desktop and mobile sizes; after a successful deploy the same smoke test runs against the live site. Lighthouse audits the live site every Monday with the shared score assertions and opens an issue when it fails (`lighthouse.yml`).

The `brief-weekly` systemd timer on the droplet ([infra](https://github.com/Jubstaaa/infra/blob/main/scripts/README.md#scheduled-jobs)) dispatches `weekly.yml` on Tuesdays at 06:17 UTC (09:17 in Istanbul) and mails when the dispatch fails; `weekly.yml` has no `schedule` of its own, so a week is not published twice. The window ends at the latest Tuesday 09:00 Istanbul, so a late start is harmless. A new bucket needs one `bun run weekly` before the first deploy, because the build fails without a published week.

`weekly.yml` publishes the week, then calls `deploy.yml` as a job. Both callers pass the deploy secrets under their own names, and the deploy job, which runs in the `production` environment, receives that environment's values. A Sentry cron monitor (`brief-weekly`, project `brief`) gets a check-in from every generate run through `sentry monitor run` and alerts when a Tuesday run is missed or fails; it reads `SENTRY_DSN` from the folder `/brief` of the Infisical project `public-env`. Run it by hand with `gh workflow run weekly.yml --ref main`, adding `-f since=... -f until=...` for a backfill. A second run for a week replaces it, unless it skipped more projects or items than the published one; then it fails and the published week stays. A failed generate step (the AI SDK already retries each model call, an answer that does not match the schema is asked for again, and a model that rejects the request is replaced by `router:general`) opens or updates the "Weekly brief failed" issue, which the next successful run closes; a failed deploy opens "Production deploy failed", and the next successful deploy closes it.

A build error on the archive starts with the bucket key (`weeks/2026-11-17.json: ...`): fix or delete that object, then run `docker compose run --rm dev bun run weekly` or the weekly workflow so `index.json` is rebuilt. If only the deploy failed, use "Re-run failed jobs"; it does not call the model again.

The deploy job reads `DO_HOST` and `DO_KNOWN_HOSTS` from the Infisical project `droplet-deploy-ci`, shared by the apps on the droplet. `KAMAL_SSH_KEY` and `CLOUDFLARE_PURGE_TOKEN` are secrets of the `production` environment. The publishing secrets `DO_INFERENCE_API_KEY`, `SPACES_KEY` and `SPACES_SECRET` are secrets of the `weekly` environment.

## License

[MIT](LICENSE)
