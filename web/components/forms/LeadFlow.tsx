"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { getAttribution } from "@/lib/attribution";
import { flowSteps, serviceFromContext } from "@/lib/leadflow/steps";
import { waLink } from "@/lib/site";
import { track } from "@/lib/track";
import type { LeadIntent } from "./LeadForm";
import { inputClass } from "./fields";

/**
 * Guided, one-question-at-a-time lead flow. Drop-in replacement for <LeadForm />: same props.
 * One tap answers a question and moves to the next screen. The last screen collects contact details,
 * then shows WhatsApp and booking options. Posts to the existing /api/subscribe route.
 */
export function LeadFlow({
  intent = "contact",
  submitLabel = "Send my answers",
  successWaMessage,
  tone = "light",
}: {
  intent?: LeadIntent;
  submitLabel?: string;
  successWaMessage?: string;
  tone?: "light" | "dark";
}) {
  const bookingUrl = process.env.NEXT_PUBLIC_BOOKING_URL || "";
  const dark = tone === "dark";

  // If the visitor is already on a specific service page, the first question is answered for them.
  const [prefilled, setPrefilled] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [index, setIndex] = useState(0); // 0..steps.length-1 = questions, steps.length = contact
  const [dir, setDir] = useState<"fwd" | "back">("fwd");
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [started, setStarted] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);

  const steps = flowSteps;
  const contactIndex = steps.length;
  const total = steps.length + 1;

  useEffect(() => {
    const svc = serviceFromContext(window.location.pathname, intent);
    if (svc) {
      const opt = steps[0].options.find((o) => o.value === svc);
      if (opt) {
        setPrefilled(opt.label);
        setAnswers({ service: opt.value });
        setLabels({ service: opt.label });
        setIndex(1);
      }
    }
  }, [intent, steps]);

  // Move keyboard and screen-reader focus to the new question, but not on first paint.
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    headingRef.current?.focus({ preventScroll: true });
  }, [index, status]);

  const firstQuestion = prefilled ? 1 : 0;
  const shown = Math.max(0, index - firstQuestion);
  const shownTotal = total - firstQuestion;
  const pct = status === "done" ? 100 : Math.round((shown / shownTotal) * 100);

  function begin() {
    if (!started) {
      setStarted(true);
      track("lead_flow_start", { intent });
    }
  }

  function choose(stepId: string, value: string, label: string) {
    begin();
    setAnswers((a) => ({ ...a, [stepId]: value }));
    setLabels((l) => ({ ...l, [stepId]: label }));
    track("lead_flow_step", { step: stepId, answer: value, n: index + 1 });
    setDir("fwd");
    window.setTimeout(() => setIndex((i) => Math.min(i + 1, contactIndex)), 140); // short beat so the tap registers
  }

  function back() {
    setDir("back");
    setIndex((i) => Math.max(firstQuestion, i - 1));
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatus("sending");
    setErrors({});
    setFormError("");
    const fd = new FormData(e.currentTarget);
    const get = (k: string) => String(fd.get(k) ?? "").trim();
    const full = get("name").split(/\s+/).filter(Boolean);
    const payload = {
      intent,
      source: intent,
      page: window.location.pathname,
      firstName: full[0] ?? "",
      lastName: full.slice(1).join(" "),
      email: get("email"),
      phone: get("phone"),
      business: get("business"),
      consent: true,
      fax: get("fax"),
      flow: { answers, labels },
      attribution: getAttribution(),
    };
    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        track(intent === "contact" ? "contact_form_submit" : "audit_request", { intent, stage: data.tier || "new_lead" });
        track("lead_flow_complete", { intent, tier: data.tier || "unknown" });
        setStatus("done");
        return;
      }
      if (res.status === 400 && Array.isArray(data.fields)) {
        const fe: Record<string, string> = {};
        for (const f of data.fields as string[]) fe[f === "firstName" ? "name" : f] = "Please check this field.";
        setErrors(fe);
        setFormError("Please check the highlighted fields.");
      } else if (res.status === 429) {
        setFormError("A few requests came in quickly. Please wait a few minutes, or message us on WhatsApp.");
      } else {
        setFormError("Something went wrong on our side. Your details weren't sent. Please message us on WhatsApp instead.");
      }
      setStatus("error");
    } catch {
      setFormError("We couldn't reach the server. Check your connection, or message us on WhatsApp.");
      setStatus("error");
    }
  }

  const waMessage = useMemo(
    () =>
      successWaMessage ||
      `Hi Correct Marketer NG, I just answered your questions on the website${labels.service ? ` about ${labels.service.toLowerCase()}` : ""}. I'd like to continue here.`,
    [successWaMessage, labels.service],
  );

  const panel = `rounded-[3px] border p-5 sm:p-8 ${dark ? "border-ivory/30" : "border-forest/20 bg-white"}`;
  const muted = dark ? "text-ivory/80" : "text-mute";
  const slide = dir === "fwd" ? "leadflow-in-fwd" : "leadflow-in-back";

  // ---------- Final screen ----------
  if (status === "done") {
    return (
      <div role="status" className={panel}>
        <LeadFlowStyles />
        <ProgressBar pct={100} dark={dark} />
        <h3 ref={headingRef} tabIndex={-1} className="mt-6 font-display text-3xl font-extrabold outline-none focus:outline-none focus-visible:outline-none">
          Done. We've got your answers.
        </h3>
        <p className={`mt-2 max-w-prose ${muted}`}>
          Muheeb will read them personally and come back within one business day. To move faster, pick a time that suits you or message us now.
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          {bookingUrl && (
            <a
              href={bookingUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track("booking_click", { source: "lead_flow", intent })}
              className="inline-flex min-h-[52px] items-center justify-center rounded-[3px] bg-forest px-6 font-sub font-bold text-ivory hover:bg-[#0E6236]"
            >
              Book a free strategy call
            </a>
          )}
          <a
            href={waLink(waMessage)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("whatsapp_click", { source: "lead_flow_success" })}
            className="inline-flex min-h-[52px] items-center justify-center rounded-[3px] bg-gold px-6 font-sub font-bold text-obsidian"
          >
            Continue on WhatsApp
          </a>
        </div>
        <p className={`mt-4 text-sm ${muted}`}>A confirmation is also on its way to your email.</p>
      </div>
    );
  }

  const onContact = index === contactIndex;
  const step = onContact ? null : steps[index];
  const err = (k: string) => (errors[k] ? { "aria-invalid": true as const, "aria-describedby": `lf-${k}-error` } : {});

  return (
    <section aria-label="Tell us about your business" className={panel}>
      <LeadFlowStyles />
      <div className="flex items-center gap-3">
        {index > firstQuestion ? (
          <button
            type="button"
            onClick={back}
            className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[3px] border font-sub font-bold ${dark ? "border-ivory/40" : "border-obsidian/30"}`}
            aria-label="Go back to the previous question"
          >
            <span aria-hidden="true">←</span>
          </button>
        ) : (
          <span className="min-h-[44px] min-w-[44px]" aria-hidden="true" />
        )}
        <div className="flex-1">
          <ProgressBar pct={pct} dark={dark} />
        </div>
        <span className={`text-sm tabular-nums ${muted}`} aria-hidden="true">
          {shown + 1}/{shownTotal}
        </span>
      </div>

      {prefilled && index === firstQuestion && (
        <p className={`mt-5 text-sm ${muted}`}>
          Topic: <strong className={dark ? "text-ivory" : "text-forest"}>{prefilled}</strong>. A few quick taps and we're done.
        </p>
      )}

      <div key={index} className={`mt-6 ${slide}`} aria-live="polite">
        {step ? (
          <fieldset>
            <legend className="w-full">
              <h3 ref={headingRef} tabIndex={-1} className="font-display text-[clamp(1.6rem,4vw,2.25rem)] font-extrabold leading-tight outline-none focus:outline-none focus-visible:outline-none">
                {step.title}
              </h3>
              {step.sub && <p className={`mt-2 ${muted}`}>{step.sub}</p>}
            </legend>
            <div role="radiogroup" aria-label={step.title} className="mt-6 grid gap-3 sm:grid-cols-2">
              {step.options.map((o) => {
                const selected = answers[step.id] === o.value;
                return (
                  <button
                    key={o.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => choose(step.id, o.value, o.label)}
                    className={`min-h-[56px] rounded-[3px] border-2 px-4 py-3 text-left transition-colors ${
                      selected
                        ? "border-gold bg-gold/15"
                        : dark
                          ? "border-ivory/30 hover:border-gold"
                          : "border-obsidian/25 bg-white hover:border-forest"
                    }`}
                  >
                    <span className="block font-sub font-bold">{o.label}</span>
                    {o.hint && <span className={`mt-0.5 block text-sm ${muted}`}>{o.hint}</span>}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ) : (
          <form onSubmit={onSubmit} className="grid gap-5">
            <div>
              <h3 ref={headingRef} tabIndex={-1} className="font-display text-[clamp(1.6rem,4vw,2.25rem)] font-extrabold leading-tight outline-none focus:outline-none focus-visible:outline-none">
                Last step. Where should we send your plan?
              </h3>
              <p className={`mt-2 ${muted}`}>We'll reply on WhatsApp or email, whichever is quicker for you.</p>
            </div>

            <LfField id="name" label="Your name" error={errors.name} dark={dark}>
              <input id="name" name="name" required minLength={2} maxLength={160} autoComplete="name" className={inputClass} {...err("name")} />
            </LfField>
            <LfField id="phone" label="WhatsApp number" error={errors.phone} dark={dark}>
              <input id="phone" name="phone" type="tel" required autoComplete="tel" inputMode="tel" placeholder="0803 000 0000" className={inputClass} {...err("phone")} />
            </LfField>
            <LfField id="email" label="Email" error={errors.email} dark={dark}>
              <input id="email" name="email" type="email" required autoComplete="email" className={inputClass} {...err("email")} />
            </LfField>
            <LfField id="business" label="Business name (optional)" dark={dark}>
              <input id="business" name="business" maxLength={150} autoComplete="organization" className={inputClass} />
            </LfField>

            {/* Honeypot: hidden from people and assistive tech; bots fill it in. */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label>
                Leave this field empty
                <input name="fax" tabIndex={-1} autoComplete="off" />
              </label>
            </div>

            {formError && (
              <p role="alert" className="rounded-[3px] border border-[#9B1C1C]/40 bg-[#FDECEC] p-3 text-sm font-medium text-[#7A1414]">
                {formError}
              </p>
            )}

            <p className={`text-sm ${muted}`}>
              By sending this you agree to be contacted by Correct Marketer NG on WhatsApp and/or email about your enquiry, as set out in our{" "}
              <Link href="/privacy" className="underline">Privacy Policy</Link>.
            </p>

            <button
              type="submit"
              disabled={status === "sending"}
              className="inline-flex min-h-[56px] items-center justify-center rounded-[3px] bg-forest px-7 font-sub text-base font-bold text-ivory hover:bg-[#0E6236] disabled:opacity-60"
            >
              {status === "sending" ? "Sending…" : submitLabel}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

function ProgressBar({ pct, dark }: { pct: number; dark: boolean }) {
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label="Progress"
      className={`h-2 w-full overflow-hidden rounded-full ${dark ? "bg-ivory/20" : "bg-stone-light"}`}
    >
      <div className="h-full rounded-full bg-gold transition-[width] duration-300 ease-out" style={{ width: `${Math.max(4, pct)}%` }} />
    </div>
  );
}

function LfField({ id, label, error, dark, children }: { id: string; label: string; error?: string; dark: boolean; children: React.ReactNode }) {
  return (
    <div className={dark ? "text-ivory" : ""}>
      <label htmlFor={id} className="mb-1.5 block font-sub text-[15px] font-bold">{label}</label>
      {children}
      {error && (
        <p id={`lf-${id}-error`} role="alert" className="mt-1 text-sm font-medium text-[#FFB4B4]">
          {error}
        </p>
      )}
    </div>
  );
}

/** Slide animation. Disabled for people who ask their device to reduce motion. */
function LeadFlowStyles() {
  return (
    <style>{`
      @keyframes lf-fwd { from { opacity: 0; transform: translateX(28px); } to { opacity: 1; transform: none; } }
      @keyframes lf-back { from { opacity: 0; transform: translateX(-28px); } to { opacity: 1; transform: none; } }
      .leadflow-in-fwd { animation: lf-fwd 260ms ease-out both; }
      .leadflow-in-back { animation: lf-back 260ms ease-out both; }
      @media (prefers-reduced-motion: reduce) { .leadflow-in-fwd, .leadflow-in-back { animation: none; } }
    `}</style>
  );
}
