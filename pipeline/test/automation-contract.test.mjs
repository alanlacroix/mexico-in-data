import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const workflow = read('.github/workflows/happening.yml');
const builder = read('pipeline/build-edition.mjs');
const homepage = read('_data/dailyBrief.js');
const browser = read('index.njk');
const worker = read('ops/publication-watchdog/src/index.mjs');
const weekly = read('_data/weeklyTop.js');

assert.equal((workflow.match(/node pipeline\/build-edition\.mjs/g) || []).length, 1, 'one command must own edition generation');
assert.match(workflow, /push:\s+branches: \[main\]\s+paths: \['ops\/publication-request\.json'\]/,
  'only an explicit repository request path may trigger the push fallback');
assert.doesNotMatch(workflow, /build-happening|build-brief|translate-es|publication-status|publish-edition/);
assert.match(workflow, /git add data\/edition\.json data\/edition-attempts\.json data\/llm-spend\.json data\/editions\/ data\/news\//,
  'a successful edition must commit its immutable history alongside the public artifact');
assert.match(workflow, /EDITION_REQUIRE_REVIEW:\s*'1'/,
  'every production generation trigger must require independent editorial review');
assert.match(workflow, /\$EDITION_STATE" = "review-required"[\s\S]*git add data\/candidates\/ data\/edition-attempts\.json data\/llm-spend\.json/,
  'a review-required edition must persist only its candidate and accounting receipts');
const generationStep = workflow.split('- name: Build one atomic bilingual edition')[1].split('\n      - name:')[0];
assert.match(generationStep, /EDITION_REQUIRE_REVIEW: '1'/);
assert.equal((workflow.match(/EDITION_REQUIRE_REVIEW:/g) || []).length, 1, 'no conditional review override');
for (const trigger of ['push', 'schedule', 'workflow_run', 'workflow_dispatch']) {
  assert.match(workflow, new RegExp(`^  ${trigger}:`, 'm'));
  assert.doesNotMatch(generationStep, /inputs\.[^\n]*REVIEW|REVIEW[^\n]*inputs\./, `${trigger} cannot disable review`);
}
for (const file of fs.readdirSync(path.join(root, '.github/workflows'))) {
  if (file === 'happening.yml') continue;
  assert.doesNotMatch(read(`.github/workflows/${file}`), /run:.*build-edition\.mjs/, `${file} cannot introduce an unguarded generation route`);
}
assert.match(workflow, /Mark candidate as awaiting human review/);
assert.match(workflow, /\[CF-Pages-Skip\].*edition:/);
assert.match(workflow, /steps\.edition\.outcome == 'failure'/, 'a failed publisher must leave the job red after persisting spend');
assert.ok(workflow.indexOf('npm run release') < workflow.indexOf('git add data/edition.json'),
  'the exact site release gate must pass before the edition is committed');
assert.match(workflow, /Retry deployment once without rerunning editorial generation/);
assert.equal((workflow.match(/node pipeline\/verify-production\.mjs/g) || []).length, 3,
  'publication gets verification plus bounded recovery; withdrawal has separate read-only verification');

assert.match(builder, /const MAX_CANDIDATES = 24/);
assert.match(builder, /const MAX_RANKED = 8/);
assert.match(builder, /const MAX_VISIBLE = 5/);
assert.match(builder, /MAX_MODEL_CALLS/);
assert.doesNotMatch(builder, /web_search_|while\s*\([^)]*(?:retry|attempt)/i, 'publication has no search or internal retry loop');
assert.equal((builder.match(/atomicWriteEdition\(target\.file/g) || []).length, 1,
  'there is one atomic write boundary selected by the publication gate');
assert.match(builder, /reviewGate\.publicationTarget/,
  'the builder must choose between public publication and a review candidate explicitly');

assert.match(homepage, /data', 'edition\.json'/);
assert.doesNotMatch(homepage, /brief\.json|publication-status|happening\.json/);
assert.doesNotMatch(browser, /section\.hidden = true/, 'stale last-good cards must never be hidden in the browser');
assert.match(browser, /data-edition-stories/, 'the homepage must render the selected edition stories');
assert.doesNotMatch(browser, /id="sec-numbers"|id="sec-coming"|id="sec-week"/,
  'market dashboards, calendars and the weekly shelf must stay outside the primary reading path');
assert.match(weekly, /data', 'edition\.json'/);
assert.doesNotMatch(weekly, /happening\.json|data\/news|translations\.json/);

assert.doesNotMatch(worker, /publication-status|workflow_runs|contents\/data|recovery/i, 'the clock must not contain an editorial recovery state machine');
assert.match(worker, /edition-dispatch:/);
assert.match(worker, /inputs: \{ slot: due\.slot \}/);

assert.equal(fs.existsSync(path.join(root, '.github/workflows/publication-fallback.yml')), false);
for (const retired of ['pipeline/publish-edition.mjs', 'pipeline/editorial-gate.mjs', 'pipeline/write-publication-status.mjs']) {
  assert.equal(fs.existsSync(path.join(root, retired)), false, `${retired} must remain deleted`);
}
for (const retired of [
  '_data/latestStories.js', 'pipeline/build-happening.js', 'pipeline/build-brief.js',
  'data/brief.json', 'data/es/brief.json', 'data/happening.json',
  'data/publication-status.json', 'data/event-status.json',
]) assert.equal(fs.existsSync(path.join(root, retired)), false, `${retired} must remain deleted`);

for (const file of ['.github/workflows/happening.yml', '.github/workflows/refresh.yml', '.github/workflows/release-check.yml']) {
  const text = read(file);
  assert.doesNotMatch(text, /uses:\s+actions\/[\w-]+@v\d+\b/, `${file} must pin actions to immutable SHAs`);
}
assert.match(workflow, /persist-credentials:\s*false/);
assert.doesNotMatch(read('.github/workflows/refresh.yml'), /github-script|issues:\s*write/);

console.log('automation contract: ok');

assert.match(workflow, /workflows: \[release-check, collect-news\]/);
assert.match(workflow, /TRIGGER_WORKFLOW:.*github\.event\.workflow_run\.name/);
assert.match(workflow, /name: Preserve generated edition diagnostics\s+if:.*\s+continue-on-error: true/,
  'diagnostic upload outages must not block an otherwise validated publication');
assert.match(workflow, /github.event.workflow_run.conclusion == 'success'/);
assert.match(workflow, /github.event.workflow_run.head_branch == 'main'/);
// A skipped downstream run from a CF-Pages-Skip request previously entered
// workflow-level concurrency and replaced a pending reviewed recovery writer.
assert.doesNotMatch(workflow, /^concurrency:/m, 'only eligible edition jobs may enter the production writer queue');
assert.match(workflow, /jobs:\s+edition:\s+if:[^\n]+\n(?:\s+#[^\n]+\n)*\s+concurrency:\s+group: mexico-brief-production-write\s+cancel-in-progress: false/, 'preserve the shared writer lock at eligible job scope');
for (const writer of ['editorial-recovery.yml','approve-edition.yml']) {
  assert.match(read('.github/workflows/'+writer), /group: mexico-brief-production-write\s+cancel-in-progress: false/, writer+' remains serialized with generation');
}

assert.match(workflow, /node pipeline\/publication-plan\.mjs/);
assert.match(workflow, /cron: '20 12 \* \* \*'/);
assert.match(workflow, /cron: '40 12 \* \* \*'/);

const { publicationPlan } = await import('../publication-plan.mjs');
const date = '2026-09-30';
const plan = (event, rows = [], extra = {}) => publicationPlan({event, date, attempts: {attempts: rows}, edition: {editorialDate:date,artifactHash:'current'}, now:new Date('2026-09-30T12:20:00Z'), ...extra});
const attempt = (state, extra = {}) => ({editorialDate: date, slot: 'morning', state, calls:0, costUSD:0, completedAt:`${date}T12:30:00Z`, artifactHash:'current', ...extra});
assert.deepEqual(plan('schedule'), {run: true, slot: 'morning', retry: false});
const midnight = {now:new Date('2026-09-30T06:05:42Z')};
assert.deepEqual(plan('schedule', [], midnight), {run:false,slot:'morning',retry:false,early:true});
assert.equal(plan('schedule', [attempt('failed')], midnight).run, false);
assert.equal(plan('schedule', [attempt('published')], midnight).verify, true);
assert.equal(plan('workflow_dispatch', [], midnight).run, true);
assert.equal(plan('schedule', [], {now:new Date('2026-09-30T12:04:59Z')}).run, false);
assert.equal(plan('schedule', [], {now:new Date('2026-09-30T12:05:00Z')}).run, true);
assert.equal(plan('workflow_run').run, false, 'a code check alone never starts a new editorial attempt');
assert.deepEqual(plan('workflow_run', [attempt('failed')]), {run: true, slot: 'morning', retry: true});
assert.deepEqual(plan('schedule', [attempt('failed', {slot: 'noon'})]), {run: true, slot: 'noon', retry: true});
for (const state of ['published', 'review-required']) assert.equal(plan('workflow_run', [attempt(state)]).run, false);
assert.deepEqual(plan('workflow_run', [attempt('failed', {recoveries: [{}]})]), {run:true,slot:'noon',retry:false});
assert.equal(plan('schedule', [attempt('failed', {slot:'noon',recoveries: [{}]})]).held, true);
assert.throws(() => plan('workflow_run', [attempt('started')]), /requires diagnosis/);
assert.equal(plan('workflow_run', [attempt('failed', {editorialDate:'2026-09-29'})]).run, false);
assert.deepEqual(plan('workflow_dispatch', [], {slot:'noon',retry:true}), {run:true,slot:'noon',retry:true});

const collection = {workflow:'collect-news', now:new Date('2026-09-30T12:22:00Z')};
assert.deepEqual(plan('workflow_run', [], collection), {run:true,slot:'morning',retry:false});
for (const at of ['2026-09-30T12:04:59Z','2026-09-30T12:46:00Z','2026-09-30T22:22:00Z']) {
  assert.equal(plan('workflow_run', [], {...collection,now:new Date(at)}).run,false);
}
for (const at of ['2026-09-30T12:05:00Z','2026-09-30T12:45:59Z']) {
  assert.equal(plan('workflow_run', [], {...collection,now:new Date(at)}).run,true);
}
assert.equal(plan('workflow_run', [], {...collection,workflow:'release-check'}).run,false);
assert.equal(plan('workflow_run', [], {...collection,workflow:'unknown'}).run,false);
assert.equal(plan('workflow_run', [attempt('published')], collection).verify,true);
assert.equal(plan('workflow_run', [attempt('review-required')], collection).run,false);
assert.equal(plan('workflow_run', [attempt('failed')], collection).retry,true);
assert.throws(() => plan('workflow_run', [attempt('started')], collection), /requires diagnosis/);
assert.equal(plan('workflow_run', [attempt('failed',{slot:'noon',recoveries:[{}]})], collection).held, true);
assert.equal(publicationPlan({event:'workflow_run',workflow:'collect-news',date:'2026-10-03',now:new Date('2026-10-03T12:22:00Z'),attempts:{attempts:[]}}).run,true,
  'the morning collection fallback also covers weekends');

const { recordReleaseFailure } = await import('../record-release-failure.mjs');
const rejectedRelease = recordReleaseFailure({attempts:[attempt('published', {artifactHash:'abc',calls:2,costUSD:0.02})]}, date, 'morning');
assert.equal(rejectedRelease.attempts[0].state, 'failed');
assert.equal(rejectedRelease.attempts[0].artifactHash, '');
assert.equal(rejectedRelease.attempts[0].costUSD, 0.02);
assert.equal(rejectedRelease.attempts[0].calls, 2);
assert.equal(publicationPlan({event:'workflow_run',date,attempts:rejectedRelease}).retry, true);
assert.ok(workflow.indexOf('node pipeline/record-release-failure.mjs') < workflow.indexOf('git add data/edition.json'));

assert.equal(plan('workflow_run', [attempt('published')]).verify, true);
assert.throws(() => plan('schedule', [attempt('published')], {edition:{editorialDate:date,artifactHash:'wrong'}}), /does not match/);
const { claimDeploymentRetry } = await import('../claim-deployment-retry.mjs');
const deploymentLedger = {attempts:[attempt('published', {calls:2,costUSD:0.03})]};
claimDeploymentRetry(deploymentLedger,{editorialDate:date,artifactHash:'current'},'2026-09-30T14:00:00Z');
assert.equal(deploymentLedger.attempts[0].costUSD,0.03);
assert.throws(() => claimDeploymentRetry(deploymentLedger,{editorialDate:date,artifactHash:'current'}), /exhausted/);
assert.throws(() => claimDeploymentRetry(deploymentLedger,{editorialDate:date,artifactHash:'wrong'}), /No published attempt/);
assert.match(workflow, /steps.plan.outputs.verify == 'true'/);
assert.match(workflow, /node pipeline\/claim-deployment-retry\.mjs/);

assert.equal(plan('workflow_dispatch', [attempt('published')]).verify, true);

assert.match(workflow, /Preserve audited edition after a release rejection/);
assert.match(workflow, /always\(\) && steps\.edition\.outputs\.state == 'published' && steps\.release\.outcome == 'failure'/);
assert.ok(workflow.indexOf('name: held-edition-') < workflow.indexOf('Record release rejection'));
assert.match(workflow, /EDITION_STATE="release-failed"/);

// A committed review candidate never becomes verification/publication or another
// paid attempt through any production trigger, including an explicit push signal.
for (const event of ['schedule', 'workflow_dispatch', 'workflow_run', 'push']) {
  for (const workflow of event === 'workflow_run' ? ['collect-news', 'release-check'] : ['']) {
    const result = plan(event, [attempt('review-required')], {
      workflow, now:new Date('2026-09-30T12:22:00Z'),
      publicationRequest:{editorialDate:date,slot:'morning',expiresAt:'2026-09-30T12:40:00Z',purpose:'bounded recovery'},
    });
    assert.equal(result.run,false, `${event}/${workflow}: no extra spend`);
    assert.notEqual(result.verify,true, `${event}/${workflow}: candidate is not publication`);
  }
}

// Duplicate notifications stop at planning, without changing receipts or claiming publication.
const failedRows = [attempt('failed', {reason:'quality rejection', recoveries:[{}]}),
  attempt('failed', {slot:'noon', reason:'daily model budget would be exceeded (0.0941 + 0.0611 > 0.2000)'})];
const originalRows = JSON.stringify(failedRows);
for (const event of ['workflow_dispatch', 'schedule', 'workflow_run']) {
  const result = plan(event, failedRows);
  assert.equal(result.run, false);
  assert.equal(result.held, true);
  assert.notEqual(result.verify, true, 'held last-good verification is not fresh publication');
  assert.match(result.reason, /Recorded failure remains unresolved/);
}
assert.equal(JSON.stringify(failedRows), originalRows, 'holds never modify accounting');
assert.equal(plan('workflow_dispatch', [attempt('failed')]).held, true);
assert.equal(plan('workflow_dispatch', [attempt('failed')], {retry:true}).run, true);
assert.equal(plan('workflow_dispatch', failedRows, {retry:true}).held, true);
assert.equal(plan('workflow_dispatch', failedRows, {slot:'noon',retry:true}).run, true,
  'explicit bounded recovery remains available and still faces builder budget checks');
for (const rows of [
  [attempt('failed', {completedAt:''})],
  [attempt('failed', {calls:NaN})],
  [attempt('failed'), attempt('started', {slot:'noon'})],
  [attempt('failed', {calls:1,costUSD:0.1,modelAccounting:{version:1,receipts:[{id:'x',state:'reserved',reservedUSD:0.1,accountedUSD:0.1}]}})],
]) assert.throws(() => plan('workflow_dispatch', rows), /diagnosis|accounting/);
assert.equal(plan('schedule', [attempt('failed', {reason:'network outage'})]).retry, true,
  'a new recoverable failure still receives its bounded retry');
assert.equal(plan('schedule', [attempt('failed', {reason:failedRows[1].reason,calls:1,costUSD:0.01})]).retry, true,
  'budget holds are restricted to zero-call failures');
const { failureSummary } = await import('../failure-summary.mjs');
const morningSummary = failureSummary({attempts:failedRows},date,'morning');
assert.match(morningSummary, /quality rejection/);
assert.doesNotMatch(morningSummary, /budget would/);
assert.match(failureSummary({attempts:failedRows},date,'noon'), /budget would/);
assert.match(failureSummary({attempts:failedRows},'2026-10-01','morning'), /No failed ledger row/);
assert.throws(() => failureSummary({attempts:failedRows},undefined,'morning'), /Invalid/);
assert.throws(() => failureSummary({attempts:[...failedRows,failedRows[0]]},date,'morning'), /Ambiguous/);
assert.match(workflow, /EDITORIAL_DATE: \$\{\{ steps.edition.outputs.editorial_date \|\| steps.plan.outputs.requested_date \}\}/);

assert.throws(() => plan('workflow_dispatch', [attempt('failed'), attempt('failed', {
  slot:'noon', calls:1,costUSD:0.1,modelAccounting:{version:1,receipts:[{id:'other',state:'reserved',reservedUSD:0.1,accountedUSD:0.1}]},
})]), /Unsettled/);
assert.match(morningSummary, /Recorded slot totals.*not new spend/);

const { validateRetainedEdition } = await import('../publication-plan.mjs');
const retained = JSON.parse(read('data/edition.json'));
const registry = {schemaVersion:1,withdrawals:[]};
assert.doesNotThrow(() => validateRetainedEdition(retained,registry));
assert.throws(() => validateRetainedEdition({...retained,artifactHash:'wrong'},registry), /invalid/);
assert.throws(() => validateRetainedEdition(retained,{schemaVersion:1,withdrawals:[{withdrawnHash:retained.artifactHash}]}), /withdrawn/);
assert.throws(() => validateRetainedEdition(retained,{}), /registry/);

for (const completedAt of ['', 'invalid']) assert.throws(() => plan('schedule', [
  attempt('failed', {completedAt}), failedRows[1],
]), /Unsettled edition accounting/);

const descriptiveBudgetRows = structuredClone(failedRows);
descriptiveBudgetRows[1].reason = 'model budget preflight blocked: spent=0.1083, next-call reserve=0.0611, mandatory audit reserve=0.0400, daily limit=0.2000, monthly remaining=1.0000';
assert.deepEqual(plan('workflow_dispatch', descriptiveBudgetRows, {retry:true}),
  plan('workflow_dispatch', failedRows, {retry:true}),
  'new budget diagnostics retain legacy zero-call planning semantics');
for (const event of ['schedule', 'workflow_run']) {
  const result = plan(event, descriptiveBudgetRows, {workflow:'release-check'});
  assert.equal(result.run, false);
  assert.equal(result.held, true);
  assert.match(result.reason, /zero-call budget rejection/);
}
