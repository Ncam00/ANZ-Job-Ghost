/**
 * scraper.js — ANZ-Job-Ghost
 * Usage: node scraper.js <seek_url>
 * Extracts job title, company, and description from a Seek.co.nz / Seek.com.au listing.
 * Saves output to job_context.json.
 */

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const OUTPUT_FILE = path.join(__dirname, 'job_context.json');

async function scrapeJob(url) {
  // Basic URL validation — only allow seek.co.nz and seek.com.au
  const allowedHosts = ['www.seek.co.nz', 'seek.co.nz', 'www.seek.com.au', 'seek.com.au'];
  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    console.error('Error: Invalid URL provided.');
    process.exit(1);
  }

  if (!allowedHosts.includes(parsedUrl.hostname)) {
    console.error(`Error: URL must be from seek.co.nz or seek.com.au. Got: ${parsedUrl.hostname}`);
    process.exit(1);
  }

  console.log(`Scraping: ${url}\n`);

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    locale: 'en-NZ',
  });

  const page = await context.newPage();

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });

    // Wait for the job description to load
    await page.waitForSelector('[data-automation="jobDescription"]', { timeout: 15000 });

    // Extract job title
    const jobTitle = await page
      .locator('[data-automation="job-detail-title"]')
      .first()
      .textContent()
      .catch(() => null) ?? 'Unknown Title';

    // Extract company name
    const company = await page
      .locator('[data-automation="advertiser-name"]')
      .first()
      .textContent()
      .catch(() => null) ?? 'Unknown Company';

    // Extract full job description text
    const descriptionElement = page.locator('[data-automation="jobDescription"]').first();
    const descriptionText = await descriptionElement.innerText().catch(() => '');

    // Extract all bullet-point key requirements heuristically
    const keyRequirements = extractKeyRequirements(descriptionText);

    const result = {
      scrapedAt: new Date().toISOString(),
      url,
      jobTitle: jobTitle.trim(),
      company: company.trim(),
      description: descriptionText.trim(),
      keyRequirements,
    };

    fs.writeFileSync(OUTPUT_FILE, JSON.stringify(result, null, 2), 'utf-8');

    console.log(`Job Title : ${result.jobTitle}`);
    console.log(`Company   : ${result.company}`);
    console.log(`\nKey Requirements (${keyRequirements.length} found):`);
    keyRequirements.forEach((r, i) => console.log(`  ${i + 1}. ${r}`));
    console.log(`\nSaved to: ${OUTPUT_FILE}`);
  } finally {
    await browser.close();
  }
}

/**
 * Heuristically pull out bullet-like lines that look like requirements.
 * Seek descriptions use varied formatting, so we grab lines that are
 * concise, non-empty, and not pure headings.
 */
function extractKeyRequirements(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const requirements = [];

  // Simple signals: short-to-medium lines that often follow a heading
  // containing "require", "skill", "experience", "qualification", etc.
  let inRequirementsSection = false;

  for (const line of lines) {
    const lower = line.toLowerCase();

    // Toggle "requirements section" on/off based on headings
    if (/\b(requirement|we.re looking|skills|experience|qualification|about you|what you.ll bring|key responsibilities)\b/.test(lower)) {
      inRequirementsSection = true;
      continue;
    }
    // Stop collecting at the next clearly unrelated section
    if (inRequirementsSection && /\b(benefit|what we offer|about us|about the company|how to apply|salary|culture)\b/.test(lower)) {
      inRequirementsSection = false;
    }

    if (inRequirementsSection && line.length > 5 && line.length < 200) {
      // Skip pure numeric lines or very short words
      if (!/^\d+$/.test(line)) {
        requirements.push(line);
      }
    }
  }

  // Fallback: if nothing found, just grab any bullet-style lines
  if (requirements.length === 0) {
    for (const line of lines) {
      if (line.length > 10 && line.length < 150) {
        requirements.push(line);
      }
      if (requirements.length >= 15) break;
    }
  }

  return requirements.slice(0, 20); // Cap at 20
}

// ── Entry Point ───────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('Usage: node scraper.js <seek_url>');
  console.error('Example: node scraper.js "https://www.seek.co.nz/job/12345678"');
  process.exit(1);
}

scrapeJob(args[0]).catch((err) => {
  console.error('Scraper failed:', err.message);
  process.exit(1);
});
