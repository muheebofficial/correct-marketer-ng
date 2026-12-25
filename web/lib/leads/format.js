/* eslint-disable */
// lib/leads/format.js -- turns a lead into a ClickUp task.
// The task DESCRIPTION always carries every detail, so the full lead is saved even when no custom fields exist.
// (ClickUp's Free Forever plan allows only 60 custom-field values in total, which a few leads would use up.)
// Custom fields, tags and status are optional extras layered on top.

const PRIORITY = { hot: 2, warm: 3, nurture: 4 }; // ClickUp: 1 urgent, 2 high, 3 normal, 4 low

function digits(s) { return String(s || '').replace(/\D/g, ''); }

function toE164(raw) {
    let p = String(raw || '').replace(/[^\d+]/g, '');
    if (!p) return '';
    if (p.startsWith('00')) p = '+' + p.slice(2);
    else if (p.startsWith('0')) p = '+234' + p.slice(1);
    else if (!p.startsWith('+')) p = '+' + p;
    return p;
}

const md = (v) => String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').replace(/([*_`\[\]])/g, '\\$1').trim();

function briefLines(lead) {
    const wa = digits(lead.phone) ? 'https://wa.me/' + (digits(lead.phone).startsWith('0') ? '234' + digits(lead.phone).slice(1) : digits(lead.phone)) : '';
    const rows = [
        ['Name', [lead.firstName, lead.lastName].filter(Boolean).join(' ')],
        ['WhatsApp / phone', lead.phone],
        ['WhatsApp link', wa],
        ['Email', lead.email],
        ['Business', lead.business],
        ['Business type', lead.businessType],
        ['Service', lead.service],
        ['Biggest challenge', lead.challenge],
        ['Lead grade', lead.tier ? String(lead.tier).toUpperCase() + (lead.score != null ? ' (' + lead.score + '/100)' : '') : ''],
        ['Budget signal (estimate)', lead.budget],
        ...((lead.extra || []).map((x) => [x[0], x[1]])),
        ['Message', lead.message],
        ['Page', lead.page],
        ['Form', lead.source],
        ['Came from', lead.attribution],
        ['Consent to be contacted', lead.consent === false ? 'no' : 'yes'],
        ['Submitted', lead.submittedAt],
    ];
    return rows.filter((r) => r[1] !== undefined && r[1] !== null && String(r[1]).trim() !== '');
}

function description(lead) {
    return briefLines(lead).map((r) => '**' + r[0] + ':** ' + md(r[1])).join('  \n');
}

function taskName(lead) {
    const who = [lead.firstName, lead.lastName].filter(Boolean).join(' ').trim() || lead.email || 'New lead';
    const what = lead.business || lead.service || '';
    return (what ? who + ' · ' + what : who).slice(0, 200);
}

// Values available to the optional custom-field map.
function factsFor(lead) {
    return {
        name: [lead.firstName, lead.lastName].filter(Boolean).join(' '),
        phone: toE164(lead.phone), email: lead.email, business: lead.business, businessType: lead.businessType,
        service: lead.service, challenge: lead.challenge, tier: lead.tier, score: lead.score, budget: lead.budget,
        page: lead.page, source: lead.source, plan: lead.plan, location: lead.location,
        submitted: Date.parse(lead.submittedAt) || Date.now(),
    };
}

function customFields(map, lead) {
    const facts = factsFor(lead);
    const out = [];
    for (const [key, def] of Object.entries(map || {})) {
        const v = facts[key];
        if (v === undefined || v === null || v === '') continue;
        if (typeof def === 'string') { out.push({ id: def, value: String(v).slice(0, 500) }); continue; }
        if (!def || typeof def !== 'object' || !def.id) continue;
        if (def.options) { const opt = def.options[String(v).toLowerCase()] || def.options[String(v)]; if (opt) out.push({ id: def.id, value: opt }); continue; }
        if (def.type === 'number') { const n = Number(v); if (Number.isFinite(n)) out.push({ id: def.id, value: n }); continue; }
        if (def.type === 'date') { const n = Number(v); if (Number.isFinite(n)) out.push({ id: def.id, value: n }); continue; }
        out.push({ id: def.id, value: String(v).slice(0, 500) });
    }
    return out;
}

// Returns { rich, minimal }. `minimal` is the fallback used if ClickUp rejects the rich version.
function buildTask(settings, lead) {
    const minimal = { name: taskName(lead), markdown_content: description(lead) };
    const rich = { ...minimal };
    const tags = [lead.tier, lead.stream].filter(Boolean).map((t) => String(t).toLowerCase());
    if (tags.length) rich.tags = tags;
    if (settings.status) rich.status = settings.status;
    if (lead.tier && PRIORITY[lead.tier]) rich.priority = PRIORITY[lead.tier];
    if (settings.assignee) rich.assignees = [settings.assignee];
    const cf = customFields(settings.fields, lead);
    if (cf.length) rich.custom_fields = cf;
    return { rich, minimal };
}

module.exports = { buildTask, briefLines, description, taskName, toE164, customFields };
