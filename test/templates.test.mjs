import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  DEFAULT_QUIET_ZONE_MODULES,
  escapeXml,
  MAX_REVIEW_URL_LENGTH,
  renderStandSvg,
  validateReviewUrl,
} from '../src/index.mjs';

function relativeLuminance(hex) {
  const channels = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  const linear = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(fgHex, bgHex) {
  const [l1, l2] = [relativeLuminance(fgHex), relativeLuminance(bgHex)].sort((a, b) => b - a);
  return (l1 + 0.05) / (l2 + 0.05);
}

/**
 * Generates a real 21x21 Version 1 QR-geometry matrix (three 7x7 finder
 * patterns with 1-module separators, timing patterns, dark module, and
 * deterministic payload modules) and returns an SVG path string.
 */
function buildVersion1QrPath() {
  const size = 21;
  const grid = Array.from({ length: size }, () => Array(size).fill(false));
  const drawFinder = (ox, oy) => {
    for (let y = 0; y < 7; y += 1) {
      for (let x = 0; x < 7; x += 1) {
        const border = x === 0 || x === 6 || y === 0 || y === 6;
        const inner = x >= 2 && x <= 4 && y >= 2 && y <= 4;
        grid[oy + y][ox + x] = border || inner;
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(14, 0);
  drawFinder(0, 14);
  for (let i = 8; i <= 12; i += 1) {
    grid[6][i] = i % 2 === 0;
    grid[i][6] = i % 2 === 0;
  }
  grid[13][8] = true; // ISO/IEC 18004 dark module
  for (let y = 9; y < size; y += 1) {
    for (let x = 9; x < size; x += 1) {
      grid[y][x] = (x * 7 + y * 13) % 3 === 0;
    }
  }
  const cmds = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (grid[y][x]) cmds.push(`M${x},${y}h1v1h-1z`);
    }
  }
  return { size, path: cmds.join('') };
}

function assertHighTextContrast(svg, label) {
  for (const match of svg.matchAll(/<text\b[^>]*fill="(#[0-9a-fA-F]{6})"[^>]*>/g)) {
    const ratio = contrastRatio(match[1], '#ffffff');
    assert.ok(ratio >= 4.5, `${label}: text color ${match[1]} contrast ${ratio.toFixed(2)} < 4.5`);
  }
}

test('validateReviewUrl allows public HTTPS review links and rejects unsafe URLs', () => {
  assert.equal(validateReviewUrl('https://g.page/r/example/review').ok, true);
  assert.equal(validateReviewUrl('https://maps.app.goo.gl/abc123').ok, true);

  for (const bad of [
    '',
    'http://g.page/r/example/review',
    'javascript:alert(1)',
    'https://localhost/review',
    'https://printer.local/review',
    'https://0.0.0.0/review',
    'https://10.0.0.5/review',
    'https://127.0.0.1/review',
    'https://169.254.169.254/latest/meta-data',
    'https://172.16.0.1/review',
    'https://192.168.1.5/review',
    'https://[::1]/review',
    'https://0x7f000001/review',
    'https://2130706433/review',
    'https://user:pass@g.page/r/example',
    'https://g.page/r/ex ample',
    'https://g.page/r/example\nnewline',
    `https://g.page/r/${'a'.repeat(MAX_REVIEW_URL_LENGTH)}`,
  ]) {
    assert.equal(validateReviewUrl(bad).ok, false, `expected URL to be rejected: ${bad}`);
  }
});

test('embeds real QR matrix path with 4-module quiet zone for both A5 and A6 stands', () => {
  const qr = buildVersion1QrPath();
  for (const spec of [
    { size: 'A5', w: 420, h: 594, qrX: 84, qrY: 190, qrFrame: 252 },
    { size: 'A6', w: 298, h: 420, qrX: 64, qrY: 132, qrFrame: 170 },
  ]) {
    const svg = renderStandSvg({
      businessName: 'Neighborhood Service Studio',
      callToAction: 'Scan to share a review on Google',
      url: 'https://g.page/r/example/review',
      qrPath: qr.path,
      qrSize: qr.size,
      size: spec.size,
    });
    assert.ok(svg.includes(`viewBox="0 0 ${spec.w} ${spec.h}"`));
    assert.ok(svg.includes(`width="${spec.w}" height="${spec.h}"`));
    assert.ok(svg.includes(`<path d="${qr.path}" fill="#0d1117"/>`));
    assert.ok(contrastRatio('#0d1117', '#ffffff') >= 18);
    assertHighTextContrast(svg, `${spec.size} rendered`);

    // Verify ISO 216 aspect ratio (1 : sqrt(2)) within 0.5%.
    assert.ok(Math.abs(spec.h / spec.w - Math.SQRT2) < 0.01);

    const transformMatch = /<g transform="translate\(([\d.]+), ([\d.]+)\) scale\(([\d.]+)\)">/.exec(
      svg,
    );
    assert.ok(transformMatch, `${spec.size}: missing QR transform group`);
    const tx = Number.parseFloat(transformMatch[1]);
    const ty = Number.parseFloat(transformMatch[2]);
    const scale = Number.parseFloat(transformMatch[3]);
    const expectedQuiet = DEFAULT_QUIET_ZONE_MODULES * scale;

    assert.ok(Math.abs(tx - spec.qrX - expectedQuiet) < 0.01, `${spec.size}: left quiet zone`);
    assert.ok(
      Math.abs(spec.qrX + spec.qrFrame - (tx + qr.size * scale) - expectedQuiet) < 0.01,
      `${spec.size}: right quiet zone`,
    );
    assert.ok(Math.abs(ty - spec.qrY - expectedQuiet) < 0.01, `${spec.size}: top quiet zone`);
    assert.ok(
      Math.abs(spec.qrY + spec.qrFrame - (ty + qr.size * scale) - expectedQuiet) < 0.01,
      `${spec.size}: bottom quiet zone`,
    );
  }

  // Pre-padded matrices may opt into quietZoneModules: 0.
  const prePadded = renderStandSvg({
    businessName: 'Pre-padded Desk',
    url: 'https://g.page/r/example/review',
    qrPath: qr.path,
    qrSize: qr.size + 8,
    quietZoneModules: 0,
    size: 'A5',
  });
  assert.ok(prePadded.includes('transform="translate(84.0000, 190.0000) scale('));
});

test('renderStandSvg escapes XML injection, wraps long text, and validates arguments', () => {
  const svgA5 = renderStandSvg({
    businessName: 'Studio <One> & "Friends" \'North\'',
    callToAction: 'Share honest feedback with our team today so every visitor can decide clearly',
    url: 'https://g.page/r/example/review',
    qrPath: 'M0,0h2v2h-2z" onload="alert(1)',
    qrSize: 21,
    size: 'A5',
  });
  assert.ok(svgA5.includes('&lt;One&gt; &amp; &quot;Friends&quot;'));
  assert.ok(svgA5.includes('&apos;North&apos;'));
  assert.ok(!svgA5.includes('<One>'));
  assert.ok(!svgA5.includes('onload="alert(1)'));
  assert.ok(svgA5.includes('<tspan'), 'long text should wrap onto multiple lines');
  assert.equal(escapeXml(`<'&">`), '&lt;&apos;&amp;&quot;&gt;');

  const placeholderA6 = renderStandSvg({
    businessName: 'Compact Desk',
    url: 'https://maps.app.goo.gl/abc123',
    size: 'A6',
  });
  assert.ok(placeholderA6.includes('viewBox="0 0 298 420"'));
  assert.ok(placeholderA6.includes('Insert QR Matrix'));

  assert.throws(() =>
    renderStandSvg({ businessName: 'Bad', url: 'https://g.page/r/example/review', size: 'A4' }),
  );
  assert.throws(() =>
    renderStandSvg({
      businessName: 'Bad',
      url: 'https://g.page/r/example/review',
      qrPath: 'M0,0h1v1z',
      qrSize: 0,
    }),
  );
  assert.throws(() =>
    renderStandSvg({
      businessName: 'Bad',
      url: 'https://g.page/r/example/review',
      qrPath: 'M0,0h1v1z',
      qrSize: 21,
      quietZoneModules: -1,
    }),
  );
});

test('static A5 and A6 templates preserve geometry, quiet zones, contrast, and neutral copy', () => {
  const specs = [
    { name: 'stand-a5.svg', w: 420, h: 594, minQuietPt: 24.5, maxPlaceholderChars: 26 },
    { name: 'stand-a6.svg', w: 298, h: 420, minQuietPt: 16.5, maxPlaceholderChars: 22 },
  ];
  for (const spec of specs) {
    const svg = readFileSync(new URL(`../templates/${spec.name}`, import.meta.url), 'utf8');
    assert.ok(svg.includes(`viewBox="0 0 ${spec.w} ${spec.h}"`), `${spec.name}: viewBox`);
    assert.ok(svg.includes(`width="${spec.w}" height="${spec.h}"`), `${spec.name}: dims`);
    assert.doesNotMatch(svg, /5[- ]star|only if|happy customers only/i);
    assertHighTextContrast(svg, spec.name);

    const rects = [...svg.matchAll(/<rect\b[^>]*x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)"[^>]*>/g)].map(
      (m) => ({
        x: Number(m[1]),
        y: Number(m[2]),
        w: Number(m[3]),
        h: Number(m[4]),
      }),
    );
    // [0]=canvas, [1]=outer border, [2]=QR outer frame, [3]=QR inner dashed guide
    assert.equal(rects.length, 4, `${spec.name}: expected 4 layout rects`);
    const [, border, qrOuter, qrInner] = rects;
    assert.ok(border.x > 0 && border.y > 0 && border.x + border.w < spec.w && border.y + border.h < spec.h);
    assert.equal(qrOuter.w, qrOuter.h, `${spec.name}: QR frame must be square`);
    assert.equal(qrOuter.x + qrOuter.w / 2, spec.w / 2, `${spec.name}: QR frame horizontally centered`);
    const padX = qrInner.x - qrOuter.x;
    const padY = qrInner.y - qrOuter.y;
    assert.equal(padX, padY, `${spec.name}: uniform quiet zone`);
    assert.equal(qrOuter.w - qrInner.w, padX * 2, `${spec.name}: symmetric quiet zone`);
    assert.ok(padX >= spec.minQuietPt, `${spec.name}: quiet zone ${padX}pt < ${spec.minQuietPt}pt (v4 4-module min)`);

    // Verify no placeholder <tspan> or <text> segment exceeds the dashed box width.
    for (const seg of svg.matchAll(/<tspan[^>]*>([^<]+)<\/tspan>/g)) {
      assert.ok(
        seg[1].length <= spec.maxPlaceholderChars,
        `${spec.name}: placeholder line too wide: "${seg[1]}"`,
      );
    }
    const accentMatch = /stroke="(#[0-9a-fA-F]{6})" stroke-width="3"/.exec(svg);
    if (accentMatch) {
      assert.ok(contrastRatio(accentMatch[1], '#ffffff') >= 4.5, `${spec.name}: accent contrast`);
    }
  }
});
