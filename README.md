# testaro

Ensemble testing for web accessibility

## Breaking change notices

Version 75.0.0 introduced a breaking change in the methods for making screenshots of web pages.

Version 68.0.0 introduced a breaking change in the format of reports.

Changes in each version since 73.0.0 are listed in [Version change notes](#version-change-notes).

## Purposes

Testaro is an application that performs ensemble testing of web pages for accessibility, usability, and conformity to HTML and CSS specifications.

The purposes of Testaro are to:

- provide programmatic access to tests defined by multiple rule engines
- standardize and integrate the reports of the rule engines

The need for ensemble testing of web accessibility, and the obstacles to it, are discussed in [Accessibility Metatesting: Comparing Nine Testing Tools](https://arxiv.org/abs/2304.07591).

Testaro is described in two papers:

- [How to run a thousand accessibility tests](https://medium.com/cvs-health-tech-blog/how-to-run-a-thousand-accessibility-tests-63692ad120c3)
- [Testaro: Efficient Ensemble Testing for Web Accessibility](https://arxiv.org/abs/2309.10167)

## Functionality

Testaro performs tasks defined by a _job_. Typically, a job identifies the URL of a web page and asks Testaro to call an ensemble of rule engines to test the page. Testaro adds the results of the testing to the job, thereby converting the job to a _report_.

Testaro can be given a job to perform, in which case it performs the job, delivers the report, and quits.

Alternatively, testaro can run as a daemon, polling a server or a directory for new jobs and performing them when they are provided or when they appear in the directory.

A practical application that leverages Testaro will use other software to prepare jobs, schedule them, post-process the reports as needed, and manage the report files. Some utilities for such purposes can be found in the [Testilo project](https://www.npmjs.com/package/testilo). One application that leverages Testaro for a web service is [Kilotest](https://www.npmjs.com/package/@jrpool/kilotest).

## Dependencies

Testaro uses:

- [Playwright](https://playwright.dev/) to launch browsers, perform user actions in them, and perform tests
- [playwright-extra](https://www.npmjs.com/package/playwright-extra) and [puppeteer-extra-plugin-stealth](https://www.npmjs.com/package/puppeteer-extra-plugin-stealth) to make a Playwright-controlled browser more indistinguishable from a human-operated browser and thus make its requests more likely to succeed
- [pixelmatch](https://www.npmjs.com/package/pixelmatch) to measure motion
- [dotenv](https://www.npmjs.com/package/dotenv) to load environment variables

Testaro can perform tests of these _rule engines_:

- [Accessibility Checker](https://www.npmjs.com/package/accessibility-checker) (IBM)
- [Alfa](https://alfa.siteimprove.com/) (Siteimprove)
- [ASLint](https://www.npmjs.com/package/@essentialaccessibility/aslint) (eSSENTIAL Accessibility)
- [Axe](https://www.npmjs.com/package/axe-playwright) (Deque)
- [Editoria11y](https://github.com/itmaybejj/editoria11y) (Princeton University)
- [HTML CodeSniffer](https://www.npmjs.com/package/html_codesniffer) (Squiz Labs)
- [Nu Html Checker](https://github.com/validator/validator) (World Wide Web Consortium)
- [Pour Engine](https://github.com/pourdev/pour-engine) (David Yarham and Geoffrey Crofte)
- [QualWeb](https://www.npmjs.com/package/@qualweb/core) (University of Lisbon)
- [SureA11y](https://github.com/SureA11y/core) (Jorge Rumoroso)
- [Testaro](https://www.npmjs.com/package/testaro) (CVS Health)
- [WAVE](https://wave.webaim.org/api/) (WebAIM)

For the rule engines that are open-source, the identified organizations or persons are their principal or original sponsors or authors.

As shown, Testaro is not only an integrator but also one of the integrated rule engines. That is because it provides about 50 tests of its own, mostly to complement tests provided by the other rule engines. Some of those Testaro tests are designed to act as approximate alternatives to tests of vulnerable, restricted, or no longer available rule engines. In all such cases the Testaro tests are independently designed and implemented, without reference to the code of the tests that inspired them.

## Concepts and terms

The main concepts of Testaro are:

- `job`: a document that tells Testaro what to do.
- `act`: one step in a job.
- `report`: a job that Testaro has added results to.
- `rule engine`: one of the testing applications in the ensemble assembled by Testaro.
- `rule`: a success or failure criterion defined by a rule engine (currently about 1300 across all rule engines).
- `test`: the software that a rule engine uses to apply a rule.
- `target`: a web page that a job tells Testaro to test.
- `result`: the information that Testaro adds to a job to describe the outcomes of the tests of a rule engine.
- `native result`: the outcomes of the tests of a rule engine in exactly or approximately the original form.
- `standard result`: the outcomes of the tests of a rule engine in a uniform Testaro-defined form.
- `catalog`: a collection of data on the HTML elements of a target relevant to one or more tests.

## System requirements

### Operating system and Node.js version

Testaro can be installed under a MacOS, Windows, Debian, or Ubuntu operating system with the latest long-term-support version of [Node.js](https://nodejs.org/en/). The minimum version is Node 22.12: Node 20 reached end of life in April 2026, and some dependencies (the Alfa packages and pixelmatch) are ES modules that Testaro loads with `require()`, which the Node 22 line supports from 22.12 onward. When Node 22 reaches end of life in April 2027, the minimum is expected to rise to Node 24. The CI workflows and the reference container image use the version in `.nvmrc` (Node 26.14.0), and so does `nvm use` in a clone of this repository.

### Browser security

Testaro is configured so that, when Playwright launches a `chromium` browser, the browser is [sandboxed](https://www.geeksforgeeks.org/ethical-hacking/what-is-browser-sandboxing/) for improved security. That is the default for Playwright, and Testaro does not override that default. The host must therefore permit sandboxed browsers. If you try to run Testaro on a host that prohibits sandboxed browsers, each attempted launch of a `chromium` browser will throw an error with a message complaining about the unavailability of a sandbox.

In some operating systems a sandboxed browser requires an [unprivileged user namespace](https://ubuntu.com/blog/ubuntu-23-10-restricted-unprivileged-user-namespaces). In one case, a `…userns.conf` file in the `/etc/sysctl.d` directory with the content `kernel.apparmor_restrict_unprivileged_userns = 1` prohibits unprivileged user namespaces and thereby makes sandboxed browsers unlaunchable.

#### Option A

One way to cope with this prohibition is to configure Playwright to launch `chromium` non-sandboxed. Launch arguments `'--no-sandbox'` and `'--disable-setuid-sandbox'` are available to specify this. They are added to the arguments of `browserOptionArgs.push` in the Testaro `run.js` file.

This option is **not available for the Playwright `chromium` browser launched by QualWeb**.

Non-sandboxed browsers are less secure than sandboxed ones, particularly when there is no restriction on who can use Testaro and what targets (web pages) they can test with it.

### Option B

Another solution is to leave the `chromium` configuration unchanged, but configure the operating system to permit a sandboxed browser to be launched. In one case, this is implemented with:

```bash
sudo sysctl -w kernel.unprivileged_userns_clone=1
sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0
sudo tee /etc/sysctl.d/99-kilotest-userns.conf >/dev/null <<'EOF'
kernel.unprivileged_userns_clone = 1
kernel.apparmor_restrict_unprivileged_userns = 0
EOF
sudo sysctl --system
```

This application implements option B.

## Installation as an independent application

To install Testaro as an independent application, rather than a dependency, clone the [Testaro repository](https://github.com/YRA-Tech/testaro). To ensure that the binary browsers of its Playwright dependency get installed, execute `(p)npx playwright install` after executing `(p)npm install`.

To update Testaro when it is an independent application, execute:

```bash
git checkout package-lock.json
git pull
(p)npm run deps
```

This takes the newest versions of the dependencies that `package.json` allows, which suits development. A deployed instance, such as a worker polling a server for jobs, usually needs instead the exact dependency versions of the committed `package-lock.json`, so that its results are reproducible and match those of other instances. To renew such an instance, stop any running watcher (because its dependencies are replaced) and execute:

```bash
(p)npm run renew
```

This makes the instance match the remote branch it tracks exactly, even if that branch has been rebuilt and force-pushed, discarding any local changes to tracked files (but not untracked files such as `.env`). It then installs the dependencies of the lock file with `npm ci`, installs the Playwright browsers, and builds. To move an instance to another branch first, check that branch out (for example, `git switch main`).

## Environment configuration

The `.env` file stores your decisions about the environment in which Testaro runs. The variables that can be defined there are documented in the `env.example` file.

Deployment options let an operator set a fleet-wide policy that a job can override: the load state and time limit a navigation waits for, whether a 4xx response ends launch retries at once, and whether a launch that keeps failing moves on to the other browser types (`NAV_WAIT_UNTIL`, `NAV_TIMEOUT`, `NAV_FAIL_FAST_4XX`, `NAV_ROTATE_BROWSERS`, or a job's `navigation` property); a scanner identity sent as the `X-YRA-Scanner` request header to the site being tested (`SCANNER_ID` or a job's `scannerId`; it goes with the navigations of the page, including their redirects, and with the requests the page makes to its own origin, and not with requests to other origins, where it would make the browser block web fonts and `fetch` calls); a full-page scroll after navigation so lazily loaded content is present (`PRESCAN_SCROLL` or a job's `scroll`); a wait for content that arrives after the load event (`LATE_CONTENT_MS` or a job's `lateContentMs`; see below); a branded Chromium channel (a job's `browserChannel`); launch retries per rule of the `testaro` tool (`TESTARO_RULE_RETRIES` or a `testaro` test act's `retries`); and which rule engine the `ibm` tool runs (`IBM_ENGINE`: `archive`, the default, for the rule archive IBM deploys, which can lag the npm package; or `package`, for the engine released with the installed `accessibility-checker`, which IBM's published ACT report describes). The defaults keep the behavior of earlier versions.

## Jobs

Jobs tell Testaro what to do.

Here is a sample job, showing properties that you can set:

```javaScript
{
  id: 'healthcheck2611', // Job identifier: no /, \, or control characters, because it names the job's files
  what: 'monthly health check', // Job description
  strict: true, // Whether to reject redirections from the target URL
  standard: 'only', // Report native (no), standard (only), or both (also) results
  imageColor: 0, // Color type (0 (grayscale), 2 (RGB), 4 (grayscale alpha), 6 (RGBA)) if initial page image required
  imageScale: 2, // Optional: also capture the page image at this device pixel density (see the images section)
  device: { // Device to emulate
    id: 'iPhone 8',
    windowOptions: {
      reducedMotion: 'no-preference',
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 11_0 like Mac OS X) AppleWebKit/604.1.38 (KHTML, like Gecko) Version/17.4 Mobile/15A372 Safari/604.1',
      viewport: {
        width: 375,
        height: 667
      },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      defaultBrowserType: 'webkit'
    }
  },
  browserID: 'chromium', // or 'webkit' or 'firefox'
  stealth: true, // Optional. Whether to enable puppeteer-extra-plugin-stealth
                 // evasions. Only applies to Chromium (the plugin is
                 // Chromium-specific). Defaults to true. Set false to opt
                 // out — useful for sites whose anti-bot heuristics react
                 // badly to stealth's patches.
  catalogAncestors: true, // Optional. Also keep in the catalog the ancestors of each element it
                          // keeps (default false; see the catalog section of the report).
  browserChannel: 'chrome', // Optional. Run an installed branded Chromium (chrome or msedge)
                            // instead of the bundled build; bundled or absent keeps the default.
  scannerId: 'MyScanner/1.0; +https://example.com/scanner', // Optional. Sent as the
                            // X-YRA-Scanner request header to the site being tested: with
                            // navigations of the page and with its requests to its own origin
                            // (default SCANNER_ID, else no header).
  scroll: false, // Optional. Scroll the full page after navigation so lazily loaded content
                 // is present before tools run (default PRESCAN_SCROLL, else false).
  lateContentMs: 5000, // Optional. Watch the page until it is this old (ms since its load
                       // event) for content that arrives late, and make every tool wait as
                       // long as that content took (default LATE_CONTENT_MS, else 0: no watch).
  navigation: { // Optional. Load state to wait for (networkidle, load, or domcontentloaded),
                // time limit in ms, whether a 4xx response ends launch retries at once, and
                // whether a launch that keeps failing moves on to the other browser types
                // (defaults NAV_WAIT_UNTIL, NAV_TIMEOUT, NAV_FAIL_FAST_4XX,
                // NAV_ROTATE_BROWSERS, else networkidle, 10000, false, true).
    waitUntil: 'load',
    timeout: 30000,
    failFast4xx: true,
    rotateBrowsers: false
  },
  creationTimeStamp: '241229T0537', // When job was created
  executionTimeStamp: '250110T1200', // When job will be ready to be performed
  target: {
    what: 'Real Estate Management',
    url: 'https://abccorp.com/mgmt/realproperty'
  },
  sources: { // Any data the requester chooses to add
    script: 'ts99',
    batch: 'departments',
    mergeID: '7f',
    requester: 'malavu@abccorp.com'
  },
  acts: [ // Steps in this job
    {
      type: 'test', // Act type (the 'test' type performs tests of a rule engine)
      launch: {}, // Act-specific overrides for the browserID and/or target
      which: 'axe', // ID of the rule engine
      detailLevel: 2, // An argument required by this rule engine
      rules: ['landmark-complementary-is-top-level'], // Which rules of the rule engine to test for
    },
    {
      type: 'test',
      launch: {
        browserID: 'webkit', // For this act, override browserID to use Webkit
        target: { // For this act, override target to test the contact page
          what: 'Real Estate Management contact',
          url: 'https://abccorp.com/mgmt/realproperty/contactus'
        }
      },
      which: 'qualWeb',
      rules: ['QW-BP25', 'QW-BP26'] // Which rules of the rule engine to test for
    }
  ]
}
```

The `device` property lets you choose among [about 125 devices recognized by Playwright](https://github.com/microsoft/playwright/blob/main/packages/playwright-core/src/server/deviceDescriptorsSource.json).

The `browserID` property dictates the first browser type that Testaro uses for its requests. When requests with that browser type are repeatedly rejected, Testaro switches to a different browser type and also replaces the `browserID` property of the job with that new browser type. Targets and their edge-management platforms often block requests from one browser type but not another, so switching browser types can make a job succeed instead of failing or make it finish quickly instead of slowly. A job whose browser type must not change (it was chosen on purpose, or the caller tries other browser types itself) sets `navigation.rotateBrowsers` to `false`, or the deployment sets `NAV_ROTATE_BROWSERS=false`: retries in the specified browser type still happen, and when they are exhausted the launch fails with its reason. The device options of the job (`device.windowOptions`, including the user agent) are not changed when the browser type is, so a caller that needs them to match the browser should switch browser types itself.

The act types and their options are documented in the `etc` property of the [actSpecs.js](actSpecs.js) object and in the [actSpecs-doc.md](actSpecs-doc.md) file.

## Running jobs

### Job as an object

#### Simple execution

An application can execute a job with:

```javascript
const {doJob} = require('testaro/run');
// Perform the job, which adds content to the job, making it a report.
doJob(job)
.then(report => {
  // Optionally, modify the report.
  …
  return report;
});
```

#### Execution with observability

If the application is capable of listening for events while a job is being executed, it is possible to do that by passing a second argument to `doJob`:

```javascript
const {doJob} = require('testaro/run');
// Perform the job, which adds content to the job, making it a report.
doJob(job, {
  onProgress: event => {
    // Handle the event. For example:
    console.log(event);
  }
})
.then(report => {
  // Optionally, modify the report.
  …
  return report;
});
```

Testaro emits events during job execution that allow an application to monitor progress. The events are:

- `jobStart` - Emitted when a job starts.
- `catalogStart` - Emitted when catalog compilation starts.
- `catalogEnd` - Emitted when catalog compilation ends.
- `actStart` - Emitted when an act starts.
- `actEnd` - Emitted when an act ends.
- `jobEnd` - Emitted when a job ends.

### Job as a file

Jobs can be stored as JSON files in the `todo` subdirectory of a directory identified by the `JOBDIR` environment variable. After Testaro performs such a job, Testaro moves the job file to the `done` subdirectory of the same directory and saves the report in the `raw` subdirectory of the directory identified by the `REPORTDIR` environment variable.

### Immediate performance

A user can make Testaro perform a job from a file with a command like either of:

```bash
node call run
node call run 250725T
```

Testaro will find the first file in the `todo` subdirectory, or, if the second form of the command is used, the first file there whose name begins with the specified string.

### Directory polling

An application can poll the `todo` subdirectory for jobs with:

```javaScript
const {dirWatch} = require('testaro/dirWatch');
dirWatch(true, 300);
```

A user can make Testaro start to poll that subdirectory with:

```javaScript
node call dirWatch true 300
```

In both cases, the first argument of `dirWatch` tells Testaro whether to continue polling after performing one job, and the second argument tells Testaro how many seconds to wait after not finding a job to perform, before polling again.

If a job file in the `todo` subdirectory cannot be completed, because it is not JSON, the job fails, or its report cannot be saved, `dirWatch` moves the file to the `failed` subdirectory of the `JOBDIR` directory, so that it is not performed again. To retry such a job, move its file back to `todo`.

### Server polling

Testaro can poll a server for jobs to be performed. The server can act as the “controller” described in [How to run a thousand accessibility tests](https://medium.com/cvs-health-tech-blog/how-to-run-a-thousand-accessibility-tests-63692ad120c3). The server is responsible for preparing Testaro jobs, assigning them to Testaro workers, receiving reports back from those workers, and performing any further processing of the reports, including enhancement, storage, and disclosure to audiences. It can be any server reachable with a URL. That includes a server running on the same host as Testaro, with a URL such as `localhost:3000`.

To allow Testaro to poll a server for jobs, define the environment variables documented under `netWatch variables` in the [env.example](env.example) file. The URL paths are determined by agreement between Testaro and the server. A single Testaro instance can watch one server.

`NETWATCH_AUTH_TYPE` selects how Testaro authenticates to the server:

- `none`: no credentials are sent. `NETWATCH_WORKER_ID` and `NETWATCH_WORKER_SECRET` are not required.
- `pathBody`: the password (`NETWATCH_WORKER_SECRET`) is transmitted in the request body as the value of an `agentPW` property. If the server requires the ID of the Testaro instance in the URL path, include it in `NETWATCH_URL_JOB` and `NETWATCH_URL_REPORT` yourself; Testaro does not insert it.
- `header`: the request carries an `authorization` header whose value is `Basic`, followed by a space and the base64 encoding of `NETWATCH_WORKER_ID:NETWATCH_WORKER_SECRET`. The worker ID must not contain a colon.

Testaro sends job requests and completed reports as `POST` requests. When Testaro sends a report to the server, the report is the value of a `report` property in the request body. If `NETWATCH_WORKER_ID` is defined, Testaro also records it as the `sources.agent` property of the report, so the server can attribute the report to this instance under any auth type.

The `AGENT` and `NETWATCH_URL_AUTH` variables of earlier versions are deprecated. Testaro still honors them (as `NETWATCH_WORKER_ID` and as a `pathBody` password, respectively) but warns; rename them.

An application can make Testaro poll a server for jobs with:

```javaScript
const {netWatch} = require('testaro/netWatch');
netWatch(true, 300);
```

A user can make Testaro poll a server for jobs with:

```bash
node call netWatch true 300
```

The first argument of `netWatch` tells Testaro whether to continue polling after performing the first job. The second argument tells Testaro how many seconds to wait after receiving a no-jobs response before polling again. The optional third argument tells Testaro whether to be certificate-tolerant, i.e. to accept SSL certificates that fail verification against a list of certificate authorities (the default is `false`). Certificate tolerance disables the protection of an `https` connection, exposing credentials and reports to interception, so use it only against servers you control, such as local test servers with self-signed certificates.

## Reports

A report is a job with information about the results of the performance of the job inserted by Testaro into the job.

### Whole-job data

As Testaro performs a job, information about the job as a whole is inserted into the job. That information is organized into one, two, or three properties:

- `jobData`: Facts about the performance of the job
- `catalog`: A collection of data about the HTML elements of the target that are relevant to any test failures
- `images`: A collection of page images captured during the job

#### `jobData`

Testaro inserts the `jobData` property into every job.

#### `catalog`

Testaro inserts the `catalog` property only into jobs that instruct Testaro to produce standard results. The catalog is an inventory of HTML elements in the DOM of the target.

The `catalog` property has an object value. Here is an example:

```javascript
'123': {
  tagName: 'SUMMARY',
  id: 'functionsummary',
  startTag: '<summary>',
  text: 'Functional\nAlways active',
  textLinkable: true,
  boxID: '46:230:860:263',
  pathID: '/html/body/div[1]/div[1]/div[3]/div[2]/details[1]/summary[1]'
},
```

If the inner text of the element consists of only one line, that is the value of `text`. If the inner text consists of two or more lines, `text` is the first and last of these, delimited with a newline.

The `textLinkable` property has a true value whenever `text` is non-empty and can generate a text-fragment URL that uniquely identifies an element.

The `pathID` property is the XPath of the element. The `html` and `body` steps have no subscript, and every other step has one, which counts the element among the children of its parent that have the same tag name.

The catalog also has the elements that are in open shadow roots, such as the parts of a web component. XPath cannot enter a shadow root, so the `pathID` of such an element is a composed path: the path of the shadow host, the step `#shadow-root`, and the steps from the shadow root to the element. For the second link in the shadow root of the first `x-card` element in `main`, it is `/html/body/main[1]/x-card[1]/#shadow-root/a[2]`. A shadow root in a shadow root adds another such step. The step has no subscript and cannot be a tag name, so an application can split a `pathID` at `/` and get one step per level, but it cannot give a `pathID` that has this step to an XPath evaluator. To find the element, an application finds the host by the part before the step, and then follows the remaining steps from `host.shadowRoot`. An element that a slot shows is not in the shadow root, and its `pathID` is an ordinary XPath. Elements in closed shadow roots are not in the catalog, and the rule engines do not report them.

The segments of `boxID` are `x`, `y`, `width`, and `height`.

The catalog is a mechanism for the integration of the rule engines. Most rule violations that rule engines report are blamed on particular HTML elements. A rule engine typically reports that an element violated a rule by having some defect in its configuration or behavior. But rule engines describe elements differently. Testaro makes the rule engines identify the XPaths of the elements they report as violators. Testaro then finds, for each XPath, the correct catalog entry.

Testaro uses the following techniques to make the rule engines calculate XPaths:

- `alfa` and `aslint`: They report XPaths, so Testaro needs only to normalize them. Testaro asks `alfa` for the path through shadow roots, and writes its `shadow-root()` step as `#shadow-root`.
- `ed11y`: Testaro adds it and a `window.getXPath` method to the page. When the rule engine reports an element, Testaro computes its XPath.
- `pour` and `surea11y`: Testaro adds the vendored engine bundle and a `window.getXPath` method to the page. Each engine reports a CSS selector for each element; Testaro finds the element in the page via its selector and executes `window.getXPath` on it. For an element in an open shadow root each engine reports a chain of selectors, one for each shadow host and one for the element (`pour` joins them with ` >>> `; `surea11y` gives the hosts as `shadowHostSelectors`). Testaro follows the chain with `window.getElementBySelectors`, because `document.querySelector` does not enter a shadow root.
- `wave`: It reports a selector for each element; Testaro finds each element in the page via its selector and executes `window.getXPath` on the element.
- `htmlcs`, `ibm`, `nuVal`, `nuVnu`, `qualWeb`: Testaro adds `data-xpath` attributes to all elements, those in open shadow roots included. The rule engines include code excerpts, with the `data-xpath` attributes, in the reported violations.
- `axe`: It reports a selector for each element, and Testaro adds `data-xpath` attributes to all elements. Testaro finds each element in the page via its selector (for an element in a shadow root, the selectors of its shadow hosts and then its own) and uses the `data-xpath` attribute. When this fails, Testaro uses the `data-xpath` attribute if its complete value is included in the reported `node.html` value.
- `testaro`: Testaro designs each of its own tests to report element XPaths.

By attaching a catalog entry to each reported element, Testaro allows an application that uses Testaro to tell users, for any particular HTML element, which rule engines ascribed violations of which rules to that element. An application could, for example, use a screenshot or a text-fragment link or could ask the user to paste the XPath into a browser developer tool.

Before the report is completed, Testaro prunes the catalog: it keeps the entries that standard instances cite, and the entries of the headings of those, and deletes the others. If the job has a `catalogAncestors` property with `true` as its value, the catalog also keeps the ancestors of each entry that it keeps: the entries of the same checkpoint whose `pathID` is a step of that entry's `pathID`, such as `/html/body/main[1]` for `/html/body/main[1]/p[2]`. An application can then find, from the steps of an element's `pathID`, the elements that contain it, such as the component that the element is a part of. In 40 reports on real sites it would have added 44% more entries: elements share their ancestors. If `catalogAncestors` is omitted or `false`, the catalog is pruned as before this property existed.

In some cases no catalog entry can be found. The reasons may include:

- The element was dynamically created after the catalog was created.
- The element is inside a `noscript` element and therefore not considered an element in the DOM.
- The violation is not ascribed to a single element.

#### `images`

Testaro inserts an `images` array property if necessary to store page images in the report. If the job has an `imageColor` property with `0`, `2`, `4`, or `6` as its value and Testaro will insert a `catalog` property, then Testaro also creates a page image with that color type and makes its base64-encoded PNG the first item in the `images` array. The first item is always captured at CSS-pixel scale (one image pixel per CSS pixel).

If the job also has an `imageScale` property with a number greater than 1 as its value, then the catalog page is rendered at that device scale factor, and Testaro captures a second page image at device-pixel scale and makes it the second item in the `images` array. That image has `imageScale` times the pixels of the CSS layout in each dimension, for crisp display on high-resolution screens. The `boxID` properties of the catalog remain in CSS pixels; consumers can map them onto the second image by multiplying the coordinates by `imageScale`. Fractional values (such as a device's native `2.625`) are valid. A natural choice is the emulated device's own `deviceScaleFactor`, which also makes the catalog page select the same `srcset`/`image-set` resources as the test pages. If `imageScale` is omitted, `1`, or invalid, the behavior is identical to that before this property existed.

There is a `shoot` act type that can be used to make additional page images during a job.

### Act data

As Testaro performs the acts of a job, information about the result of each act is inserted into that act. For acts of type `test`, the added properties are:

- `startTime`: When Testaro began to perform the act
- `actualURL`: The tested URL (different from the target URL if the request was redirected)
- `data`: Data generated by the rule engine
- `result`: Result of the testing by the rule engine

The `result` property is an object with one or two (depending on the value of `standard`, as described above) subproperties:

- `nativeResult`: The result (or a compact version of the result) natively produced by the rule engine
- `standardResult`: A Testaro-standardized version of the result

If an act of type `test` contains an `expect` property (specifying expectations about the result), then Testaro also inserts these properties into the act:

- `expectations`: Data on what was expected versus the actual result
- `expectationFailures`: The count of failed expectations

Details about these expectation properties are documened in the `VALIDATION.md` file.

#### Standard results

If the job instructs Testaro to include standard results, then the `result.standardResult` property of each act of type `test` will have four properties:

- `prevented`: Whether the rule engine was prevented from performing the act
- `totals`: An array of 4 integers, counting the rule violations at 4 severity levels
- `outcomeTotals`: An object counting the rule violations by outcome: `{failed, cantTell}`
- `instances`: An array of data about the violations reported by the rule engine

More specifically:

- The `totals` value is an array like this: `[3, 0, 87, 4]`. This example would mean that the rule engine reported 3 failures at severity 0 (the least severe level), none at severity 1, 87 at severity 2, and 4 at severity 3. These four severities are conceptually ordinal, not metric.
- The `outcomeTotals` value is an object like this: `{failed: 87, cantTell: 7}`. It counts the violations (weighted by `count`) that the rule engine asserted versus those it flagged as uncertain.
- The `instances` value is an array of objects, each having these properties:
  - `ruleID`: The ID of the rule that was violated
  - `what`: A description of the rule or of the violation
  - `ordinalSeverity`: The severity of the violation
  - `outcome`: `failed` if the rule engine asserted the violation, or `cantTell` if the rule engine reported that it could not determine whether the rule was violated (the vocabulary of the ACT Rules Format). Every instance has an outcome.
  - `uncertainty` (only with `cantTell`, and only if the rule engine gave a reason): One of `not-computable`, `judgement-required`, `runtime-dependent`, `spec-only`, `equivalence-unknown`, `out-of-scope`
  - `needed` (only with `cantTell`, and only if the rule engine said): What a reviewer must determine to resolve the uncertainty
  - `count`: How many violations of the rule this instance reports
  - `catalogIndex`: Key of the HTML element in the catalog

If no catalog entry was found for the instance, then instead of a `catalogIndex` property Testaro tries to insert a `pathID` property, whose value is a normalized XPath of the offending HTML element.

The `outcome` property is the authoritative certainty signal. In version 78, each tool's `ordinalSeverity` conventions are unchanged from earlier versions: most tools encode uncertainty as a low severity (for example, axe `incomplete` results have severities 0 and 1, and `violations` have severities 2 and 3), so `ordinalSeverity` still mixes certainty with impact, and it mixes them differently per tool. Consumers should read `outcome` for certainty and should not infer it from `ordinalSeverity`. A later major version will redefine `ordinalSeverity` as impact only (0 minor, 1 moderate, 2 serious, 3 critical). Design record: `docs/standard-result-outcome.md`.

Testaro's own rules report `failed` unless the rule's entry in `allRules` (in `tests/testaro.ts`) specifies `outcome: 'cantTell'` (for example, `allCaps`, whose violations are AI estimates) or a violation description carries a prefix: `2:` sets severity 2, `2?:` sets severity 2 and outcome `cantTell`, and `?:` sets outcome `cantTell` at the rule's default severity.

### Checkpoints

A job's acts run in order: a `launch` act opens a page, interaction acts (`button`, `link`, `text`, `press`, `url`, and so on) act on it, and `test` acts run rule engines. A **checkpoint** is a named page state reached by that flow, snapshotted and tested. Checkpoint 0 is the job target as launched; a `checkpoint` act (`{type: 'checkpoint', which: 'name'}`) creates the next one from the live page. A `test` act tests the most recent checkpoint, and each of its standard instances carries the `checkpoint` index. `report.checkpoints[k]` describes each checkpoint: its name, URL, title, the page images (`imageIndexes` into `report.images`), the catalog entries it added (`catalogRange`; every catalog entry also carries `checkpoint`), an ARIA snapshot, and the acts (`replay`), namely interactions and waits, that a test act's browser re-enacts before the rule engine runs, after navigating to `launchURL` or, if the state was reached by navigation alone, to the URL of the checkpoint. Each such test act records `data.replay` with the count of replayed acts and a `fidelity` of `exact` or `divergent`, comparing the replayed page's DOM with the snapshot.

A job's `isolation` property (or the `ISOLATION` environment default) sets how test acts are isolated: `process` (the default, and the previous behavior) runs each test act in a child process with its own browser; `browser` runs test acts in the job's process, each in a fresh context of one browser shared by the job; `page` runs them in the job's process on the live page of the current checkpoint, with no replay, so tools may contaminate one another's page (contaminating testaro rules still get a fresh page). `jobData.isolation` records the level used. Only `process` isolation kills a tool that overruns its time limit; the others report the act as timed out and continue.

When a job has two or more checkpoints, the report gains `flow`, the running list of issues across them. `flow.checkpoints[k]` summarizes each checkpoint (the tools that observed it and its issue count), and `flow.deltas[k - 1]` compares checkpoints `k - 1` and `k`: the issues `added` by the acts between them, those that `persisted`, and those `removed`, each identified by tool, rule ID, element XPath (`pathID`), and start tag, so the same element in two page states is one issue. Only tools that observed both checkpoints are compared (`tools`); the rest are listed as `notObserved`. An earlier issue that a tool did not re-test at the later checkpoint, because its acts there were all scoped to changed subtrees that exclude the issue's element, is listed as `notRetested`, not `removed`. Each delta also carries `structure`, the difference between the two checkpoints' catalogs as XPaths (`added`, `removed`, `changed` start tags, `textChanged`, and the outermost changed elements as `roots`), and `aria`, a line diff of the two ARIA snapshots.

Interaction acts can identify their elements by a `selector` property (any Playwright selector, such as `#name`, `text="Continue"`, or `role=button[name="Continue"]`) instead of an element type and text substring; a `text` act with `clear: true` replaces the input's value (see below). With these, a recorded user path (a start URL and actions of the kinds a Playwright recording yields: `click`, `fill`, `select`, `navigate`, `wait`, `checkpoint`) converts directly into a job: `require('testaro/procs/userPath').getUserPathActs({startUrl, actions, testActs})` returns the acts, one per action, with each `checkpoint` action becoming a `checkpoint` act followed by a copy of each test act in `testActs`.

A `text` act with `clear: true` enters its text only while the field has the focus. If the page moves the focus away (a dialog opens, another field gets the focus late, a frame takes it), Testaro tries again, up to 5 times, and then the act fails with `result.error` `focusLost`, so the text never goes into another element. If the field does not become visible, enabled, and editable within 10 seconds, the act fails with `notEditable`; if the field does not accept the text, with `refused`. The text is not in the error. Fields that are not text fields (such as date and color inputs) and editable content are filled by Playwright without this check. A `text` act without `clear` types its text key by key, and each key goes to whatever element has the focus at that moment, so use `clear` for a password or any other text that must not go elsewhere.

Checkpoint 0, the job target as launched, is tested as soon as the page has loaded (and has been scrolled, if the job has `scroll`), so content that scripts add afterwards is not tested, unless the job has a `lateContentMs` property (or the environment has `LATE_CONTENT_MS`). With `lateContentMs: 5000`, the visit that creates the catalog watches the page until 5 seconds after its load event, and up to 3 seconds more if content is still arriving then, before it makes the page image and the catalog. `report.checkpoints[0].lateContent` tells how long it watched (`watchedMs`) and how long after the load event the page had everything that it had at the end (`readyMs`, or `null` if it already had when the watch began). If content came late, the browser of each test act, and each new browser that the `testaro` tool launches for a rule, waits until the page has as much content as it had then, at most until half a second after `readyMs` and never for more than half a second longer than the watch took, and the time limits of the test acts are extended accordingly. So a page that gets no late content costs the job one watch, and not one for each of its 20 or so visits. What counts as content is the number of visible elements (in open shadow roots too) by tag name, presence of text, and attribute names, other than `class`, `style`, and `data-` attributes: an element, a text, or an `aria-label` that arrives late counts, and a carousel that shows one slide after another does not. Like `scroll`, this changes what is tested, so compare reports only if both or neither had it.

Before Testaro creates a checkpoint, it waits until the page has settled: for half a second, no request for content is under way, nothing in the DOM changes, and no animation runs that is about to end. It waits at most 5 seconds. `report.checkpoints[k].settled` tells whether the page settled, and `settleMs` how long that took. The browser of a test act waits in the same way after it has replayed the acts, but at most 1 second if the page had not settled when the checkpoint was created. Testaro cannot foresee a change that only a timer in the page will make later. To wait for one, use a `state` act with a `pause` property, such as `{type: 'state', which: 'idle', pause: 3000}`, which pauses for that many milliseconds (at most 30000) and then waits for the state. A `wait` action of a user path becomes such an act. Every test act at a later checkpoint repeats the pauses since the last navigation, and the `testaro` tool does so for each of its rules that needs a fresh page, so a long pause makes a job much longer; the time limits of the test acts are extended accordingly.

When a checkpoint is created, the catalog entries of the previous checkpoint that none of its test acts cited (and, with `catalogAncestors`, that are not ancestors of cited entries) are pruned at once, since no later test act can cite them, so a long flow does not accumulate every page state's catalog in the report that each test act reads.

A `test` act may have a `scope` property. The default, `page`, tests the whole page of the act's checkpoint. With `changed`, the act tests only the subtrees that changed since the previous checkpoint (the `roots` of the structure diff, as CSS selectors), for the rules and tools that can be so restricted: the `testaro` rules declared element-local (`local: true` in `allRules`), `axe` (by its `include` context), and `surea11y` (by its context selector, the nearest common ancestor of the roots). Page-level `testaro` rules (heading order, landmarks, duplicate IDs, focus order, hover, motion, and others) and all other tools test the whole page whatever the scope, because any change can alter their verdicts. The act records `data.scope` (`requested`, `applied`, `reason`, `roots`, `pathIDs`, and for `testaro` the `localRules` and `pageRules`), so a reader can see what was and was not re-tested. The act is not scoped, and `jobData.warnings` says why, when there is no previous checkpoint, nothing changed, more than 50 subtrees changed, or the tool cannot restrict itself.

Checkpoint acts are optional. A job without one behaves as before: every test act tests checkpoint 0, and interaction acts before a test act only produce a warning in `jobData.warnings`. In a job with checkpoint acts, interaction acts followed by a test act without a checkpoint act produce an implicit checkpoint and a warning. A rule engine that tests a URL rather than a page (WAVE, and the Nu checkers with `withSource`) cannot test a state reached by interaction; such a test act is prevented with the reason. Details: `docs/checkpoint-scanning.md`.

## Rule-engine details

The rule engines whose tests Testaro performs have particularities described below.

### Alfa

Alfa audits a copy of the page that its page reader (in `@siteimprove/alfa-dom`) serializes, and the reader does not always receive the page's styles. In Alfa 0.120.0 and 0.121.0, a style sheet that contains one rule of a type the reader does not serialize, such as `@container`, `@property`, or `@starting-style`, yields no rules at all ([Siteimprove/alfa#2188](https://github.com/Siteimprove/alfa/issues/2188)), and rules nested in style rules are dropped ([Siteimprove/alfa#1752](https://github.com/Siteimprove/alfa/issues/1752)). The rules of a cross-origin style sheet loaded without CORS are unreadable to the page, and so to the reader. Alfa then audits the page without those styles, which matters most to its rules about color contrast, visibility, and layout.

So that a consumer can tell how far an `alfa` act reflects the page's styles, the act records in `data.styleLosses` what Alfa did not receive, whenever anything is missing:

- `sheets`: the number of the document's style sheets, adopted ones included.
- `losses`: for each sheet the page can read but whose rules Alfa did not all receive, the sheet (its URL, or `inline <style> n` or `adopted n`), the numbers of rules the browser holds (`browserRules`) and Alfa received (`alfaRules`), and the missing rules by type (`lostRules`, for example `{"CSSContainerRule": 1, "CSSStyleRule": 3}`). Rules are counted with the rules they contain, including those of imported sheets.
- `lostRules`: the total of the missing rules.
- `unreadable`: the URLs of the sheets, imported ones included, whose rules the page cannot read.

The act is not prevented: Alfa's results stand as they are. Sheets inside shadow trees are not counted. If the accounting itself fails, its error is in `data.styleLossesError`.

### ASLint

The `aslint` rule engine makes use of the [`aslint-testaro` fork](https://www.npmjs.com/package/aslint-testaro) of the [`aslint` repository](https://github.com/essentialaccessibility/aslint), which, unlike the published `aslint` package, contains the `aslint.bundle.js` file.

### Editoria11y

The `ed11y` rule engine makes use of the `ed11y/editoria11y.min.js` file. It is the `dist/js/ed11y.umd.min.js` file of the [Editoria11y repository](https://github.com/itmaybejj/editoria11y) at the tag `3.0.4`, unmodified. To update it within version 3, copy that file from a later `3.x` tag to `ed11y/editoria11y.min.js`.

Editoria11y 3 shares its tests with Sa11y and identifies them by other names than version 2 did (`MISSING_ALT` where version 2 had `altMissing`). A job that names `ed11y` rules must use the names of version 3. The file `src/js/utils/legacyKeyMap.js` of the Editoria11y repository gives the new name of each old one. Editoria11y has more tests than it runs by default; Testaro runs those that are on by default.

Testaro runs Editoria11y without its user interface (`alertMode: 'headless'`), without the style sheet it would otherwise request from a content-delivery network, and with inspection of open shadow roots. An Editoria11y error becomes a `failed` instance and an Editoria11y warning becomes a `cantTell` instance. Editoria11y runs its tests in groups. If a group throws an error, the error is reported in `nativeResult.toolErrors` and the results of the other groups stand. If Editoria11y fails outside those groups, the act is prevented.

### HTML CodeSniffer

The `htmlcs` rule engine makes use of the `htmlcs/HTMLCS.js` file. That file was created, and can be recreated if necessary, as follows:

1. Clone the [HTML CodeSniffer package](https://github.com/squizlabs/HTML_CodeSniffer).
1. Make that package’s directory the active directory.
1. Install the HTML CodeSniffer dependencies by executing `npm install`.
1. Build the HTML CodeSniffer auditor by executing `grunt build`.
1. Copy the `build/HTMLCS.js` and `build/licence.txt` files into the `htmlcs` directory of Testaro.
1. Edit the Testaro copy of `htmlcs/HTMLCS.js` to produce the changes shown below.

The changes in `htmlcs/HTMLCS.js` are:

```diff
479a480
>     '4_1_2_attribute': 'attribute',
6482a6484
>     var messageStrings = new Set();
6496d6497
<         console.log('done');
6499d6499
<         console.log('done');
6500a6501
>       return Array.from(messageStrings);
6527,6528c6528,6529
<         var node = msg.element.cloneNode(true);
<         node.innerHTML = '...';
---
>         var node = msg.element.cloneNode(false);
>         node.appendChild(document.createTextNode('...'));
6531c6532,6534
<       console.log('[HTMLCS] ' + typeName + '|' + msg.code + '|' + nodeName + '|' + elementId + '|' + msg.msg + '|' + html);
---
>       messageStrings.add(
>         typeName + '|' + msg.code + '|' + nodeName + '|' + elementId + '|' + msg.msg + '|' + html
>       );
```

The change at line 6527 makes the excerpt of an element (its start tag, `...`, and its end tag) without assigning to `innerHTML`, which a page that requires Trusted Types (`require-trusted-types-for 'script'`) forbids. It also copies only the element and not its descendants.

### Accessibility Checker

The `ibm` tests require the `aceconfig.js` file.

As of 2 March 2023 (version 3.1.45 of `accessibility-checker`), the `ibm` rule engine threw errors when hosted under the Windows operating system. To prevent these errors, it was possible to edit two files in the `accessibility-checker` package as follows:

In `node_modules/accessibility-checker/lib/ACEngineManager.js`, remove or comment out these lines starting on line 169:

```javaScript
if (nodePath.charAt(0) !== '/') {
    nodePath = "../../" + nodePath;
}
```

In `node_modules/accessibility-checker/lib/reporters/ACReporterJSON.js`, add these lines starting on line 106, immediately before the line `var resultsFileName = pathLib.join(resultDir, results.label + '.json');`:

```javaScript
// Replace the colons in the label with hyphen-minuses.
results.label = results.label.replace(/:/g, '-');
```

These changes were proposed as [pull requests 1333 and 1334](https://github.com/IBMa/equal-access/pulls).

The `ibm` rule engine is one of two rule engines (`testaro` is the other) with a `withItems` property. If you set `withItems` to `false`, the result includes the counts of “violations” and “recommendations”, but no information about the rules that gave rise to them.

### Nu Html Checker

The `nuVal` and `nuVnu` rule engines perform the tests of the Nu Html Checker. The `nuVal` rule engine is a remote service with an API. The `nuVnu` rule engine is installed as a dependency. A job can choose either one, or can try `nuVal` and if it fails then invoke `nuVnu`.

Its `rules` argument is **not** an array of rule IDs, but instead is an array of rule _specifications_. A rule specification for `nuVal` or `nuVnu` is a string with the format `=ruleID` or `~ruleID`. The `=` prefix indicates that the rule ID is invariable. The `~` prefix indicates that the rule ID is variable, in which case the `ruleID` part of the specification is a matching regular expression, rather than the exact text of a message. This `rules` format arises from the fact that `nuVal` and `nuVnu` generate customized messages and do not accompany them with rule identifiers.

### Pour Engine

The `pour` rule engine makes use of the `pour/pour.min.js` file, a bundle that Testaro builds from the upstream [pour-engine](https://github.com/pourdev/pour-engine) repository (MIT), because upstream publishes no distributable bundle. The `pour/README.md` file documents the build command and the pinned upstream version. Testaro injects the bundle into the page and runs every rule. Findings in the engine's `violations` bucket become standard instances with outcome `failed`; findings in its `incomplete` bucket become instances with outcome `cantTell`. The engine's `passes`, `inapplicable`, and `manualReview` buckets are tallied in the act's `data` property and never become instances. If the bundle is missing or fails to define its global, the act is reported as prevented.

### QualWeb

The `qualWeb` rule engine performs the ACT rules, WCAG Techniques, and best-practices tests of QualWeb. Only failures and warnings are included in the report. The EARL report of QualWeb is not generated, because it is equivalent to the report of the ACT rules tests.

QualWeb allows specification of rules for 3 modules: `act-rules`, `wcag-techniques`, and `best-practices`. If you include a `rules` argument in a QualWeb test act, its value must be an array of 1, 2, or 3 strings. Any string in that array is a specification for one of these modules. The string has this format:

```javascript
'mod:m,n,o,p,…'
```

In that format:

- Replace `mod` with `act`, `wcag`, or `best`.
- Replace `m`, `n`, `o`, `p`, etc. with the 0 or more integers that identify rules.

For example, `'best:6,11'` would specify that QualWeb is to test for `best-practices` rules `QW-BP6` and `QW-BP11`, but not for any other `best-practices` rules.

When a string contains only a module prefix and no integers, such as `best:`, it specifies that the module is not to be run at all.

When no string pertains to a module, then QualWeb will test for all of the rules in that module.

Thus, when the `rules` argument is omitted, QualWeb will test for all of the rules in all of these modules.

The target can be provided to QualWeb either as HTML or as a URL. Experience indicates that the results can differ between these methods, with each method reporting some rule violations or some instances that the other method does not report. For at least some cases, more rules are reported violated when HTML is provided (`withNewItems: false`).

QualWeb creates sandboxed Playwright pages to perform its tests on. Therefore, the host must permit sandboxed browsers to be launched. See the discussion above about browser security.

### SureA11y

The `surea11y` rule engine makes use of the `surea11y/surea11y.browser.js` file, the standalone browser bundle that [`@surea11y/core`](https://github.com/SureA11y/core) publishes, vendored verbatim. That package is licensed under the Mozilla Public License 2.0, unlike the MIT-licensed or Apache-licensed rule engines; the vendored file must not be modified. The `surea11y/README.md` file documents the pinned upstream version and the result shape. Testaro injects the bundle into the page and runs every automatic rule. The engine reports an outcome per rule (`pass`, `fail`, `cantTell`, or `notApplicable`) and may grade individual occurrences of a `fail` rule as `cantTell`. Occurrences graded `fail` become standard instances with outcome `failed`; occurrences graded `cantTell` become instances with outcome `cantTell`, carrying the engine's `uncertainty` code and `needed` guidance when it supplies them. Rules of type `manual` and rules with outcome `pass` or `notApplicable` are tallied in the act's `data` property and never become instances.

### Testaro

The rules that Testaro can test for are implemented in files within the `testaro` directory.

The Testaro rules are classified by an `allRules` array defined in the `tests/testaro.ts` file. Each item in that array is an object with these properties:

- `id`: the rule ID.
- `what`: a description of the rule.
- `contaminates`: whether the test for the rule modifies the page, requiring the next test to launch a new browser for test isolation
- `concurrent` (optional): whether the test for the rule runs concurrently with the tests for the other rules, on a page that it launches itself, instead of in their sequence. Concurrent tests start before the other tests and end before the act ends, and their results are recorded in the order of `allRules`. Currently only `motion` is concurrent: it waits between page images, and running concurrently keeps that waiting from lengthening the act.
- `needsAccessibleName`: whether the rule requires an added script adding an accessible-name computation method to `window`
- `timeOut`: the maximum time in seconds allowed for a test of the rule
- `defaultOn`: whether the rule is to be tested for by default

If you do not specify rules when using the `testaro` rule engine, Testaro will test for its default rules, in the order in which they appear in the array.

A `testaro` test act can select its rules in either of two ways:

- `rules`: an array of rule IDs. Exactly these rules are tested for, whether or not they are default rules.
- `rulesForcedOn` and `rulesForcedOff`: arrays of rule IDs that adjust the default rules. The default rules are tested for, plus those in `rulesForcedOn`, minus those in `rulesForcedOff`. For example, `rulesForcedOff: ['hover']` tests for every default rule except `hover`, and `rulesForcedOn: ['motion']` tests for every default rule and `motion`. Either property may be used alone.

Rules are always tested for in the order of the `allRules` array, whatever the order in which they are named. The rule specification is invalid, and the act is prevented without testing for any rule, if `rules` is combined with `rulesForcedOn` or `rulesForcedOff`, if a rule is in both `rulesForcedOn` and `rulesForcedOff`, if `rules` is empty, or if `rules` or `rulesForcedOn` names a rule that does not exist. The act’s `data.error` says why, and `data.rulesInvalid` lists any rules that do not exist. A rule in `rulesForcedOff` that does not exist is ignored, because not testing for it is harmless; it is listed in `data.rulesInvalid` and in a warning in `data.ruleWarnings`.

The earlier form of `rules`, whose first item is `'y'` (only the listed rules) or `'n'` (the default rules except the listed rules), is still accepted but deprecated, and an act that uses it gets a warning in `data.ruleWarnings`. Replace `['y', …]` with the list of rule IDs alone, and `['n', …]` with `rulesForcedOff`. The earlier form will be removed in a future major version.

The `testaro` rule engine (like the `ibm` rule engine) has a `withItems` property. If you set it to `false`, the `standardResult` object will contain an `instances` property with summaries that identify issues and instance counts. If you set it to `true`, some of the instances will be itemized.

Unlike any other rule engine, the `testaro` rule engine requires a `stopOnFail` property, which specifies whether a failure to conform to any rule (i.e. any value of `totals` other than `[0, 0, 0, 0]`) should terminate the execution of tests for the remaining rules. A failure does not terminate a concurrent test, and a concurrent test does not terminate other tests.

The `motion` rule is not tested for by default, because it costs a second visit to the page per act; a deployment can include it with `rulesForcedOn: ['motion']`, for example in scans scheduled less often than its ordinary scans. It tests a page during one visit. On a page of its own, with a viewport 8 device screens tall (capped at 16,000 device pixels) so that motion below the fold is in view, it waits for a grace period (1.5 seconds by default) after the page loads (or after a checkpoint’s acts are replayed), then makes three images, the second and third 4.9 and 10.4 seconds after the first by default (whatever time the making of an image takes), so that carousels advancing at the default speeds of common libraries (every 3 or 5 seconds) are likely to change between each pair of images. The images are compared after the third is made. Any change after the grace period is reported: a change between the second and third images as continuing motion, and a change only between the first and second as a one-time change after loading. The ordinal severity depends on the changed area, measured as a fraction of one device screen, and is one level higher for continuing motion. Changes smaller than 0.01% of a screen are disregarded as noise. Because motion can be invisible to an automated browser (a video service may refuse to play for bots, or a browser type may be unable to decode a video), the rule also reports, after the third image, each rendered element that the page instructs to play automatically: a `video` element with `autoplay` (or playing after a script started it), an embedded YouTube, Vimeo, Wistia, or Dailymotion player whose URL requests autoplay, and a Lottie player with `autoplay`. The instruction suffices for a violation (outcome `failed`), whether or not the motion appears in the images. An iframe that only permits autoplay (`allow="autoplay"`) is not reported. A `testaro` act may override the grace period and intervals, in milliseconds, with `args: {motion: [graceMs, firstIntervalMs, secondIntervalMs]}`. The rule’s `data` records the timing, viewport, changed areas, and elements instructed to play automatically.

Tests of the `testaro` tests (i.e. _validation_) could previously be performed as documented in the `VALIDATION.md` file. This functionality has broken and its redesign is planned.

One Testaro rule, `allCaps`, is currently being tested for in part with the assistance of the Claude Haiku artificial intelligence (AI) model. To obtain that assistance, you need an Anthropic API key, and its value must be assigned to the `ANTHROPIC_API_KEY` environment variable in the `.env` file. If no valid API key is set there, the rule will be tested for, but without AI assistance. The rule examines the live page, so it tests the page state of the act’s checkpoint and, in an act with `scope: 'changed'`, only the changed subtrees. It considers only literal capitals, i.e. the characters of text nodes: capitals produced by styles (`text-transform: uppercase`) are the subject of the `allCapStyle` rule, which is not tested for by default. A run of capitals is attributed to the element whose own text contains it. Validation of the rule does not use the API: its validator scripts the responses of a local mock of the service (`validation/aiMock.js`), including failures, so no API key is needed for validation.

### WAVE

If a `wave` test act is included in the job, the WAVE tests will be performed either by the subscription API or by the stand-alone API.

If you want the subscription API to perform the tests, you must get a WAVE API key from [WebAIM](https://wave.webaim.org/api/) and assign it as the value of an environment variable named `WAVE_KEY`. The subscription API does not accept a transmitted document for testing. WAVE must be given only a URL, which it then visits to perform its tests. Therefore, you cannot manipulate a page and then have WAVE test it, or ask WAVE to test a page that cannot be reached directly with a URL.

If you want the stand-alone API to perform the tests, you need to have that API installed and running, and the `wave` test act needs to define the URL of your stand-alone API. The test act can also define a `prescript` script and/or a `postscript` script.

## Contribution

You can define additional Testaro rules and functionality. Contributions are welcome.

Please report any issues, including feature requests, at the [repository](https://github.com/YRA-Tech/testaro/issues).

## Accessibility principles

The rationales motivating the Testaro-defined tests can be found in comments within the files of those tests, in the `testaro` directory. Unavoidably, each test is opinionated. Testaro itself, however, can accommodate other tests representing different opinions. Testaro is intended to be neutral with respect to questions such as the criteria for accessibility, the severities of accessibility defects, whether accessibility is binary or graded, and the distinction between usability and accessibility.

## Challenges

### Abnormal termination

On some occasions a test throws an error that cannot be handled with a `try`-`catch` structure. It has been observed, for example, that the `ibm` test does this when the page content, rather than the page URL, is given to `getCompliance()` and the target is `https://globalsolutions.org`, `https://monsido.com`, or `https://www.ambetterhealth.com/`.

Some rule engines take apparently infinite time to perform their tests on some pages. One website whose pages prevent 5 of the rule engines from ever completing their tests is the site of BrowserStack.

To handle such fatal errors and stalls, Testaro runs the tests of each rule engine in a separate forked child process that executes the `procs/doTestAct.js` module. The parent process subjects each rule engine to a time limit and kills the child if the time limit expires.

### Activation

Testing to determine what happens when a control or link is activated is straightforward, except in the context of a comprehensive set of tests of a single page. There, activating a control or link can change the page or navigate away from it, interfering with the remaining planned tests of the page.

The Playwright “Receives Events” actionability check does **not** check whether an event is dispatched on an element. It checks only whether a click on the location of the element makes the element the target of that click, rather than some other element occupying the same location.

### Test prevention

Test targets employ mechanisms to prevent scraping, multiple requests within a short time, automated form submission, and other automated actions. These mechanisms may interfere with testing. When a test act is prevented, Testaro reports this prevention.

Some targets prohibit the execution of alien scripts unless the client can demonstrate that it is the requester of the page. Failure to provide that evidence results in the script being blocked and an error message being logged, saying “Refused to execute a script because its hash, its nonce, or unsafe-inline does not appear in the script-src directive of the Content Security Policy”. This mechanism affects rule engines that insert scripts into a target in order to test it. To comply with this requirement, Testaro obtains a _nonce_ from the response that serves the target. Then the file that runs the rule engine adds that nonce to the script as the value of a `nonce` attribute when it inserts its script into the target.

Some targets have been found erratically to prevent the creation of page images. When page images have been created, during the `motion` test in `testaro` some targets have been found to prevent their comparison by BlazeDiff, but comparison by `pixelmatch` has succeeded. For this reason, although reportedly slower, `pixelmatch` is the library used for image comparison.

### Rule-engine duplicativity

Rule engines sometimes do redundant testing, in that two or more rule engines test for the same defects, although such duplications are not necessarily perfect. This fact creates problems:

- One cannot be confident in excluding some tests of some rule engines on the assumption that they perfectly duplicate tests of other rule engines.
- The Testaro report from a job documents each rule engine’s results separately, so a single defect may be documented in multiple locations within the report, making the direct consumption of the report inefficient.
- An effort to aggregate the results into a single score may distort the scores by inflating the weights of defects that happen to be discovered by multiple rule engines.
- Rule engines use different methods for identifying the locations of elements that violate rule-engine rules.

### Rule-engine malfunctions

Rule engines can become faulty. For example, Alfa stopped reporting any rule violations in mid-April 2024 and resumed doing so at the end of April. In some cases, such as this, the rule-engine maker corrects the fault. In others, the rule engine changes and forces Testaro to change its handling of the rule engine.

### Dependency deployment

The behavior of Testaro as a dependency of an application deployed on a virtual private server has been observed to be vulnerable to slower performance and more frequent test preventions than when Testaro is deployed as a stand-alone application on a workstation. The configuration of Testaro has been tuned for mitigation of such behaviors.

### Containerized deployment

A reference container image for stand-alone deployment, in which all rule engines run, is defined by the `Dockerfile` and `docker-compose.yml` files at the project root and documented in [CONTAINERS.md](CONTAINERS.md).

### Headless browser fidelity

Testaro normally performs tests with headless browsers. Some experiments appear to have shown that some test results are inaccurate with headless browsers, but this has not been replicated. The `launch` function in the `run` module accepts a `headEmulation` argument with `'high'` and `'low'` values. Its purpose is to permit optimizations of headless browsers to be turned off, so browsers behave and appear more similar to headed browsers. Observation has failed to show any performance cost, so `'high'` is the default value.

## Repository exclusions

Any files in the `temp` or `tmp` directory are presumed ephemeral and are not tracked by `git`. Jobs create temporary files in subdirectories of `tmp` and delete those subdirectories on termination.

## Related work

### Testilo

[Testilo](https://www.npmjs.com/package/testilo) is an application that:

- converts lists of targets and lists of issues into jobs
- produces scores and adds them to the raw reports of Testaro
- produces human-oriented HTML digests from scored reports
- produces human-oriented HTML comparisons of the scores of targets

Testilo contains procedures that reorganize report data by issue and by element, rather than rule engine, and that compensate for duplicative tests when computing scores.

Report standardization could be performed by other software rather than by Testaro. That would require sending the original reports to the server. They are typically larger than standardized reports. Whenever users want only standardized reports, the fact that Testaro standardizes them eliminates the need to send the original reports anywhere.

### Kilotest

[Kilotest](https://www.npmjs.com/package/kilotest) is an application that offers a simplified interface to Testaro. At present it is [deployed as a public service](https://kilotest.com/).

## Code style

The JavaScript code in this project generally conforms to the ESLint configuration file `.eslintrc.json`. However, the `htmlcs/HTMLCS.js` file implements an older version of JavaScript. Its style is regulated by the `htmlcs/.eslintrc.json` file.

## History

Work on the `testaro` tests in this package began in 2017, and work on the multi-package ensemble that Testaro implements began in early 2018. These two aspects were combined into an “Autotest” package in early 2021 and into the more single-purpose packages, Testaro and Testilo, in January 2022.

On 12 February 2024 ownership of the Testaro repository was transfered from the personal account of contributor Jonathan Pool to the organization account `cvs-health` of CVS Health. The MIT license of the [repository](https://github.com/cvs-health/testaro) did not change, but the copyright holder changed to CVS Health.

Maintenance of the repository owned by CVS Health came to an end on 30 September 2025. The current repository was forked from the `cvs-health` repository in October 2025 and then unlinked from the fork network, by agreement with CVS Health.

## Version change notes

These notes cover versions from 73.0.0 (May 2026) onward. The date of each version is its npm publication date, except that versions marked “unpublished” were committed but not published to npm, and their changes first reached npm in the next published version. Changes in earlier versions are recorded in the commit history.

### 79

- **79.1.0** (1 January 2027). **A job can wait for content that arrives after the page has loaded** (#36, #287). A job tested its target as soon as the page had loaded, so content that scripts add later was missing from the catalog and the page image, and some tools reported nothing in it. With the new job property `lateContentMs` (or `LATE_CONTENT_MS`), the visit that creates the catalog watches the page until it is that old, and the other visits wait only if content came late. `checkpoints[0].lateContent` tells what the watch found. On 43 home pages with `lateContentMs: 5000`, a job of 21 visits would take 12 seconds longer on average with `scroll` and 26 seconds longer without it. Without the property, or with 0, nothing changes. Like `scroll`, it changes what is tested, so compare reports only if both or neither had it. The section [Checkpoints](#checkpoints) says what counts as content and how long each visit waits. The new validators are `lateContent` and `lateContentNone`.
- **79.0.1** (27 December 2026). **The Nu Html Checker is 26.12.22, which fixes a critical vulnerability in its web service** (#279, #284). In earlier versions, a request to the service can run commands on its server ([GHSA-h42g-x9f9-rgvr](https://github.com/validator/validator/security/advisories/GHSA-h42g-x9f9-rgvr)). The `nuVnu` tool runs only the command-line checker, which is not affected by itself, and its results on the validation targets are the same as before. **If `TESTARO_NU_URL` identifies a checker that you host, update that checker, too**, because installing this version of Testaro does not. The reference Compose stack now pulls the current image of the checker on every `docker compose up`, but a container that is already running keeps its old image until it is recreated. `CONTAINERS.md` says more. Without `TESTARO_NU_URL`, `nuVal` uses the public service of the W3C, which is offline on the date of this version, so `nuVal` acts are prevented; a `nuVnu` act later in the same job then runs in its place.
- **79.0.0** (23 December 2026). **Breaking: Editoria11y is 3.0.4, and every `ed11y` rule has a new name** (#274). Version 3 of Editoria11y shares its tests with Sa11y and uses their names, so `altMissing` is now `MISSING_ALT`. A job that names `ed11y` rules must use the new names, and an application that classifies results by rule must know them: `testaro-issues` does from version 1.2.1. The file `src/js/utils/legacyKeyMap.js` of the Editoria11y repository gives the new name of each old one. The new tests include links to Word, Excel, PowerPoint and audio files that do not say so, underlined text that is not a link, and links to missing places in the page. In standard instances, `what` is now the title of the test, in plain text, instead of the whole advice. In native results, an instance has `type`, `title` and `content` and no longer has `dismissalKey`, and `toolErrors` lists the errors of any group of tests that failed. Errors are still `failed` and warnings `cantTell`. The renamed rules keep their level, with one exception: an empty header cell at the start of a row is always a warning, where it was an error in a row that follows another. A table with only one cell is now a warning under a rule of its own (`TABLES_SINGLE_CELL`), where it was an error under `tableNoHeaderCells`. Some findings are cited on another element: an image without a text alternative in a link is one finding on the image instead of one on the image and one on the link. An application that reads the version of Editoria11y from `ed11y/editoria11y.min.js` finds it in the header comment (`@version 3.0.4-1122`). **`pour` and `surea11y` give an element in an open shadow root its path** (#277, #278). Before, their instances cited a catalog entry with an empty `pathID` for such an element, because Testaro looked it up with `document.querySelector`, which does not enter a shadow root. Now the instance has the composed path, such as `/html/body/main[1]/x-pill[1]/#shadow-root/a[1]`, and the start tag, text and box of the element. The lookup of `wave` is unchanged. The new validators are `ed11y` and `ed11y-page`. The validation suite now fails if it would leave out a validator, and it runs `pauses` and `textEntry`, which it had left out (#275).

### 78

- **78.14.0** (23 December 2026). **A checkpoint is the state that the acts led to, and text goes only into the field that has the focus** (#270, #271). Before, a checkpoint was taken at once, even while the page was still responding to the last act; a pause recorded in a user path took no time on a page that had been idle; and the browser of a test act skipped all waits when it replayed the acts, so tools could test an earlier state. Now Testaro waits, for at most 5 seconds, until the page has settled before it creates a checkpoint, and again after a replay. A `state` act can have a `pause` property (milliseconds, at most 30000), which `getUserPathActs` uses for a `wait` action, and replays repeat the waits as well as the interactions. The time limits of test acts are extended by the time that their replays may spend on waiting. A job with checkpoints takes longer: at least half a second for each later checkpoint and each replay, and each replay repeats the pauses since the last navigation. In reports, each checkpoint after checkpoint 0 has `settled` and `settleMs`, `replay` can include `wait` and `state` acts, which `data.replay.acts` counts, a `state` act with a `pause` has `result.pauseMs`, and interaction acts have a `startTime`. `getUserPathActs` throws an error if the `timeout` of a `wait` action is negative or not a number. A `text` act with `clear: true` enters its text only while the field has the focus. Before, if the page moved the focus at that moment, the text went into another element and the act reported success; now the act tries again and then fails with `result.error` `focusLost`. On a field that does not become editable within 10 seconds it fails with `notEditable`, where it waited without end, and on one that does not accept the text it fails with `refused`. The error does not contain the text. SureA11y is 1.20.1 (#272) and gives the same results as 1.20.0 on the validation targets. The new validators are `pauses` and `textEntry`.
- **78.13.0** (23 December 2026). **An element in an open shadow root has a path and a catalog entry of its own** (#267, #268). Such an element, for example a link inside a web component, had no usable location: `axe`, `ibm` and `qualWeb` cited the `html` element for it, and `alfa`, `ed11y` and the other tools that use `window.getXPath` cited a path that started at the shadow root, such as `/a[1]`, with a catalog entry that had no start tag and no box. Different elements had one `pathID`, so an application that identifies a finding by rule and `pathID` merged them. The `pathID` of such an element is now a composed path: the path of the shadow host, the step `#shadow-root`, and the steps from the shadow root to the element, such as `/html/body/main[1]/x-card[1]/#shadow-root/div[1]/a[1]`. Its catalog entry has its start tag, text and box, and all the tools that report it cite that entry. A `pathID` with this step is not an XPath, so an application that checks a `pathID` against an XPath pattern, or gives it to an XPath evaluator, needs to handle the step (see `catalog` above). On a page with web components, findings that were merged on `/html` become one finding per element. The `pathID` of an element outside a shadow root, which includes an element that a slot shows, is the same as before. Elements in closed shadow roots and in frames are still not in the catalog. The `hover` rule and a `test` act with `scope: 'changed'` use the outermost shadow host where a path would have the step. `@siteimprove/alfa-dom` is now a direct dependency, at the version that the other Alfa packages already installed. The new validator `shadowRoots` runs five tools on a page with shadow roots.
- **78.12.0** (21 December 2026). **The rule engines are at their latest releases** (#265): Alfa 0.121.0, QualWeb best-practices 0.7.14, axe-core 4.14.1, accessibility-checker 4.0.36, vnu-jar 26.12.17, Pour 1.46.3, SureA11y 1.20.0 and Editoria11y 2.4.6. Playwright is 1.66.1 (Chromium 161, Firefox 162), and the CI container and the base image of the Dockerfile are `v1.66.1-noble`. Pour has 11 new rules and SureA11y 7 new automatic rules, so reports can contain rule IDs that a classification of the earlier ones does not know. SureA11y now measures the contrast of text on a page that sets no background, where it asked a question about each such text: on the validation targets its instances fall from 1,002 to 232. Its rules `iframe-title-unique` and `label-title-only` are deprecated upstream and give no instance. A `surea11y` instance takes the severity of its own occurrence, and an occurrence that passed gives no instance. The Nu Html Checker has new messages about ARIA ownership, each of which is a new rule ID. On the validation targets `alfa`, `aslint`, `ed11y`, `htmlcs`, `ibm` and `qualWeb` give the same instances as before, and Playwright 1.66.1 changes none. Not taken: Editoria11y 3, which renames every test, and the rule archive of IBM Equal Access, which stays the one IBM calls "latest" (4.0.27) unless `IBM_ENGINE=package`.
- **78.11.1** (21 December 2026). **A job whose target is a frameset page no longer hangs.** At the end of the catalog phase, and in a `checkpoint` act, Testaro took the ARIA snapshot of the page's `body` element. A frameset document has none, and with Playwright's default timeouts disabled the locator waited for one without end, so the job never reached its first act (#262, #263). The snapshot is now of the `body` or the `frameset`, whichever the document has, or of the root element of a document with neither, such as an SVG or XML document, and it has a time limit of 60 seconds, after which the snapshot is empty and the job goes on. On an ordinary page the snapshot is the same as before.
- **78.11.0** (14 December 2026). **A job can keep, in its catalog, the elements that contain each reported element** (#256, #257). With the new job property `catalogAncestors` set to `true`, the pruned catalog also keeps the ancestors of each entry that it keeps: the entries of the same checkpoint whose `pathID` is a step of that entry's own. An application can then find, from the steps of an element's `pathID`, the elements that contain it, such as the component that it is a part of. In 40 reports on real sites this would have added 44% more catalog entries, because elements share their ancestors. Without the property, or with `false`, the catalog is pruned as before, and `isValidJob` rejects a value that is not a boolean. The CI workflows and the reference container image run Node 26.14.0, the version in the new `.nvmrc` (#251); the package still installs on Node 22.12 and later.
- **78.10.3** (7 December 2026). **An `aslint` act no longer ends with no result at random.** ASLint ran each of its rules in an idle callback, and in Chromium a page stops running idle callbacks once Playwright has used a locator in it, unless the page is producing frames. Testaro waits for the result of ASLint with a locator, so the rules still in the queue never ran, and the act was prevented after 20 seconds with `Attachment of test results to page failed` (#248, #249). ASLint now runs its rules in one pass. The rules, their order and their results are the same. The new validator `aslintRunner` runs five `aslint` acts and fails if one is prevented.
- **78.10.2** (7 December 2026). **The standard instances of `alfa` and `aslint` cite the element that the tool reported.** They cited its parent, because the function that converts the XPaths of those two tools to catalog XPaths removed the last step of every XPath (#245, #246). Findings on sibling elements were merged onto their parent, and a finding on the `html` element or on the document got a catalog entry with an empty path. The same function now leaves the subscript of `tbody[1]` in place, writes the `svg` notation of `aslint` as a tag name, and writes tag names in lower case, as the catalog does. A consumer that identifies findings by their element will see each existing `alfa` and `aslint` finding replaced by one on the right element.
- **78.10.1** (28 November 2026). The package no longer contains the TypeScript sources, only the emitted JavaScript and declaration files. A project that imported Testaro's types had its own `tsc` read `testaro/<module>` as `<module>.ts` instead of `<module>.d.ts`, and type-check Testaro's sources under its compiler options, which fails (#241). The TypeScript no longer uses `any` (Phase 5 of #73, #240). No change in behavior.
- **78.10.0** (28 November 2026). **A job whose ID contains `/`, `\`, or a control character is now invalid** (`Bad job ID (must not contain /, \, or control characters)`), because the ID names the job's files, and `dirWatch` and `call` no longer save files under such an ID (#231, #238). `doJob` gives each job a temporary directory of its own, created with a unique name in `tmp` (or, if that is not writable, in the system's temporary directory), and deletes only that directory, also when the job fails. The directory used to be `tmp/<job ID>`, so an ID containing `../` could make `doJob` delete a directory elsewhere, and if `tmp/<job ID>` could not be created, `doJob` deleted the system's temporary directory (#231, #237). `dirWatch` moves a job file that it could not complete (not JSON, the job failed, or its report could not be saved) to the `failed` subdirectory of `JOBDIR`, where a continuing watch used to run it again, forever (#231, #237). Three new `testaro` rules, off by default, itemize style inconsistencies: `buttonStyles`, `headingStyles` (among headings of one level), and `linkStyles` (among links of one kind in one landmark region) (#210). An `alfa` act records in `data.styleLosses` the style rules that Alfa did not receive, whenever any are missing (#223). Fixes: a `next` act after an act without a result no longer makes the job fail; a named `next` act (`next: '<name>'`) jumps to the act with that `name`; a test act prevented at a checkpoint reached by interaction sends `actEnd` and records its tool time; and an expectation with an empty property path is unfulfilled, instead of making the report impossible to serialize (#228, #235). A `wave` act may set `url`; a job with a null or array `target`, or without a `device`, is invalid, instead of making validation throw; and an inherited name such as `constructor` is not an act type or a tool (#224, #232). `doJob` no longer adds a process listener for every job (Node warned after 10), `netWatch` keeps a UTF-8 character that is split between response chunks, and a job whose `jobData` is not an object records its abort (#231, #237). The engine is now entirely TypeScript: `job`, `actSpecs`, `launch`, `doActs`, `run`, `call`, `netWatch`, and `dirWatch` are converted, with a declaration file for each, and the acts of a job are typed one by one (`JobAct` in `types.ts`), which `actSpecs` is checked against (Phases 4.5 to 4.8 of #73).
- **78.9.0** (27 November 2026). **`motion` is no longer a default rule**: a `testaro` act tests for it only when it names it, for example with `rulesForcedOn: ['motion']`. It now detects motion during one visit: it runs concurrently with the other `testaro` rules, on a page of its own 8 screens tall, compares three images taken over about 10 seconds, and also reports elements that the page instructs to play automatically (#160). Rule selection: a `testaro` act can name exactly its rules with a plain `rules` list, or adjust the default rules with `rulesForcedOn` and `rulesForcedOff`. The `['y', …]` and `['n', …]` forms still work, but are deprecated and add a warning to `data.ruleWarnings`. An unknown rule in `rulesForcedOff` is a warning instead of invalidating the act, and `data.error` says why a specification is invalid (#209). Fixes: `nuVnu` no longer prevents its act on a page where the Nu checker finds no errors, and it reports that page's warnings and information (#212, #220). When a test act's child process crashes, the parent records `Failed with uncaughtException` or `Failed with unhandledRejection` instead of `Closed with code 1` (#217, #219). In interaction acts: `shoot` masks its `exclusionSelector`. A failed click or Enter key press in a `search` act, or in a `link` act that opens a new page, is recorded as a failure, and `idleTimely` says whether the network became idle. `focus` no longer passes an unsupported timeout. A `text` or `search` act whose `__NAME__` placeholder names an unset environment variable fails, naming the variable, instead of typing `undefined` (#215, #221). The engine modules `actDo`, `checkpoint`, `config`, `dateTime`, `doTestAct`, `error`, `flow`, `getSource`, `nu`, `scope`, `shoot`, `testAct`, `userPath`, and `xPathScript` in `procs` are now TypeScript, with a declaration file for each (Phases 4.1 to 4.4 of #73), and tool adapters load through a typed registry (`tests/registry`).
- **78.8.1** (26 November 2026). Launches no longer make Chromium block a page's requests to other origins (#205, #207). Every browser context sent `Upgrade-Insecure-Requests`, and the scanner identity (`scannerId`; `SCANNER_ID`) when one was configured, with every request of the page. Neither header is CORS-safelisted, so Chromium preflighted each cross-origin request made in CORS mode (a web font, a `fetch` or `XMLHttpRequest` call, a link or script with a `crossorigin` attribute), servers that did not know the header refused, and the request was blocked; pages were tested without those fonts and with those calls failing. `Upgrade-Insecure-Requests` is no longer added, since browsers send it themselves on navigations. The `X-YRA-Scanner` header is now sent only to the site being tested: with the navigations of the page, including their redirects, and with the requests the page makes to its own origin. Other origins, including a site's other hosts, no longer receive it, so a firewall rule that requires the header must be limited to the host being tested. With a scanner identity configured, every request of a page is routed through Testaro, which takes a little time (0 to 0.25 seconds per page load in tests) and disables the browser's HTTP cache. `npm run headers` validates the headers in each browser type.
- **78.8.0** (26 November 2026). A job can keep its browser type: with `navigation.rotateBrowsers` set to `false` (job property; `NAV_ROTATE_BROWSERS`; the default, `true`, is the earlier behavior), a launch that keeps failing is retried in the job's browser type and then fails, instead of moving the job to another browser type (#191). A failed launch or navigation is reported with its reason (a refused request, a timeout, an unresolvable host) instead of `No page` (#189). The `aslint`, `ed11y`, `htmlcs`, `pour`, and `surea11y` tools run on pages whose content security policy forbids inline scripts (#186), and `htmlcs` also on pages that require Trusted Types (#199). Alfa is updated to 0.120.0 (#185), and the `alfa` time limit rises from 35 to 60 seconds (#193). `linkAmb` compares accessible names instead of text contents, so links with the same text and distinct accessible names are no longer reported, and links with different texts and the same accessible name are (#172). `styleDiff` no longer compares font weights, which are inherited (#184). `allCaps` takes its candidates from the literal text of the live page instead of the catalog: it respects checkpoints and `scope`, disregards capitals produced by `text-transform`, and no longer reports the ancestors of an element for the same capitals; it parses the model's answer as JSON, falls back to its rule-based check and records `data.aiError` when the answer is unusable, reports instances in catalog order, and reaches the API at `ANTHROPIC_BASE_URL` if set (#163, #167). Fixes: `.env` is loaded before the modules that read it, so options set there take effect (#195); a page text or an accessible name that is the name of an `Object.prototype` property, such as `constructor`, no longer fails the job (#197). Validation: a validator can script a local mock of the AI service (`aiMock`), and a rule can have variant validators named `<ruleID>-<variant>.json` (#163, #164).
- **78.7.0** (21 October 2026). Dependency refresh (#176): Playwright 1.64.1 (the CI container and the Dockerfile base image move to `v1.64.1-noble` with it), diff 9, dotenv 18, pixelmatch 8, TypeScript 7 (`moduleResolution` becomes `nodenext`; the emitted JavaScript is unchanged). pixelmatch 8 compares colours in OKLab instead of YIQ, so the `motion` rule's changed-pixel percentages can shift slightly at the same threshold. The unused `@qualweb/core`, `@qualweb/playwright-driver`, `@ghostery/adblocker-playwright`, `playwright-extra-plugin-stealth`, and `playwright-dompath` dependencies are dropped (nothing has required them since 78.5.0), and the QualWeb bundles the `qualWeb` tool reads (`@qualweb/qw-page`, `@qualweb/util`, `@qualweb/locale`) become direct dependencies; 278 packages leave the lockfile.
- **78.6.0** (20 October 2026). An outbound proxy for every browser Testaro launches: `TESTARO_PROXY` (an http, https, or socks5 URL, with any credentials) routes the browsers' traffic through that proxy, so tested sites see its address rather than the host's. WebRTC is confined to the proxy in Chromium and Firefox. A malformed value stops launches instead of connecting directly. Nothing changes when the variable is unset (#173).
- **78.5.0** (24 September 2026). The `qualWeb` tool runs in the page under test. It used to give QualWeb the serialized page, which QualWeb loaded into a blank page of its own browser, where relative stylesheet links resolved nowhere, so it tested an unstyled page. CSS-dependent rules (contrast `QW-ACT-R37` and `QW-ACT-R76`, zoomed-text clipping `QW-ACT-R40`, the colour techniques) now see the page's real styles, and their counts change accordingly. A QualWeb rule that throws is excluded and recorded in the act's `data.rulePreventions` instead of failing its whole section (for example `QW-ACT-R76` on `lab()`, `oklab()`, `color()` and `color-mix()` colours, qualweb/qualweb#352). A `qualWeb` act's `stealth` and `adBlock` properties, and `QUALWEB_STEALTH` and `QUALWEB_ADBLOCK`, no longer have any effect. The `ibm` tool's rule engine is selectable with `IBM_ENGINE` (`archive`, the default, or `package`). The ACT validation harness (`validation/act/`) records rule-level outcomes and per-page element snapshots.
- **78.4.0** (2 September 2026). The first npm publication since 78.0.8; it includes the changes of the unpublished versions 78.1.0 through 78.3.0. Deployment options, each a job property when set, else an environment variable, else the earlier behavior: the load state, time limit, and fail-fast-on-4xx policy of navigation (`navigation`; `NAV_WAIT_UNTIL`, `NAV_TIMEOUT`, `NAV_FAIL_FAST_4XX`), a scanner identity request header (`scannerId`; `SCANNER_ID`), a full-page scroll before testing (`scroll`; `PRESCAN_SCROLL`), a branded Chromium channel (`browserChannel`), launch retries per rule of the `testaro` tool (act `retries`; `TESTARO_RULE_RETRIES`), and stealth and ad blocking for the `qualWeb` tool (act `stealth` and `adBlock`; `QUALWEB_STEALTH`, `QUALWEB_ADBLOCK`), which the QualWeb driver had ignored and which are now provided by `playwright-extra` and `@ghostery/adblocker-playwright`. A GitHub Actions workflow publishes the package to npm when a GitHub release is created whose tag matches the package version.
- **78.3.0** (2 September 2026, unpublished). Checkpoints (see [Checkpoints](#checkpoints) and `docs/checkpoint-scanning.md`): a `checkpoint` act snapshots a page state reached by the acts of a job, and test acts test the latest checkpoint, reaching it by replaying the recorded interaction acts; an `isolation` job property (`process`, `browser`, or `page`) governs how test acts are isolated; when a job has two or more checkpoints, the report gains a `flow` property listing the issues added, persisted, removed, and not retested between consecutive checkpoints, with catalog-structure and ARIA-snapshot diffs; a test act may have `scope: 'changed'` to test only the subtrees changed since the previous checkpoint; interaction acts may identify elements by a Playwright `selector`; catalog entries not cited by any test act are pruned incrementally; `procs/userPath.js` converts recorded user paths into acts. Repairs to the act loop (`next`, failed launches, `url`, `state`).
- **78.2.0** (1 September 2026, unpublished). Two new rule engines, `pour` (Pour Engine 1.37.0) and `surea11y` (SureA11y core 1.7.0), each vendored as a browser bundle, bringing the count of rule engines from 10 to 12. All rule validators pass again (47 had been quarantined in 78.0.8), legacy expectation paths are resolved from the catalog, and a harness in `validation/act/` scores engines against the W3C ACT test cases. Dependency updates.
- **78.1.0** (1 September 2026, unpublished). Certainty on standard instances: every instance carries `outcome` (`failed` or `cantTell`), optionally `uncertainty` and `needed`, and the standard result gains `outcomeTotals`; `ordinalSeverity` and `totals` are unchanged, and a later major version will redefine `ordinalSeverity` as impact only (see `docs/standard-result-outcome.md`). TypeScript: the rule modules, tool adapters, core procs, and `types.ts` are TypeScript sources whose emitted `.js` and `.d.ts` files are committed, the package declares `types`, a generated registry (`testaro/registry.ts`) maps rule IDs to rule modules, and the `typecheck`, `build:ts`, `build:registry`, and `lint` scripts are added. The required Node.js version becomes `>=22.12`, and dependencies are pinned to caret ranges instead of `*`. Polling a server (`netWatch`): authentication by a `Basic` authorization header (`NETWATCH_AUTH_TYPE`, `NETWATCH_WORKER_ID`, `NETWATCH_WORKER_SECRET`), job and report URLs no longer assume fixed paths, TLS certificates are verified by default, HTTP statuses are checked, and reports whose delivery fails are saved under `REPORTDIR/netWatchFailed`; the `AGENT` and `NETWATCH_URL_AUTH` variables are deprecated but still honored. Fixes: `ordinalSeverity` is numeric in summary instances of `doTest` rules, `getBasicResult` awaits the catalog index, `styleDiff` chooses the first list link deterministically, `htmlcs` leaves standard totals empty when standard results are off, `ed11y` reports a prevented run instead of crashing, `browserClose` abandons a close that has not settled after 10 seconds, the `elements` rule loads again (a duplicate parameter name had made it a syntax error), and `executionTimeStamp` is validated. Repository URLs point to `YRA-Tech/testaro`, and CI runs the linter, the type check, and the rule validators.
- **78.0.8** (20 August 2026). Copyright and license notices updated; a nonstandard directory removed.
- **78.0.7** (unpublished). `getAttributeXPath` tolerates Nu Html Checker messages without an extract, which had thrown and lost the standardization of the whole act.
- **78.0.6** (20 August 2026). `nuVal` and `nuVnu`: the extract of a message that identifies no element is preserved in the `what` property of the instance.
- **78.0.5** (20 August 2026). `htmlcs`: the `define`, `exports`, and `module` globals are hidden while `HTMLCS.js` is injected, so pages that expose an AMD loader no longer prevent the tool.
- **78.0.4** (19 August 2026). `focAll` reports the specific elements not reached by tabbing and those reached unexpectedly, itemized when `withItems` is true.
- **78.0.3** (unpublished). The `accessibility-checker` dependency is required to be at least 4.0.29.
- **78.0.2** (19 August 2026). `browserClose` actually closes the browser context and browser; previously every browser outlived its act.
- **78.0.1** (19 August 2026). The time budget of the `motion` rule rises from 5 to 30 seconds.
- **78.0.0** (19 August 2026). New optional `imageScale` job property: when it is greater than 1, the catalog page is rendered at that device scale factor and a second page image, at device-pixel scale, becomes the second item of `images`; the first item stays at CSS-pixel scale. The major version was incremented because of the added job property.

### 77

- **77.2.1** (19 August 2026). The catalog records no `boxID` for elements that are laid out but not painted (`visibility: hidden` and `content-visibility: hidden` subtrees).
- **77.2.0** (19 August 2026). During a job the map from path IDs to catalog indexes lives at `report.pathIDs` instead of `catalog.pathID`, so the catalog contains only element entries; the shipped report is unchanged.
- **77.1.0** (19 August 2026). Closed `details` elements are expanded before the page image and the box measurements are made, so the two agree.
- **77.0.4** (18 August 2026). Validation: expectations of test acts are resolved against `act.result`, so `standardResult` expectation paths work.
- **77.0.3** (18 August 2026). `normalizeURL` resolves relative path segments, so strict jobs with `file:` targets no longer report spurious bad redirections.
- **77.0.2** (18 August 2026). `deSlash` is defined, so strict jobs no longer abort on their first navigation.
- **77.0.1** (18 August 2026). `autocomplete`: its label arrays are spliced correctly, so the name, given-name, family-name, and email heuristics fire. The order in which navigation load-wait conditions are relaxed is improved. Dependency updates.
- **77.0.0** (28 July 2026). Observability: `doJob` accepts a second argument with an `onProgress` callback and emits `jobStart`, `catalogStart`, `catalogEnd`, `actStart`, `actEnd`, and `jobEnd` events (see [Execution with observability](#execution-with-observability)).

### 76

- **76.2.2** (28 July 2026). Container versioning requirements documented; dependency updates.
- **76.2.1** (28 July 2026). The catalog no longer fails on pages whose scripts extend `Array.prototype`.
- **76.2.0** (27 July 2026). When a target repeatedly rejects a job, the job's `browserID` is changed.
- **76.1.2** (27 July 2026). The launch context honors a user agent supplied by the job for device emulation instead of overriding it.
- **76.1.1** (26 July 2026). Corrections related to containerization.
- **76.1.0** (25 July 2026). The `qualWeb` tool uses the QualWeb Playwright driver instead of Puppeteer. Documentation and dependency updates.
- **76.0.0** (18 July 2026). Containerized deployment: the `TESTARO_CHROMIUM_NO_SANDBOX` environment variable and a reference container image (`Dockerfile`, `docker-compose.yml`, `CONTAINERS.md`). Archived jobs and reports are named by ID in `run` and `dirWatch`, and a `dirWatch` file-deletion bug is corrected. The `validation/watch` directory is removed.

### 75

- **75.2.2** (18 July 2026). The `call` commands tolerate absent `netWatch` environment variables instead of failing.
- **75.2.1** (20 June 2026). A failure to launch a browser for the catalog is fatal to the job.
- **75.2.0** (20 June 2026). When a browser crashes on launch, the launch is retried with a different browser type, and browser-type changes are logged.
- **75.1.0** (6 June 2026). New optional `imageColor` job property: when a catalog is created, a page image with that color type is made the first item of an `images` array in the report. The `motion` rule makes its own screenshot and compares it with that image, using `pixelmatch` instead of BlazeDiff.
- **75.0.0** (5 June 2026). Breaking: the `shoot` act creates a full-page screenshot as a base64-encoded PNG and, with its `exclusionSelector`, `colorType`, and `action` properties, decides what to mask, which color type to use, and whether to return the image in the act result, add it to the `images` array of the report, or save it as a file; the screenshot option of the `launch` act is removed.

### 74

- **74.2.3** (3 June 2026). `axe`: the full `data-xpath` of each flagged element is resolved from the live DOM, because axe truncates the HTML it reports. Dependency updates.
- **74.2.2** (29 May 2026). Additions to `UPGRADES.md`.
- **74.2.1** (26 May 2026). WebKit and Firefox are imported from `playwright-extra` again; 74.2.0 had imported only Chromium.
- **74.2.0** (25 May 2026). The stealth plugin is applied only to Chromium; WebKit and Firefox had rejected a Chromium-only launch option and failed every job.
- **74.1.3** (25 May 2026). The `TESTARO_NU_URL` environment variable overrides the URL of the Nu Html Checker, for a self-hosted checker without the body-size limit of the public one.
- **74.1.2** (25 May 2026). `nuVal` survives empty responses from the W3C validator instead of losing the underlying error.
- **74.1.1** (25 May 2026). The exclude-list form of the `testaro` rule specification (`['n', …]`) actually excludes the listed rules.
- **74.1.0** (25 May 2026). Job-level `stealth` toggle.
- **74.0.1** (25 May 2026). Copyright notices updated.
- **74.0.0** (25 May 2026). New `shoot` act type, making full-page screenshots.

### 73

- **73.0.0** (25 May 2026). Temporary files are kept in a per-job directory under `tmp` at the project root, falling back to the operating system's temporary directory; the `TMPDIRNAME` environment variable and `procs/config.js` are removed.

## Contributing

From 12 February 2024 through 30 September 2025, contributors of code to Testaro executed a [CVS Health OSS Project Contributor License Agreement](https://forms.office.com/pages/responsepage.aspx?id=uGG7-v46dU65NKR_eCuM1xbiih2MIwxBuRvO0D_wqVFUQ1k0OE5SVVJWWkY4MTVJMkY3Sk9GM1FHRC4u) for Testaro before any pull request was approved and merged.

## Future work

Future work contemplated for this project is described in its [issues](https://github.com/YRA-Tech/testaro/issues) and also discussed in the [UPGRADES.md](UPGRADES.md) file.

## Etymology

“Testaro” means “collection of tests” in Esperanto.

## License

© 2021–2025 CVS Health and/or one of its affiliates. All rights reserved.
© 2026 Jeff Witt.
© 2025–2026 Jonathan Robert Pool.

Licensed under the [MIT License](https://opensource.org/license/mit/). See [LICENSE](../../LICENSE) file at the project root for details.

SPDX-License-Identifier: MIT
