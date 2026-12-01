/**
 * Best-effort client identifier for rate limiting. On Vercel and most reverse proxies the
 * first x-forwarded-for entry is the real client address set by the platform edge.
 * Nigerian mobile carriers use carrier-grade NAT, so many users can share one IP; limits are
 * therefore set generously and combined with a daily cap.
 */
export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}
