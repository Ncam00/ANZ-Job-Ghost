/**
 * tailor.js — ANZ-Job-Ghost
 * Usage: node tailor.js
 *
 * Reads job_context.json + master_resume.md, calls the Groq API (FREE) to produce:
 *   - TAILORED_RESUME.md   — resume with bullets rewritten to match the job
 *   - COVER_LETTER.md      — targeted cover letter
 *
 * Requires: GROQ_API_KEY environment variable
 * Get a free key at: https://console.groq.com  (no credit card required)
 */

const Groq = require('groq-sdk');
const MODEL = 'llama-3.3-70b-versatile';
const fs = require('fs');
const path = require('path');

const JOB_CONTEXT_FILE  = path.join(__dirname, 'job_context.json');
const RESUME_FILE       = path.join(__dirname, 'master_resume.md');
const TAILORED_OUT      = path.join(__dirname, 'TAILORED_RESUME.md');
const COVER_LETTER_OUT  = path.join(__dirname, 'COVER_LETTER.md');

// ── Helpers ───────────────────────────────────────────────────────────────────

function readRequired(filePath, label) {
  if (!fs.existsSync(filePath)) {
    console.error(`Error: ${label} not found at ${filePath}`);
    process.exit(1);
  }
  const content = fs.readFileSync(filePath, 'utf-8').trim();
  if (!content || content.startsWith('<!--')) {
    console.error(`Error: ${label} appears to be empty. Please fill it in first.`);
    process.exit(1);
  }
  return content;
}

// ── Prompts ───────────────────────────────────────────────────────────────────

function buildResumePrompt(jobContext, masterResume) {
  return `You are an expert resume writer specialising in ANZ (Australia & New Zealand) job applications.

## Task
Rewrite the candidate's resume bullets so they tightly map to the Key Requirements listed in the job description below.
Keep every section of the original resume but rewrite experience bullets using strong action verbs and quantifiable outcomes where possible.
Mirror the language and keywords used in the job description naturally — don't force-fit.
Do NOT invent experience the candidate doesn't have.
Output clean, professional Markdown suitable for copy-paste.

---

## Target Role
**Job Title:** ${jobContext.jobTitle}
**Company:** ${jobContext.company}

## Job Description
${jobContext.description}

## Key Requirements Identified
${jobContext.keyRequirements.map((r, i) => `${i + 1}. ${r}`).join('\n')}

---

## Candidate's Master Resume
${masterResume}

---

## Instructions
- Preserve all section headings (Contact, Summary, Experience, Education, Skills, etc.)
- Rewrite experience bullet points to use keywords and requirements from the job description above
- Add a 2–3 sentence **Tailoring Note** at the very top (inside a Markdown blockquote) summarising the top 3 alignment points
- Output the full tailored resume in Markdown
`;
}

function buildCoverLetterPrompt(jobContext, masterResume) {
  return `You are an expert career coach writing cover letters for ANZ job applications.

## Task
Write a compelling, concise cover letter (max 4 paragraphs) for the role below.
- Paragraph 1: Strong opening, name the role and company, one compelling hook.
- Paragraph 2: 2–3 specific achievements from the candidate's experience that directly address the Key Requirements.
- Paragraph 3: Why THIS company excites the candidate (use the company name, be specific).
- Paragraph 4: Clear call to action.

Do NOT use hollow phrases like "I am a passionate…" or "I believe I would be a great fit."
Use active, confident language appropriate for an ANZ professional context.
Output clean Markdown.

---

## Target Role
**Job Title:** ${jobContext.jobTitle}
**Company:** ${jobContext.company}

## Key Requirements
${jobContext.keyRequirements.map((r, i) => `${i + 1}. ${r}`).join('\n')}

## Candidate's Resume (for context)
${masterResume}
`;
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  // Validate API key
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    console.error('Error: GROQ_API_KEY environment variable is not set.');
    console.error('1. Get a free key at: https://console.groq.com (no credit card needed)');
    console.error('2. Set it with: $env:GROQ_API_KEY="gsk_..."');
    process.exit(1);
  }

  // Load inputs
  console.log('Reading job_context.json …');
  const jobContext = JSON.parse(readRequired(JOB_CONTEXT_FILE, 'job_context.json'));

  console.log('Reading master_resume.md …');
  const masterResume = readRequired(RESUME_FILE, 'master_resume.md');

  console.log(`\nTailoring resume for: ${jobContext.jobTitle} @ ${jobContext.company}`);
  console.log(`Using model: ${MODEL} (Groq free tier) — this may take 10–20 seconds …\n`);

  const client = new Groq({ apiKey });

  // ── Generate Tailored Resume ─────────────────────────────────────────────
  process.stdout.write('Generating TAILORED_RESUME.md … ');
  const resumeResponse = await client.chat.completions.create({
    model: MODEL,
    max_tokens: 4096,
    messages: [
      {
        role: 'user',
        content: buildResumePrompt(jobContext, masterResume),
      },
    ],
  });

  const tailoredResume = resumeResponse.choices[0].message.content;
  fs.writeFileSync(TAILORED_OUT, tailoredResume, 'utf-8');
  console.log('Done.');

  // ── Generate Cover Letter ────────────────────────────────────────────────
  process.stdout.write('Generating COVER_LETTER.md … ');
  const coverResponse = await client.chat.completions.create({
    model: MODEL,
    max_tokens: 1024,
    messages: [
      {
        role: 'user',
        content: buildCoverLetterPrompt(jobContext, masterResume),
      },
    ],
  });

  const coverLetter = coverResponse.choices[0].message.content;
  fs.writeFileSync(COVER_LETTER_OUT, coverLetter, 'utf-8');
  console.log('Done.\n');

  // ── Summary ──────────────────────────────────────────────────────────────
  console.log('════════════════════════════════════════');
  console.log(' ANZ-Job-Ghost — Tailoring Complete!');
  console.log('════════════════════════════════════════');
  console.log(`  Role    : ${jobContext.jobTitle}`);
  console.log(`  Company : ${jobContext.company}`);
  console.log(`  Output  : TAILORED_RESUME.md`);
  console.log(`  Output  : COVER_LETTER.md`);
  console.log('════════════════════════════════════════\n');
}

main().catch((err) => {
  console.error('tailor.js failed:', err.message);
  process.exit(1);
});
