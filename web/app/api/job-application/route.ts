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

// ClickUp: Hiring space > Web Developer Applicants. These IDs are not secrets; the token is CLICKUP_API_TOKEN.
const LIST_ID = process.env.CLICKUP_LIST_APPLICANTS || "1200410000103077";
const FIELD = {
  email: "82396941-137b-4553-9f7f-44c21044af9e",
  phone: "37cffe59-e355-40e5-81b0-f1dcefe9f050",
  location: "b05e48bc-73d2-4f14-8ded-cbf24750f4da",
  experience: "c4dc3976-47f5-40be-95d8-c72768aa56aa",
  payOption: "3b47e9de-add1-49a2-9731-28dc063a4dca",
  github: "87139d54-39ef-4982-a6f7-04facb9e450e",
  live: "0ca7b62b-be2f-4361-a95a-a7dfc0d94bf4",
  about: "b118f765-ecda-439e-bcdc-b8fe8a1679dc",
};
const EXPERIENCE: Record<string, string> = {
  "Under 1 year": "19814898-eb61-446c-b348-87e4533be9a0",
  "1 to 2 years": "9c02a4e2-bc3a-42da-94d4-f9aafc72cf81",
  "3 to 4 years": "d32a1eb7-81fa-45ab-86e7-6886ee052d29",
  "5 years or more": "6a6341b1-8d54-4484-834b-83f5183f7a53",
};
const PAY_OPTION: Record<string, string> = {
  salary: "91a417bc-0144-4797-9d20-14cf8f39df53",
  "per-project": "bff913d1-4f7e-4266-b029-cc0e6f1947fd",
};

async function createTask(name: string, details: string, fields: { id: string; value: string }[]): Promise<void> {
  const token = process.env.CLICKUP_API_TOKEN;
  if (!token) throw new Error("CLICKUP_API_TOKEN is not set");
  const post = (body: Record<string, unknown>) =>
    fetch(`https://api.clickup.com/api/v2/list/${LIST_ID}/task`, {
      method: "POST",
      headers: { Authorization: token, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
  const base = { name, markdown_description: details, status: "applied" };
  let response = await post({ ...base, custom_fields: fields });
  if (response.status === 400) {
    // A rejected field value must not lose the applicant: every answer is also in the description.
    console.error("ClickUp rejected a field:", await response.text());
    response = await post(base);
  }
  if (!response.ok) throw new Error(`ClickUp ${response.status}: ${await response.text()}`);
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
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  if (limited(ip)) return NextResponse.json({ error: "Too many submissions" }, { status: 429 });

  const details = [
    `Role: ${role}`, `Name: ${a.name}`, `Email: ${a.email}`, `WhatsApp: ${a.phone}`,
    `Location: ${a.location}`, `Experience: ${a.experience}`, `GitHub: ${a.github}`,
    `Live projects: ${a.live}`, `Proudest build: ${a.about}`,
  ].join("\n\n");
  const fields = [
    { id: FIELD.email, value: a.email },
    { id: FIELD.phone, value: a.phone },
    { id: FIELD.location, value: a.location },
    { id: FIELD.payOption, value: PAY_OPTION[field("role", 20)] },
    { id: FIELD.github, value: a.github },
    { id: FIELD.live, value: a.live },
    { id: FIELD.about, value: a.about },
    ...(EXPERIENCE[a.experience] ? [{ id: FIELD.experience, value: EXPERIENCE[a.experience] }] : []),
  ];

  // The application counts as received if it reaches ClickUp or the HR inbox.
  const [crm, hr] = await Promise.allSettled([
    createTask(`${a.name} - ${role}`, details, fields),
    send({
      from: FROM,
      to: [HR_EMAIL],
      reply_to: a.email,
      subject: `Application: ${role} - ${a.name}`,
      text: details,
    }),
  ]);
  if (crm.status === "rejected") console.error("Job application not saved to ClickUp:", crm.reason);
  if (hr.status === "rejected") console.error("Job application not emailed to HR:", hr.reason);
  if (crm.status === "rejected" && hr.status === "rejected") {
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
