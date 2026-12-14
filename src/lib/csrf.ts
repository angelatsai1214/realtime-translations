export function isSameOriginMutation(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site === null) {
    return true;
  }
  return site === "same-origin" || site === "none";
}
