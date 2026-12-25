/* eslint-disable */
// lib/website-leads/handle.js -- the core of the website lead forms. One call does these things at the same time:
// sends the welcome email, saves the lead to monday.com, emails YOU a lead alert, and sends YOU a WhatsApp alert.
// Called by the Next.js API route (/api/subscribe).
const { saveWebLead } = require('./monday');
const { sendWelcome, sendOwnerAlert } = require('./email');
const { sendOwnerLeadAlert, sendWhatsAppAlert } = require('./owner-alerts');
const { scoreLead } = require('./score');
const { parseAudit, applyAudit } = require('./audit');
const { saveLead } = require('../leads/save');
const { streamForPage, destinationFor } = require('../leads/streams');
const { limits } = require('./config');

const ENV = ['RESEND_API_KEY', 'FROM_EMAIL']; // the monday.com token is only required while a stream still saves to monday.com
const hits = new Map(); // ip -> [timestamps]  (best-effort brake; resets when the server instance restarts)

const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]+/g, ' ').trim().slice(0, max);

// The guided flow sends { answers: { stepId: value }, labels: { stepId: "Readable answer" } }.
// Only short, simple keys and values are accepted so nothing odd can be stored or scored.
function parseFlow(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const answers = {}, labels = {};
    for (const [k, v] of Object.entries(raw.answers || {})) {
        if (/^[A-Za-z]{2,24}$/.test(k) && /^[a-z0-9_]{1,20}$/.test(String(v))) answers[k] = String(v);
    }
    for (const [k, v] of Object.entries(raw.labels || {})) {
        if (/^[A-Za-z]{2,24}$/.test(k)) labels[k] = clean(v, 120);
    }
    return Object.keys(answers).length ? { answers, labels } : null;
}

async function handleSubscribe({ body, ip }) {
    let b = body || {};
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }

    // Spam trap: real visitors never fill this hidden field (named hp or fax). Pretend it worked, store nothing.
    if (b.hp || b.fax) return { status: 200, json: { ok: true, emailed: true, saved: true } };

    const key = String(ip || 'unknown');
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((t) => now - t < 60000);
    if (recent.length >= ((limits && limits.perMinutePerIp) || 5)) return { status: 429, json: { error: 'too_many' } };
    hits.set(key, [...recent, now]);

    const lead = {
        firstName: clean(b.firstName, 80), lastName: clean(b.lastName, 80),
        email: clean(b.email, 120).toLowerCase(), phone: clean(b.phone, 30),
        source: clean(b.source || b.intent, 60).replace(/[^A-Za-z0-9_-]/g, '') || 'website',
        page: clean(b.page, 200), message: clean(b.message, 1000), business: clean(b.business, 120),
        website: clean(b.website, 200), businessType: clean(b.business_type || b.businessType, 100),
        challenge: clean(b.challenge, 1000), budget: clean(b.budget, 100),
        preferredContact: clean(b.preferred_contact || b.preferredContact, 60),
        attribution: b.attribution ? clean(typeof b.attribution === 'string' ? b.attribution : JSON.stringify(b.attribution), 1500) : '',
        consent: b.consent === true || b.consent === 'on', submittedAt: new Date().toISOString(),
    };

    const bad = [];
    if (!lead.firstName) bad.push('firstName'); // last name is optional: the guided flow asks for one "name" field
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) bad.push('email');
    const digitCount = lead.phone.replace(/\D/g, '').length;
    if (digitCount < 7 || digitCount > 15) bad.push('phone');
    // Audit questionnaire: the required answers and an explicit tick on the consent box.
    const audit = b.audit && typeof b.audit === 'object' ? parseAudit(b.audit) : null;
    if (audit) {
        bad.push(...audit.missing);
        if (!lead.business) bad.push('business');
        if (!lead.consent) bad.push('consent');
    }
    if (bad.length) return { status: 400, json: { error: 'invalid', fields: bad } };
    if (audit) applyAudit(lead, audit);

    // Guided flow: score the lead and write a short brief into the fields monday.com already has.
    const flow = audit ? null : parseFlow(b.flow);
    if (flow) {
        const L = flow.labels;
        const result = scoreLead(flow.answers, lead);
        lead.flowLabels = L;
        lead.service = L.service || '';
        lead.score = result.score;
        lead.tier = result.tier;
        lead.businessType = L.businessType || lead.businessType;
        lead.challenge = L.challenge || lead.challenge;
        lead.budget = 'Est. ' + result.bandLabel;
        lead.message = [
            'Lead grade: ' + result.tier.toUpperCase() + ' (' + result.score + '/100)',
            L.service && 'Wants help with: ' + L.service,
            L.customerValue && 'One customer is worth: ' + L.customerValue,
            L.currentSpend && 'Marketing today: ' + L.currentSpend,
            L.approach && 'Preferred way of working: ' + L.approach,
            L.timeline && 'Wants to start: ' + L.timeline,
            'Budget signal (estimate, not asked): ' + result.bandLabel,
        ].filter(Boolean).join(' | ').slice(0, 1900);
    }

    // Each form belongs to one stream (service pages, contact page, audits). The stream decides where the lead is saved.
    const stream = streamForPage(lead.page, lead.source);
    lead.stream = stream;
    const needs = destinationFor(stream) === 'clickup' ? ENV : [...ENV, 'MONDAY_API_TOKEN'];
    const missingEnv = needs.filter((k) => !process.env[k]);
    if (missingEnv.length) {
        console.error('Missing environment variables:', missingEnv.join(', '));
        return { status: 500, json: { error: 'not_configured' } };
    }

    const [crm, mail, ownerMail, ownerWa] = await Promise.allSettled([
        // monday.com has no column per question, so its copy carries the answers in the message column.
        saveLead(stream, lead, () => saveWebLead(audit ? { ...lead, message: lead.extra.map((r) => r[0] + ': ' + r[1]).join(' | ').slice(0, 1900) } : lead)), sendWelcome(lead), sendOwnerLeadAlert(lead), sendWhatsAppAlert(lead),
    ]);

    if (ownerMail.status === 'rejected') console.error('owner email alert failed:', ownerMail.reason && ownerMail.reason.message);
    if (ownerWa.status === 'rejected') console.error('owner WhatsApp alert failed:', ownerWa.reason && ownerWa.reason.message);

    if (crm.status === 'rejected') {
        console.error('lead save failed:', crm.reason && crm.reason.message);
        await sendOwnerAlert(lead, crm.reason && crm.reason.message).catch((e) => console.error('owner alert failed:', e.message));
    }
    if (mail.status === 'rejected') {
        console.error('email failed:', mail.reason && mail.reason.message);
        return { status: 502, json: { error: 'email_failed', saved: crm.status === 'fulfilled' } };
    }
    return { status: 200, json: { ok: true, emailed: true, saved: crm.status === 'fulfilled', tier: lead.tier || null } };
}

module.exports = { handleSubscribe };
