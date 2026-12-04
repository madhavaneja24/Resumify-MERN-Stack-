const express = require('express');
const { protect, optionalAuth } = require('../middleware/auth');
const { rateLimit } = require('../middleware/rateLimit');
const Resume = require('../models/Resume');
const { calculateATSScore } = require('../utils/atsCalculator');
const { getAIATSAnalysis, getResumeRecommendations, getChatResponse } = require('../utils/aiService');

const router = express.Router();

// Rule-based checks and the AI semantic score are blended 50/50 when AI is available.
const AI_WEIGHT = 0.5;

const aiLimiter = rateLimit({ windowMs: 60 * 1000, max: 15 });

const scoreWithAI = async (resumeData, jobDescription) => {
  const results = calculateATSScore(resumeData, jobDescription);
  const aiAnalysis = await getAIATSAnalysis(resumeData, jobDescription);
  results.ruleScore = results.totalScore;
  results.aiPowered = Boolean(aiAnalysis);
  if (aiAnalysis) {
    results.aiAnalysis = aiAnalysis;
    results.totalScore = Math.round(results.ruleScore * (1 - AI_WEIGHT) + aiAnalysis.score * AI_WEIGHT);
    results.breakdown.unshift({ category: 'AI Semantic Match', score: aiAnalysis.score, max: 100 });
  }
  return results;
};

// POST /api/ats/check  — check resume against job description
router.post('/check', protect, async (req, res) => {
  try {
    const { resumeId, jobDescription } = req.body;
    if (!resumeId || !jobDescription)
      return res.status(400).json({ message: 'Resume ID and job description required' });

    const resume = await Resume.findOne({ _id: resumeId, user: req.user._id });
    if (!resume) return res.status(404).json({ message: 'Resume not found' });

    const results = await scoreWithAI(resume.toObject(), jobDescription);

    // Save ATS score to resume
    resume.atsScore = results.totalScore;
    await resume.save();

    res.json(results);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/ats/quick  — quick check without saving (no auth required)
router.post('/quick', optionalAuth, aiLimiter, async (req, res) => {
  try {
    const { resumeData, jobDescription } = req.body;
    if (!resumeData || !jobDescription)
      return res.status(400).json({ message: 'Resume data and job description required' });
    res.json(await scoreWithAI(resumeData, jobDescription));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/ats/recommendations  — get AI-powered recommendations
router.post('/recommendations', protect, async (req, res) => {
  try {
    const { resumeId, jobDescription, atsResults } = req.body;
    if (!resumeId || !jobDescription || !atsResults)
      return res.status(400).json({ message: 'Resume ID, job description, and ATS results required' });

    const resume = await Resume.findOne({ _id: resumeId, user: req.user._id });
    if (!resume) return res.status(404).json({ message: 'Resume not found' });

    const recommendations = await getResumeRecommendations(resume.toObject(), jobDescription, atsResults);
    res.json({ recommendations });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/ats/chat  — AI chat for resume advice (guests allowed; logged-in users can share a resume)
router.post('/chat', optionalAuth, aiLimiter, async (req, res) => {
  try {
    const { message, conversationHistory, resumeData, resumeId, jobDescription } = req.body;
    if (!message || !String(message).trim())
      return res.status(400).json({ message: 'Message required' });

    let resume = resumeData || null;
    if (!resume && resumeId && req.user) {
      const doc = await Resume.findOne({ _id: resumeId, user: req.user._id });
      resume = doc ? doc.toObject() : null;
    }

    const response = await getChatResponse(String(message).slice(0, 4000), Array.isArray(conversationHistory) ? conversationHistory : [], {
      resume,
      jobDescription,
    });
    res.json({ response });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
