import Script from "next/script";

/**
 * "Add as a preferred source" prompt for Google Search (Top Stories).
 * Docs: https://developers.google.com/search/docs/appearance/preferred-sources
 *
 * Google only supports domain/subdomain-level sources, so the deeplink uses the
 * bare domain, never a /blog path. The <noscript> link keeps it working without JS.
 */
const domain = "correctmarketer.com.ng";
const deeplink = `https://www.google.com/preferences/source?q=${domain}`;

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
      <div className="shrink-0">
        <div google-add-preferred-source-btn="" />
        <noscript>
          <a href={deeplink} target="_blank" rel="noopener noreferrer" className="font-semibold text-forest underline decoration-gold underline-offset-4">
            Add as a preferred source on Google →
          </a>
        </noscript>
      </div>
      <Script src="https://news.google.com/swg/js/v1/publisher.js" strategy="lazyOnload" />
    </aside>
  );
}
