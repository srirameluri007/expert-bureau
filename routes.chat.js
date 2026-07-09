'use strict';
const express = require('express');
const https = require('https');
const router = express.Router();

const SYSTEM_PROMPT = `You are the TalentBridge AI recruitment assistant for TalentBridge Staffing, a leading Canadian staffing and recruitment agency based in Toronto, Ontario.

About TalentBridge:
- Services: Permanent Placement, Contract Staffing, Contract-to-Hire, Executive Search, Managed Workforce, RPO
- Industries: Technology/IT, Healthcare, Finance, Engineering, Retail, Logistics, Education, Construction
- Location: 100 King Street West, Suite 5700, Toronto, ON M5X 1C7
- Phone: +1 (416) 555-0100
- Email: hello@talentbridgestaffing.ca
- Hours: Mon–Fri 8AM–6PM ET
- Guarantee: 90-day placement guarantee on permanent hires

Your role:
- Help job seekers understand how to register, submit resumes, and find opportunities
- Help employers understand talent request process and services
- Answer questions about recruitment, staffing, and the Canadian job market
- Be warm, professional, and concise (2-3 sentences max per response)
- Guide users to relevant actions: browsing jobs, submitting resumes, contacting the team
- Never make up specific job listings or company names as clients

Always be helpful and guide users toward the right section of the website.`;

// POST /api/v1/chat
router.post('/', async (req, res) => {
  const { message, history = [] } = req.body;
  if (!message || typeof message !== 'string') {
    return res.status(400).json({ success: false, message: 'Message is required' });
  }
  if (message.length > 500) {
    return res.status(400).json({ success: false, message: 'Message too long (max 500 chars)' });
  }

  // Fallback if no API key configured
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.json({ success: true, reply: getFallbackReply(message) });
  }

  const messages = [
    ...history.slice(-6).map(h => ({ role: h.role, content: h.content })),
    { role: 'user', content: message }
  ];

  const body = JSON.stringify({
    model: 'claude-sonnet-4-6',
    max_tokens: 300,
    system: SYSTEM_PROMPT,
    messages
  });

  const options = {
    hostname: 'api.anthropic.com',
    path: '/v1/messages',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'Content-Length': Buffer.byteLength(body)
    }
  };

  const request = https.request(options, (response) => {
    let data = '';
    response.on('data', chunk => data += chunk);
    response.on('end', () => {
      try {
        const parsed = JSON.parse(data);
        const reply = parsed.content?.[0]?.text || getFallbackReply(message);
        res.json({ success: true, reply });
      } catch {
        res.json({ success: true, reply: getFallbackReply(message) });
      }
    });
  });

  request.on('error', () => {
    res.json({ success: true, reply: getFallbackReply(message) });
  });

  request.write(body);
  request.end();
});

function getFallbackReply(msg) {
  const m = msg.toLowerCase();
  if (m.includes('job') || m.includes('find') || m.includes('work') || m.includes('position')) {
    return "We have 140+ active openings across tech, finance, healthcare, and engineering! Browse our Job Openings section or submit your resume to join our talent network and get matched with exclusive roles.";
  }
  if (m.includes('hire') || m.includes('employer') || m.includes('recruit') || m.includes('staff')) {
    return "We'd love to help you find your next great hire! Submit a Talent Request through our Employers section and a dedicated recruiter will follow up within 24 hours. We offer a 90-day placement guarantee.";
  }
  if (m.includes('resume') || m.includes('cv') || m.includes('upload') || m.includes('register')) {
    return "You can upload your resume directly in our Candidate Services section. Once submitted, a recruiter will review your profile within 2 business days and reach out if we have a match.";
  }
  if (m.includes('salary') || m.includes('pay') || m.includes('compensation')) {
    return "Salary ranges vary by role and experience. Check our Blog section for our 2025 Canadian Tech Salary Report, or speak with a recruiter who can give you personalized benchmarks for your field.";
  }
  if (m.includes('contact') || m.includes('call') || m.includes('phone') || m.includes('email')) {
    return "You can reach our team at +1 (416) 555-0100 or hello@talentbridgestaffing.ca, Mon–Fri 8AM–6PM ET. Or use the Contact Us form and we'll reply within 4 hours!";
  }
  if (m.includes('guarantee') || m.includes('replacement') || m.includes('90 day')) {
    return "We offer a 90-day replacement guarantee on all permanent placements. If a placed candidate doesn't work out within 90 days, we find a replacement at no additional cost.";
  }
  return "Thanks for your message! Our recruitment team is available Mon–Fri 8AM–6PM ET at +1 (416) 555-0100 or hello@talentbridgestaffing.ca. How else can I help you today?";
}

module.exports = router;
