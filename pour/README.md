# Vendored Pour Engine bundle

Upstream: [pourdev/pour-engine](https://github.com/pourdev/pour-engine) (MIT, zero-dependency,
ES modules only — no dist build is published, so we bundle it ourselves into the IIFE that
`tests/pour.js` injects).

## Build

From a checkout of the upstream repo at the pinned commit:

```sh
npx esbuild engine/index.js \
  --bundle --minify \
  --format=iife --global-name=pourEngine \
  --outfile=pour.min.js
```

Copy `pour.min.js` into this directory. The bundle must expose a `pourEngine` global with
`{run, name, version}`; `tests/pour.js` reports the act as `prevented` if the file is missing or
the global is absent.

At vendor time, verify the native result field names extracted in `tests/pour.js` (`flatten()`)
against the actual bundled version's output, and update the pinned-version table below.

## Result shape (verified against 1.46.3)

`run()` resolves `{testEngine, timestamp, url, standard, violations, passes, incomplete,
inapplicable, manualReview, ruleTimings, durationMs}`. `standard` is `null` unless a WCAG 3 draft
tag (`wcag3-core`, `wcag3-supplemental`) selects the rules, which Testaro does not do. `violations`/`incomplete` entries are axe-style per-rule results
`{id, name, impact, tags, help, description, helpUrl, nodes}` with `impact` ∈ critical/serious/moderate/minor,
the WCAG criterion as a `wcag###` tag, and `nodes: [{target: [cssPath], html, failureSummary,
data?}]`. `passes` entries carry `nodeCount` only (pass nodes are not serialized).

## Pinned version

- **Vendored:** 2026-12-21
- **Upstream commit:** `a143b9e` (tag `v1.46.3`)
- **Bundle:** esbuild 0.28.2 IIFE, 279 KB
- **Build check:** the same command on tag `v1.37.0` gives the bundle vendored on 2026-09-01,
  byte for byte.
- **Smoke-tested:** the `pour` tool on the 102 pages of `validation/tests/targets`, in Chromium,
  against the 1.37.0 bundle. No act was prevented with either. Instances go from 198 to 203
  and the rule IDs that give instances from 33 to 35; the only differences are five questions
  (`cantTell`) from two of the new rules: `region-purpose` on 2 pages and
  `video-audio-description` on 2 pages (3 instances).
- **Upstream changes 1.37 → 1.46.3:** eleven new rules, all in the registry:
  `aria-state-unreachable` (4.1.2), `captcha-alternative` (3.3.9, AAA),
  `financial-form-confirmation` (3.3.4), `focus-not-obscured-enhanced` (2.4.12, AAA),
  `heading-label-placeholder` (2.4.6), `meta-refresh-no-exceptions` (2.2.4 and 3.2.5, AAA),
  `pointer-gesture-alternative` (2.5.1), `region-purpose` (1.3.6, AAA), `section-heading`
  (2.4.10, AAA), `text-justified` (1.4.8, AAA), `video-audio-description` (1.2.3 and 1.2.5).
  No rule is removed or renamed. `dialog-name` moves from WCAG 4.1.2 to best practice
  (1.42.1), `aria-allowed-attr` goes from moderate to minor (1.43.0), and
  `auth-field-obstruction` adds 3.3.9. Names, roles and visibility follow the browser, and
  contrast reads the painted colours (1.41.0); several contrast failures go to review where
  the backdrop is not yet settled (1.46.1, 1.46.3). A WCAG 3 draft mode exists behind tags
  (1.45.0, 1.46.0). Result shape: `timestamp` and `standard` are new at the top level, and
  `description` on each rule entry; the fields `tests/pour.ts` reads are unchanged.

### History

- 2026-09-01: `575bc95` (1.37.0), esbuild 0.28.2, 206 KB. 8/8 seeded violations detected;
  webaim.org validation job identical to the 1.33.0 run (90 instances, 38 failed / 52 cantTell).
- 2026-08-21: `64051ee` (1.33.0), esbuild 0.25.x, 158 KB. 6/6 seeded fixture violations;
  real-page run 25 instances in 187 ms. See yra-monitor `docs/plans/engine-candidacy-pipeline.md`.
