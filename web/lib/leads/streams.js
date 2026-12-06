/* eslint-disable */
// lib/leads/streams.js -- the lead streams, kept completely separate from each other.
// Each stream has its OWN ClickUp list, its OWN settings and its OWN destination switch, so changing or breaking
// one never touches another. Everything is controlled by environment variables (see .env.example).

const STREAMS = ['service', 'contact', 'audit', 'freeguide', 'hundred'];

// Streams that fall back to another stream's list if they have none of their own.
const LIST_FALLBACK = { audit: 'contact' };

// Where each stream saves until you flip its switch. The three site forms and the guide keep using monday.com,
// so nothing changes the moment this ships. 100 websites never had a working destination, so it goes to ClickUp.
const DEFAULT_DESTINATION = { service: 'monday', contact: 'monday', audit: 'monday', freeguide: 'monday', hundred: 'clickup' };

const up = (s) => String(s).toUpperCase();
const env = (k) => String(process.env[k] || '').trim();

function assertStream(id) {
    if (!STREAMS.includes(id)) throw new Error('unknown lead stream: ' + id);
    return id;
}

// Which stream a submission from the guided flow belongs to, decided from the page it was sent from.
function streamForPage(page, source) {
    const p = String(page || '');
    if (/^\/services(\/|$)/.test(p)) return 'service';
    if (/^\/audits(\/|$)/.test(p) || /(audit|assessment)$/.test(String(source || ''))) return 'audit';
    return 'contact'; // /contact and any other page: never drop a lead for lack of a match
}

// "monday", "clickup" or "both" (writes to both while you are moving over; succeeds if either works).
function destinationFor(id) {
    assertStream(id);
    const v = env('LEAD_DEST_' + up(id)).toLowerCase();
    return v === 'monday' || v === 'clickup' || v === 'both' ? v : DEFAULT_DESTINATION[id];
}

function listIdFor(id) {
    assertStream(id);
    return env('CLICKUP_LIST_' + up(id)) || (LIST_FALLBACK[id] ? env('CLICKUP_LIST_' + up(LIST_FALLBACK[id])) : '');
}

// Optional: map lead facts to ClickUp custom field ids. Without it every detail still lands in the task description.
//   CLICKUP_FIELDS_SERVICE='{"phone":"<field uuid>","email":"<field uuid>","tier":{"id":"<uuid>","options":{"hot":"<option uuid>"}}}'
// A bare string is a text, email, phone or url field. An object may add type "number" or "date", or dropdown options.
function fieldMapFor(id) {
    assertStream(id);
    const raw = env('CLICKUP_FIELDS_' + up(id));
    if (!raw) return {};
    try {
        const o = JSON.parse(raw);
        return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    } catch {
        console.error('CLICKUP_FIELDS_' + up(id) + ' is not valid JSON; custom fields skipped');
        return {};
    }
}

const settingsFor = (id) => ({
    id: assertStream(id),
    destination: destinationFor(id),
    listId: listIdFor(id),
    fields: fieldMapFor(id),
    status: env('CLICKUP_STATUS_' + up(id)) || '', // empty = the list's own first status
    assignee: Number(env('CLICKUP_ASSIGNEE_ID')) || null,
});

module.exports = { STREAMS, streamForPage, destinationFor, listIdFor, settingsFor };
