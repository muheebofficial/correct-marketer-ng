/* eslint-disable */
// lib/leads/notify.js -- one small email helper for "tell the owner" messages. Never throws into the caller's flow.

async function emailOwner({ subject, text }) {
    const to = String(process.env.NOTIFY_EMAIL || 'muheeb@correctmarketer.com.ng').split(',').map((s) => s.trim()).filter(Boolean);
    if (!process.env.RESEND_API_KEY || !process.env.FROM_EMAIL || !to.length) return false;
    try {
        const r = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ from: 'Correct Marketer Leads <' + process.env.FROM_EMAIL + '>', to, subject, text }),
            signal: AbortSignal.timeout(8000),
        });
        if (!r.ok) throw new Error('resend ' + r.status);
        return true;
    } catch (e) {
        console.error('owner email failed:', e.message);
        return false;
    }
}

module.exports = { emailOwner };
