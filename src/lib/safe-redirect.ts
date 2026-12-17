/** Same-site paths only: rejects `//evil.com`, `/\evil.com` and absolute URLs. */
export function getSafeNextPath(value: string | null | undefined, fallback = "/dashboard") {
  if (!value || !/^\/(?![/\\])/.test(value) || /[\\\u0000-\u001f]/.test(value)) return fallback;
  return value;
}
