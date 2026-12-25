// The guided lead flow: every question, in order. Edit the wording here; the scoring weights live in
// lib/website-leads/score.js and use the same `value` keys, so keep the keys stable if you rename a label.

export type FlowOption = { value: string; label: string; hint?: string };

export type FlowStepId =
  | "service"
  | "businessType"
  | "challenge"
  | "customerValue"
  | "currentSpend"
  | "approach"
  | "timeline";

export type FlowStep = {
  id: FlowStepId;
  title: string;
  sub?: string;
  options: FlowOption[];
};

export const flowSteps: FlowStep[] = [
  {
    id: "service",
    title: "What would you like help with first?",
    sub: "Pick the closest one. You can add more later.",
    options: [
      { value: "seo", label: "Getting found on Google", hint: "SEO, local search and AI search" },
      { value: "ads", label: "Ads that bring real buyers", hint: "Google and Meta ads" },
      { value: "ai", label: "Automating WhatsApp and follow-up", hint: "AI replies, lead scoring, CRM" },
      { value: "web", label: "A website that converts", hint: "Business sites, landing pages, web apps" },
      { value: "leads", label: "A steady flow of leads", hint: "Funnels, WhatsApp, CRM" },
      { value: "brand", label: "A brand people trust", hint: "Positioning, content, personal brand" },
      { value: "unsure", label: "Not sure yet", hint: "We'll help you pick" },
    ],
  },
  {
    id: "businessType",
    title: "What kind of business is it?",
    options: [
      { value: "food", label: "Restaurant or food" },
      { value: "retail", label: "E-commerce or retail" },
      { value: "services", label: "Professional services" },
      { value: "realestate", label: "Real estate" },
      { value: "education", label: "Education or training" },
      { value: "tech", label: "Tech or startup" },
      { value: "personal", label: "Personal brand or coach" },
      { value: "other", label: "Something else" },
    ],
  },
  {
    id: "challenge",
    title: "What's frustrating you most right now?",
    sub: "Be honest. It helps us come back with something useful.",
    options: [
      { value: "noleads", label: "Not enough leads" },
      { value: "badads", label: "My ads aren't paying off" },
      { value: "webnoconvert", label: "My website doesn't turn visitors into customers" },
      { value: "notfound", label: "Customers can't find me on Google" },
      { value: "manual", label: "Too much manual follow-up" },
      { value: "brand", label: "People don't see what makes us different" },
      { value: "unsure", label: "Not sure yet" },
    ],
  },
  {
    id: "customerValue",
    title: "Roughly what is one new customer worth to you?",
    sub: "Think repeat orders and referrals over time, not just the first sale.",
    options: [
      { value: "v1", label: "Under ₦20,000" },
      { value: "v2", label: "₦20,000 – ₦100,000" },
      { value: "v3", label: "₦100,000 – ₦500,000" },
      { value: "v4", label: "Above ₦500,000" },
      { value: "vu", label: "I'm not sure" },
    ],
  },
  {
    id: "currentSpend",
    title: "How is your marketing handled today?",
    sub: "So we build on what already works instead of starting over.",
    options: [
      { value: "none", label: "Nothing consistent yet" },
      { value: "self", label: "I do it myself" },
      { value: "staff", label: "A freelancer or someone on my team" },
      { value: "agency", label: "An agency" },
      { value: "paidads", label: "We already run paid ads" },
    ],
  },
  {
    id: "approach",
    title: "Which way of working sounds closest to what you need?",
    sub: "Pick the nearest fit. You're not locked into anything.",
    options: [
      { value: "pilot", label: "Fix one thing first", hint: "A focused project on one channel to prove it works" },
      { value: "partner", label: "A steady growth partner", hint: "Ongoing monthly work on one or two channels" },
      { value: "system", label: "The full growth system", hint: "Ads, SEO, website and automation, connected and managed" },
      { value: "advise", label: "Not sure. Advise me", hint: "Tell us where you stand and we'll recommend" },
    ],
  },
  {
    id: "timeline",
    title: "If we're a good fit, when would you like to start?",
    options: [
      { value: "now", label: "As soon as possible" },
      { value: "month", label: "Within the next month" },
      { value: "quarter", label: "In the next few months" },
      { value: "explore", label: "Just exploring for now" },
    ],
  },
];

/** Work out which service the visitor is already interested in from the page they are on. */
export function serviceFromContext(pathname: string, intent: string): string | null {
  if (intent === "seo-visibility-audit") return "seo";
  if (intent === "website-conversion-audit") return "web";
  if (intent === "growth-audit") return "leads";
  if (intent === "ai-automation-assessment") return "ai";

  const m = /^\/services\/([^/?#]+)/.exec(pathname || "");
  if (!m) return null;
  const slug = m[1];
  const has = (re: RegExp) => re.test(slug);

  if (has(/(^|-)(ads|advertising|retargeting|meta)(-|$)/)) return "ads";
  if (has(/(content|brand|influencer|social|video|pr|positioning)/)) return "brand";
  if (has(/(automation|chatbot|whatsapp|crm|follow-up|(^|-)ai(-|$))/)) return "ai";
  if (has(/(seo|aeo|geo|google-business|local)/)) return "seo";
  if (has(/(^|-)web(-|$)|website|landing|checkout|ecommerce|app/)) return "web";
  if (has(/(lead|funnel|conversion|offer)/)) return "leads";
  return null; // hub pages such as "attract-customers": let the visitor choose
}
