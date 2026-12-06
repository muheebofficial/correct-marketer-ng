// Typed doorway to the plain-JavaScript lead layer, for TypeScript code (API routes, free guide).
// @ts-ignore -- plain JavaScript module (no type declarations needed)
import * as saveMod from "./save.js";
// @ts-ignore -- plain JavaScript module (no type declarations needed)
import * as streamsMod from "./streams.js";
// @ts-ignore -- plain JavaScript module (no type declarations needed)
import * as clickupMod from "./clickup.js";
// @ts-ignore -- plain JavaScript module (no type declarations needed)
import * as notifyMod from "./notify.js";

export type StreamId = "service" | "contact" | "audit" | "freeguide" | "hundred";
export type Destination = "monday" | "clickup" | "both";
export type LeadRecord = Record<string, unknown>;

// CommonJS modules arrive either as the namespace itself or under `default`, depending on the bundler.
const pick = <T,>(m: unknown): T => ((m as { default?: T }).default ?? m) as T;

const save = pick<{
  saveLead: (stream: StreamId, lead: LeadRecord, legacy?: () => Promise<unknown>) => Promise<{ saved: string[]; failed: string[]; degraded: boolean }>;
}>(saveMod);
const streams = pick<{
  destinationFor: (stream: StreamId) => Destination;
  listIdFor: (stream: StreamId) => string;
}>(streamsMod);
const clickup = pick<{ countByStatus: (listId: string, status: string) => Promise<number> }>(clickupMod);
const notify = pick<{ emailOwner: (m: { subject: string; text: string }) => Promise<boolean> }>(notifyMod);

export const saveLead = save.saveLead;
export const destinationFor = streams.destinationFor;
export const listIdFor = streams.listIdFor;
export const countByStatus = clickup.countByStatus;
export const emailOwner = notify.emailOwner;
