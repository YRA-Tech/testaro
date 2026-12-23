# Vendored SureA11y core bundle

Upstream: [SureA11y/core](https://github.com/SureA11y/core) (`@surea11y/core` on npm,
**MPL-2.0** — file-level copyleft: modifications to the vendored file itself must remain
MPL-2.0; the rest of this repo is unaffected. The bundle is vendored verbatim, unmodified).

## Vendoring

No build step: upstream publishes a self-contained standalone browser bundle. To vendor or
update:

```sh
npm pack @surea11y/core@<version>
tar xzf surea11y-core-<version>.tgz
cp package/surea11y.browser.js surea11y/surea11y.browser.js
```

The bundle defines one global, `a11ycore`, exposing `runa11yCoreInPage(pageUrl,
contextSelector, engineOptions, runOnly)`; `tests/surea11y.js` reports the act as `prevented`
if the file is missing or the global is absent. English-only by design (locale side files
exist upstream; not vendored).

## Result shape (verified against 1.20.1, schemaVersion 1.0.0)

`runa11yCoreInPage()` returns `{engine: {tag: 'a11ycore', version, schemaVersion, locale,
wcagVersion, environment}, checksResults, rulesResults, ...}`. Each `checksResults` entry:
`{ruleId, outcome: pass|fail|cantTell|notApplicable, severity: minor|moderate|serious|critical,
confidence, type: automatic|manual, occurrences, title, meta: {normativeMappings:
[{standard, version, requirement, ...}], ...}}`. Occurrences carry `{selector, html, summary,
occurrenceOutcome?: fail|cantTell|pass, severity?, uncertainty?}` — a `fail`-outcome rule may grade individual
occurrences into `cantTell` tier via `occurrenceOutcome`, which the adapter honors
per-occurrence (an occurrence marked `pass`, possible since 1.18.0, is not a finding and the
adapter skips it), and the adapter forwards the occurrence's (else the check's) `uncertainty.code`
and `uncertainty.needed` as the standard instance's `uncertainty` and `needed`. Since 1.20.0 a
failing or undecided occurrence has its own `severity`, and the check's `severity` is the highest
among its occurrences; the adapter takes the occurrence's, else the check's. `pass` results serialize no occurrences; `notApplicable` may carry one
scan-describing occurrence (empty selector) which the adapter must not count. Full contract:
upstream `docs/OUTPUT_SCHEMA.md` (pinned to `schemaVersion` — the adapter reports `prevented`
on a major schema change is NOT automatic; re-verify at each vendor bump).

## Pinned version

- **Vendored:** 2026-12-23
- **Upstream:** `@surea11y/core` 1.20.1 of 2026-12-19 (npm tarball, published bundle used
  verbatim)
- **Bundle:** 2,287 KB standalone browser IIFE, global `a11ycore`
- **Compared with 1.20.0:** the same 154 rules, and the same results on the 105 pages of
  `validation/tests/targets`, in Chromium (248 failing or undecided occurrences of automatic
  rules with each). The changes of 1.20.1 concern jsdom, a window that computes no style, the
  reported time budget of an asynchronous run, and the HTML report of the engine; Testaro uses
  none of these.

### Changes from 1.7.0 to 1.20.0 (2026-12-21)

- **Smoke-tested:** the `surea11y` tool on the 102 pages of `validation/tests/targets`, in
  Chromium, against the 1.7.0 bundle. No act was prevented with either. Instances go from 1,002
  to 232, and the rule IDs that give instances from 32 to 34. `contrast-computable` questions
  go from 857 to 19: since 1.12.0 the text of a page that sets no background is measured on
  the canvas the browser paints, where every such text was `cantTell`. With the contrast now
  measured, `contrast-minimum` failures go from 3 to 10 and `contrast-enhanced` from 12 to 22,
  and `link-in-text-block` gives 3 failures where it asked 57 questions.
  `target-size-minimum` failures go from 10 to 38 (for example links 17 px high whose centres are 18 px apart), and
  the new `target-size-enhanced` gives 74. New IDs in the results: `target-size-enhanced`,
  `click-handler-keyboard-operable`, `text-spacing-content-loss`, and `td-has-header` (an old
  rule that now asks about 3 cells). IDs that no longer appear: `list-children-valid` (it
  failed a `<ul role="menubar">` for its `<li role="none">` children; now `notApplicable`) and
  `role-img-text-alternative-present` (it failed an `<svg role="img">` with no name, which
  `svg-text-alternative-present` reports in both versions). Findings that were failures and
  are now questions: `aria-roles-valid` 1, `aria-valid-attr-value` 2 (and 1 new question),
  `form-control-single-label` 3, `nested-interactive-controls-absent` 4 of 6. The rest:
  `aria-hidden-body` failures 1 to 2, `label-in-name` failures 7 to 6, and the one
  `target-size-minimum` question is gone.
- **Upstream changes 1.7 → 1.20:** the rule catalog goes from 133 rules (79 automatic, 54
  manual) to 154 (87 automatic, 67 manual). New automatic rules, which can become instances:
  `aria-owns-valid` (1.3.1), `click-handler-keyboard-operable` (2.1.1),
  `focus-not-removed-by-script` (2.1.1, 2.4.7), `invalid-field-error-message` (3.3.1),
  `landmark-role-name-present` (best practice), `target-size-enhanced` (2.5.5, AAA),
  `text-spacing-content-loss` (1.4.12); `empty-heading` (best practice) changes from manual
  to automatic. Fifteen manual rules are new and one, `area-alt-decorative`, is removed;
  manual rules are tallied only. `iframe-title-unique` (since 1.8.0) and `label-title-only`
  (since 1.10.0) are deprecated and report `notApplicable`, so they give no instances;
  `identical-iframes-same-purpose` and `form-control-programmatic-label-quality` replace
  them. No rule ID is renamed. Since 1.15.0, eight ARIA rules and the HTML structure rules ask
  (`cantTell`, uncertainty `spec-only`) where only WAI-ARIA or the HTML content model is
  broken and no WCAG criterion fails. The result schema is still 1.0.0; `engine.version`,
  `engine.locale` and `engine.environment` are new.

### History

- 2026-12-21: `@surea11y/core` 1.20.0, 2,281 KB.
- 2026-09-01: `@surea11y/core` 1.7.0, 749 KB. Stage-1 results in the yra-monitor
  `docs/plans/engine-candidacy-pipeline.md` candidate register.
