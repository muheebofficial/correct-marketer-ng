/* eslint-disable */
// lib/website-leads/score.js -- turns the guided-flow answers into a lead score and a rough budget band.
// The visitor is never asked for a budget. The band is inferred from three indirect signals:
//   1. the approach they feel fits (approach), 2. what a customer is worth to them (customerValue),
//   3. what they already spend effort or money on (currentSpend).
// Everything here is an ESTIMATE for your eyes only. Tune the numbers below to your own pricing.

const POINTS = {
    customerValue: { v1: 0, v2: 8, v3: 16, v4: 25, vu: 6 },
    currentSpend: { none: 3, self: 6, staff: 12, agency: 14, paidads: 20 },
    approach: { pilot: 8, partner: 20, system: 30, advise: 10 },
    timeline: { now: 15, month: 10, quarter: 5, explore: 1 },
};

// 0 to 1 signals used for the budget band.
const SIGNAL = {
    approach: { pilot: 0, partner: 0.5, system: 1, advise: 0.35 },
    customerValue: { v1: 0, v2: 0.25, v3: 0.6, v4: 1, vu: 0.3 },
    currentSpend: { none: 0, self: 0.1, staff: 0.4, agency: 0.5, paidads: 1 },
};

// PLACEHOLDER ranges. Replace these with your real package prices.
const BANDS = {
    low: 'Lean (est. under ₦150k per month)',
    mid: 'Mid (est. ₦150k to ₦500k per month)',
    high: 'Premium (est. ₦500k+ per month)',
};

const FREE_MAIL = /@(gmail|googlemail|yahoo|ymail|outlook|hotmail|live|icloud|proton|protonmail)\./i;
const pick = (table, key) => (table && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : 0);

function scoreLead(answers, lead) {
    const a = answers || {};
    let score = 0;
    for (const k of Object.keys(POINTS)) score += pick(POINTS[k], a[k]);
    if (lead && lead.business) score += 4;
    if (lead && lead.website) score += 3;
    if (lead && lead.email && !FREE_MAIL.test(lead.email)) score += 3;
    score = Math.max(0, Math.min(100, Math.round(score)));

    const tier = score >= 65 ? 'hot' : score >= 40 ? 'warm' : 'nurture';

    const b = 0.5 * pick(SIGNAL.approach, a.approach) + 0.3 * pick(SIGNAL.customerValue, a.customerValue) + 0.2 * pick(SIGNAL.currentSpend, a.currentSpend);
    const band = b < 0.3 ? 'low' : b < 0.6 ? 'mid' : 'high';
    const unsure = a.approach === 'advise' || a.customerValue === 'vu';

    return { score, tier, band, bandLabel: BANDS[band] + (unsure ? ' (low confidence)' : '') };
}

module.exports = { scoreLead, BANDS };
