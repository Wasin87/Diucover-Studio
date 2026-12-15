export interface PageSeoOptions {
  title: string;
  description: string;
  path?: string;
}

function setMetaTag(attr: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonicalLink(url: string) {
  let el = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', url);
}

export function applyPageSeo({ title, description, path }: PageSeoOptions) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const configuredOrigin = (import.meta.env.VITE_PUBLIC_SITE_URL || '').replace(/\/+$/, '');
  const origin = configuredOrigin || window.location.origin;
  const pageUrl = `${origin}${path ?? window.location.pathname}`;
  const ogImageUrl = `${origin}/og-image.png?v=2`;

  document.title = title;
  setMetaTag('name', 'description', description);
  setMetaTag('property', 'og:title', title);
  setMetaTag('property', 'og:description', description);
  setMetaTag('property', 'og:url', pageUrl);
  setMetaTag('property', 'og:image', ogImageUrl);
  setMetaTag('name', 'twitter:title', title);
  setMetaTag('name', 'twitter:description', description);
  setMetaTag('name', 'twitter:image', ogImageUrl);
  setCanonicalLink(pageUrl);
}
