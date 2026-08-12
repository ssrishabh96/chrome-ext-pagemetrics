/* ═══════════════════════════════════════════════════════════
   PageMetrics — SEO & Page Analyzer
   Analyzes current tab for SEO health, structure, and issues
   ═══════════════════════════════════════════════════════════ */

document.addEventListener('DOMContentLoaded', init);

async function init() {
  bindTabs();
  bindActions();
  await analyzePage();
}

// ── Tab Navigation ──

function bindTabs() {
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      document.querySelectorAll('.section').forEach(s => s.classList.add('hidden'));
      document.getElementById(`section-${tab.dataset.section}`).classList.remove('hidden');
    });
  });
}

function bindActions() {
  document.getElementById('btn-refresh').addEventListener('click', analyzePage);
  document.getElementById('btn-export').addEventListener('click', exportReport);
}

// ── Page Analysis ──

async function analyzePage() {
  showLoading(true);
  showError(false);
  showResults(false);

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) {
      throw new Error('Cannot analyze internal browser pages.');
    }

    document.getElementById('score-url').textContent = tab.url;

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractPageData
    });

    if (!results || !results[0] || !results[0].result) {
      throw new Error('Could not access page content. Try reloading the page.');
    }

    const data = results[0].result;
    renderResults(data);
    showLoading(false);
    showResults(true);

    // Save last analysis
    chrome.storage.local.set({ lastAnalysis: { url: tab.url, data, timestamp: Date.now() } });

  } catch (err) {
    showLoading(false);
    showError(true, err.message);
  }
}

// ── Content Script (injected into page) ──

function extractPageData() {
  const doc = document;
  const url = window.location.href;
  const hostname = window.location.hostname;

  // Title
  const title = doc.title || '';
  const titleLength = title.length;

  // Meta description
  const metaDesc = doc.querySelector('meta[name="description"]');
  const description = metaDesc ? metaDesc.getAttribute('content') || '' : '';
  const descLength = description.length;

  // Canonical
  const canonical = doc.querySelector('link[rel="canonical"]');
  const canonicalUrl = canonical ? canonical.getAttribute('href') || '' : '';

  // Viewport
  const viewport = doc.querySelector('meta[name="viewport"]');
  const hasViewport = !!viewport;

  // Charset
  const charset = doc.querySelector('meta[charset]');
  const charsetValue = charset ? charset.getAttribute('charset') : '';

  // Robots
  const robots = doc.querySelector('meta[name="robots"]');
  const robotsContent = robots ? robots.getAttribute('content') || '' : '';

  // Language
  const lang = doc.documentElement.lang || '';

  // Headings
  const headings = {};
  const headingList = [];
  for (let level = 1; level <= 6; level++) {
    const tag = `h${level}`;
    const els = doc.querySelectorAll(tag);
    headings[tag] = els.length;
    els.forEach(el => {
      headingList.push({
        level,
        tag,
        text: el.textContent.trim().substring(0, 120)
      });
    });
  }

  // Links
  const links = doc.querySelectorAll('a[href]');
  let internalLinks = 0;
  let externalLinks = 0;
  let noFollowLinks = 0;
  const linkItems = [];
  const seen = new Set();

  links.forEach(a => {
    const href = a.getAttribute('href') || '';
    if (href.startsWith('#') || href.startsWith('javascript:') || href.startsWith('mailto:') || href.startsWith('tel:')) return;

    try {
      const linkUrl = new URL(href, url);
      const isExternal = linkUrl.hostname !== hostname;
      const isNoFollow = (a.getAttribute('rel') || '').includes('nofollow');

      if (isExternal) externalLinks++;
      else internalLinks++;
      if (isNoFollow) noFollowLinks++;

      const key = linkUrl.href;
      if (!seen.has(key) && linkItems.length < 50) {
        seen.add(key);
        linkItems.push({
          href: linkUrl.href,
          text: a.textContent.trim().substring(0, 80) || '[no text]',
          type: isExternal ? 'external' : 'internal',
          noFollow: isNoFollow
        });
      }
    } catch (e) { /* invalid URL */ }
  });

  // Images
  const images = doc.querySelectorAll('img');
  let imagesWithAlt = 0;
  let imagesWithoutAlt = 0;
  const imageItems = [];

  images.forEach(img => {
    const alt = img.getAttribute('alt');
    const hasAlt = alt !== null && alt.trim() !== '';
    if (hasAlt) imagesWithAlt++;
    else imagesWithoutAlt++;

    if (imageItems.length < 30) {
      imageItems.push({
        src: (img.getAttribute('src') || '').substring(0, 200),
        alt: hasAlt ? alt.trim().substring(0, 100) : null,
        width: img.naturalWidth || img.width || 0,
        height: img.naturalHeight || img.height || 0
      });
    }
  });

  // Open Graph
  const ogTags = {};
  doc.querySelectorAll('meta[property^="og:"]').forEach(el => {
    ogTags[el.getAttribute('property')] = el.getAttribute('content') || '';
  });

  // Twitter Card
  const twitterTags = {};
  doc.querySelectorAll('meta[name^="twitter:"]').forEach(el => {
    twitterTags[el.getAttribute('name')] = el.getAttribute('content') || '';
  });

  // Structured Data (JSON-LD)
  const jsonLd = [];
  doc.querySelectorAll('script[type="application/ld+json"]').forEach(el => {
    try {
      const parsed = JSON.parse(el.textContent);
      jsonLd.push({
        type: parsed['@type'] || 'Unknown',
        name: parsed.name || parsed.headline || ''
      });
    } catch (e) { /* invalid JSON */ }
  });

  // Word count & reading time
  const bodyText = doc.body ? doc.body.innerText : '';
  const wordCount = bodyText.split(/\s+/).filter(w => w.length > 0).length;
  const readingTime = Math.ceil(wordCount / 230);

  // Technology detection
  const technologies = [];

  // Detect frameworks/libraries
  if (window.React || doc.querySelector('[data-reactroot], [data-reactid]')) technologies.push({ name: 'React', icon: '⚛️' });
  if (window.Vue || doc.querySelector('[data-v-]')) technologies.push({ name: 'Vue.js', icon: '💚' });
  if (window.angular || doc.querySelector('[ng-app], [data-ng-app]')) technologies.push({ name: 'Angular', icon: '🅰️' });
  if (window.jQuery || window.$) technologies.push({ name: 'jQuery', icon: '📦' });
  if (doc.querySelector('script[src*="next"]') || window.__NEXT_DATA__) technologies.push({ name: 'Next.js', icon: '▲' });
  if (doc.querySelector('script[src*="gatsby"]') || window.___gatsby) technologies.push({ name: 'Gatsby', icon: '🟣' });
  if (doc.querySelector('link[href*="bootstrap"]') || doc.querySelector('script[src*="bootstrap"]')) technologies.push({ name: 'Bootstrap', icon: '🅱️' });
  if (doc.querySelector('link[href*="tailwind"]') || doc.querySelector('[class*="tw-"]')) technologies.push({ name: 'Tailwind CSS', icon: '🌊' });
  if (doc.querySelector('script[src*="analytics"]') || doc.querySelector('script[src*="gtag"]')) technologies.push({ name: 'Google Analytics', icon: '📊' });
  if (doc.querySelector('script[src*="gtm"]')) technologies.push({ name: 'Google Tag Manager', icon: '🏷️' });
  if (doc.querySelector('link[href*="fonts.googleapis"]')) technologies.push({ name: 'Google Fonts', icon: '🔤' });
  if (doc.querySelector('script[src*="cloudflare"]') || doc.querySelector('link[href*="cloudflare"]')) technologies.push({ name: 'Cloudflare', icon: '☁️' });
  if (doc.querySelector('meta[name="generator"]')) {
    const gen = doc.querySelector('meta[name="generator"]').getAttribute('content') || '';
    if (gen.toLowerCase().includes('wordpress')) technologies.push({ name: 'WordPress', icon: '📝' });
    else if (gen) technologies.push({ name: gen.substring(0, 30), icon: '⚙️' });
  }

  // Favicon
  const favicon = doc.querySelector('link[rel*="icon"]');
  const faviconUrl = favicon ? favicon.getAttribute('href') || '' : '';

  // HTTP/2 and security (basic)
  const isHttps = window.location.protocol === 'https:';

  return {
    url, hostname, title, titleLength, description, descLength,
    canonicalUrl, hasViewport, charsetValue, robotsContent, lang,
    headings, headingList, internalLinks, externalLinks, noFollowLinks, linkItems,
    images: images.length, imagesWithAlt, imagesWithoutAlt, imageItems,
    ogTags, twitterTags, jsonLd,
    wordCount, readingTime, technologies,
    faviconUrl, isHttps
  };
}

// ── Render Results ──

function renderResults(data) {
  const score = calculateScore(data);
  renderScore(score);
  renderOverview(data, score);
  renderHeadings(data);
  renderLinks(data);
  renderImages(data);
  renderMeta(data);
  renderTech(data);
}

function calculateScore(d) {
  let score = 100;
  const issues = [];

  // Title checks
  if (!d.title) {
    score -= 15;
    issues.push({ severity: 'error', text: 'Missing page title' });
  } else if (d.titleLength < 30) {
    score -= 5;
    issues.push({ severity: 'warning', text: `Title too short (${d.titleLength} chars). Aim for 50-60.` });
  } else if (d.titleLength > 60) {
    score -= 5;
    issues.push({ severity: 'warning', text: `Title too long (${d.titleLength} chars). May get truncated in search results.` });
  } else {
    issues.push({ severity: 'pass', text: `Title length is good (${d.titleLength} chars)` });
  }

  // Meta description
  if (!d.description) {
    score -= 10;
    issues.push({ severity: 'error', text: 'Missing meta description' });
  } else if (d.descLength < 120) {
    score -= 3;
    issues.push({ severity: 'warning', text: `Meta description short (${d.descLength} chars). Aim for 150-160.` });
  } else if (d.descLength > 160) {
    score -= 3;
    issues.push({ severity: 'warning', text: `Meta description long (${d.descLength} chars). May get truncated.` });
  } else {
    issues.push({ severity: 'pass', text: `Meta description length is good (${d.descLength} chars)` });
  }

  // Headings
  if (d.headings.h1 === 0) {
    score -= 10;
    issues.push({ severity: 'error', text: 'Missing H1 heading' });
  } else if (d.headings.h1 > 1) {
    score -= 5;
    issues.push({ severity: 'warning', text: `Multiple H1 tags found (${d.headings.h1}). Best practice: use only one.` });
  } else {
    issues.push({ severity: 'pass', text: 'Single H1 heading ✓' });
  }

  // Images
  if (d.imagesWithoutAlt > 0) {
    const penalty = Math.min(d.imagesWithoutAlt * 2, 10);
    score -= penalty;
    issues.push({ severity: 'warning', text: `${d.imagesWithoutAlt} image(s) missing alt text` });
  } else if (d.images > 0) {
    issues.push({ severity: 'pass', text: 'All images have alt text ✓' });
  }

  // HTTPS
  if (!d.isHttps) {
    score -= 10;
    issues.push({ severity: 'error', text: 'Page is not served over HTTPS' });
  } else {
    issues.push({ severity: 'pass', text: 'HTTPS enabled ✓' });
  }

  // Viewport
  if (!d.hasViewport) {
    score -= 5;
    issues.push({ severity: 'warning', text: 'Missing viewport meta tag (mobile unfriendly)' });
  } else {
    issues.push({ severity: 'pass', text: 'Viewport meta tag present ✓' });
  }

  // Language
  if (!d.lang) {
    score -= 3;
    issues.push({ severity: 'warning', text: 'Missing lang attribute on <html>' });
  }

  // Canonical
  if (!d.canonicalUrl) {
    score -= 3;
    issues.push({ severity: 'warning', text: 'Missing canonical URL' });
  }

  // Open Graph
  if (Object.keys(d.ogTags).length === 0) {
    score -= 5;
    issues.push({ severity: 'warning', text: 'Missing Open Graph tags (poor social sharing)' });
  } else {
    issues.push({ severity: 'pass', text: 'Open Graph tags found ✓' });
  }

  // Structured data
  if (d.jsonLd.length > 0) {
    issues.push({ severity: 'pass', text: `Structured data found (${d.jsonLd.length} JSON-LD block${d.jsonLd.length > 1 ? 's' : ''})` });
  }

  return { score: Math.max(0, score), issues };
}

function renderScore(scoreData) {
  const { score } = scoreData;
  const el = document.getElementById('score-value');
  el.textContent = score;

  const ringFg = document.getElementById('ring-fg');
  const circumference = 2 * Math.PI * 54; // r=54
  const offset = circumference - (score / 100) * circumference;
  ringFg.style.strokeDashoffset = offset;

  if (score >= 80) {
    ringFg.style.stroke = 'var(--green)';
    document.getElementById('score-label').textContent = 'Good SEO Health';
  } else if (score >= 60) {
    ringFg.style.stroke = 'var(--yellow)';
    document.getElementById('score-label').textContent = 'Needs Improvement';
  } else {
    ringFg.style.stroke = 'var(--red)';
    document.getElementById('score-label').textContent = 'Poor SEO Health';
  }
}

function renderOverview(data, scoreData) {
  const grid = document.getElementById('stat-grid');
  const stats = [
    { label: 'Words', value: data.wordCount.toLocaleString(), cls: 'neutral' },
    { label: 'Read Time', value: `${data.readingTime}m`, cls: 'neutral' },
    { label: 'Links', value: data.internalLinks + data.externalLinks, cls: 'neutral' },
    { label: 'Images', value: data.images, cls: data.imagesWithoutAlt > 0 ? 'warn' : 'good' },
    { label: 'Headings', value: Object.values(data.headings).reduce((a, b) => a + b, 0), cls: data.headings.h1 === 1 ? 'good' : 'warn' },
    { label: 'SEO Score', value: `${scoreData.score}/100`, cls: scoreData.score >= 80 ? 'good' : scoreData.score >= 60 ? 'warn' : 'bad' }
  ];

  grid.innerHTML = stats.map(s => `
    <div class="stat-card ${s.cls}">
      <span class="stat-value">${s.value}</span>
      <span class="stat-label">${s.label}</span>
    </div>
  `).join('');

  const issuesList = document.getElementById('issues-list');
  issuesList.innerHTML = scoreData.issues.map(issue => `
    <li class="issue-item">
      <span class="issue-icon ${issue.severity}">${issue.severity === 'error' ? '✕' : issue.severity === 'warning' ? '!' : '✓'}</span>
      <span>${issue.text}</span>
    </li>
  `).join('');
}

function renderHeadings(data) {
  const summary = document.getElementById('heading-summary');
  summary.innerHTML = Object.entries(data.headings)
    .map(([tag, count]) => `<span class="heading-badge"><span class="count">${count}</span> ${tag.toUpperCase()}</span>`)
    .join('');

  const tree = document.getElementById('heading-tree');
  if (data.headingList.length === 0) {
    tree.innerHTML = '<div class="no-data">No headings found on this page.</div>';
    return;
  }

  tree.innerHTML = data.headingList.slice(0, 40).map(h => `
    <div class="heading-node" style="padding-left: ${8 + (h.level - 1) * 16}px">
      <span class="heading-tag ${h.tag}">${h.tag.toUpperCase()}</span>
      <span class="heading-text">${escapeHtml(h.text)}</span>
    </div>
  `).join('');
}

function renderLinks(data) {
  const summary = document.getElementById('link-summary');
  summary.innerHTML = `
    <div class="link-stat"><div class="num">${data.internalLinks}</div><div class="lbl">Internal</div></div>
    <div class="link-stat"><div class="num">${data.externalLinks}</div><div class="lbl">External</div></div>
    <div class="link-stat"><div class="num">${data.noFollowLinks}</div><div class="lbl">NoFollow</div></div>
  `;

  const list = document.getElementById('link-list');
  if (data.linkItems.length === 0) {
    list.innerHTML = '<div class="no-data">No links found on this page.</div>';
    return;
  }

  list.innerHTML = data.linkItems.map(link => `
    <div class="link-item" title="${escapeHtml(link.href)}">
      <span class="link-type ${link.type}">${link.type}</span>
      <span>${escapeHtml(link.text)}</span>
    </div>
  `).join('');
}

function renderImages(data) {
  const summary = document.getElementById('image-summary');
  summary.innerHTML = `
    <div class="link-stat"><div class="num">${data.images}</div><div class="lbl">Total</div></div>
    <div class="link-stat"><div class="num" style="color:var(--green)">${data.imagesWithAlt}</div><div class="lbl">With Alt</div></div>
    <div class="link-stat"><div class="num" style="color:${data.imagesWithoutAlt > 0 ? 'var(--red)' : 'var(--green)'}">${data.imagesWithoutAlt}</div><div class="lbl">No Alt</div></div>
  `;

  const grid = document.getElementById('image-grid');
  if (data.imageItems.length === 0) {
    grid.innerHTML = '<div class="no-data">No images found on this page.</div>';
    return;
  }

  grid.innerHTML = data.imageItems.map(img => `
    <div class="image-item">
      <img class="image-thumb" src="${escapeHtml(img.src)}" alt="" loading="lazy" onerror="this.style.display='none'">
      <div class="image-info">
        <div class="image-src">${escapeHtml(img.src.split('/').pop().substring(0, 50))}</div>
        <div class="image-alt ${img.alt ? 'has-alt' : 'no-alt'}">${img.alt ? '✓ ' + escapeHtml(img.alt) : '✕ Missing alt text'}</div>
      </div>
    </div>
  `).join('');
}

function renderMeta(data) {
  const cards = document.getElementById('meta-cards');
  const sections = [];

  // Basic Meta
  sections.push({
    title: 'Basic Meta',
    found: !!(data.title && data.description),
    rows: [
      { key: 'Title', val: data.title || '—' },
      { key: 'Description', val: data.description || '—' },
      { key: 'Canonical', val: data.canonicalUrl || '—' },
      { key: 'Language', val: data.lang || '—' },
      { key: 'Charset', val: data.charsetValue || '—' },
      { key: 'Robots', val: data.robotsContent || '(default)' }
    ]
  });

  // Open Graph
  const ogKeys = Object.keys(data.ogTags);
  sections.push({
    title: 'Open Graph',
    found: ogKeys.length > 0,
    rows: ogKeys.length > 0
      ? ogKeys.map(k => ({ key: k.replace('og:', ''), val: data.ogTags[k] }))
      : [{ key: 'Status', val: 'No Open Graph tags found' }]
  });

  // Twitter Card
  const twKeys = Object.keys(data.twitterTags);
  sections.push({
    title: 'Twitter Card',
    found: twKeys.length > 0,
    rows: twKeys.length > 0
      ? twKeys.map(k => ({ key: k.replace('twitter:', ''), val: data.twitterTags[k] }))
      : [{ key: 'Status', val: 'No Twitter Card tags found' }]
  });

  // Structured Data
  sections.push({
    title: 'Structured Data',
    found: data.jsonLd.length > 0,
    rows: data.jsonLd.length > 0
      ? data.jsonLd.map(j => ({ key: j.type, val: j.name || '(unnamed)' }))
      : [{ key: 'Status', val: 'No JSON-LD structured data found' }]
  });

  cards.innerHTML = sections.map(sec => `
    <div class="meta-card">
      <div class="meta-card-header">
        <h4>${sec.title}</h4>
        <span class="meta-card-status ${sec.found ? 'found' : 'missing'}">${sec.found ? 'Found' : 'Missing'}</span>
      </div>
      <div class="meta-card-body">
        ${sec.rows.map(r => `<div class="meta-row"><span class="key">${escapeHtml(r.key)}</span><span class="val">${escapeHtml(r.val)}</span></div>`).join('')}
      </div>
    </div>
  `).join('');
}

function renderTech(data) {
  const list = document.getElementById('tech-list');
  const techs = data.technologies;

  // Add HTTPS status
  techs.unshift({
    name: data.isHttps ? 'HTTPS Enabled' : 'HTTP (Not Secure)',
    icon: data.isHttps ? '🔒' : '⚠️',
    detail: data.isHttps ? 'Secure connection' : 'This page is not served over HTTPS'
  });

  if (techs.length === 0) {
    list.innerHTML = '<div class="no-data">No technologies detected.</div>';
    return;
  }

  list.innerHTML = techs.map(t => `
    <div class="tech-item">
      <div class="tech-icon">${t.icon}</div>
      <div class="tech-info">
        <div class="tech-name">${escapeHtml(t.name)}</div>
        ${t.detail ? `<div class="tech-detail">${escapeHtml(t.detail)}</div>` : ''}
      </div>
    </div>
  `).join('');
}

// ── Export ──

async function exportReport() {
  const stored = await chrome.storage.local.get('lastAnalysis');
  if (!stored.lastAnalysis) return;

  const d = stored.lastAnalysis.data;
  const score = calculateScore(d);
  const ts = new Date(stored.lastAnalysis.timestamp).toLocaleString();

  let report = `PageMetrics SEO Report\n${'═'.repeat(50)}\n`;
  report += `URL: ${d.url}\nAnalyzed: ${ts}\nSEO Score: ${score.score}/100\n\n`;

  report += `── Overview ──\n`;
  report += `Words: ${d.wordCount} | Read Time: ${d.readingTime}m\n`;
  report += `Links: ${d.internalLinks} internal, ${d.externalLinks} external\n`;
  report += `Images: ${d.images} total, ${d.imagesWithoutAlt} missing alt\n\n`;

  report += `── Issues ──\n`;
  score.issues.forEach(i => {
    const icon = i.severity === 'error' ? '❌' : i.severity === 'warning' ? '⚠️' : '✅';
    report += `${icon} ${i.text}\n`;
  });

  report += `\n── Meta Tags ──\n`;
  report += `Title: ${d.title || '(missing)'}\n`;
  report += `Description: ${d.description || '(missing)'}\n`;
  report += `Canonical: ${d.canonicalUrl || '(missing)'}\n`;
  report += `Open Graph: ${Object.keys(d.ogTags).length > 0 ? 'Present' : 'Missing'}\n`;
  report += `Twitter Card: ${Object.keys(d.twitterTags).length > 0 ? 'Present' : 'Missing'}\n`;
  report += `Structured Data: ${d.jsonLd.length} block(s)\n`;

  report += `\n── Headings ──\n`;
  d.headingList.forEach(h => report += `${'  '.repeat(h.level - 1)}${h.tag.toUpperCase()}: ${h.text}\n`);

  report += `\n── Technologies ──\n`;
  d.technologies.forEach(t => report += `${t.icon} ${t.name}\n`);

  // Copy to clipboard
  try {
    await navigator.clipboard.writeText(report);
    const btn = document.getElementById('btn-export');
    btn.style.color = 'var(--green)';
    setTimeout(() => btn.style.color = '', 1500);
  } catch (e) {
    // Fallback: download as file
    const blob = new Blob([report], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pagemetrics-report-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }
}

// ── Utilities ──

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function showLoading(show) {
  document.getElementById('loading-state').classList.toggle('hidden', !show);
}

function showError(show, msg) {
  const el = document.getElementById('error-state');
  el.classList.toggle('hidden', !show);
  if (msg) document.getElementById('error-message').textContent = msg;
}

function showResults(show) {
  document.getElementById('results').classList.toggle('hidden', !show);
}
