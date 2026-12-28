export const MAX_REVIEW_URL_LENGTH = 512;

function hasWhitespaceOrControl(value) {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) return true;
  }
  return false;
}

function isPrivateOrLocalIpv4(hostname) {
  const parts = hostname.split('.');
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part))) return false;
  const nums = parts.map((part) => Number.parseInt(part, 10));
  if (nums.some((n) => n < 0 || n > 255)) return true;
  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b !== undefined && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

function isDisallowedHost(hostname) {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.localhost')) {
    return true;
  }
  if (host.includes(':') || host.startsWith('[') || !host.includes('.')) return true;
  if (/^\d+$/.test(host) || /^0x/i.test(host)) return true;
  return isPrivateOrLocalIpv4(host);
}

export function validateReviewUrl(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { ok: false, normalizedUrl: '', error: 'Review URL is required.' };
  if (trimmed.length > MAX_REVIEW_URL_LENGTH) {
    return {
      ok: false,
      normalizedUrl: '',
      error: `Review URL must be at most ${MAX_REVIEW_URL_LENGTH} characters.`,
    };
  }
  if (hasWhitespaceOrControl(trimmed)) {
    return { ok: false, normalizedUrl: '', error: 'Review URL cannot contain whitespace or control characters.' };
  }
  if (!URL.canParse(trimmed)) {
    return { ok: false, normalizedUrl: '', error: 'Review URL must be a valid https:// address.' };
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:') {
    return { ok: false, normalizedUrl: '', error: 'Only https:// links are allowed.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, normalizedUrl: '', error: 'Usernames and passwords are not allowed in review URLs.' };
  }
  if (isDisallowedHost(parsed.hostname)) {
    return { ok: false, normalizedUrl: '', error: 'Enter a public https:// website address.' };
  }
  return { ok: true, normalizedUrl: parsed.href, error: null };
}

export function escapeXml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function renderStandSvg({ businessName, callToAction, url, qrPath, qrSize, size = 'A5' }) {
  const validation = validateReviewUrl(url);
  if (!validation.ok) throw new Error(validation.error);
  const dims = size === 'A6' ? { w: 298, h: 420, qr: 170, titleY: 66, qrY: 132, ctaY: 344, footY: 382 } : { w: 420, h: 594, qr: 252, titleY: 94, qrY: 190, ctaY: 486, footY: 542 };
  const safeName = escapeXml(String(businessName ?? 'Your business name').trim() || 'Your business name');
  const safeCta = escapeXml(
    String(callToAction ?? 'Scan to share a review on Google').trim() ||
      'Scan to share a review on Google',
  );
  const host = escapeXml(new URL(validation.normalizedUrl).hostname.replace(/^www\./, ''));
  const qrX = (dims.w - dims.qr) / 2;
  const scale = qrPath && qrSize > 0 ? dims.qr / qrSize : 1;

  const qrContent =
    qrPath && qrSize > 0
      ? `<g transform="translate(${qrX}, ${dims.qrY}) scale(${scale.toFixed(6)})"><path d="${escapeXml(qrPath)}" fill="#0d1117"/></g>`
      : `<rect x="${qrX + 12}" y="${dims.qrY + 12}" width="${dims.qr - 24}" height="${dims.qr - 24}" fill="none" stroke="#9ca3af" stroke-dasharray="6 4"/><text x="${dims.w / 2}" y="${dims.qrY + dims.qr / 2}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" fill="#4b5563">Insert QR Matrix</text>`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dims.w} ${dims.h}" width="${dims.w}" height="${dims.h}" role="img">`,
    `<title>Review QR stand for ${safeName}</title>`,
    `<rect x="0" y="0" width="${dims.w}" height="${dims.h}" fill="#ffffff"/>`,
    `<rect x="16" y="16" width="${dims.w - 32}" height="${dims.h - 32}" rx="16" fill="#ffffff" stroke="#d4b074" stroke-width="2"/>`,
    `<text x="${dims.w / 2}" y="${dims.titleY}" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="${size === 'A6' ? 19 : 24}" font-weight="700" fill="#0d1117">${safeName}</text>`,
    `<rect x="${qrX}" y="${dims.qrY}" width="${dims.qr}" height="${dims.qr}" fill="#ffffff" stroke="#e5e7eb" stroke-width="1"/>`,
    qrContent,
    `<text x="${dims.w / 2}" y="${dims.ctaY}" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="${size === 'A6' ? 13 : 16}" font-weight="500" fill="#1f2937">${safeCta}</text>`,
    `<text x="${dims.w / 2}" y="${dims.footY}" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="11" fill="#4b5563">Scan with your phone camera (${host})</text>`,
    `</svg>`,
  ].join('\n');
}
