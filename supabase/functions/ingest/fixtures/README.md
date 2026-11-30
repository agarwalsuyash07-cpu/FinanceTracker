# Fixtures

Real HDFC alert emails (Nov 2026), one per template.
Format: header lines, `---`, then the body as text.

- Bodies are the visible email text (HTML `<br>` → newline). Tracking links and images are removed.
- The T2 sender's name is masked as `SENDER NAME`.
- The Apps Script `getPlainBody()` output may differ in whitespace. Parsers must collapse whitespace before matching.
- T2 and T4 share a subject. Classify by body.
- In M2, log real Apps Script payloads and add them here as `*_live.txt`.
