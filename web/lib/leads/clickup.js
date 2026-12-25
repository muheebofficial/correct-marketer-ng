/* eslint-disable */
// lib/leads/clickup.js -- the only file that talks to the ClickUp API.
// Server-side only. The token never reaches the browser.
//
// ClickUp facts this relies on (verified against developer.clickup.com):
//  - Create task:  POST /api/v2/list/{list_id}/task, header "Authorization: pk_..." (personal token).
//  - Limits: 100 requests/minute per token on Free, Unlimited and Business plans; HTTP 429 beyond that,
//    with X-RateLimit-Reset (unix seconds). We retry once, briefly, then give up so the visitor is never kept waiting.
//  - The API can SET custom field values but cannot CREATE custom fields, so fields are made once in the ClickUp app.

const base = () => String(process.env.CLICKUP_API_BASE || 'https://api.clickup.com/api/v2').replace(/\/$/, '');
const token = () => String(process.env.CLICKUP_API_TOKEN || '').trim().replace(/^["']+|["']+$/g, '').trim();
const TIMEOUT_MS = Number(process.env.CLICKUP_TIMEOUT_MS) || 4500; // two attempts must fit inside a serverless time limit

class ClickUpError extends Error {
    constructor(message, status, body) { super(message); this.name = 'ClickUpError'; this.status = status; this.body = body; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, path, body) {
    if (!token()) throw new ClickUpError('CLICKUP_API_TOKEN is not set', 0);
    for (let attempt = 0; attempt < 2; attempt++) {
        const res = await fetch(base() + path, {
            method,
            headers: { Authorization: token(), 'Content-Type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (res.status === 429 && attempt === 0) {
            const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000;
            const wait = Number.isFinite(reset) && reset > 0 ? Math.min(2000, Math.max(250, reset - Date.now())) : 500;
            await sleep(wait);
            continue;
        }
        const text = await res.text();
        let json = {};
        try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text.slice(0, 300) }; }
        if (!res.ok) throw new ClickUpError('clickup ' + res.status + ': ' + (json.err || json.error || json.raw || 'request failed'), res.status, json);
        return json;
    }
    throw new ClickUpError('clickup 429: rate limited', 429);
}

// Creates one task. If ClickUp rejects the rich version (a deleted custom field, an unknown status, a bad value),
// the lead is saved again with only a name and description so it is never lost. The result says which happened.
async function createTask(listId, rich, minimal) {
    if (!/^\d+$/.test(String(listId || ''))) throw new ClickUpError('ClickUp list id is missing or not numeric', 0);
    const path = '/list/' + encodeURIComponent(listId) + '/task';
    try {
        const t = await call('POST', path, rich);
        return { id: t.id, url: t.url, degraded: false };
    } catch (e) {
        // A full custom-field allowance (ClickUp Free plan) or a rejected value: keep tags, priority and status.
        if (e instanceof ClickUpError && rich.custom_fields && e.status >= 400 && e.status < 500 && /custom field|usages? exceeded|FIELD_/i.test(e.message + ' ' + JSON.stringify(e.body || {}))) {
            console.warn('clickup: saving without custom fields after:', e.message);
            const { custom_fields, ...noFields } = rich;
            try {
                const t = await call('POST', path, noFields);
                return { id: t.id, url: t.url, degraded: true, reason: e.message };
            } catch (again) { if (!minimal) throw again; e = again; }
        }
        const retryable = e instanceof ClickUpError && e.status === 400 || e instanceof ClickUpError && e.status === 404 && /status|field|tag/i.test(e.message);
        if (!retryable || !minimal) throw e;
        console.warn('clickup: saving reduced task after:', e.message);
        const t = await call('POST', path, minimal);
        return { id: t.id, url: t.url, degraded: true, reason: e.message };
    }
}

// Counts tasks in a list that have a given status. Used for the "places confirmed" counter on the 100 websites page.
async function countByStatus(listId, status) {
    if (!/^\d+$/.test(String(listId || ''))) throw new ClickUpError('ClickUp list id is missing or not numeric', 0);
    const q = '?statuses%5B%5D=' + encodeURIComponent(status) + '&include_closed=true&subtasks=false&page=0';
    const j = await call('GET', '/list/' + encodeURIComponent(listId) + '/task' + q);
    return Array.isArray(j.tasks) ? j.tasks.length : 0; // one page holds up to 100 tasks, which is the campaign cap
}

module.exports = { createTask, countByStatus, ClickUpError };
