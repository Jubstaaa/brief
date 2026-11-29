import type { IConfiguration } from 'dependency-cruiser'

const config: IConfiguration = {
    extends: '@jubstaa/config/dependency-cruiser',
    forbidden: [
        {
            comment:
                'A module nothing imports is dead code, unless Next or Bun loads it by convention.',
            from: {
                orphan: true,
                pathNot: [
                    '(^|/)[.][^/]+[.](?:js|cjs|mjs|ts|json)$',
                    '[.]d[.]ts$',
                    '(^|/)tsconfig[.]json$',
                    '(^|/)(?:eslint|postcss|next)[.]config[.](?:js|cjs|mjs|ts)$',
                    '[.]test[.]tsx?$',
                    '^app/',
                    '^scripts/',
                ],
            },
            name: 'no-orphans',
            severity: 'error',
            to: {},
        },
        {
            comment:
                'Site code ships in the build; the pipeline and scripts run in CI with devDependencies installed.',
            from: {
                path: '^(app|components|lib)/',
                pathNot: '[.]test[.]tsx?$',
            },
            name: 'not-to-dev-dep',
            severity: 'error',
            to: { dependencyTypes: ['npm-dev'] },
        },
        {
            comment:
                'The site never reaches the content pipeline (model, GitHub and bucket clients); the pipeline depends on lib, never the reverse.',
            from: { path: '^(app|components|lib)/' },
            name: 'site-does-not-import-pipeline',
            severity: 'error',
            to: { path: '^pipeline/' },
        },
        {
            comment:
                'lib/domain is the model shared by the site and the pipeline; it never reaches the site-only code.',
            from: { path: '^lib/domain/' },
            name: 'domain-does-not-import-web',
            severity: 'error',
            to: { path: '^lib/web/' },
        },
        {
            comment:
                'The pipeline shares only lib/domain; lib/web reads the published bucket over HTTP for the site.',
            from: { path: '^pipeline/' },
            name: 'pipeline-does-not-import-web',
            severity: 'error',
            to: { path: '^lib/web/' },
        },
    ],
    options: {
        exclude: { path: '^([.]next|out)/' },
    },
}

export default config
