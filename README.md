# brief

A weekly digest of what changed in React, Next.js, React Native and Expo — [brief.ilkerbalcilar.com](https://brief.ilkerbalcilar.com)

I wanted to keep up with these repos without scrolling GitHub every few days, and
release notes were not enough: React ships releases rarely, so a release-driven digest says
"nothing new" for weeks while dozens of meaningful commits land. This reads the commit
history instead.

Every Tuesday it pulls the last seven days of commits, drops the noise, has a model pick out
what mattered, and builds a static site. The pages are in Turkish; everything else is in
English.

## Getting started

```bash
bun install

bun run generate -- --dry-run    # fetch and filter only, no model calls
bun run generate                 # full run for the current week → publishes to Spaces
bun run generate -- --since=2026-07-21T06:00:00Z --until=2026-07-28T06:00:00Z   # backfill

bun run dev                      # preview the pages locally
bun run build                    # static export → out/
bun run lighthouse               # Lighthouse CI against out/ (after a build)

bun test
bun run lint
bun run type-check
```

`--dry-run` is the fast loop for tuning the noise filter: it shows what survived without
spending a token.

`--since` and `--until` take ISO date-times with seconds and a `Z` or `±HH:MM` offset
(`2026-07-21T06:00:00Z`, `2026-07-21T09:00:00+03:00`) and are stored in UTC. A backfill passes both
together; leaving both out runs the current week. The window may be at most
14 days and cannot end in the future. The week label is always the Istanbul date the window
ends on; `--week` is optional and only has to match it, so a typo cannot overwrite another
week's file.

### Environment

Copy `.env.example` to `.env` and fill in the keys; Bun and Next.js load it automatically.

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

### Model calls

Every call goes through `complete` in `pipeline/inference/client.ts`: the Vercel AI SDK (`ai` with `@ai-sdk/openai-compatible`) `generateText` with `Output.object({ schema })`. The zod schema validates the answer, `extractJsonMiddleware` strips code fences, and the SDK retries rate limits and server errors with backoff. The request asks for `json_object`, never provider-side `json_schema`, so one code path serves every model, including DigitalOcean's model routers.

By default triage uses `router:general` and drafting uses `router:writing`, which DigitalOcean resolves to a current model. Set `BRIEF_TRIAGE_MODEL` or `BRIEF_DRAFT_MODEL` to pin a model. When a pinned model answers `404 model not found`, the call is retried once with `router:general` and a warning names the model that was dropped.

## How it works

```
commits     GitHub API — previous Tuesday 00:00 → this Tuesday 00:00 (UTC+3)
   ↓
filter      drops canary bumps, chore/docs/test/ci, dependabot, React sync commits and
   ↓         flake fixes; deduplicates repeated PR numbers
triage      ~110 titles in, the 9 most notable changes plus themes out
   ↓
enrich      PR body and changed-file list for the picked pull requests
   ↓
draft       per change: what it does, and what it means in practice
   ↓
publish     weeks/<week>.json + index.json → DigitalOcean Spaces
   ↓
next build  reads the published JSON over HTTPS, validates it, static export → out/
```

Model output lives as JSON in a Spaces bucket, and the pages are generated from it. Changing
the design later means re-running `next build`, not paying for inference again.

The split is deliberate: publishing needs write credentials, but the objects are public-read,
so `next build` fetches them over plain HTTPS with no credentials at all.

Neither side trusts the bucket. `index.json` and every week it lists are checked against the
schema in `lib/domain/brief.ts` (dates, item kinds, `https://github.com` links only), and a missing or
invalid file fails the build instead of deploying a site with weeks missing, so a brand-new
bucket needs one `bun run generate` before the first deploy. `publish` checks the new week and
every stored week before it writes anything.

When a build or a weekly run fails on the archive, the error starts with the bucket key
(`weeks/2026-11-17.json: …`). Fix that object in the bucket, or delete it and run
`bun run generate` (or the weekly workflow) so `index.json` is rebuilt without it. If only the
deploy of a weekly run failed (for example a Spaces timeout), use "Re-run failed jobs": that
dispatches the deploy again without calling the model again. The generate step runs twice before
it gives up, and a failed run opens (or comments on) the "Weekly brief failed" issue.

## Development

### Layout

```
app/        routes (Next.js App Router); week-page parts live in app/[framework]/[week]/_components
components/ the JSON-LD tag, shared by every route
lib/domain/ model shared by the site and the pipeline: brief schema, repos, week windows, Spaces constants
lib/web/    site only: archive reads, feeds, URLs, OG data
pipeline/   build-time generation: GitHub, model calls, schemas, publishing (needs secrets)
scripts/    the generate CLI
```

### Adding a repo

One entry in `REPOS` in `lib/domain/repos.ts`:

```ts
{
    label: 'expo',          // matches the `repo` field the model writes
    locative: "Expo'da",    // title with its Turkish -de/-da suffix
    owner: 'expo',
    repo: 'expo',
    slug: 'expo',           // URL segment: lowercase letters, digits, hyphens
    title: 'Expo',
    noise: [/^some repo-specific noise/i], // optional
},
```

Worth checking `--dry-run` afterwards: every repo has its own commit conventions, and the
noise filter in `pipeline/filter.ts` is tuned against the current ones.

## Deployment

Two workflows, and only one of them costs anything.

`deploy.yml` builds and ships `main`: it runs `next build` against whatever is already in
Spaces and ships `out/` to the box where Caddy serves it through
`Jubstaaa/deploy-actions/static` (an atomic switch that rolls back if the site stops
answering). It runs no gate of its own: `main` only accepts commits whose required `check`
passed on a branch that was up to date with it. It runs on every push to `main`, so a code
change ships without regenerating a brief; on a manual dispatch, which redeploys `main` and
nothing else; and from `weekly.yml` once it has published the week. The deploy job runs in the `production` environment, which only
accepts `main`. A failed deploy on `main` opens (or comments on) a "Production deploy failed"
issue. Pull requests get the checks and stop there: the quality gate and Lighthouse CI, which audits the home page, a project page and one issue from `out/` (`lighthouserc.json`; fails below 0.9 for performance, 0.95 for accessibility and best practices, 1 for SEO) through the shared `lighthouse` workflow of deploy-actions, one parallel job per page. No container, no app server — just files.

`weekly.yml` runs the same gate, publishes that week's JSON to Spaces and then dispatches
`deploy.yml` (the deploy secrets live in the `production` environment, which a called workflow
does not receive) and waits for that run to render and ship it. If a newer deploy supersedes
the queued one, GitHub cancels it and the weekly run turns red although the site is up to date;
check the newest Deploy run before re-running. The build always happens on a runner, never on
the box, which has under 300 MB of RAM to spare.

The weekly run is started by the `brief weekly` Cronicle job on the webgooh droplet, Tuesdays 09:00
Istanbul time. It is defined in Jubstaaa/webgooh-stacks (`jobs/events/brief-weekly.json`) and
calls this workflow's `workflow_dispatch` with a fine-grained token (`BRIEF_GH_TOKEN`, Actions
read and write on this repository only). A GitHub `schedule` trigger is not used: GitHub starts
scheduled runs late or drops them under load, and disables them in a public repository after 60
days without activity. The window is computed from the Istanbul date, not from the start time,
so a late start is harmless. Runs of the same workflow queue behind each other (`concurrency:
weekly`, nothing is cancelled), so a manual run never overlaps the Cronicle one.

A failed run retries inside the generate step (two attempts, two minutes apart) and then opens
or updates the "Weekly brief failed" issue, which notifies the owner. A whole-run retry is not
possible from within the run, because a run can only be re-run once it has completed; use "Re-run
failed jobs" as described above.

To run it by hand, use Actions > Weekly > Run workflow, or `gh workflow run weekly.yml --ref main`
(add `-f since=... -f until=...` for a backfill).

Nothing is committed back to the repository.

### Rolling back

Every run uploads its own release (`<sha>-<run id>-<attempt>`) and the host keeps the last
five under `/opt/proxy/sites/_releases/brief`, so there is always a previous build to go back to.

- **Bad code:** revert the commit on `main` through a PR. The merge deploys the reverted build.
- **Bad build, fast:** `deploy.yml` has no rollback input, so switch the site back to the
  previous release on the host with the action's own script, from a checkout of
  `Jubstaaa/deploy-actions`:
  `ssh <droplet> 'bash -s -- rollback /opt/proxy/sites brief' < static/release.sh`.
  The next deploy of `main` replaces it, so revert the cause as well.
- **Redeploy `main`** (for example after fixing a bucket object):
  `gh workflow run deploy.yml --ref main`.
- **Bad week:** fix or delete its JSON in the bucket as described above.

Repository secrets: `DO_INFERENCE_API_KEY`, `SPACES_KEY`, `SPACES_SECRET`, `DEPLOY_SSH_KEY`,
`DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_KNOWN_HOSTS`. They are not edited here: Infisical (project `brief-site`,
`prod` environment) is the source of truth and a secret sync pushes changes to this
repository's Actions secrets automatically.

## Sponsorship

The site runs on a small box and the weekly brief costs a few cents of inference, so this is
cheap to keep alive — but not free. If it saves you a scroll through four commit logs every
week, you can support it on
[GitHub Sponsors](https://github.com/sponsors/Jubstaaa) or
[Buy Me a Coffee](https://buymeacoffee.com/jubstaa).

## License

MIT
