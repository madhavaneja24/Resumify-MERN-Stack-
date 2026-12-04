const { GoogleGenerativeAI } = require('@google/generative-ai');

const MODEL_CANDIDATES = [
  process.env.GEMINI_MODEL,
  'gemini-2.5-flash',
  'gemini-2.0-flash',
].filter((m, i, arr) => m && arr.indexOf(m) === i);

const isAIConfigured = () => {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key !== 'your_gemini_api_key_here');
};

/**
 * Runs `fn(model)` against the first Gemini model that is available,
 * falling back to the next candidate when a model is retired/unknown.
 */
const withModel = async (modelOptions, fn) => {
  if (!isAIConfigured()) throw new Error('GEMINI_API_KEY is not configured');
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  let lastError;
  for (const name of MODEL_CANDIDATES) {
    try {
      const model = genAI.getGenerativeModel({ model: name, ...modelOptions });
      return await fn(model);
    } catch (err) {
      lastError = err;
      const notFound = err.status === 404 || /not found|is not supported/i.test(err.message || '');
      if (!notFound) throw err;
    }
  }
  throw lastError;
};

const parseJSON = (text) => {
  const cleaned = String(text || '').replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
  return JSON.parse(cleaned);
};

const clamp = (n, min, max) => Math.max(min, Math.min(max, Math.round(Number(n) || 0)));

/** Plain-text rendering of a resume for prompts. */
const resumeToText = (resume = {}) => {
  const p = resume.personalInfo || {};
  const lines = [];
  lines.push(`Name: ${p.fullName || 'Not provided'}`);
  const contact = ['email', 'phone', 'location', 'linkedin', 'github', 'website']
    .filter(k => p[k]).map(k => `${k}: ${p[k]}`).join(' | ');
  if (contact) lines.push(`Contact: ${contact}`);
  lines.push(`Summary: ${p.summary || 'Not provided'}`);

  lines.push('Experience:');
  (resume.experience || []).forEach(e => {
    lines.push(`- ${e.position || ''} at ${e.company || ''} (${e.startDate || ''} - ${e.current ? 'Present' : e.endDate || ''})`);
    if (e.description) lines.push(`  ${e.description}`);
    (e.achievements || []).filter(Boolean).forEach(a => lines.push(`  * ${a}`));
  });
  if (!(resume.experience || []).length) lines.push('  None');

  lines.push('Education:');
  (resume.education || []).forEach(e => {
    lines.push(`- ${e.degree || ''} ${e.field ? `in ${e.field}` : ''} — ${e.institution || ''} (${e.startDate || ''} - ${e.endDate || ''})${e.gpa ? ` GPA ${e.gpa}` : ''}`);
  });
  if (!(resume.education || []).length) lines.push('  None');

  lines.push('Skills:');
  (resume.skills || []).forEach(s => lines.push(`- ${s.category || 'General'}: ${(s.items || []).join(', ')}`));
  if (!(resume.skills || []).length) lines.push('  None');

  lines.push('Projects:');
  (resume.projects || []).forEach(pr => {
    lines.push(`- ${pr.name || ''}${(pr.techStack || []).length ? ` [${pr.techStack.join(', ')}]` : ''}: ${pr.description || ''}${[pr.link, pr.github].filter(Boolean).map(u => ` (${u})`).join('')}`);
  });
  if (!(resume.projects || []).length) lines.push('  None');

  if ((resume.certifications || []).length) {
    lines.push('Certifications:');
    resume.certifications.forEach(c => lines.push(`- ${c.name || ''} — ${c.issuer || ''} ${c.date || ''}${c.link ? ` (${c.link})` : ''}`));
  }
  return lines.join('\n');
};

/**
 * AI-powered ATS analysis: semantic match score and structured feedback.
 * Returns null when AI is unavailable so callers can fall back to rule-based scoring.
 */
const getAIATSAnalysis = async (resume, jobDescription) => {
  if (!isAIConfigured()) return null;
  try {
    const prompt = `You are an Applicant Tracking System (ATS) and senior technical recruiter.
Evaluate how well the RESUME matches the JOB DESCRIPTION. Consider semantic matches (synonyms, related technologies, equivalent experience), not just exact words.

Return ONLY JSON with this exact shape:
{
  "score": <integer 0-100, overall fit for this job>,
  "summary": "<2 sentence verdict>",
  "matchedSkills": ["<skills/requirements from the JD the resume satisfies>"],
  "missingSkills": ["<important JD requirements missing from the resume>"],
  "strengths": ["<up to 4 short strengths>"],
  "improvements": ["<5-7 specific, actionable edits; quote or rewrite actual resume lines where useful>"]
}

RESUME:
${resumeToText(resume)}

JOB DESCRIPTION:
${String(jobDescription).slice(0, 8000)}`;

    const text = await withModel(
      { generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } },
      async (model) => (await model.generateContent(prompt)).response.text()
    );
    const data = parseJSON(text);
    const score = Number(data.score);
    if (data.score === null || data.score === '' || !Number.isFinite(score)) return null;
    const list = (v, n) => (Array.isArray(v) ? v.map(String).filter(Boolean).slice(0, n) : []);
    return {
      score: clamp(score, 0, 100),
      summary: String(data.summary || ''),
      matchedSkills: list(data.matchedSkills, 20),
      missingSkills: list(data.missingSkills, 20),
      strengths: list(data.strengths, 4),
      improvements: list(data.improvements, 7),
    };
  } catch (error) {
    console.error('AI ATS analysis error:', error.message);
    return null;
  }
};

const FALLBACK_RECOMMENDATIONS = [
  'Add the missing keywords from the job description to your resume',
  'Include more quantifiable achievements in your experience section',
  'Ensure your summary aligns with the job requirements',
  'Add relevant projects that demonstrate required skills',
  'Improve contact information completeness',
];

/**
 * Get AI-powered resume recommendations based on ATS results
 */
const getResumeRecommendations = async (resume, jobDescription, atsResults = {}) => {
  if (atsResults.aiAnalysis?.improvements?.length) return atsResults.aiAnalysis.improvements;
  const analysis = await getAIATSAnalysis(resume, jobDescription);
  return analysis?.improvements?.length ? analysis.improvements : FALLBACK_RECOMMENDATIONS;
};

const CHAT_SYSTEM_PROMPT = `You are Resumify's AI resume assistant. You help users write more accurate, ATS-friendly resumes.
- Give concise, specific, actionable advice (aim for under 180 words unless the user asks for a full rewrite).
- When the user's resume is provided, ground every answer in it: reference their actual content, point out gaps, and rewrite their lines when helpful.
- When rewriting bullet points use strong action verbs and quantified impact (numbers, %, scale). Never invent facts; use placeholders like [X%] when a metric is unknown.
- When a job description is provided, tailor advice to it and highlight missing keywords.
- Use short paragraphs or "-" bullet lists. You may use **bold** for emphasis. No tables.
- Stay on topic: resumes, cover letters, job search, interviews, careers.`;

/**
 * AI chat for resume advice. `context` may include the user's current resume and a job description.
 */
const getChatResponse = async (message, conversationHistory = [], context = {}) => {
  if (!isAIConfigured()) {
    return 'The AI assistant is not configured yet. Ask the site admin to set GEMINI_API_KEY on the server.';
  }
  try {
    let systemInstruction = CHAT_SYSTEM_PROMPT;
    if (context.resume) systemInstruction += `\n\nUSER'S CURRENT RESUME:\n${resumeToText(context.resume)}`;
    if (context.jobDescription) systemInstruction += `\n\nTARGET JOB DESCRIPTION:\n${String(context.jobDescription).slice(0, 6000)}`;

    // Gemini history must alternate and start with a user turn.
    const history = [];
    conversationHistory.slice(-20).forEach(({ role, content }) => {
      if (!content) return;
      const r = role === 'assistant' ? 'model' : 'user';
      if (!history.length && r !== 'user') return;
      if (history.length && history[history.length - 1].role === r) {
        history[history.length - 1].parts[0].text += `\n${content}`;
      } else {
        history.push({ role: r, parts: [{ text: String(content) }] });
      }
    });
    if (history.length && history[history.length - 1].role === 'user') history.pop();

    return await withModel(
      { systemInstruction, generationConfig: { temperature: 0.6, maxOutputTokens: 1024 } },
      async (model) => {
        const chat = model.startChat({ history });
        const result = await chat.sendMessage(message);
        return result.response.text();
      }
    );
  } catch (error) {
    console.error('AI chat error:', error.message);
    return "I'm having trouble connecting right now. Please try again in a moment.";
  }
};

module.exports = {
  isAIConfigured,
  resumeToText,
  getAIATSAnalysis,
  getResumeRecommendations,
  getChatResponse,
};
