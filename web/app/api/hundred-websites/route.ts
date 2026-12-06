import { NextRequest, NextResponse } from "next/server";
import { countByStatus, emailOwner, listIdFor, saveLead } from "@/lib/leads";

// Backend for /100-websites (a static page in public/). Its own stream: it has its own ClickUp list and
// shares no code path with the service, contact, audit or free-guide forms.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PLANS = new Set(["1 year", "2 years"]);
const hits = new Map<string, number[]>(); // best-effort spam brake, per server instance
let cached: { at: number; confirmed: number } | null = null;

const field = (f: URLSearchParams, key: string, max: number) =>
  (f.get(key) ?? "").replace(/[\u0000-\u001F\u007F]+/g, " ").trim().slice(0, max);

function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === req.nextUrl.host;
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });

  const raw = await req.text();
  if (raw.length > 10_000) return NextResponse.json({ ok: false, error: "too_large" }, { status: 413 });
  const f = new URLSearchParams(raw);

  // Hidden trap field: people never fill it in. Pretend it worked and store nothing.
  if (f.get("company_url")) return NextResponse.json({ ok: true });

  const ip = (req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  if (recent.length >= 5) return NextResponse.json({ ok: false, error: "too_many" }, { status: 429 });
  hits.set(ip, [...recent, now]);

  const fullName = field(f, "name", 80);
  const [firstName, ...rest] = fullName.split(/\s+/).filter(Boolean);
  const phone = field(f, "phone", 20);
  const digits = phone.replace(/\D/g, "").length;
  const email = field(f, "email", 120).toLowerCase();
  const plan = field(f, "plan", 20);
  const business = field(f, "business", 120);
  const businessType = field(f, "type", 80);

  const bad: string[] = [];
  if (!firstName) bad.push("name");
  if (!business) bad.push("business");
  if (!businessType) bad.push("type");
  if (digits < 10 || digits > 15) bad.push("phone");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) bad.push("email");
  if (!PLANS.has(plan)) bad.push("plan");
  if (f.get("consent") !== "yes") bad.push("consent");
  if (bad.length) return NextResponse.json({ ok: false, error: "invalid", fields: bad }, { status: 400 });

  const lead = {
    firstName,
    lastName: rest.join(" "),
    email,
    phone,
    business,
    businessType,
    plan,
    location: field(f, "location", 80),
    source: "100-websites",
    page: "/100-websites",
    message: field(f, "message", 300),
    attribution: field(f, "attribution", 1500),
    consent: true,
    submittedAt: new Date().toISOString(),
    extra: [
      ["Plan", plan],
      ["Area", field(f, "location", 80)],
      ["Website should first", field(f, "goal", 80)],
      ["Online now", field(f, "presence", 80)],
      ["Early-bird price valid until", field(f, "early_until", 60)],
      ["Also wants growth tips and offers", f.get("marketing") === "yes" ? "yes" : "no"],
    ] as [string, string][],
  };

  try {
    await saveLead("hundred", lead); // no monday.com fallback for this stream
  } catch (error) {
    console.error("100 websites lead not saved:", error);
    // Never lose a lead: the full details go to the owner's inbox even when ClickUp is down.
    await emailOwner({
      subject: `[Action needed] 100 websites request not saved: ${business}`,
      text: `Saving to ClickUp failed (${error instanceof Error ? error.message : "unknown"}).\n\n${JSON.stringify(lead, null, 2)}`,
    });
    return NextResponse.json({ ok: false, error: "not_saved" }, { status: 502 });
  }

  await emailOwner({
    subject: `New 100 websites request: ${business} (${plan})`,
    text: `${fullName} · ${phone}${email ? " · " + email : ""}\n${business} · ${businessType}${lead.location ? " · " + lead.location : ""}\nPlan: ${plan}`,
  });
  cached = null; // the confirmed-places counter may have changed
  return NextResponse.json({ ok: true });
}

// The page asks for the number of confirmed places. Confirmed = tasks whose status is CLICKUP_CONFIRMED_STATUS.
export async function GET() {
  const listId = listIdFor("hundred");
  if (!listId || !process.env.CLICKUP_API_TOKEN) return NextResponse.json({ ok: false });
  const now = Date.now();
  if (cached && now - cached.at < 60_000) return NextResponse.json({ ok: true, confirmed: cached.confirmed });
  try {
    const confirmed = await countByStatus(listId, process.env.CLICKUP_CONFIRMED_STATUS || "Confirmed");
    cached = { at: now, confirmed };
    return NextResponse.json({ ok: true, confirmed });
  } catch (error) {
    console.error("confirmed count failed:", error);
    return NextResponse.json({ ok: false });
  }
}
