"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { getAttribution } from "@/lib/attribution";
import data from "@/lib/leadflow/audit-questions.json";
import { waLink } from "@/lib/site";
import { track } from "@/lib/track";
import type { LeadIntent } from "./LeadForm";
import { inputClass } from "./fields";

type Question = {
  id: string;
  label: string;
  type: string;
  required: boolean;
  options?: { value: string; label: string }[];
  placeholder?: string;
};
type Step = { id: string; title: string; sub: string; questions: Question[] };

const steps: Step[] = data.steps;
const total = steps.length + 1; // the last screen is contact details and consent

const headingClass =
  "font-display text-[clamp(1.6rem,4vw,2.25rem)] font-extrabold leading-tight outline-none focus:outline-none focus-visible:outline-none";
const primary =
  "inline-flex min-h-[56px] items-center justify-center rounded-[3px] bg-forest px-7 font-sub text-base font-bold text-ivory hover:bg-[#0E6236] disabled:opacity-60";

/** The audit questionnaire: a few related questions per screen, then contact details and consent. */
export function AuditFlow({ intent, submitLabel, successWaMessage }: { intent: LeadIntent; submitLabel: string; successWaMessage: string }) {
  const bookingUrl = process.env.NEXT_PUBLIC_BOOKING_URL || "";
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [contact, setContact] = useState({ name: "", phone: "", email: "", business: "", fax: "" });
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [formError, setFormError] = useState("");
  const started = useRef(false);
  const moved = useRef(false);
  const boxRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const uid = (k: string) => `${intent}-${k}`; // the page holds four of these, so every id is prefixed

  // After moving between screens, bring the top of the card into view and focus its heading.
  useEffect(() => {
    if (!moved.current) return;
    boxRef.current?.scrollIntoView({ block: "start" });
    headingRef.current?.focus({ preventScroll: true });
  }, [index, status]);

  function set(id: string, value: string) {
    if (!started.current) {
      started.current = true;
      track("lead_flow_start", { intent });
    }
    setAnswers((a) => ({ ...a, [id]: value }));
  }

  function go(n: number) {
    moved.current = true;
    setFormError("");
    setIndex(n);
  }

  function next(e: FormEvent) {
    e.preventDefault();
    track("lead_flow_step", { step: steps[index].id, n: index + 1 });
    go(index + 1);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    moved.current = true;
    setStatus("sending");
    setFormError("");
    const full = contact.name.trim().split(/\s+/).filter(Boolean);
    const payload = {
      intent,
      source: intent,
      page: window.location.pathname,
      firstName: full[0] ?? "",
      lastName: full.slice(1).join(" "),
      email: contact.email.trim(),
      phone: contact.phone.trim(),
      business: contact.business.trim(),
      consent,
      fax: contact.fax,
      audit: { answers },
      attribution: getAttribution(),
    };
    try {
      const res = await fetch("/api/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        track("audit_request", { intent, stage: body.tier || "new_lead" });
        track("lead_flow_complete", { intent, tier: body.tier || "unknown" });
        setStatus("done");
        return;
      }
      if (res.status === 400 && Array.isArray(body.fields)) {
        setFormError("Please check your name, WhatsApp number, email and business name, and that the consent box is ticked.");
      } else if (res.status === 429) {
        setFormError("A few requests came in quickly. Please wait a few minutes, or message us on WhatsApp.");
      } else {
        setFormError("Something went wrong on our side. Please send your request on WhatsApp instead.");
      }
      setStatus("error");
    } catch {
      setFormError("We couldn't reach the server. Check your connection, or message us on WhatsApp.");
      setStatus("error");
    }
  }

  const panel = "scroll-mt-24 min-w-0 rounded-[3px] border border-forest/20 bg-white p-5 sm:p-8";

  if (status === "done") {
    return (
      <section ref={boxRef} role="status" className={panel}>
        <h3 ref={headingRef} tabIndex={-1} className={headingClass}>Done. We&apos;ve got your answers.</h3>
        <p className="mt-2 max-w-prose text-mute">Muheeb will read them personally and come back within one business day.</p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          {bookingUrl && (
            <a href={bookingUrl} target="_blank" rel="noopener noreferrer" onClick={() => track("booking_click", { source: "audit_flow", intent })} className={primary}>
              Book a free strategy call
            </a>
          )}
          <a
            href={waLink(successWaMessage)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("whatsapp_click", { source: "audit_flow_success" })}
            className="inline-flex min-h-[52px] items-center justify-center rounded-[3px] bg-gold px-6 font-sub font-bold text-obsidian"
          >
            Continue on WhatsApp
          </a>
        </div>
      </section>
    );
  }

  const step = steps[index];
  const pct = Math.max(4, Math.round((index / total) * 100));

  const textInput = (id: keyof typeof contact, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div>
      <label htmlFor={uid(id)} className="mb-1.5 block font-sub text-[15px] font-bold">{label}</label>
      <input id={uid(id)} required value={contact[id]} onChange={(e) => setContact((c) => ({ ...c, [id]: e.target.value }))} className={inputClass} {...props} />
    </div>
  );

  return (
    <section ref={boxRef} aria-label={data.services[intent as keyof typeof data.services]} className={panel}>
      <div className="flex items-center gap-3">
        {index > 0 && (
          <button type="button" onClick={() => go(index - 1)} aria-label="Go back" className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[3px] border border-obsidian/30 font-sub font-bold">
            <span aria-hidden="true">←</span>
          </button>
        )}
        <div role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2 flex-1 overflow-hidden rounded-full bg-stone-light">
          <div className="h-full rounded-full bg-gold transition-[width] duration-300" style={{ width: `${pct}%` }} />
        </div>
        <span className="text-sm tabular-nums text-mute">{index + 1}/{total}</span>
      </div>

      {step ? (
        <form key={step.id} onSubmit={next} className="mt-6 grid gap-6">
          <div>
            <h3 ref={headingRef} tabIndex={-1} className={headingClass}>{step.title}</h3>
            <p className="mt-2 text-mute">{step.sub}</p>
          </div>
          {step.questions.map((q) => {
            const label = (
              <>
                {q.label}
                {!q.required && <span className="font-body text-sm font-normal text-mute"> (optional)</span>}
              </>
            );
            if (q.type === "choice") {
              return (
                <fieldset key={q.id} className="min-w-0">
                  <legend className="mb-2 font-sub text-[15px] font-bold">{label}</legend>
                  <div className="flex flex-wrap gap-2">
                    {q.options!.map((o) => (
                      <label key={o.value} className="relative cursor-pointer">
                        <input type="radio" name={uid(q.id)} value={o.value} required={q.required} checked={answers[q.id] === o.value} onChange={() => set(q.id, o.value)} className="peer absolute inset-0 cursor-pointer opacity-0" />
                        <span className="pointer-events-none relative flex min-h-[44px] items-center rounded-[3px] border-2 border-obsidian/25 px-4 py-2 font-sub text-[15px] peer-checked:border-forest peer-checked:bg-forest peer-checked:text-ivory peer-focus-visible:ring-2 peer-focus-visible:ring-gold">
                          {o.label}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              );
            }
            const common = {
              id: uid(q.id),
              required: q.required,
              maxLength: 500,
              placeholder: q.placeholder,
              value: answers[q.id] ?? "",
              className: inputClass,
            };
            return (
              <div key={q.id}>
                <label htmlFor={uid(q.id)} className="mb-1.5 block font-sub text-[15px] font-bold">{label}</label>
                {q.type === "area" ? (
                  <textarea {...common} rows={2} onChange={(e) => set(q.id, e.target.value)} />
                ) : (
                  <input {...common} onChange={(e) => set(q.id, e.target.value)} />
                )}
              </div>
            );
          })}
          <button type="submit" className={primary}>Continue</button>
        </form>
      ) : (
        <form onSubmit={onSubmit} className="mt-6 grid gap-5">
          <div>
            <h3 ref={headingRef} tabIndex={-1} className={headingClass}>Where should we send your audit?</h3>
            <p className="mt-2 text-mute">We&apos;ll reply on WhatsApp or email.</p>
          </div>
          {textInput("name", "Your name", { minLength: 2, maxLength: 160, autoComplete: "name" })}
          {textInput("business", "Business name", { maxLength: 120, autoComplete: "organization" })}
          {textInput("phone", "WhatsApp number", { type: "tel", inputMode: "tel", autoComplete: "tel", placeholder: "0803 000 0000" })}
          {textInput("email", "Email", { type: "email", autoComplete: "email" })}

          {/* Honeypot: hidden from people and assistive tech; bots fill it in. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label>
              Leave this field empty
              <input tabIndex={-1} autoComplete="off" value={contact.fax} onChange={(e) => setContact((c) => ({ ...c, fax: e.target.value }))} />
            </label>
          </div>

          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#0B4D2C]" />
            <span>
              {data.consent} See our <Link href="/privacy" className="underline">Privacy Policy</Link>.
            </span>
          </label>

          {formError && (
            <p role="alert" className="rounded-[3px] border border-[#9B1C1C]/40 bg-[#FDECEC] p-3 text-sm font-medium text-[#7A1414]">{formError}</p>
          )}

          <button type="submit" disabled={status === "sending"} className={primary}>
            {status === "sending" ? "Sending…" : submitLabel}
          </button>
        </form>
      )}
    </section>
  );
}
