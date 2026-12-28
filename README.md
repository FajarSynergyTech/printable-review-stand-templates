# printable-review-stand-templates

Neutral, zero-review-gating printable **A5** and **A6** Google Review QR counter-stand SVG templates and a zero-dependency Node.js URL validator / XML-safe SVG renderer.

Maintained by [Fajar Synergy Tech](https://fajarsynergytech.com). Try the live browser-only generator at [fajarsynergytech.com/tools/review-stand](https://fajarsynergytech.com/tools/review-stand).

## Principles

- **Zero review gating:** Invites every customer to share honest feedback equally (no "happy customers only" filtering).
- **Safe URL handling:** Rejects non-`https:`, embedded credentials, loopback/private IPs, whitespace, and control characters.
- **Strict XML escaping:** Prevents markup injection in generated SVGs.

## Templates

- `templates/stand-a5.svg` — A5 counter stand (`420x594` pt viewBox)
- `templates/stand-a6.svg` — A6 compact stand (`298x420` pt viewBox)

## Testing

```bash
npm test
```

## License

- Code (`src/`, `test/`): **MIT**
- Templates (`templates/`): **CC-BY-4.0**
