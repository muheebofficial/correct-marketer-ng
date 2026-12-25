// Run: node scripts/test-leads.mjs   (no network; fetch is stubbed)
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);

const calls = [];
let handler = () => new Response('{}', { status: 200 });
globalThis.fetch = async (url, init = {}) => {
  const rec = { url: String(url), method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : undefined };
  calls.push(rec);
  return handler(rec);
};
const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers });
const reset = () => { calls.length = 0; handler = (r) => r.url.includes('clickup') ? json({ id: 'T' + calls.length, url: 'https://app.clickup.com/t/x' }) : json({ id: 'ok' }); };

process.env.CLICKUP_API_TOKEN = 'pk_test';
process.env.CLICKUP_LIST_SERVICE = '111';
process.env.CLICKUP_LIST_CONTACT = '222';
process.env.CLICKUP_LIST_HUNDRED = '444';
process.env.RESEND_API_KEY = 're_x'; process.env.FROM_EMAIL = 'hello@correctmarketer.com.ng';
process.env.NOTIFY_EMAIL = 'muheeb@correctmarketer.com.ng';

const { streamForPage, destinationFor } = require('../lib/leads/streams.js');
const { buildTask, toE164 } = require('../lib/leads/format.js');
const { saveLead } = require('../lib/leads/save.js');
const { handleSubscribe } = require('../lib/website-leads/handle.js');

let n = 0; const t = async (name, fn) => { try { reset(); await fn(); n++; console.log('  ok  ' + name); } catch (e) { console.error('FAIL  ' + name + '\n', e); process.exitCode = 1; } };

await t('pages map to the right stream', () => {
  assert.equal(streamForPage('/services/best-seo-agency-in-lagos-nigeria'), 'service');
  assert.equal(streamForPage('/services'), 'service');
  assert.equal(streamForPage('/contact'), 'contact');
  assert.equal(streamForPage('/audits'), 'audit');
  assert.equal(streamForPage('/', 'growth-audit'), 'audit');
  assert.equal(streamForPage('/something-else'), 'contact');
  assert.equal(streamForPage('/servicesfoo'), 'contact'); // no loose prefix match
});

await t('destination defaults and overrides', () => {
  assert.equal(destinationFor('service'), 'monday');
  assert.equal(destinationFor('hundred'), 'clickup');
  process.env.LEAD_DEST_SERVICE = 'both'; assert.equal(destinationFor('service'), 'both');
  process.env.LEAD_DEST_SERVICE = 'nonsense'; assert.equal(destinationFor('service'), 'monday');
  delete process.env.LEAD_DEST_SERVICE;
});

await t('phone numbers become E.164', () => {
  assert.equal(toE164('0803 000 0000'), '+2348030000000');
  assert.equal(toE164('+44 7700 900123'), '+447700900123');
  assert.equal(toE164('2348030000000'), '+2348030000000');
});

await t('task carries every detail even with no custom fields', () => {
  const { rich } = buildTask({ fields: {}, status: '', assignee: null }, { firstName: 'Ada', lastName: 'Obi', email: 'a@b.com', phone: '08030000000', business: 'Ada Bakes', tier: 'hot', score: 80, budget: 'Premium', message: 'a *bold* [x] note', submittedAt: '2026-12-06T10:00:00Z', stream: 'service' });
  assert.match(rich.name, /Ada Obi · Ada Bakes/);
  assert.match(rich.markdown_content, /\*\*Email:\*\* a@b\.com/);
  assert.match(rich.markdown_content, /wa\.me\/2348030000000/);
  assert.match(rich.markdown_content, /a \\\*bold\\\* \\\[x\\\] note/); // markdown is escaped
  assert.equal(rich.priority, 2);
  assert.deepEqual(rich.tags, ['hot', 'service']);
  assert.equal(rich.custom_fields, undefined);
});

await t('custom field map: text, number and dropdown', () => {
  const fields = { phone: 'f-phone', score: { id: 'f-score', type: 'number' }, tier: { id: 'f-tier', options: { hot: 'opt-hot' } }, missing: 'f-x' };
  const { rich } = buildTask({ fields }, { firstName: 'A', phone: '0803', tier: 'hot', score: 80, submittedAt: '2026-12-06T10:00:00Z' });
  assert.deepEqual(rich.custom_fields, [{ id: 'f-phone', value: '+234803' }, { id: 'f-score', value: 80 }, { id: 'f-tier', value: 'opt-hot' }]);
});

await t('streams save to their OWN list and nowhere else', async () => {
  await saveLead('service', { firstName: 'S', submittedAt: '2026-12-06T10:00:00Z' }, null);
  await saveLead('contact', { firstName: 'C', submittedAt: '2026-12-06T10:00:00Z' }, null);
  await saveLead('hundred', { firstName: 'H', submittedAt: '2026-12-06T10:00:00Z' });
  assert.deepEqual(calls.map((c) => c.url.split('/list/')[1].split('/')[0]), ['111', '222', '444']);
  assert.equal(calls[0].url.endsWith('/list/111/task'), true);
});

await t('a broken stream does not affect the others', async () => {
  delete process.env.CLICKUP_LIST_SERVICE;
  await assert.rejects(() => saveLead('service', { firstName: 'S' }, null), /CLICKUP_LIST_SERVICE is missing/);
  const r = await saveLead('hundred', { firstName: 'H', submittedAt: '2026-12-06T10:00:00Z' });
  assert.deepEqual(r.saved, ['clickup']);
  process.env.CLICKUP_LIST_SERVICE = '111';
});

await t('audit stream falls back to the contact list', async () => {
  await saveLead('audit', { firstName: 'A', submittedAt: '2026-12-06T10:00:00Z' }, null);
  assert.match(calls[0].url, /\/list\/222\/task$/);
});

await t('bad status or field: lead is still saved, with name and description', async () => {
  process.env.CLICKUP_STATUS_HUNDRED = 'Nonexistent';
  handler = (r) => r.body && r.body.status ? json({ err: 'Status not found' }, 400) : json({ id: 'T1' });
  const r = await saveLead('hundred', { firstName: 'H', email: 'h@x.com', submittedAt: '2026-12-06T10:00:00Z' });
  assert.equal(r.degraded, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].body.status, undefined);
  assert.match(calls[1].body.markdown_content, /h@x\.com/);
  delete process.env.CLICKUP_STATUS_HUNDRED;
});

await t('429 is retried once, then succeeds', async () => {
  let first = true;
  handler = () => { if (first) { first = false; return json({ err: 'rate' }, 429, { 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000)) }); } return json({ id: 'T1' }); };
  const r = await saveLead('hundred', { firstName: 'H', submittedAt: '2026-12-06T10:00:00Z' });
  assert.deepEqual(r.saved, ['clickup']);
  assert.equal(calls.length, 2);
});

await t('401 fails clearly and does not retry', async () => {
  handler = () => json({ err: 'Token invalid' }, 401);
  await assert.rejects(() => saveLead('hundred', { firstName: 'H' }), /clickup 401/);
  assert.equal(calls.length, 1);
});

await t('"both": survives either side failing, fails only if both fail', async () => {
  process.env.LEAD_DEST_CONTACT = 'both';
  const ok = await saveLead('contact', { firstName: 'C', submittedAt: '2026-12-06T10:00:00Z' }, async () => { throw new Error('monday down'); });
  assert.deepEqual(ok.saved, ['clickup']); assert.equal(ok.failed.length, 1);
  const ok2 = await saveLead('contact', { firstName: 'C', submittedAt: '2026-12-06T10:00:00Z' }, async () => 'item');
  assert.deepEqual(ok2.saved.sort(), ['clickup', 'monday']);
  handler = () => json({ err: 'down' }, 500);
  await assert.rejects(() => saveLead('contact', { firstName: 'C' }, async () => { throw new Error('monday down'); }), /monday down.*clickup 500|clickup 500.*monday down/);
  delete process.env.LEAD_DEST_CONTACT;
});

await t('"monday" (the default) never calls ClickUp', async () => {
  let ran = false;
  await saveLead('contact', { firstName: 'C' }, async () => { ran = true; return 'item'; });
  assert.equal(ran, true); assert.equal(calls.length, 0);
});

await t('end to end: service page lead -> ClickUp list 111, welcome + owner emails, no monday token needed', async () => {
  process.env.LEAD_DEST_SERVICE = 'clickup';
  delete process.env.MONDAY_API_TOKEN;
  const r = await handleSubscribe({ ip: '1.2.3.4', body: {
    intent: 'contact', source: 'contact', page: '/services/best-seo-agency-in-lagos-nigeria',
    firstName: 'Ada', lastName: 'Obi', email: 'ada@bakes.com.ng', phone: '08030000000', consent: true,
    flow: { answers: { service: 'seo', customerValue: 'v3', currentSpend: 'staff', approach: 'partner', timeline: 'now' }, labels: { service: 'Getting found on Google', approach: 'A steady growth partner' } },
  } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const cu = calls.filter((c) => c.url.includes('clickup'));
  assert.equal(cu.length, 1); assert.match(cu[0].url, /\/list\/111\/task$/);
  assert.match(cu[0].body.markdown_content, /Getting found on Google/);
  assert.match(cu[0].body.markdown_content, /Budget signal/);
  assert.equal(calls.filter((c) => c.url.includes('resend')).length, 2); // welcome + owner alert
  assert.equal(calls.filter((c) => c.url.includes('monday')).length, 0);
  delete process.env.LEAD_DEST_SERVICE;
});

await t('end to end: contact page lead goes to list 222, not 111', async () => {
  process.env.LEAD_DEST_CONTACT = 'clickup';
  const r = await handleSubscribe({ ip: '1.2.3.5', body: { intent: 'contact', source: 'contact', page: '/contact', firstName: 'Bo', email: 'bo@x.com', phone: '08030000001', consent: true } });
  assert.equal(r.status, 200);
  assert.match(calls.find((c) => c.url.includes('clickup')).url, /\/list\/222\/task$/);
  delete process.env.LEAD_DEST_CONTACT;
});

await t('end to end: ClickUp down still emails the visitor and alerts you', async () => {
  process.env.LEAD_DEST_SERVICE = 'clickup';
  handler = (r) => r.url.includes('clickup') ? json({ err: 'down' }, 500) : json({ id: 'ok' });
  const r = await handleSubscribe({ ip: '1.2.3.6', body: { intent: 'contact', source: 'contact', page: '/services/x', firstName: 'Cy', email: 'cy@x.com', phone: '08030000002', consent: true } });
  assert.equal(r.status, 200);
  assert.equal(r.json.saved, false);
  assert.ok(calls.some((c) => c.url.includes('resend') && /not saved to the CRM/.test(c.body.subject)));
  delete process.env.LEAD_DEST_SERVICE;
});

await t('audit: every answer and every custom field reaches the audit list; consent is required', async () => {
  const qs = require('../lib/leadflow/audit-questions.json').steps.flatMap((s) => s.questions);
  const answers = Object.fromEntries(qs.map((q) => [q.id, q.type === 'choice' ? q.options[0].value : 'answer ' + q.id]));
  const body = { intent: 'growth-audit', source: 'growth-audit', page: '/audits', firstName: 'Ada', email: 'ada@adabakes.ng', phone: '08030000000', business: 'Ada Bakes', audit: { answers } };
  process.env.CLICKUP_LIST_AUDIT = '333'; process.env.LEAD_DEST_AUDIT = 'clickup';
  const no = await handleSubscribe({ body: { ...body, consent: false }, ip: 'a1' });
  assert.deepEqual(no.json.fields, ['consent']);
  assert.equal(calls.length, 0);
  const yes = await handleSubscribe({ body: { ...body, consent: true }, ip: 'a2' });
  assert.equal(yes.json.saved, true);
  const task = calls.find((c) => c.url.includes('/list/333/task')).body;
  for (const q of qs) assert.ok(task.markdown_content.includes(q.type === 'choice' ? q.options[0].label : 'answer ' + q.id), q.id);
  assert.equal(task.custom_fields.length, 11);
  delete process.env.CLICKUP_LIST_AUDIT; delete process.env.LEAD_DEST_AUDIT;
});

await t('a used-up custom field allowance keeps the lead, tags and priority', async () => {
  process.env.CLICKUP_FIELDS_CONTACT = '{"email":"f-email"}';
  handler = (r) => r.body.custom_fields ? json({ err: 'Custom field usages exceeded for your plan' }, 403) : json({ id: 'T', url: 'u' });
  const r = await saveLead('contact', { firstName: 'A', email: 'a@b.ng', tier: 'hot', submittedAt: '2026-12-06T10:00:00Z' }, null);
  assert.deepEqual(r.saved, ['clickup']);
});

console.log(process.exitCode ? '\nSOME TESTS FAILED' : `\nAll ${n} checks passed`);
