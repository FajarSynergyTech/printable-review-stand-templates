export const MAX_REVIEW_URL_LENGTH = 512;
export const DEFAULT_QUIET_ZONE_MODULES = 4;

const STAND_LAYOUTS = Object.freeze({
  A5: Object.freeze({
    w: 420,
    h: 594,
    inset: 16,
    rx: 16,
    qr: 252,
    qrY: 190,
    placeholderPad: 26,
    titleY: 94,
    titleFont: 24,
    titleLineHeight: 28,
    titleMaxChars: 24,
    ctaY: 486,
    ctaFont: 16,
    ctaLineHeight: 20,
    ctaMaxChars: 38,
    footY: 544,
    footFont: 11,
  }),
  A6: Object.freeze({
    w: 298,
    h: 420,
    inset: 12,
    rx: 14,
    qr: 170,
    qrY: 132,
    placeholderPad: 18,
    titleY: 66,
    titleFont: 19,
    titleLineHeight: 23,
    titleMaxChars: 21,
    ctaY: 344,
    ctaFont: 13,
    ctaLineHeight: 16,
    ctaMaxChars: 30,
    footY: 386,
    footFont: 10,
  }),
});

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
    return {
      ok: false,
      normalizedUrl: '',
      error: 'Review URL cannot contain whitespace or control characters.',
    };
  }
  if (!URL.canParse(trimmed)) {
    return { ok: false, normalizedUrl: '', error: 'Review URL must be a valid https:// address.' };
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:') {
    return { ok: false, normalizedUrl: '', error: 'Only https:// links are allowed.' };
  }
  if (parsed.username || parsed.password) {
    return {
      ok: false,
      normalizedUrl: '',
      error: 'Usernames and passwords are not allowed in review URLs.',
    };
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

function wrapTextLines(text, maxChars, maxLines = 2) {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines = [];
  let current = '';

  for (const word of words) {
    if (word.length > maxChars && !current) {
      for (let i = 0; i < word.length; i += maxChars) {
        lines.push(word.slice(i, i + maxChars));
      }
      current = lines.pop() ?? '';
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  if (lines.length <= maxLines) return lines;
  const trimmed = lines.slice(0, maxLines);
  const last = trimmed[maxLines - 1];
  trimmed[maxLines - 1] =
    last.length >= maxChars ? `${last.slice(0, maxChars - 1)}…` : `${last}…`;
  return trimmed;
}

function renderTextBlock({ x, centerY, fontSize, lineHeight, fontWeight, fill, lines }) {
  if (lines.length === 1) {
    return `<text x="${x}" y="${centerY}" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="${fontSize}" font-weight="${fontWeight}" fill="${fill}">${escapeXml(lines[0])}</text>`;
  }
  const startY = Math.round(centerY - ((lines.length - 1) * lineHeight) / 2);
  const tspans = lines
    .map(
      (line, idx) =>
        `<tspan x="${x}" dy="${idx === 0 ? 0 : lineHeight}">${escapeXml(line)}</tspan>`,
    )
    .join('');
  return `<text x="${x}" y="${startY}" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="${fontSize}" font-weight="${fontWeight}" fill="${fill}">${tspans}</text>`;
}

export function renderStandSvg({
  businessName,
  callToAction,
  url,
  qrPath,
  qrSize,
  quietZoneModules = DEFAULT_QUIET_ZONE_MODULES,
  size = 'A5',
}) {
  if (size !== 'A5' && size !== 'A6') {
    throw new Error(`Unsupported stand size: ${size}. Expected "A5" or "A6".`);
  }
  if (!Number.isInteger(quietZoneModules) || quietZoneModules < 0) {
    throw new Error('quietZoneModules must be a non-negative integer.');
  }
  if (qrPath !== undefined && qrPath !== null && qrPath !== '') {
    if (!Number.isFinite(qrSize) || qrSize <= 0) {
      throw new Error('qrSize must be a positive finite number when qrPath is provided.');
    }
  }

  const validation = validateReviewUrl(url);
  if (!validation.ok) throw new Error(validation.error);

  const dims = STAND_LAYOUTS[size];
  const rawName = String(businessName ?? 'Your business name').trim() || 'Your business name';
  const rawCta =
    String(callToAction ?? 'Scan to share a review on Google').trim() ||
    'Scan to share a review on Google';
  const host = escapeXml(new URL(validation.normalizedUrl).hostname.replace(/^www\./, ''));
  const qrX = (dims.w - dims.qr) / 2;
  const centerX = dims.w / 2;

  let qrContent;
  if (qrPath && Number.isFinite(qrSize) && qrSize > 0) {
    const totalModules = qrSize + quietZoneModules * 2;
    const scale = dims.qr / totalModules;
    const offset = quietZoneModules * scale;
    const tx = (qrX + offset).toFixed(4);
    const ty = (dims.qrY + offset).toFixed(4);
    qrContent = `<g transform="translate(${tx}, ${ty}) scale(${scale.toFixed(6)})"><path d="${escapeXml(qrPath)}" fill="#0d1117"/></g>`;
  } else {
    const pad = dims.placeholderPad;
    qrContent = `<rect x="${qrX + pad}" y="${dims.qrY + pad}" width="${dims.qr - pad * 2}" height="${dims.qr - pad * 2}" fill="none" stroke="#9ca3af" stroke-dasharray="6 4"/><text x="${centerX}" y="${dims.qrY + dims.qr / 2}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="${size === 'A6' ? 11 : 13}" fill="#4b5563">Insert QR Matrix</text>`;
  }

  const nameLines = wrapTextLines(rawName, dims.titleMaxChars, 2);
  const ctaLines = wrapTextLines(rawCta, dims.ctaMaxChars, 2);
  const footerText = `Scan with your phone camera (${host})`;
  const footFontSize = footerText.length > (size === 'A6' ? 48 : 62) ? dims.footFont - 1.5 : dims.footFont;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dims.w} ${dims.h}" width="${dims.w}" height="${dims.h}" role="img">`,
    `<title>Review QR stand for ${escapeXml(rawName)}</title>`,
    `<rect x="0" y="0" width="${dims.w}" height="${dims.h}" fill="#ffffff"/>`,
    `<rect x="${dims.inset}" y="${dims.inset}" width="${dims.w - dims.inset * 2}" height="${dims.h - dims.inset * 2}" rx="${dims.rx}" fill="#ffffff" stroke="#d4b074" stroke-width="2"/>`,
    renderTextBlock({
      x: centerX,
      centerY: dims.titleY,
      fontSize: dims.titleFont,
      lineHeight: dims.titleLineHeight,
      fontWeight: 700,
      fill: '#0d1117',
      lines: nameLines,
    }),
    `<rect x="${qrX}" y="${dims.qrY}" width="${dims.qr}" height="${dims.qr}" fill="#ffffff" stroke="#e5e7eb" stroke-width="1"/>`,
    qrContent,
    renderTextBlock({
      x: centerX,
      centerY: dims.ctaY,
      fontSize: dims.ctaFont,
      lineHeight: dims.ctaLineHeight,
      fontWeight: 500,
      fill: '#1f2937',
      lines: ctaLines,
    }),
    `<text x="${centerX}" y="${dims.footY}" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="${footFontSize}" fill="#4b5563">Scan with your phone camera (${host})</text>`,
    `</svg>`,
  ].join('\n');
}
