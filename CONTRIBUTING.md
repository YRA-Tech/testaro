# Contributing to Testaro

## Types of contributions

Testaro can benefit from contributions of various types, such as:

- Adding other tools to the tools that it integrates.
- Improving its execution speed.
- Improving the rule implementations of the `testaro` tool.
- Implementing new rules.

## Adding tools

Tools that may merit consideration include:

- Arc (by TPGi). Costs $0.05 per page tested, and requires each user to have an account with the tool maker and to allow the tool maker to charge a charge account for payment.

## Improving execution speed

Major improvements in execution speed were made in 2025 with efficiency improvements in the `testaro` tool, which previously consumed more time than any other tool. The `testaro` tests were refactored to perform their computations within the browser environment. This increased execution speed by about 2 orders of magnitude, permitting the elimination of element sampling.

Further improvements in execution speed are hypothesized to require parallelization, so that multiple tools perform their tests simultaneously.

## Improving rule implementations

Testaro relies mainly on the integrated tools for rule implementation. The rules of the `testaro` tool are intended to fill gaps not covered by the integrated tools. The tests for those rules are typically more crude than the tests of the integrated tools, so improvements in implementation quality are possible.

## Implementing new rules

Testaro has about 50 of its own rules, in addition to the approximately 950 rules of the other tools that it integrates. According to the issue classifications in the [Testilo](https://www.npmjs.com/package/testilo) package, these 1000 or so rules can be classified into about 300 accessibility _issues_, because some rules of some tools at least approximately duplicate some rules of other tools.

However, many other significant accessibility issues exist that are not covered by any of the existing rules. Thus, Testaro welcomes contributions of new rules for such issues.

### Step 1

The first step in contributing a new rule to Testaro is to satisfy yourself that it will not duplicate existing rules. The `procs/score/tic.js` file in the Testilo package should be helpful here.

### Step 2

The second step is to write a validator for the new rule. A validator is software that defines the correct behavior of the implementation of the rule.

Every Testaro rule (which means each of the approximately 50 rules of the Testaro tool) has a correspoding validator. A validator has two parts:

- A job-properties file, in the `validation/tests/jobProperties` directory. It tells Testaro what tests to perform and what the results should be.
- A target directory, within the `validation/tests/targets` directory. The target directory contains one or more HTML files that will be tested by the job.

Inspecting some of the jobs and targets in the `validation/tests` directory can help you understand how validators work.

### Step 3

The third step is to add an entry to the `allRules` array in the `tests/testaro.ts` file, and then to run `npm run build:ts` so that the emitted `tests/testaro.js` matches. See [Editing TypeScript files](#editing-typescript-files) below.

### Step 4

The fourth step is to implement the new rule by creating a TypeScript file and saving it in the `testaro` directory. Then run `npm run build:registry && npm run build:ts`, which adds the rule to the generated registry and compiles both files. See [Editing TypeScript files](#editing-typescript-files) below.

To optimize quality, it may be wise for one person to perform steps 1, 2, and 3, and then for a second person independently to perform step 4 (“clean-room” development).

At any time after an implementation is attempted or revised, the developer can run the validation on it, simply by executing the statement `npm test xyz` (replacing `xyz` with the name of the new rule). When the implementation fails validation, diagnosis may find fault either with the implementation or with the validator.

Whether a new rule should be implemented with support from the `doTest` function or the `getBasicResult` function depends on the requirements of the rule. If operations on each element suffice to determine whether and how that element violates the rule, the `doTest` function is appropriate. If, however, the verdict on an element requires features offered by Playwright or other dependencies that cannot be replicated easily in the browser environment, or if the verdict on one element depends on the state or properties of other elements, then the `getBasicResult` function is appropriate.

The existing `testaro` tests can serve as templates for new ones. At present, only the `hover` and `role` tests make use of the `getBasicResult` function.

## Editing TypeScript files

Testaro is migrating from JavaScript to TypeScript, one file at a time ([issue #73](https://github.com/YRA-Tech/testaro/issues/73)). Files that have been converted exist in three forms in the same directory:

- `x.ts` — the source, the only one you edit.
- `x.js` — compiled from `x.ts` by the TypeScript compiler, and **committed**.
- `x.d.ts` — the type declarations, also compiled and committed.

The emitted files are committed rather than built at install time so that the package layout is identical to what it was before the migration: consumers that deep-import a module path, and the `patch-package` patches that some deployments apply, keep working unchanged. Every converted `.ts` file says so near the top:

```text
Compiled to x.js by tsc (issue #73); edit this file, not the emitted one.
```

**If a file has a `.ts` version, edit that one and never the emitted `.js`.** After editing, run:

```bash
npm run build:ts
```

and commit the regenerated `.js` and `.d.ts` alongside your `.ts` change. If you added or removed a rule module in the `testaro` directory, run `npm run build:registry` first, which regenerates `testaro/registry.ts` from the modules on disk.

Continuous integration enforces this: it regenerates the registry, compiles, and fails the pull request if any emitted file differs from what was committed. A hand-edited `.js` will therefore fail the check, and the edit would be overwritten by the next compile in any case.

Files that have not been converted yet are still plain JavaScript with no `.ts` counterpart; edit those directly, as before. Some of them have a hand-written `x.d.ts` neighbor that describes the module to converted TypeScript files. If you change such a module's exported interface, update its `.d.ts` to match.

### Converting a file

A conversion must not change behavior. The plan for the remaining files, and how each conversion is checked, is in [docs/typescript-phase-4-plan.md](docs/typescript-phase-4-plan.md). Two tools check the emitted JavaScript against the hand-written JavaScript it replaces, at `origin/main` unless `--base` names another ref:

```bash
node validation/executors/emitDiff procs/x.js
node validation/executors/serializedDiff procs/x.js
```

`emitDiff` compares the two token by token, ignoring comments, whitespace, and what tsc's CommonJS emit adds without changing behavior (the module plumbing, and formatting such as parentheses around a single arrow-function parameter). It prints every other difference; parentheses left by an erased type assertion are expected, and anything else needs an explanation in the pull request. `serializedDiff` checks the functions that a file sends into a page to run there (with `page.evaluate`, `addInitScript`, and the like, or `toString()`): they must be unchanged, and none may refer to `exports`, `require`, or a tsc module alias such as `config_1`, which do not exist in the page. Both exit with 1 on a difference.

A file whose text is run in a page rather than loaded as a module, such as `procs/aslint.js`, is not converted: tsc's emit would begin it with `"use strict"`, which would change how the page runs it.

## Archived work

Work that is kept for possible later use lives under `archive/` tags, not branches, so the branch list shows only active work. The tag message says why the work was archived and what may be reused. Current archives: `archive/alfastyles` (tip `54a01261`), the Alfa stylesheet-compensation work of closed pull request #170; the staged plan in that PR's closing review replaced it, and step 4 of the plan may reuse the branch's browser-response stylesheet recording in `procs/launch.js` and the copy machinery in `tests/alfa.ts`.

## License agreement

From 12 February 2024 through 30 September 2025, contributors of code to Testaro executed the [CVS Health OSS Project Contributor License Agreement](https://forms.office.com/pages/responsepage.aspx?id=uGG7-v46dU65NKR_eCuM1xbiih2MIwxBuRvO0D_wqVFUQ1k0OE5SVVJWWkY4MTVJMkY3Sk9GM1FHRC4u) for Testaro before any pull request was approved and merged.

## License

© 2023–2024 CVS Health and/or one of its affiliates. All rights reserved.
© 2025–2026 Jonathan Robert Pool.

Licensed under the [MIT License](https://opensource.org/license/mit/). See [LICENSE](../../LICENSE) file
at the project root for details.

SPDX-License-Identifier: MIT
