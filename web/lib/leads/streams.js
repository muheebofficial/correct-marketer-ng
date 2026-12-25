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

// The custom fields that exist on the "Leads CRM" folder in ClickUp. These are ids, not secrets.
// Audits fill every one of them by default; CLICKUP_FIELDS_AUDIT replaces this map if set.
const DEFAULT_FIELDS = {
    audit: {
        phone: '7ef7afe1-0786-48dd-8d03-62f7ea37be3a',
        email: 'a3447762-9ab5-45da-a82f-1ede14ef7b05',
        business: '5e6460af-280d-4fda-9682-a48dc2712eb3',
        service: '39b6e38a-c345-4c53-9725-ed77c1a91273',
        businessType: '71c3c1ec-2f20-4de5-bac8-253c0ecdb45c',
        score: { id: '1a93a1b6-f4dd-4bb9-adc9-fc7a6b0fb9ab', type: 'number' },
        budget: '8277d63d-8f64-4d0d-97fc-c0b9043f7c6c',
        page: 'f75f263b-34fa-47f9-98c1-2683ab3df224',
        plan: '36fcdb30-de23-4f5e-9c47-c38bc94d0678',
        location: '7607a2ac-490a-4f44-89af-3fd2af7f7374',
        tier: { id: 'a3535ef2-7d5b-4b1f-971a-51656b7f7d7c', options: { hot: 'c7d1db69-7d2d-4735-b9af-80bcabf726ee', warm: '2c42e28d-0e9b-4e33-9223-d9ab9a419a20', nurture: '635a1503-8aec-4735-bd9c-28c0ab42fc5e' } },
    },
};

// Optional: map lead facts to ClickUp custom field ids. Without it every detail still lands in the task description.
//   CLICKUP_FIELDS_SERVICE='{"phone":"<field uuid>","email":"<field uuid>","tier":{"id":"<uuid>","options":{"hot":"<option uuid>"}}}'
// A bare string is a text, email, phone or url field. An object may add type "number" or "date", or dropdown options.
function fieldMapFor(id) {
    assertStream(id);
    const raw = env('CLICKUP_FIELDS_' + up(id));
    if (!raw) return DEFAULT_FIELDS[id] || {};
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
