/**
 * Detect anti-bot blocks and challenge pages so the UI can say plainly
 * "this site is blocking automated visits" instead of showing nothing.
 */
const CHALLENGE_RE =
  /just a moment|attention required|cf-chl|cloudflare ray id|checking your browser|verify you are (a )?human|captcha|datadome|px-captcha|access denied|are you a robot|bot detection|please enable javascript and cookies/i;

export function detectBlocked(status: number, html?: string | null): string | null {
  if (status === 401 || status === 403 || status === 429) {
    return `This site is blocking automated visits (HTTP ${status}). Its owner may need to allow our crawler, or it may not be monitorable.`;
  }
  if (html && html.length < 200_000 && CHALLENGE_RE.test(html)) {
    return "This site showed an anti-bot challenge page instead of its real content. Its owner may need to allow our crawler, or it may not be monitorable.";
  }
  return null;
}
