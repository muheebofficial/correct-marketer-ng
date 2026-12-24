import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const HR_EMAIL = "hr@correctmarketer.com.ng";
const FROM = `Correct Marketer NG HR <${HR_EMAIL}>`;
const ROLES: Record<string, string> = {
  salary: "Web Developer (Remote, salary)",
  "per-project": "Freelance Web Developer (Remote, per project)",
};

// Best-effort limit per server instance, to slow down abuse of the confirmation email.
const hits = new Map<string, number[]>();
function limited(key: string): boolean {
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < 60 * 60 * 1000);
  recent.push(now);
  hits.set(key, recent);
  return recent.length > 5;
}

function originAllowed(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === req.nextUrl.host;
  } catch {
    return false;
  }
}

async function send(payload: Record<string, unknown>): Promise<void> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Resend ${response.status}: ${await response.text()}`);
}

export async function POST(req: NextRequest) {
  if (!originAllowed(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const raw = await req.text();
  if (raw.length > 10_000) return NextResponse.json({ error: "Request too large" }, { status: 413 });

  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw) || {};
  } catch {
    return NextResponse.json({ error: "Invalid submission" }, { status: 400 });
  }
  const field = (key: string, max: number) =>
    typeof data[key] === "string" ? (data[key] as string).trim().slice(0, max) : "";

  const role = ROLES[field("role", 20)];
  const a = {
    name: field("name", 100),
    email: field("email", 254).toLowerCase(),
    phone: field("phone", 40),
    location: field("location", 120),
    experience: field("experience", 40),
    github: field("github", 300),
    live: field("live", 600),
    about: field("about", 500),
  };
  if (!role || Object.values(a).some((v) => !v) || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(a.email)) {
    return NextResponse.json({ error: "Invalid submission" }, { status: 400 });
  }
  if (!process.env.RESEND_API_KEY) return NextResponse.json({ error: "Email is not configured" }, { status: 503 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  if (limited(ip)) return NextResponse.json({ error: "Too many submissions" }, { status: 429 });

  try {
    await send({
      from: FROM,
      to: [HR_EMAIL],
      reply_to: a.email,
      subject: `Application: ${role} - ${a.name}`,
      text: [
        `Role: ${role}`, `Name: ${a.name}`, `Email: ${a.email}`, `WhatsApp: ${a.phone}`,
        `Location: ${a.location}`, `Experience: ${a.experience}`, `GitHub: ${a.github}`,
        `Live projects: ${a.live}`, `Proudest build: ${a.about}`,
      ].join("\n"),
    });
  } catch (error) {
    console.error("Job application not delivered:", error);
    return NextResponse.json({ error: "Not delivered" }, { status: 502 });
  }

  // Only a cleaned first name goes into the applicant's email, so the form cannot be used to send custom text.
  const firstName = a.name.split(/\s+/)[0].replace(/[^\p{L}\p{M}'’-]/gu, "").slice(0, 30) || "there";
  let confirmed = true;
  try {
    await send({
      from: FROM,
      to: [a.email],
      reply_to: HR_EMAIL,
      subject: "We have received your application",
      text: `Hi ${firstName},\n\nThank you for applying for the ${role} role at Correct Marketer NG.\n\nWe have received your application. Our HR department will review it and reach out to you soon.\n\nWarm regards,\nHR Department\nCorrect Marketer NG\n${HR_EMAIL}`,
    });
  } catch (error) {
    confirmed = false;
    console.error("Job application confirmation failed:", error);
  }
  return NextResponse.json({ ok: true, confirmed });
}
