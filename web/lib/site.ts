export const site = {
  name: "Correct Marketer NG",
  tagline: "Attract, Nurture, Convert and Scale",
  // The canonical host must match the host the domain actually serves. Vercel redirects the bare domain
// (correctmarketer.com.ng) to www with a 308, so every canonical, sitemap URL and schema @id uses www.
  url: (process.env.NEXT_PUBLIC_SITE_URL || "https://www.correctmarketer.com.ng").replace(/\/$/, ""),
  email: "muheeb@correctmarketer.com.ng",
  whatsappNumber: "2349110172901",
  founded: 2021,
  location: { city: "Lagos", country: "Nigeria", countryCode: "NG" },
  founder: {
    name: "Muheeb Sulaiman",
    title: "Founder & Lead Strategist",
    slug: "muheeb-sulaiman",
  },
  social: [] as { label: string; href: string }[],
};

export function waLink(message: string = "Hi Correct Marketer NG, I want to discuss growing my business."): string {
  return `https://wa.me/${site.whatsappNumber}?text=${encodeURIComponent(message)}`;
}

/** Google "preferred sources" deeplink. Domain-level only; Google does not support /blog subdirectories. */
export const preferredSourceUrl = "https://www.google.com/preferences/source?q=correctmarketer.com.ng";

export function absoluteUrl(path: string = "/"): string {
  return `${site.url}${path.startsWith("/") ? path : `/${path}`}`;
}

export const nav = [
  { label: "Services", href: "/services" },
  { label: "Industries", href: "/industries" },
  { label: "Case Studies", href: "/case-studies" },
  { label: "About", href: "/about" },
  { label: "Blog", href: "/blog" },
  { label: "Tools", href: "/tools" },
  { label: "Contact", href: "/contact" },
];
