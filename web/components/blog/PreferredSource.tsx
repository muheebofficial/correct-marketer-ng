import { preferredSourceUrl } from "@/lib/site";

/**
 * "Add as a preferred source" prompt for Google Search (Top Stories).
 * Docs: https://developers.google.com/search/docs/appearance/preferred-sources
 *
 * Uses Google's documented deeplink rather than the publisher.js widget: the widget only scans the
 * DOM once on load, so it would not render on pages reached through Next.js client-side navigation.
 */
export function PreferredSource() {
  return (
    <aside
      aria-label="Add Correct Marketer NG as a preferred source on Google"
      className="not-prose my-10 flex flex-col gap-4 border-l-4 border-gold bg-white p-6 sm:flex-row sm:items-center sm:justify-between"
    >
      <div>
        <p className="font-sub text-lg font-bold text-forest">Want more of this in your Google results?</p>
        <p className="mt-1 text-base text-mute">
          Add Correct Marketer NG as a preferred source and our articles show up more often in your Top Stories.
        </p>
      </div>
      <a
        href={preferredSourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-[3px] bg-forest px-5 py-3 font-sub font-bold text-ivory hover:bg-obsidian"
      >
        Add as a preferred source <span aria-hidden="true">→</span>
      </a>
    </aside>
  );
}
