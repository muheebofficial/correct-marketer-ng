/* eslint-disable */
// lib/website-leads/owner-alerts.js -- tells YOU about every new lead: an email, and a WhatsApp message.
// Both are optional and fail quietly: a problem here must never stop the visitor's form from succeeding.

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const TIER = {
    hot: { tag: 'HOT', color: '#B42318' },
    warm: { tag: 'WARM', color: '#C8850A' },
    nurture: { tag: 'NURTURE', color: '#55554E' },
};

function waNumber(raw) {
    let n = String(raw || '').replace(/\D/g, '');
    if (!n) return '';
    if (n.startsWith('00')) n = n.slice(2);
    if (n.startsWith('0')) n = '234' + n.slice(1);
    return n;
}

function leadRows(lead) {
    return [
        ['Service', lead.service],
        ['Business', lead.business],
        ['Business type', lead.businessType],
        ['Biggest challenge', lead.challenge],
        ['Customer value', lead.flowLabels && lead.flowLabels.customerValue],
        ['Marketing today', lead.flowLabels && lead.flowLabels.currentSpend],
        ['Preferred approach', lead.flowLabels && lead.flowLabels.approach],
        ['Wants to start', lead.flowLabels && lead.flowLabels.timeline],
        ['Budget signal (estimate)', lead.budget],
        ...(lead.extra || []),
        ['Page', lead.page],
        ['Source', lead.source],
    ].filter((r) => r[1]);
}

async function sendOwnerLeadAlert(lead) {
    const to = String(process.env.NOTIFY_EMAIL || 'muheeb@correctmarketer.com.ng').split(',').map((s) => s.trim()).filter(Boolean);
    if (!process.env.RESEND_API_KEY || !process.env.FROM_EMAIL || !to.length) return { skipped: true };

    const t = TIER[lead.tier] || TIER.nurture;
    const name = (lead.firstName + ' ' + lead.lastName).trim();
    const wa = waNumber(lead.phone);
    const btn = (href, label, bg) => '<a href="' + esc(href) + '" style="display:inline-block;margin:0 8px 8px 0;padding:11px 18px;background:' + bg + ';color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;border-radius:6px">' + esc(label) + '</a>';
    const rows = leadRows(lead).map((r) => '<tr><td style="padding:7px 12px 7px 0;color:#55554E;vertical-align:top;white-space:nowrap">' + esc(r[0]) + '</td><td style="padding:7px 0;font-weight:600">' + esc(r[1]) + '</td></tr>').join('');

    const html =
        '<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#17171B;line-height:1.5;font-size:15px">' +
        '<div style="background:#0B4D2C;padding:16px 22px;border-bottom:4px solid #C8850A;color:#F0B646;font-weight:700;letter-spacing:1px;font-size:13px">NEW LEAD &middot; CORRECT MARKETER NG</div>' +
        '<div style="padding:22px">' +
        '<p style="margin:0 0 4px"><span style="display:inline-block;padding:3px 10px;border-radius:99px;background:' + t.color + ';color:#fff;font-size:12px;font-weight:700">' + t.tag + ' &middot; ' + esc(lead.score) + '/100</span></p>' +
        '<h1 style="font-size:22px;margin:10px 0 2px;color:#0B4D2C">' + esc(name) + '</h1>' +
        '<p style="margin:0 0 16px;color:#55554E">' + esc(lead.phone) + ' &middot; ' + esc(lead.email) + '</p>' +
        '<div>' + (wa ? btn('https://wa.me/' + wa + '?text=' + encodeURIComponent('Hi ' + lead.firstName + ', this is Muheeb from Correct Marketer NG. Thanks for your enquiry. I\'ve read your answers and I\'d like to help.'), 'Reply on WhatsApp', '#168A47') : '') + btn('mailto:' + lead.email, 'Reply by email', '#0B4D2C') + '</div>' +
        '<table role="presentation" cellspacing="0" cellpadding="0" style="border-top:1px solid #DDD6C3;margin-top:10px;width:100%;font-size:14px">' + rows + '</table>' +
        '<p style="font-size:12px;color:#8A8A92;margin-top:18px">Score and budget band are automatic estimates from the flow answers, not facts. Submitted ' + esc(lead.submittedAt) + '.</p>' +
        '</div></div>';

    const text = [
        t.tag + ' lead (' + lead.score + '/100): ' + name,
        lead.phone + ' | ' + lead.email,
        '',
        ...leadRows(lead).map((r) => r[0] + ': ' + r[1]),
        '',
        wa ? 'WhatsApp: https://wa.me/' + wa : '',
    ].join('\n');

    const subject = (lead.tier === 'hot' ? '🔥 ' : '') + t.tag + ' lead: ' + name + (lead.service ? ' · ' + lead.service : '') + (lead.budget ? ' · ' + lead.budget.split(' (est')[0] : '');

    const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            from: 'Correct Marketer Leads <' + process.env.FROM_EMAIL + '>',
            to, subject, html, text, reply_to: lead.email,
        }),
        signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error('owner email resend ' + r.status + ': ' + (await r.text()));
    return { sent: true };
}

// WhatsApp alert through the Meta WhatsApp Cloud API. Needs a pre-approved TEMPLATE message, because WhatsApp only
// lets a business message someone first with a template. Create the template in Meta Business Manager with five
// body variables, in this order: {{1}} name, {{2}} service, {{3}} lead grade, {{4}} budget signal, {{5}} phone.
// Example body: "New {{3}} lead: {{1}} wants help with {{2}}. Budget signal: {{4}}. Contact: {{5}}"
const param = (v) => ({ type: 'text', text: String(v == null || v === '' ? '-' : v).replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, '   ').trim().slice(0, 200) });

async function sendWhatsAppAlert(lead) {
    const token = process.env.WA_CLOUD_TOKEN;
    const phoneId = process.env.WA_PHONE_NUMBER_ID;
    const to = waNumber(process.env.OWNER_WHATSAPP);
    const template = process.env.WA_TEMPLATE_NAME;
    if (!token || !phoneId || !to || !template) return { skipped: true };

    const name = (lead.firstName + ' ' + lead.lastName).trim();
    const body = {
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
            name: template,
            language: { code: process.env.WA_TEMPLATE_LANG || 'en' },
            components: [{
                type: 'body',
                parameters: [param(name), param(lead.service), param((TIER[lead.tier] || TIER.nurture).tag), param(lead.budget), param(lead.phone)],
            }],
        },
    };
    const r = await fetch('https://graph.facebook.com/v21.0/' + encodeURIComponent(phoneId) + '/messages', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error('whatsapp alert ' + r.status + ': ' + (await r.text()));
    return { sent: true };
}

module.exports = { sendOwnerLeadAlert, sendWhatsAppAlert };
