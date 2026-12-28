import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { escapeXml, renderStandSvg, validateReviewUrl } from '../src/index.mjs';

test('validateReviewUrl allows public HTTPS review links and rejects unsafe URLs', () => {
  assert.equal(validateReviewUrl('https://g.page/r/example/review').ok, true);
  assert.equal(validateReviewUrl('http://g.page/r/example/review').ok, false);
  assert.equal(validateReviewUrl('https://127.0.0.1/review').ok, false);
  assert.equal(validateReviewUrl('https://192.168.1.5/review').ok, false);
  assert.equal(validateReviewUrl('https://user:pass@g.page/r/example').ok, false);
  assert.equal(validateReviewUrl('https://g.page/r/ex ample').ok, false);
});

test('renderStandSvg escapes XML injection and supports A5/A6 templates', () => {
  const svgA5 = renderStandSvg({
    businessName: 'Studio <One> & "Friends"',
    callToAction: 'Share honest feedback',
    url: 'https://g.page/r/example/review',
    qrPath: 'M0,0h2v2h-2z',
    qrSize: 21,
    size: 'A5',
  });
  assert.ok(svgA5.includes('Studio &lt;One&gt; &amp; &quot;Friends&quot;'));
  assert.ok(!svgA5.includes('<One>'));
  assert.ok(svgA5.includes('viewBox="0 0 420 594"'));

  const svgA6 = renderStandSvg({
    businessName: 'Compact Desk',
    url: 'https://maps.app.goo.gl/abc123',
    size: 'A6',
  });
  assert.ok(svgA6.includes('viewBox="0 0 298 420"'));
  assert.equal(escapeXml(`<'&">`), '&lt;&apos;&amp;&quot;&gt;');
});

test('static SVG templates remain neutral with zero review gating language', () => {
  for (const name of ['stand-a5.svg', 'stand-a6.svg']) {
    const svg = readFileSync(new URL(`../templates/${name}`, import.meta.url), 'utf8');
    assert.ok(svg.includes('<svg'));
    assert.doesNotMatch(svg, /5[- ]star|only if|happy customers only/i);
  }
});
