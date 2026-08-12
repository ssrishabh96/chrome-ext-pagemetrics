# PageMetrics — SEO & Page Analyzer

**Instantly analyze any page's SEO health** — meta tags, heading structure, link/image audit, Open Graph, structured data, and readability — all in one click.

## Features

- **SEO Score**: Comprehensive 0–100 health score with detailed issue breakdown
- **Meta Analysis**: Title, description, canonical, robots, charset, language validation
- **Heading Structure**: Visual H1–H6 hierarchy tree with count badges
- **Link Audit**: Internal/external/nofollow link counts with full link list
- **Image Audit**: Total images, alt text coverage, missing alt detection
- **Open Graph & Twitter Card**: Social sharing tag validation
- **Structured Data**: JSON-LD detection and type identification
- **Technology Detection**: Detects React, Vue, Angular, Next.js, Tailwind, WordPress, GA, and more
- **Export Report**: One-click copy of full SEO report to clipboard
- **Keyboard Shortcut**: `Ctrl+Shift+M` / `Cmd+Shift+M` to open

## Installation

1. Download or clone this directory
2. Open `chrome://extensions/` in Chrome
3. Enable "Developer mode" (top right)
4. Click "Load unpacked" and select this folder
5. Click the PageMetrics icon on any page to analyze

## Privacy

- **100% Local**: All analysis runs in your browser, nothing sent to any server
- **Zero Tracking**: No analytics, no data collection, no external APIs
- **Minimal Permissions**: Only activeTab (current page) and storage (save last report)

## Technical Details

- Manifest V3 compliant
- Uses `chrome.scripting.executeScript` for content analysis
- Dark theme UI with animated score ring
- Tabbed interface: Overview, Headings, Links, Images, Meta, Tech
- Export to clipboard or text file

## Scoring Criteria

| Check | Points |
|-------|--------|
| Page title present & 30–60 chars | 15 |
| Meta description present & 120–160 chars | 10 |
| Single H1 heading | 10 |
| All images have alt text | up to 10 |
| HTTPS enabled | 10 |
| Viewport meta tag | 5 |
| Open Graph tags | 5 |
| Language attribute | 3 |
| Canonical URL | 3 |

## License

Free to use. No paid APIs or dependencies.
