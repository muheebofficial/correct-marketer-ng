/* eslint-disable */
// lib/website-leads/audit.js -- server side of the audit questionnaire. The questions live in
// lib/leadflow/audit-questions.json, which the form on /audits reads too, so the two cannot drift apart.
const data = require('../leadflow/audit-questions.json');
const { BANDS } = require('./score');

const QUESTIONS = data.steps.flatMap((s) => s.questions);
const clean = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]+/g, ' ').trim().slice(0, 500);

// Keeps only known questions; a choice must be one of its options. Returns { values, readable, missing }.
function parseAudit(raw) {
    const answers = (raw && raw.answers) || {};
    const values = {}, readable = {}, missing = [];
    for (const q of QUESTIONS) {
        let v = typeof answers[q.id] === 'string' ? clean(answers[q.id]) : '';
        if (q.type === 'choice') {
            const opt = q.options.find((o) => o.value === v);
            v = opt ? opt.value : '';
            if (opt) readable[q.id] = opt.label;
        } else if (v) readable[q.id] = v;
        if (v) values[q.id] = v;
        else if (q.required) missing.push(q.id);
    }
    return { values, readable, missing };
}

// PLACEHOLDER weights, like score.js. An estimate for your eyes only.
const POINTS = {
    saleValue: { v1: 0, v2: 10, v3: 22, v4: 35, vu: 8 },
    spend: { none: 3, under50: 8, to150: 14, to500: 22, over500: 30 },
    timeline: { now: 25, month: 18, quarter: 8, explore: 2 },
    decider: { me: 10, team: 6, other: 2 },
};

function scoreAudit(values, lead) {
    let score = 0;
    for (const [k, table] of Object.entries(POINTS)) score += table[values[k]] || 0;
    if (values.website && !/^(no|none|nil|n\/a)\b/i.test(values.website)) score += 3;
    if (lead.email && !/@(gmail|googlemail|yahoo|ymail|outlook|hotmail|live|icloud|proton|protonmail)\./i.test(lead.email)) score += 3;
    score = Math.min(100, score);
    const tier = score >= 65 ? 'hot' : score >= 40 ? 'warm' : 'nurture';
    const band = values.spend === 'over500' ? 'high' : values.spend === 'to500' ? 'mid' : 'low';
    return { score, tier, budget: 'Est. ' + BANDS[band] };
}

// Puts the audit answers onto the lead: named fields for the CRM columns, everything in `extra` for the task text.
function applyAudit(lead, parsed) {
    const { values, readable } = parsed;
    const result = scoreAudit(values, lead);
    lead.service = data.services[lead.source] || 'Free audit';
    lead.plan = 'Free audit';
    lead.location = readable.location || '';
    lead.businessType = readable.businessType || '';
    lead.challenge = readable.fixOne || '';
    lead.website = readable.website || '';
    lead.score = result.score;
    lead.tier = result.tier;
    lead.budget = result.budget;
    // businessType and fixOne already have their own lines in the task, so they are not repeated here.
    lead.extra = QUESTIONS.filter((q) => readable[q.id] && !['businessType', 'fixOne', 'location'].includes(q.id))
        .map((q) => [q.short, readable[q.id]]);
    if (lead.location) lead.extra.unshift(['Location', lead.location]);
    lead.extra.push(['Consent wording agreed', data.consent]);
    return lead;
}

module.exports = { parseAudit, applyAudit, scoreAudit };
