# brief

A weekly digest of what changed in React, Next.js, React Native and Expo — [brief.ilkerbalcilar.com](https://brief.ilkerbalcilar.com)

I wanted to keep up with these repos without scrolling GitHub every few days, and
release notes were not enough: React ships releases rarely, so a release-driven digest says
"nothing new" for weeks while dozens of meaningful commits land. This reads the commit
history instead.

Every Tuesday it pulls the last seven days of commits, drops the noise, has a model pick out
what mattered, and builds a static site. The pages are in Turkish; everything else is in
English.

## Architecture

```mermaid
flowchart LR
    cron[GitHub Actions schedule] --> weekly[weekly.yml]
    weekly --> gh[GitHub API commits]
    gh --> filter[Noise filter]
    filter --> triage[Triage model]
    triage --> draft[Draft model]
    draft --> spaces[(DigitalOcean Spaces JSON)]
    weekly -->|dispatch| deploy[deploy.yml]
    spaces -->|public HTTPS| build[next build static export]
    deploy --> build
    build --> tunnel[Cloudflare Tunnel to the droplet]
```

The weekly run reads the last seven days of commits, keeps the notable changes with two model calls and publishes them as JSON. The site is a static export built from that JSON, so a design change is a rebuild, not a new inference bill.

- Commits, not releases: React releases rarely, so a release-driven digest says nothing for weeks.
- Publishing needs write keys; the build reads public objects over HTTPS with no credentials.
- Neither side trusts the bucket: `publish` and `next build` validate every week against `lib/domain/brief.ts`, and an invalid or missing week fails the build. A new bucket needs one `bun run weekly` before the first deploy.
- Every model call goes through the Vercel AI SDK with a zod schema and `json_object`, so one path serves every model, DigitalOcean routers included. A pinned model that answers 404 falls back once to `router:general`.
- A GitHub `schedule` starts the run on Tuesdays at 06:17 UTC, 09:17 in Istanbul, which has no daylight saving time. The window ends at the latest Tuesday 09:00 Istanbul, so a late start is harmless; a run before 09:00 would publish the previous week again. GitHub turns the schedule off after 60 days without activity in a public repository; merged Renovate pull requests count as activity, and the Actions tab re-enables it.

## Getting started

Requires Docker only.

```sh
docker compose up --watch
```

This installs the dependencies inside the container and previews the pages on http://localhost:3000 with hot reload; changing `package.json` or `bun.lock` restarts it. The first run also installs the lefthook hooks of [`@jubstaa/config`](https://github.com/Jubstaaa/configs), which run in the container: ESLint and Prettier on the staged files before each commit, and `typecheck` before each push. If they are missing, install them with `docker compose run --rm dev bunx lefthook install`.

Run the pipeline in the same container:

```sh
docker compose run --rm dev bun run weekly -- --dry-run    # fetch and filter only, no model calls
docker compose run --rm dev bun run weekly                 # full run for the current week, publishes to Spaces
```

A backfill passes both `--since` and `--until` as ISO date-times with an offset (`2026-07-21T06:00:00Z`). The window is at most 14 days and cannot end in the future; the week label is the Istanbul date it ends on.

### Environment

Copy `.env.example` to `.env` and fill in the keys; Compose passes it to the container.

| Variable                 | Needed for  | Notes                                                             |
| ------------------------ | ----------- | ----------------------------------------------------------------- |
| `DO_INFERENCE_API_KEY`   | model calls | DigitalOcean Gradient model access key                            |
| `DO_INFERENCE_BASE_URL`  | model calls | defaults to `https://inference.do-ai.run/v1`                      |
| `GITHUB_TOKEN`           | GitHub API  | optional locally; without it you get 60 requests/hour             |
| `BRIEF_TRIAGE_MODEL`     | model calls | defaults to `router:general`                                      |
| `BRIEF_DRAFT_MODEL`      | model calls | defaults to `router:writing`                                      |
| `BRIEF_LANGUAGE`         | model calls | output language, defaults to `Turkish`                            |
| `SPACES_KEY`             | publishing  | Spaces access key, scoped to the bucket                           |
| `SPACES_SECRET`          | publishing  | Spaces secret key                                                 |
| `SPACES_BUCKET`          | both        | defaults to `brief-weekly`                                        |
| `SPACES_REGION`          | both        | defaults to `fra1`                                                |
| `SPACES_ENDPOINT`        | both        | defaults to the region's `digitaloceanspaces.com`                 |
| `SPACES_PUBLIC_BASE_URL` | both        | defaults to the bucket's public Spaces URL                        |
| `BRIEF_SITE_URL`         | build       | canonical site URL, defaults to `https://brief.ilkerbalcilar.com` |

## Development

```sh
docker compose run --rm dev bun run verify
```

`verify` runs format check, lint, typecheck, test, knip, jscpd, depcruise and build, in the order of the CI quality gate. Each step is also its own script, for example `docker compose run --rm dev bun test`. Lighthouse needs a browser and runs in CI on pull requests that change the site.

To add a repository, add one entry to `REPOS` in `lib/domain/repos.ts`, then check `docker compose run --rm dev bun run weekly -- --dry-run`: the noise filter in `pipeline/filter.ts` is tuned to each repository's commit conventions.

## Deployment

`deploy.yml` runs CI on the pushed commit, then builds `main` against the published JSON into an image (`Dockerfile`: the static export in an unprivileged nginx, `nginx.conf` with hashed `/_next/static/` cached for a year, HTML revalidated, the security headers on every response, `/404.html` for missing pages, `/up` for health checks), scans, pushes and attests it under the release tag `<commit sha>-<run id>-<attempt>`, then deploys that verified image with [Kamal 2](https://kamal-deploy.org) (`config/deploy.yml`) through the `image-tag` and `kamal` actions of [deploy-actions](https://github.com/Jubstaaa/deploy-actions); the `kamal` action holds a host-wide lock, so it never deploys at the same moment as another app on the droplet. The image is built on every deploy, not once per pull request, because its pages come from the archive as well as the code. Kamal starts the new container next to the old one and moves kamal-proxy, which the Cloudflare Tunnel reaches, once `/up` answers. Cloudflare caches the HTML at the edge until the next release: after a healthy deploy the `kamal` action purges `brief.ilkerbalcilar.com`. It runs on every push to `main`, on manual dispatch and after `weekly.yml` publishes a week. To roll back, run it with an earlier release tag from a deploy summary as `version`. Pull requests run the quality gate, an image build and scan, Lighthouse CI and a Playwright smoke test of the main pages in Chromium, Firefox and WebKit at desktop and mobile sizes; after a successful deploy the same smoke test runs against the live site.

`weekly.yml` publishes the week, then dispatches `deploy.yml` and waits for it, because the deploy secrets live in the `production` environment that a called workflow does not receive. Run it by hand with `gh workflow run weekly.yml --ref main`, adding `-f since=... -f until=...` for a backfill. A failed generate step retries once, then opens or updates the "Weekly brief failed" issue, which the next successful run closes; a failed deploy opens "Production deploy failed", and the next successful deploy closes it.

A build error on the archive starts with the bucket key (`weeks/2026-11-17.json: ...`): fix or delete that object, then run `docker compose run --rm dev bun run weekly` or the weekly workflow so `index.json` is rebuilt. If only the deploy failed, use "Re-run failed jobs"; it does not call the model again.

The deploy secrets are secrets of the `production` environment, under the names every droplet app uses: `DO_HOST`, `DO_KNOWN_HOSTS`, `KAMAL_SSH_KEY` and `CLOUDFLARE_PURGE_TOKEN`. The publishing secrets `DO_INFERENCE_API_KEY`, `SPACES_KEY` and `SPACES_SECRET` are secrets of the `weekly` environment.

## Sponsorship

The site runs on a small box and the weekly brief costs a few cents of inference, so this is
cheap to keep alive — but not free. If it saves you a scroll through four commit logs every
week, you can support it on
[GitHub Sponsors](https://github.com/sponsors/Jubstaaa) or
[Buy Me a Coffee](https://buymeacoffee.com/jubstaa).

## License

[MIT](LICENSE)
