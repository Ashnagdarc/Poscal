// Vercel Web Analytics is collected by a same-origin script that only Vercel's edge
// injects, so mounting <Analytics/> anywhere else requests a path that answers HTML and
// the browser refuses it. poscalfx.com is served by Openship; add its name here only when
// the domain is actually pointed back at Vercel.
const VERCEL_HOST_SUFFIX = ".vercel.app";

export function isVercelAnalyticsHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host.endsWith(VERCEL_HOST_SUFFIX) && host.slice(0, -VERCEL_HOST_SUFFIX.length).length > 0;
}
