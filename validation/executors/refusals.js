/*
  © 2026 Jonathan Robert Pool.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/

/*
  refusals.js
  Validator for how launches retry after refusals and other failures (issue #252).

  It serves local pages that imitate the refusals of the sites in #252 (a Cloudflare challenge, a Cloudflare refusal without a challenge, an Akamai refusal that a retry overcomes), a missing page, an unresolvable host, and a page whose network never quiets, and checks how many attempts each launch makes, in which browser types, whether it waits, what it records about the failure, whether a job stops launching after consecutive blocked acts, and whether it carries a looser load state forward. It needs the chromium, webkit, and firefox browser types.

  Execution example:
    npm run refusals
*/

// IMPORTS

const http = require('http');
const {browserClose, launch} = require('../../procs/launch');

// CONSTANTS

// Navigation time limit, short so that timeouts are quick.
const navTimeout = 3000;

// FUNCTIONS

// Returns an HTML document.
const html = (title, body) => `<!DOCTYPE html><html lang="en"><head><title>${title}</title></head><body>${body}</body></html>`;
// Starts the server on a free local port and returns it with its origin and its count of requests by path.
const serve = () => new Promise(resolve => {
  const counts = {};
  const server = http.createServer((request, response) => {
    const path = request.url.split('?')[0];
    counts[path] = (counts[path] || 0) + 1;
    const send = (status, headers, body) => {
      response.writeHead(status, {'Content-Type': 'text/html', ...headers});
      response.end(body);
    };
    if (path === '/challenge') {
      send(
        403,
        {'cf-mitigated': 'challenge', 'cf-ray': '0123456789abcdef-SEA', server: 'cloudflare'},
        html('Just a moment...', '<p>Checking your browser. Your IP: 203.0.113.7</p>')
      );
    }
    else if (path === '/cfblock') {
      send(
        403,
        {'cf-ray': 'fedcba9876543210-SEA', server: 'cloudflare', 'set-cookie': '_hcc=secret; Max-Age=30'},
        html('Forbidden', '<p>Forbidden</p>')
      );
    }
    else if (path === '/akamai') {
      // Refuse the first request and accept the next, as Akamai did in #252.
      if (counts[path] === 1) {
        send(403, {server: 'AkamaiGHost', 'x-akamai-transformed': '9 - 0 pmb=mRUM,2'}, html('Access Denied', '<p>Reference #18.4f2a3e17.1797118443</p>'));
      }
      else {
        send(200, {}, html('Accepted', '<p>Welcome</p>'));
      }
    }
    else if (path === '/missing') {
      send(404, {}, html('Not found', '<p>Not found</p>'));
    }
    else if (path === '/neverIdle') {
      // A page whose network never quiets, so networkidle never arrives but load does.
      send(200, {}, html('Busy', '<p>Busy</p><script>setInterval(() => fetch("/ping?" + Date.now()), 200);</script>'));
    }
    else {
      send(200, {'Content-Type': 'text/plain'}, 'ok');
    }
  });
  server.listen(0, '127.0.0.1', () => {
    resolve({server, counts, origin: `http://127.0.0.1:${server.address().port}`});
  });
});
// Returns a job with test acts, to which launches can belong.
const newReport = (url, navigation = {}, actCount = 1) => ({
  id: 'refusals',
  what: 'Refusal validation',
  strict: false,
  standard: 'only',
  observe: false,
  timeLimit: 120,
  creationTimeStamp: '260101T0000',
  executionTimeStamp: '260101T0000',
  sources: {},
  browserID: 'chromium',
  target: {what: 'refusal validation', url},
  device: {id: 'default', windowOptions: {}},
  navigation: {timeout: navTimeout, ...navigation},
  acts: Array.from({length: actCount}, () => ({type: 'test', which: 'axe', detailLevel: 1})),
  jobData: {visitLatency: 0, visitRejectionCount: 0, preventions: {}}
});
// Launches the page of a URL for an act of a job, collecting instead of printing its log, and returns the page (or null), the elapsed seconds, and the log.
const visit = async (report, url, actIndex = 0, retries = 2) => {
  const {log} = console;
  const logLines = [];
  console.log = line => logLines.push(String(line));
  const startTime = Date.now();
  try {
    const page = await launch({
      report, actIndex, tempBrowserID: 'chromium', tempURL: url, replay: false, retries
    });
    return {page, seconds: (Date.now() - startTime) / 1000, logLines};
  }
  finally {
    console.log = log;
  }
};
// Validates the launches and returns the count of failures.
const validate = async () => {
  let failureCount = 0;
  const check = (what, isOK, detail = '') => {
    console.log(`${isOK ? 'PASS' : 'FAIL'}: ${what}${isOK || ! detail ? '' : ` (${detail})`}`);
    if (! isOK) {
      failureCount++;
    }
  };
  const {server, counts, origin} = await serve();
  try {
    // A Cloudflare challenge: one attempt per browser type, with no waits.
    let report = newReport(`${origin}/challenge`);
    let {page, seconds, logLines} = await visit(report, `${origin}/challenge`);
    let failure = report.acts[0].data?.launchFailure ?? {};
    check('a Cloudflare challenge gets no page', page === null);
    check(
      'a Cloudflare challenge gets one attempt in each browser type',
      failure.attempts === 3 && counts['/challenge'] === 3
      && JSON.stringify(failure.browserIDs) === '["chromium","webkit","firefox"]',
      JSON.stringify(failure)
    );
    check('a Cloudflare challenge is classified', failure.refusalClass === 'cloudflareChallenge');
    check('a Cloudflare challenge causes no waits', ! logLines.some(line => line.includes('Waiting')));
    check(
      'the refusal data has the page title, the masked text, and the user agent',
      failure.rejectionData?.title === 'Just a moment...'
      && failure.rejectionData?.text?.includes('Your IP: [IP]')
      && ! failure.rejectionData?.text?.includes('203.0.113.7')
      && Boolean(failure.rejectionData?.userAgent),
      JSON.stringify(failure.rejectionData)
    );
    check(
      'the act error is short and names the refusal class',
      report.acts[0].data?.error?.includes('cloudflareChallenge')
      && ! report.acts[0].data?.error?.includes('rejection data'),
      report.acts[0].data?.error
    );
    console.log(`(The Cloudflare challenge launch took ${seconds.toFixed(1)} s.)`);
    // A Cloudflare refusal without a challenge: cookie values are not kept.
    report = newReport(`${origin}/cfblock`);
    ({page} = await visit(report, `${origin}/cfblock`));
    failure = report.acts[0].data?.launchFailure ?? {};
    check(
      'a Cloudflare refusal without a challenge is classified and gets one attempt per browser type',
      failure.refusalClass === 'cloudflareBlock' && failure.attempts === 3,
      JSON.stringify(failure)
    );
    check(
      'the refusal data keeps cookie names but not values',
      failure.rejectionData?.headers?.['set-cookie'] === '_hcc',
      JSON.stringify(failure.rejectionData?.headers)
    );
    // An Akamai refusal that a retry in the same browser type overcomes.
    report = newReport(`${origin}/akamai`);
    ({page, logLines} = await visit(report, `${origin}/akamai`));
    check('an Akamai refusal causes a wait before the retry', logLines.some(line => line.includes('Waiting 1 sec.')));
    check(
      'an Akamai refusal is retried in the same browser type and the retry succeeds',
      page !== null && counts['/akamai'] === 2 && report.browserID === 'chromium',
      `requests ${counts['/akamai']}, browser ${report.browserID}`
    );
    await browserClose(page);
    // A missing page with failFast4xx: one attempt; without it: the earlier retries.
    report = newReport(`${origin}/missing`, {failFast4xx: true});
    ({page} = await visit(report, `${origin}/missing`));
    failure = report.acts[0].data?.launchFailure ?? {};
    check(
      'with failFast4xx a missing page gets one attempt',
      page === null && failure.attempts === 1 && failure.status === 404,
      JSON.stringify(failure)
    );
    report = newReport(`${origin}/missing`);
    ({page} = await visit(report, `${origin}/missing`, 0, 1));
    failure = report.acts[0].data?.launchFailure ?? {};
    check(
      'without failFast4xx a missing page gets the earlier retries and browser types',
      failure.attempts === 4,
      JSON.stringify(failure)
    );
    // An unresolvable host with failFast4xx: one attempt.
    report = newReport('http://testaro-refusal-validation.invalid/', {failFast4xx: true});
    ({page} = await visit(report, 'http://testaro-refusal-validation.invalid/'));
    failure = report.acts[0].data?.launchFailure ?? {};
    check(
      'with failFast4xx an unresolvable host gets one attempt',
      failure.attempts === 1 && failure.failureKind === 'unresolvableHost',
      JSON.stringify(failure)
    );
    // Consecutive blocked acts stop the job's launches if so configured.
    report = newReport(`${origin}/cfblock`, {skipAfterBlockedActs: 2}, 3);
    const countBefore = counts['/cfblock'];
    await visit(report, `${origin}/cfblock`, 0);
    await visit(report, `${origin}/cfblock`, 1);
    const blockedCount = counts['/cfblock'];
    ({page, seconds} = await visit(report, `${origin}/cfblock`, 2));
    check(
      'after 2 blocked acts the job is marked blocked',
      report.jobData.blocked?.refusalClass === 'cloudflareBlock' && report.jobData.blocked?.afterAct === 1,
      JSON.stringify(report.jobData.blocked)
    );
    check(
      'a launch of a blocked job sends no request and records why',
      page === null && counts['/cfblock'] === blockedCount && blockedCount - countBefore === 6
      && report.acts[2].data?.launchFailure?.failureKind === 'blocked',
      `requests ${counts['/cfblock'] - countBefore}, ${JSON.stringify(report.acts[2].data)}`
    );
    // Without the option, blocked acts do not stop the job's launches.
    report = newReport(`${origin}/cfblock`, {}, 3);
    await visit(report, `${origin}/cfblock`, 0);
    await visit(report, `${origin}/cfblock`, 1);
    check('by default blocked acts do not stop launches', ! report.jobData.blocked);
    // A looser load state is carried forward if so configured.
    for (const carryRelaxedWait of [true, false]) {
      report = newReport(`${origin}/neverIdle`, {carryRelaxedWait}, 2);
      const before = counts['/neverIdle'] || 0;
      ({page} = await visit(report, `${origin}/neverIdle`, 0));
      await browserClose(page);
      const firstCount = counts['/neverIdle'] - before;
      ({page} = await visit(report, `${origin}/neverIdle`, 1));
      await browserClose(page);
      const secondCount = counts['/neverIdle'] - before - firstCount;
      check(
        `a launch that needed a looser load state records it (carryRelaxedWait ${carryRelaxedWait})`,
        firstCount === 2 && report.jobData.relaxWait === 'partly',
        `first launch requests ${firstCount}, relaxWait ${report.jobData.relaxWait}`
      );
      check(
        `the next launch ${carryRelaxedWait ? 'starts with it' : 'starts strict again'}`,
        secondCount === (carryRelaxedWait ? 1 : 2),
        `second launch requests ${secondCount}`
      );
    }
  }
  catch(error) {
    check('the validation ran', false, error.stack);
  }
  finally {
    server.close();
  }
  return failureCount;
};

// OPERATION

validate().then(failureCount => {
  console.log(failureCount ? `${failureCount} refusal validation failures` : 'Refusal validation succeeded');
  // Flush the standard output and then exit, because lingering browser processes otherwise keep the event loop alive.
  process.stdout.write('', () => process.exit(failureCount ? 1 : 0));
});
