/* eslint-disable */
// lib/leads/save.js -- saves one lead to the right place for its stream.
//   saveLead(stream, lead, legacySaver)
// `legacySaver` is the old monday.com save for that stream (omit it for streams that never used monday).
// destination "monday"  -> legacy only      (today's behaviour)
// destination "clickup" -> ClickUp only
// destination "both"    -> both; succeeds if at least one works, so a move between tools can never lose a lead.

const { createTask } = require('./clickup');
const { buildTask } = require('./format');
const { settingsFor, destinationFor } = require('./streams');

async function saveToClickUp(streamId, lead) {
    const s = settingsFor(streamId);
    if (!process.env.CLICKUP_API_TOKEN) throw new Error('ClickUp is not configured: CLICKUP_API_TOKEN is missing');
    if (!s.listId) throw new Error('ClickUp is not configured: CLICKUP_LIST_' + streamId.toUpperCase() + ' is missing');
    const { rich, minimal } = buildTask(s, { ...lead, stream: streamId });
    return createTask(s.listId, rich, minimal);
}

async function saveLead(streamId, lead, legacySaver) {
    const dest = destinationFor(streamId);
    const jobs = [];
    if (dest !== 'clickup' && typeof legacySaver === 'function') jobs.push(['monday', () => legacySaver()]);
    if (dest !== 'monday' || typeof legacySaver !== 'function') jobs.push(['clickup', () => saveToClickUp(streamId, lead)]);

    const results = await Promise.allSettled(jobs.map(([, run]) => run()));
    const saved = [], failed = [];
    results.forEach((r, i) => {
        if (r.status === 'fulfilled') saved.push({ to: jobs[i][0], result: r.value });
        else failed.push(jobs[i][0] + ': ' + (r.reason && r.reason.message));
    });
    failed.forEach((f) => console.error('lead save failed [' + streamId + '] ' + f));
    if (!saved.length) throw new Error(failed.join(' || ') || 'no destination configured');
    return { saved: saved.map((s) => s.to), failed, degraded: saved.some((s) => s.result && s.result.degraded) };
}

module.exports = { saveLead, saveToClickUp, destinationFor };
