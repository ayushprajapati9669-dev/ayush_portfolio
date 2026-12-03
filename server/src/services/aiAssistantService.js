/**
 * Hybrid AI Assistant & Content Studio Service
 * Primary engine: Google Gemini REST API (when GEMINI_API_KEY is configured).
 * Automatic fallback: Deterministic context-grounded rule & template engine over portfolio.json.
 */

const { callGemini, resolveGeminiConfig } = require('./geminiClient');

const ALLOWED_VOICE_TARGETS = new Set([
  'dashboard',
  'analytics',
  'projects',
  'certificates',
  'skills',
  'milestones',
  'profile',
  'media',
  'appearance',
  'seo',
  'settings',
  'security',
  'messages',
  'create_project',
  'create_milestone',
  'create_certificate',
  'terminal',
  'search',
  'shortcuts'
]);

const TECH_DICTIONARY = {
  react: 'React JS',
  'next.js': 'Next.js',
  nextjs: 'Next.js',
  node: 'Node.js',
  express: 'Express.js',
  mongodb: 'MongoDB',
  mongoose: 'MongoDB',
  mysql: 'MySQL',
  sql: 'MySQL',
  python: 'Python',
  java: 'Java',
  'c++': 'C++',
  typescript: 'TypeScript',
  javascript: 'JavaScript',
  tailwind: 'Tailwind CSS',
  bootstrap: 'Bootstrap',
  cloudinary: 'Cloudinary',
  gemini: 'Gemini API',
  langchain: 'LangChain',
  ai: 'AI / ML',
  docker: 'Docker',
  aws: 'AWS',
  git: 'Git',
  github: 'GitHub',
  dsa: 'Data Structures & Algorithms',
  algorithm: 'Algorithms',
  socket: 'Socket.io',
  rest: 'REST APIs',
  jwt: 'JWT Auth',
  oauth: 'OAuth 2.0'
};

function sanitizeString(val, maxLen = 1000) {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function clampChars(text, maxLen = 300) {
  const clean = sanitizeString(text, maxLen * 2).replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 3);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > maxLen * 0.65 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[.,;:\-\s]+$/, '')}...`;
}

function extractTagsFromText(text = '') {
  const haystack = ` ${String(text || '').toLowerCase()} `;
  const found = [];
  for (const [needle, label] of Object.entries(TECH_DICTIONARY)) {
    const matched = needle.length <= 2
      ? new RegExp(`(^|[^a-z0-9])${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(haystack)
      : haystack.includes(needle);
    if (matched && !found.includes(label)) {
      found.push(label);
    }
  }
  return found.slice(0, 10);
}

function flattenSkillNames(skills = []) {
  const names = [];
  const grouped = {};
  (Array.isArray(skills) ? skills : []).forEach((cat) => {
    const categoryName = cat?.category || 'General';
    const items = Array.isArray(cat?.items)
      ? cat.items.map((item) => (typeof item === 'string' ? item : item?.name)).filter(Boolean)
      : [];
    if (items.length > 0) {
      grouped[categoryName] = items;
      items.forEach((n) => {
        if (!names.includes(n)) names.push(n);
      });
    }
  });
  return { names, grouped };
}

function getPublishedProjects(projects = []) {
  return (Array.isArray(projects) ? projects : []).filter((p) => p && (!p.status || p.status === 'published'));
}

function getPublishedCertificates(certificates = []) {
  return (Array.isArray(certificates) ? certificates : []).filter((c) => c && c.published !== false);
}

/**
 * Builds a clean, secret-free context object from portfolio.json for Gemini prompts & RAG.
 */
function buildPortfolioContextSummary(portfolioState = {}) {
  const profile = portfolioState.profile || {};
  const education = profile.education || {};
  const projects = getPublishedProjects(portfolioState.projects);
  const { grouped: skillsByCategory, names: allSkillNames } = flattenSkillNames(portfolioState.skills);
  const certificates = getPublishedCertificates(portfolioState.certificates);
  const rawMilestones = Array.isArray(portfolioState.milestones)
    ? portfolioState.milestones
    : Array.isArray(profile.learningJourney)
      ? profile.learningJourney
      : [];

  return {
    candidate: {
      name: profile.displayName || profile.name || 'Ayush Prajapati',
      headline: profile.headline || 'Full-Stack MERN Developer & B.Tech CSE Undergraduate',
      availability: profile.availabilityLabel || 'Open to Full-Stack MERN roles & SWE internships',
      location: profile.location || education.location || 'Bhopal, Madhya Pradesh, India',
      email: profile.email || 'ayushprajapati9669@gmail.com',
      phone: profile.phone || '(+91) 9669802554',
      socialLinks: profile.socialLinks || {},
      education: {
        degree: education.degree || 'B.Tech in Computer Science & Engineering (CSE)',
        college: education.college || 'SISTec (Sagar Institute of Science and Technology), Bhopal',
        cgpa: education.cgpa || 'CGPA: 8.42 | (2028)',
        schoolBoard: education.schoolBoard || 'Class XII (MP Board)',
        schoolXII: education.schoolXII || 'Kasturba Vidhya Mandir, Jamani, MP',
        schoolScore: education.schoolScore || '83.5% | 2022'
      },
      aboutBio: Array.isArray(profile.aboutBio) ? profile.aboutBio : [],
      focusAreas: Array.isArray(profile.focusAreas) ? profile.focusAreas : []
    },
    skillsByCategory,
    allSkillNames,
    projects: projects.map((p) => {
      const cs = p.caseStudy && typeof p.caseStudy === 'object' ? p.caseStudy : {};
      return {
        id: p.id,
        slug: p.slug,
        title: p.title,
        category: p.category,
        shortDescription: p.shortDescription || '',
        problemContext: p.problemContext || cs.problem || '',
        approachArchitecture: p.approachArchitecture || cs.approach || '',
        techDecisions: cs.techDecisions || '',
        implementedFeatures: Array.isArray(p.implementedFeatures) ? p.implementedFeatures : [],
        lessonsLearned: p.lessonsLearned || cs.learnings || '',
        resultSummary: cs.result?.summary || '',
        resultMetrics: Array.isArray(cs.result?.metrics) ? cs.result.metrics : [],
        technologies: Array.isArray(p.technologies) ? p.technologies : [],
        liveDemoUrl: p.liveDemoUrl || '',
        githubUrl: p.githubUrl || ''
      };
    }),
    certificates: certificates.map((c) => ({
      title: c.title,
      issuer: c.issuer,
      issueDate: c.issueDate || '',
      skills: c.skillsCovered || c.skills || '',
      badgeText: c.badgeText || ''
    })),
    milestones: rawMilestones.slice(0, 10).map((m) => ({
      title: m.title,
      year: m.yearBadge || m.year || '',
      phase: m.metaLabel || m.phase || '',
      metric: m.metric || '',
      tags: Array.isArray(m.tags) ? m.tags : [],
      summary: stripHtml(m.description || m.desc || '').slice(0, 260)
    }))
  };
}

function formatProjectResponse(project, q) {
  const cs = project.caseStudy && typeof project.caseStudy === 'object' ? project.caseStudy : {};
  const techList = Array.isArray(project.technologies) && project.technologies.length > 0
    ? project.technologies.join(', ')
    : 'React.js, Node.js, Express.js, MongoDB';
  const features = Array.isArray(project.implementedFeatures) && project.implementedFeatures.length > 0
    ? project.implementedFeatures.map((f) => `• ${f}`).join('\n')
    : '• End-to-end full-stack architecture and responsive UI';
  const problemSolved = project.problemContext || cs.problem || '';
  const approachArch = project.approachArchitecture || cs.approach || '';
  const techDecisions = project.techDecisions || cs.techDecisions || '';
  const learnings = project.lessonsLearned || cs.learnings || '';
  const resultSummary = project.resultSummary || cs.result?.summary || '';
  const resultMetrics = Array.isArray(project.resultMetrics) && project.resultMetrics.length > 0
    ? project.resultMetrics
    : Array.isArray(cs.result?.metrics) ? cs.result.metrics : [];

  const lines = [
    `**${project.title}** (${project.category || 'Full-Stack Application'})`,
    project.shortDescription ? `\n${project.shortDescription}` : '',
    `\n• **Tech Stack:** ${techList}`,
    problemSolved ? `• **Problem Solved:** ${problemSolved}` : '',
    approachArch ? `• **Architecture Approach:** ${approachArch}` : '',
    techDecisions ? `• **Technical Decisions:** ${techDecisions}` : '',
    resultSummary ? `• **Outcome & Impact:** ${resultSummary}` : '',
    resultMetrics.length > 0
      ? `• **Measured Highlights:** ${resultMetrics.map((m) => `${m.label}: ${m.value}`).join(' | ')}`
      : '',
    learnings ? `• **Key Engineering Takeaways:** ${learnings}` : '',
    `\n**Implemented Highlights:**\n${features}`
  ].filter(Boolean);

  if (q.includes('demo') || q.includes('link') || q.includes('repo') || q.includes('github')) {
    if (project.liveDemoUrl) lines.push(`\n• **Live Demo:** ${project.liveDemoUrl}`);
    if (project.githubUrl) lines.push(`• **Source Code:** ${project.githubUrl}`);
  }

  return lines.join('\n');
}

/**
 * Deterministic context-grounded local fallback engine for Ask Ayush AI.
 */
function generateAiAnswerLocal(question, portfolioState = {}, options = {}) {
  const q = sanitizeString(question, 500).toLowerCase();
  const ctx = buildPortfolioContextSummary(portfolioState);
  const { candidate, skillsByCategory, allSkillNames, projects, certificates, milestones } = ctx;
  const projectSlug = sanitizeString(options.projectSlug || '', 120).toLowerCase();

  let answer = '';
  let followUps = [];
  let relatedProject = null;

  // 0. Explicit project context OR direct project name match
  const targetedProject =
    (projectSlug && projects.find((p) => (p.slug || '').toLowerCase() === projectSlug || (p.id || '').toLowerCase() === projectSlug)) ||
    projects.find((p) => {
      const words = (p.title || '').toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
      return (p.slug && q.includes(p.slug.toLowerCase())) || words.some((w) => q.includes(w));
    });

  if (targetedProject && (projectSlug || q.includes('airbnb') || q.includes('stock') || q.includes('trading') || q.includes('agentic') || q.includes('chat'))) {
    answer = formatProjectResponse(targetedProject, q);
    followUps = [
      `What stack powers ${targetedProject.title}?`,
      'Show all featured projects',
      'Is Ayush available for full-stack roles?'
    ];
    relatedProject = targetedProject;
  }
  // 1. JD / Role Fit Evaluation
  else if (q.includes('fit') || q.includes('jd') || q.includes('job description') || q.includes('suitable') || q.includes('why hire') || q.includes('intern')) {
    const matchedTech = extractTagsFromText(q);
    const matchingSkills = matchedTech.length > 0
      ? matchedTech.filter((t) => allSkillNames.some((s) => s.toLowerCase().includes(t.toLowerCase()) || t.toLowerCase().includes(s.toLowerCase())))
      : allSkillNames.slice(0, 8);
    answer = `Here is how **${candidate.name}** aligns with software engineering & full-stack roles:\n\n` +
      `• **Core Alignment:** ${matchingSkills.length > 0 ? matchingSkills.join(', ') : allSkillNames.slice(0, 8).join(', ')}\n` +
      `• **Production Proof:** ${projects.length} published applications including ${projects.slice(0, 3).map((p) => p.title).join(', ')}\n` +
      `• **Academic & Credentials:** ${candidate.education.degree} at ${candidate.education.college} (${candidate.education.cgpa})${certificates[0] ? ` · ${certificates[0].title} (${certificates[0].issuer})` : ''}\n` +
      `• **Contact:** ${candidate.email} | ${candidate.phone}`;
    followUps = ['Show me his featured full-stack projects', 'What are his LeetCode stats?', 'How can I contact Ayush?'];
    relatedProject = projects[0] || null;
  }
  // 2. Availability / Hiring / Contact
  else if (q.includes('availab') || q.includes('join') || q.includes('hire') || q.includes('notice') || q.includes('relocat') || q.includes('contact') || q.includes('email') || q.includes('phone') || q.includes('reach')) {
    answer = `Yes! **${candidate.name}** is a Computer Science & Engineering undergraduate at ${candidate.education.college} (${candidate.education.cgpa}) and is open to Full-Stack MERN roles, SDE internships, and engineering collaborations.\n\n` +
      `• **Email:** ${candidate.email}\n` +
      `• **Phone:** ${candidate.phone}\n` +
      `• **Location:** ${candidate.location} (Open to Remote / Relocation)`;
    followUps = ['What is his primary tech stack?', 'What is his academic background & CGPA?', 'Show me his featured projects'];
  }
  // 3. Academic / CGPA / Education / College
  else if (q.includes('cgpa') || q.includes('academic') || q.includes('educat') || q.includes('b.tech') || q.includes('btech') || q.includes('degree') || q.includes('sistec') || q.includes('school') || q.includes('12th') || q.includes('xii')) {
    answer = `**Academic Background of ${candidate.name}:**\n\n` +
      `• **Undergraduate:** ${candidate.education.degree} at ${candidate.education.college}\n` +
      `• **Performance:** ${candidate.education.cgpa}\n` +
      `• **Higher Secondary:** ${candidate.education.schoolBoard} — ${candidate.education.schoolXII} (${candidate.education.schoolScore})`;
    followUps = ['Tell me about his certificates & awards', 'What is his core technical stack?', 'Show his featured projects'];
  }
  // 4. Certificates & Credentials
  else if (q.includes('certif') || q.includes('credential') || q.includes('apna') || q.includes('delta')) {
    const certLines = certificates.length > 0
      ? certificates.map((c) => `• **${c.title}** — ${c.issuer}${c.issueDate ? ` (${c.issueDate})` : ''}${c.skills ? `\n  Skills: ${c.skills}` : ''}`).join('\n')
      : '• **Delta Full Stack Web Development** — Apna College (2024)';
    answer = `**Verified Certifications & Accreditations:**\n\n${certLines}`;
    followUps = ['Show me his featured projects', 'What is his core tech stack?', 'How to contact Ayush?'];
  }
  // 5. MongoDB & Database / Backend Engineering
  else if (q.includes('mongo') || q.includes('index') || q.includes('database') || q.includes('sql') || q.includes('mysql') || q.includes('backend') || q.includes('api')) {
    const dbSkills = skillsByCategory.Databases || ['MongoDB', 'MySQL'];
    const backendSkills = skillsByCategory.Backend || ['Node.js', 'Express.js', 'REST APIs'];
    answer = `${candidate.name} builds structured backend APIs and data layers using **${backendSkills.join(', ')}** alongside **${dbSkills.join(', ')}**:\n\n` +
      `• **MongoDB & Mongoose:** Document validation, schema modeling, indexed lookups, and atomic/transactional state updates (Stock Trading order flows, Airbnb listings & reviews, AI chat histories).\n` +
      `• **Relational SQL:** Structured schema design and queries with MySQL.\n` +
      `• **Security & Media:** Scrypt hashing, HttpOnly session cookies, CSRF validation, and Cloudinary cloud media storage.`;
    followUps = ['Show me the Airbnb clone project', 'What is his core technical stack?', 'Tell me about his LeetCode stats'];
    relatedProject = projects.find((p) => p.slug?.includes('airbnb')) || projects[0] || null;
  }
  // 6. Milestones / Competitions / Achievements / Journey
  else if (q.includes('competition') || q.includes('win') || q.includes('award') || q.includes('achieve') || q.includes('milestone') || q.includes('journey') || q.includes('workshop') || q.includes('speaker')) {
    const milestoneLines = milestones.length > 0
      ? milestones.slice(0, 4).map((m) => `• **${m.title}**${m.year ? ` (${m.year})` : ''}${m.metric ? ` — ${m.metric}` : ''}`).join('\n')
      : '• **College Website Competition Winner:** 1st place in responsive UI & full-stack execution.\n• **Lead Speaker & Instructor:** MERN Stack & Cloud Architecture Workshop (120+ attendees).';
    answer = `**Key Milestones & Achievements:**\n\n${milestoneLines}\n\n• **Academic Standing:** ${candidate.education.cgpa} at ${candidate.education.college}`;
    followUps = ['Show me his featured projects', 'What certificates does he hold?', 'What are his LeetCode stats?'];
    relatedProject = projects[0] || null;
  }
  // 7. Tech Stack / Skills (Dynamically sourced from portfolio.json!)
  else if (q.includes('skill') || q.includes('tech stack') || q.includes('stack') || q.includes('react') || q.includes('node') || q.includes('language') || q.includes('java') || q.includes('python') || q.includes('frontend')) {
    const categoryLines = Object.entries(skillsByCategory)
      .map(([cat, items]) => `• **${cat}:** ${items.join(', ')}`)
      .join('\n');
    answer = `${candidate.name}'s current technical capabilities (${allSkillNames.length} verified skills in CMS):\n\n` +
      (categoryLines || '• **Languages:** C, C++, Java, JavaScript, Python\n• **Frontend:** React JS, HTML, CSS, Tailwind CSS, Next.js\n• **Backend:** Node.js, Express.js, REST APIs\n• **Databases:** MongoDB, MySQL');
    followUps = ['Tell me about his full-stack projects', 'Check LeetCode problem solving stats', 'Check academic background & CGPA'];
  }
  // 8. Projects & Architectures
  else if (q.includes('project') || q.includes('system') || q.includes('built') || q.includes('deploy') || q.includes('work')) {
    const featuredList = projects
      .slice(0, 5)
      .map((p) => `• **${p.title}** (${(p.technologies || []).slice(0, 4).join(', ')}): ${p.shortDescription || p.category}`)
      .join('\n');
    answer = `${candidate.name} has ${projects.length} live published engineering projects:\n\n${featuredList}\n\nAsk about any specific project to dive into its architecture and lessons learned.`;
    followUps = ['Tell me about Full-Stack Airbnb Clone', 'What is his core technical stack?', 'Is Ayush available for internships?'];
    relatedProject = projects[0] || null;
  }
  // 9. LeetCode / DSA / Problem Solving
  else if (q.includes('leetcode') || q.includes('dsa') || q.includes('algo') || q.includes('problem')) {
    answer = `Ayush actively practices Data Structures and Algorithms on LeetCode (@ayush7162):\n\n` +
      `• **Problems Solved:** 65 Algorithmic Challenges\n` +
      `• **Difficulty Breakdown:** 15 Easy, 41 Medium, 9 Hard\n` +
      `• **Core Topics:** Arrays, Two Pointers, Linked Lists, Trees, Dynamic Programming & Algorithmic Foundations\n` +
      `• **Profile:** https://leetcode.com/u/ayush7162/`;
    followUps = ['What programming languages does he use?', 'What is his core technical stack?', 'How to contact Ayush?'];
  }
  // 10. General Catch-All
  else {
    const topProjects = projects.slice(0, 4).map((p) => p.title).join(', ');
    answer = `**${candidate.name}** is a ${candidate.education.degree} undergraduate at ${candidate.education.college} (${candidate.education.cgpa}) specializing in full-stack MERN development, REST APIs, and DSA.\n\n` +
      `• **Published Projects (${projects.length}):** ${topProjects || 'Full-Stack Airbnb Clone, AI Agentic Workspace, AI Chat Assistant, Stock Trading Simulation Platform'}\n` +
      `• **Skills in Portfolio:** ${allSkillNames.slice(0, 12).join(', ')}${allSkillNames.length > 12 ? ` (+${allSkillNames.length - 12} more)` : ''}\n` +
      `• **Certificates:** ${certificates.map((c) => c.title).join(', ') || 'Delta Full Stack Web Development (Apna College)'}\n\n` +
      `Ask me about any specific project, tech stack, CGPA, certificates, or hiring availability!`;
    followUps = [
      'Tell me about his full-stack projects',
      'What is his academic background & CGPA?',
      'What are his LeetCode problem solving stats?'
    ];
    relatedProject = projects[0] || null;
  }

  return {
    query: question,
    answer,
    reply: answer,
    followUps,
    relatedProject: relatedProject ? { id: relatedProject.id, title: relatedProject.title, slug: relatedProject.slug } : null,
    source: 'fallback',
    model: 'local-rag-rule-engine',
    timestamp: new Date().toISOString()
  };
}

/**
 * Primary Ask Ayush AI entrypoint (Gemini primary + automatic local fallback).
 */
async function generateAiAnswer(question, portfolioState = {}, options = {}) {
  const cleanQuestion = sanitizeString(question, 500);
  const localResult = generateAiAnswerLocal(cleanQuestion, portfolioState, options);
  if (!cleanQuestion) return localResult;

  const ctx = buildPortfolioContextSummary(portfolioState);
  const recentHistory = Array.isArray(options.history)
    ? options.history
        .slice(-4)
        .map((m) => `${m?.sender === 'user' ? 'Visitor' : 'Assistant'}: ${sanitizeString(m?.text || '', 240)}`)
        .filter(Boolean)
        .join('\n')
    : '';

  const systemInstruction =
    'You are "Ask Ayush AI", an authentic engineering portfolio assistant representing Ayush Prajapati. ' +
    'Answer ONLY using the provided JSON portfolio context. Never invent fake jobs, companies, metrics, or credentials. ' +
    'Be concise, recruiter-friendly, and structured with Markdown bullet points (`• **Label:** ...`). ' +
    'Return strictly valid JSON with keys: ' +
    '"answer" (string, under 220 words), ' +
    '"followUps" (array of 2-3 short next question strings), ' +
    '"relatedProjectSlug" (string slug from context.projects matching your answer, or empty string "").';

  const focusedSlug = sanitizeString(options.projectSlug || '', 120);
  const prompt = [
    `Portfolio Context JSON:\n${JSON.stringify(ctx)}`,
    focusedSlug ? `Visitor is currently inspecting project slug: "${focusedSlug}". Focus deeply on that project if relevant.` : '',
    recentHistory ? `Recent Conversation:\n${recentHistory}` : '',
    `Visitor Question: "${cleanQuestion}"`
  ].filter(Boolean).join('\n\n');

  const geminiRes = await callGemini({
    systemInstruction,
    prompt,
    expectJson: true,
    temperature: 0.35,
    maxOutputTokens: 700,
    config: options.config || {}
  });

  if (geminiRes.ok && geminiRes.json && typeof geminiRes.json.answer === 'string' && geminiRes.json.answer.trim()) {
    const slugMatch = sanitizeString(geminiRes.json.relatedProjectSlug || '', 120);
    const matchedProj = slugMatch
      ? ctx.projects.find((p) => p.slug === slugMatch || p.id === slugMatch)
      : localResult.relatedProject;
    const followUps = Array.isArray(geminiRes.json.followUps) && geminiRes.json.followUps.length > 0
      ? geminiRes.json.followUps.slice(0, 3).map((f) => sanitizeString(String(f), 90)).filter(Boolean)
      : localResult.followUps;
    const answerText = sanitizeString(geminiRes.json.answer, 2400);

    return {
      query: cleanQuestion,
      answer: answerText,
      reply: answerText,
      followUps,
      relatedProject: matchedProj ? { id: matchedProj.id, title: matchedProj.title, slug: matchedProj.slug } : null,
      source: 'gemini',
      model: geminiRes.model,
      timestamp: new Date().toISOString()
    };
  }

  return localResult;
}

/**
 * Local fallback for Admin Project Case Study Drafts
 */
function generateCaseStudyDraftLocal({ title = '', category = 'Full Stack', tags = [], shortDescription = '' }) {
  const cleanTitle = sanitizeString(title, 140) || 'Full-Stack Web Platform';
  const cleanTags = Array.isArray(tags)
    ? tags.map((t) => sanitizeString(String(t), 40)).filter(Boolean)
    : [];
  const stack = cleanTags.length > 0 ? cleanTags : ['React JS', 'Node.js', 'Express.js', 'MongoDB'];
  const summaryNote = sanitizeString(shortDescription, 240);

  return {
    problemStatement: summaryNote
      ? `${cleanTitle}: ${summaryNote} Needed resilient API validation, responsive UI rendering, and consistent persistence across workflows.`
      : `${cleanTitle} (${category}) required a reliable full-stack architecture with clean state synchronization, secure API boundaries, and responsive UI across desktop and mobile.`,
    strategy: `Designed a modular frontend (${stack[0] || 'React JS'}) paired with REST API endpoints (${stack.slice(1).join(', ') || 'Node.js, Express.js, MongoDB'}) enforcing schema validation, input sanitization, and clean separation of controllers, services, and persistence.`,
    implementedFeatures: [
      `Modular ${stack[0] || 'React'} interface tailored for ${cleanTitle} workflows`,
      `Validated REST endpoints powered by ${stack.slice(1, 3).join(' & ') || 'Node.js & Express.js'}`,
      `Persistent state management and structured error handling`
    ],
    architectureBreakdown: [
      {
        layer: 'Client UI & State Layer',
        tech: stack[0] || 'React JS + Tailwind CSS',
        responsibility: 'Responsive components, accessible forms, optimistic state updates, and modular route splitting.'
      },
      {
        layer: 'API & Security Middleware',
        tech: stack.slice(1, 3).join(' + ') || 'Node.js + Express.js',
        responsibility: 'Request validation, authentication/CSRF checks, rate limiting, and structured error responses.'
      },
      {
        layer: 'Persistence Layer',
        tech: stack.find((t) => /mongo|sql|db|redis/i.test(t)) || 'MongoDB',
        responsibility: 'Document indexing, relational integrity checks, and atomic updates.'
      }
    ],
    keyMetrics: [
      { label: 'Core Category', value: category, note: 'Domain classification' },
      { label: 'Stack Size', value: `${stack.length} Technologies`, note: stack.slice(0, 4).join(', ') },
      { label: 'Architecture', value: 'Modular REST', note: 'Controller-Service-Store separation' }
    ],
    tradeoffs: `Prioritized clean modular API boundaries and zero-dependency resilience over premature microservice overhead so deployment and maintenance remain straightforward.`,
    impactSummary: `Delivered an end-to-end production-ready ${category} workflow with predictable API validation and responsive cross-device UX.`,
    learnings: `Strengthened end-to-end state synchronization, schema validation at API boundaries, and modular UI composition across ${stack.slice(0, 3).join(', ')}.`,
    suggestedTags: Array.from(new Set([...stack, category])).slice(0, 8),
    source: 'fallback',
    model: 'local-template'
  };
}

/**
 * Hybrid Case Study Generator (Gemini primary + local fallback).
 */
async function generateCaseStudyDraft(input = {}, config = {}) {
  const localDraft = generateCaseStudyDraftLocal(input);
  const prompt = [
    `Generate a realistic, portfolio-grade engineering case study for an undergraduate CSE developer's project:`,
    `Title: ${sanitizeString(input.title || 'Full-Stack Project', 160)}`,
    `Category: ${sanitizeString(input.category || 'Full-Stack Web App', 80)}`,
    `Tech Stack: ${(Array.isArray(input.tags) ? input.tags : []).join(', ') || 'React JS, Node.js, Express.js, MongoDB'}`,
    input.shortDescription ? `Summary: ${sanitizeString(input.shortDescription, 300)}` : '',
    input.githubUrl ? `Repo: ${sanitizeString(input.githubUrl, 200)}` : '',
    `Return valid JSON with keys: problemStatement (string), strategy (string), implementedFeatures (array of 3-5 concise feature strings), architectureBreakdown (array of {layer, tech, responsibility}), keyMetrics (array of {label, value, note}), tradeoffs (string), impactSummary (string), learnings (string), suggestedTags (array of up to 6 strings). Avoid exaggerated fake benchmarks.`
  ].filter(Boolean).join('\n');

  const geminiRes = await callGemini({
    systemInstruction: 'You are a pragmatic senior software architect drafting honest, technically accurate case study notes.',
    prompt,
    expectJson: true,
    temperature: 0.4,
    maxOutputTokens: 1000,
    config
  });

  if (geminiRes.ok && geminiRes.json && geminiRes.json.problemStatement) {
    return {
      problemStatement: sanitizeString(geminiRes.json.problemStatement, 1200),
      strategy: sanitizeString(geminiRes.json.strategy || localDraft.strategy, 1400),
      implementedFeatures: Array.isArray(geminiRes.json.implementedFeatures) && geminiRes.json.implementedFeatures.length > 0
        ? geminiRes.json.implementedFeatures.slice(0, 6).map((f) => sanitizeString(String(f), 200)).filter(Boolean)
        : localDraft.implementedFeatures,
      architectureBreakdown: Array.isArray(geminiRes.json.architectureBreakdown) && geminiRes.json.architectureBreakdown.length > 0
        ? geminiRes.json.architectureBreakdown.slice(0, 4)
        : localDraft.architectureBreakdown,
      keyMetrics: Array.isArray(geminiRes.json.keyMetrics) && geminiRes.json.keyMetrics.length > 0
        ? geminiRes.json.keyMetrics.slice(0, 4)
        : localDraft.keyMetrics,
      tradeoffs: sanitizeString(geminiRes.json.tradeoffs || localDraft.tradeoffs, 1000),
      impactSummary: sanitizeString(geminiRes.json.impactSummary || localDraft.impactSummary, 800),
      learnings: sanitizeString(geminiRes.json.learnings || localDraft.learnings, 800),
      suggestedTags: Array.isArray(geminiRes.json.suggestedTags) && geminiRes.json.suggestedTags.length > 0
        ? geminiRes.json.suggestedTags.slice(0, 8)
        : localDraft.suggestedTags,
      source: 'gemini',
      model: geminiRes.model
    };
  }

  return localDraft;
}

/**
 * Public Contact Inquiry Polish helper (Gemini primary + clean local template fallback).
 */
async function polishPublicContactDraft({ notes = '', subject = '', name = '' }, config = {}) {
  const cleanNotes = sanitizeString(notes, 800);
  const cleanSubject = sanitizeString(subject, 120);
  const cleanName = sanitizeString(name, 80);

  if (cleanNotes.length < 4) {
    return {
      polishedSubject: cleanSubject || 'Engineering Role / Collaboration Inquiry',
      polishedMessage: cleanNotes,
      source: 'fallback',
      model: 'validation-noop'
    };
  }

  const fallbackSubject = cleanSubject ||
    (cleanNotes.toLowerCase().includes('intern')
      ? 'Software Engineering Internship Opportunity'
      : cleanNotes.toLowerCase().includes('hire') || cleanNotes.toLowerCase().includes('role')
        ? 'Full-Stack Developer Role Discussion'
        : 'Project & Engineering Collaboration Inquiry');

  const cleanedLine = cleanNotes.charAt(0).toUpperCase() + cleanNotes.slice(1).replace(/[.!?]*$/, '');
  const fallbackMessage =
    `Hi Ayush,\n\nI am reaching out regarding the following:\n${cleanedLine}.\n\nPlease let me know your availability to connect and discuss next steps.\n\nBest regards${cleanName ? `,\n${cleanName}` : ''}`;

  const geminiRes = await callGemini({
    systemInstruction:
      'Polish rough visitor notes into a polite, clear, concise contact message addressed to Ayush Prajapati. Preserve every factual detail from the user notes without inventing extra claims. Return JSON: { "polishedSubject": string, "polishedMessage": string }.',
    prompt: `Visitor Name: ${cleanName || 'Visitor'}\nSubject: ${cleanSubject || '(none)'}\nRough Notes: ${cleanNotes}`,
    expectJson: true,
    temperature: 0.35,
    maxOutputTokens: 420,
    config
  });

  if (geminiRes.ok && geminiRes.json?.polishedMessage) {
    return {
      polishedSubject: sanitizeString(geminiRes.json.polishedSubject || fallbackSubject, 140),
      polishedMessage: sanitizeString(geminiRes.json.polishedMessage, 1500),
      source: 'gemini',
      model: geminiRes.model
    };
  }

  return {
    polishedSubject: fallbackSubject,
    polishedMessage: fallbackMessage,
    source: 'fallback',
    model: 'local-template'
  };
}

function categorizeMilestoneLocal(title = '') {
  const text = String(title || '').toLowerCase();
  if (text.includes('certif') || text.includes('aws') || text.includes('course')) {
    return { status: 'completed', icon: 'fa-certificate', meta: 'Certification · Credential', category: 'Certification' };
  }
  if (text.includes('hackathon') || text.includes('won') || text.includes('trophy') || text.includes('award') || text.includes('competition')) {
    return { status: 'completed', icon: 'fa-trophy', meta: 'Hackathon · Achievement', category: 'Achievement' };
  }
  if (text.includes('workshop') || text.includes('speaker') || text.includes('mentor') || text.includes('talk')) {
    return { status: 'completed', icon: 'fa-chalkboard-user', meta: 'Workshop · Technical Leadership', category: 'Leadership & Speaking' };
  }
  if (text.includes('intern') || text.includes('company') || text.includes('developer at')) {
    return { status: 'completed', icon: 'fa-laptop-code', meta: 'Internship · Experience', category: 'Work Experience' };
  }
  if (text.includes('b.tech') || text.includes('school') || text.includes('cgpa') || text.includes('academic') || text.includes('degree')) {
    return { status: 'focus', icon: 'fa-graduation-cap', meta: 'Academic · Degree', category: 'Education' };
  }
  if (text.includes('project') || text.includes('built') || text.includes('clone') || text.includes('launch') || text.includes('platform')) {
    return { status: 'focus', icon: 'fa-code', meta: 'Project · Scalable Architecture', category: 'Full-Stack Project' };
  }
  return null;
}

function buildMilestoneDescriptionFallback({ title, meta, tags = [], metric = '' }) {
  const safeTitle = escapeHtml(title || 'Engineering Milestone');
  const safeMeta = escapeHtml(meta || 'Key Milestone');
  const safeTags = Array.isArray(tags) && tags.length > 0 ? tags.join(', ') : 'Full-Stack Architecture, Problem Solving';
  const lower = `${title} ${meta}`.toLowerCase();

  let highlight1 = `Applied practical engineering using ${escapeHtml(safeTags)}.`;
  let highlight2 = 'Structured clean deliverables with strong attention to usability and reliability.';
  if (lower.includes('workshop') || lower.includes('speaker')) {
    highlight1 = `Delivered hands-on sessions covering ${escapeHtml(safeTags)} and live deployment workflows.`;
    highlight2 = 'Guided participants through debugging, architecture trade-offs, and practical Q&A.';
  } else if (lower.includes('hackathon') || lower.includes('won') || lower.includes('competition')) {
    highlight1 = `Designed and built a competitive working solution using ${escapeHtml(safeTags)} under tight deadlines.`;
    highlight2 = 'Focused on responsive UI polish, reliable backend APIs, and clear live demonstration.';
  } else if (lower.includes('intern')) {
    highlight1 = `Collaborated on production features and bug fixes across ${escapeHtml(safeTags)}.`;
    highlight2 = 'Improved code modularity, API handling, and responsive UI components.';
  }

  return (
    `<h3>Overview</h3><p><b>${safeTitle}</b> (${safeMeta})${metric ? ` — ${escapeHtml(metric)}` : ''} showcasing hands-on execution and measurable engineering growth.</p>` +
    `<h3>Key Highlights</h3><ul><li>${highlight1}</li><li>${highlight2}</li><li>Reinforced testing, maintainability, and end-to-end delivery habits.</li></ul>`
  );
}

/**
 * Unified Admin CMS Studio AI dispatcher (Gemini Primary + Local Deterministic Fallback).
 */
async function runAdminAiAssist({ action, payload = {}, portfolioState = {}, config = {} }) {
  const act = sanitizeString(action, 60);
  const ctx = buildPortfolioContextSummary(portfolioState);

  if (act === 'milestone_categorize') {
    const title = sanitizeString(payload.title, 200);
    const localSuggestion = categorizeMilestoneLocal(title);
    const geminiRes = await callGemini({
      systemInstruction:
        'Classify a developer portfolio milestone title. Choose status from ["completed","focus","upcoming"] and icon from ["fa-trophy","fa-code","fa-certificate","fa-laptop-code","fa-graduation-cap","fa-chalkboard-user","fa-rocket"]. Return JSON: { "category": string, "meta": "Category · Short Subtitle", "status": string, "icon": string }.',
      prompt: `Milestone Title: "${title}"`,
      expectJson: true,
      temperature: 0.2,
      maxOutputTokens: 200,
      config
    });
    if (geminiRes.ok && geminiRes.json?.category) {
      return {
        suggestion: {
          category: sanitizeString(geminiRes.json.category, 60),
          meta: sanitizeString(geminiRes.json.meta || `${geminiRes.json.category} · Milestone`, 80),
          status: ['completed', 'focus', 'upcoming'].includes(geminiRes.json.status) ? geminiRes.json.status : 'focus',
          icon: sanitizeString(geminiRes.json.icon || 'fa-code', 40)
        },
        source: 'gemini',
        model: geminiRes.model
      };
    }
    return { suggestion: localSuggestion, source: 'fallback', model: 'local-classifier' };
  }

  if (act === 'milestone_description') {
    const title = sanitizeString(payload.title, 200) || 'Engineering Milestone';
    const meta = sanitizeString(payload.meta, 120);
    const metric = sanitizeString(payload.metric, 180);
    const year = sanitizeString(payload.year, 40);
    const existingText = stripHtml(payload.currentHtml || '');
    const tags = Array.isArray(payload.tags) ? payload.tags.slice(0, 12) : extractTagsFromText(`${title} ${meta} ${existingText}`);
    const fallbackHtml = buildMilestoneDescriptionFallback({ title, meta, tags, metric });

    const geminiRes = await callGemini({
      systemInstruction:
        'Write concise, authentic rich-text HTML for a portfolio milestone using ONLY <h3>, <p>, <ul>, <li>, <b>, <em> tags (zero <script> or inline handlers). Keep it factual, impressive, and under 120 words. Return JSON: { "html": string }.',
      prompt: `Title: ${title}\nType/Meta: ${meta || 'Milestone'}\nYear: ${year || ''}\nMetric: ${metric || ''}\nTags: ${tags.join(', ')}\nExisting notes: ${existingText.slice(0, 400)}`,
      expectJson: true,
      temperature: 0.4,
      maxOutputTokens: 450,
      config
    });
    if (geminiRes.ok && geminiRes.json?.html) {
      return {
        html: sanitizeString(geminiRes.json.html, 3500),
        source: 'gemini',
        model: geminiRes.model
      };
    }
    return { html: fallbackHtml, source: 'fallback', model: 'local-template' };
  }

  if (act === 'milestone_summary') {
    const plain = stripHtml(payload.text || payload.html || '');
    const words = plain ? plain.split(/\s+/) : [];
    const fallbackSummary = words.length > 0 ? `${words.slice(0, 22).join(' ')}${words.length > 22 ? '...' : ''}` : '';
    if (!plain) {
      return { summary: '', source: 'fallback', model: 'local-noop' };
    }
    const geminiRes = await callGemini({
      systemInstruction: 'Summarize this milestone description into 1 crisp recruiter-ready sentence (max 25 words). Return JSON: { "summary": string }.',
      prompt: plain.slice(0, 1800),
      expectJson: true,
      temperature: 0.25,
      maxOutputTokens: 160,
      config
    });
    if (geminiRes.ok && geminiRes.json?.summary) {
      return { summary: sanitizeString(geminiRes.json.summary, 280), source: 'gemini', model: geminiRes.model };
    }
    return { summary: fallbackSummary, source: 'fallback', model: 'local-extractive' };
  }

  if (act === 'milestone_grammar') {
    const rawHtml = sanitizeString(payload.html || '', 4000);
    const plain = stripHtml(rawHtml);
    if (!plain) {
      return { correctedHtml: rawHtml, notes: 'Write content first to polish grammar.', source: 'fallback', model: 'local-noop' };
    }
    // Simple deterministic punctuation/spacing cleanup fallback
    const cleanedPlain = plain
      .replace(/\s+([.,!?;:])/g, '$1')
      .replace(/\bi\b/g, 'I')
      .replace(/\s{2,}/g, ' ')
      .trim();
    const fallbackNotes = cleanedPlain !== plain
      ? 'Normalized spacing, capitalization, and punctuation.'
      : 'Grammar check complete: phrasing and punctuation look clean.';

    const geminiRes = await callGemini({
      systemInstruction:
        'Fix grammar, spelling, and sentence clarity while preserving the author HTML structure (<h3>, <p>, <ul>, <li>, <b>). Return JSON: { "correctedHtml": string, "notes": string (short 1-line summary of fixes) }.',
      prompt: rawHtml.slice(0, 3500),
      expectJson: true,
      temperature: 0.2,
      maxOutputTokens: 650,
      config
    });
    if (geminiRes.ok && geminiRes.json?.correctedHtml) {
      return {
        correctedHtml: sanitizeString(geminiRes.json.correctedHtml, 4000),
        notes: sanitizeString(geminiRes.json.notes || 'Polished grammar & clarity with Gemini AI.', 200),
        source: 'gemini',
        model: geminiRes.model
      };
    }
    return {
      correctedHtml: rawHtml,
      notes: fallbackNotes,
      source: 'fallback',
      model: 'local-linter'
    };
  }

  if (act === 'milestone_tags') {
    const combined = `${sanitizeString(payload.title, 200)} ${stripHtml(payload.html || payload.text || '')}`;
    const localTags = extractTagsFromText(combined);
    const geminiRes = await callGemini({
      systemInstruction:
        'Extract 3 to 7 concise technology, domain, or achievement skill tags (e.g., "React JS", "Node.js", "MongoDB", "DSA", "System Design") from the milestone content. Return JSON: { "tags": string[] }.',
      prompt: combined.slice(0, 1600),
      expectJson: true,
      temperature: 0.2,
      maxOutputTokens: 180,
      config
    });
    if (geminiRes.ok && Array.isArray(geminiRes.json?.tags) && geminiRes.json.tags.length > 0) {
      return {
        tags: geminiRes.json.tags.map((t) => sanitizeString(String(t), 40)).filter(Boolean).slice(0, 8),
        source: 'gemini',
        model: geminiRes.model
      };
    }
    return { tags: localTags, source: 'fallback', model: 'local-dictionary' };
  }

  if (act === 'project_autofill') {
    const title = sanitizeString(payload.title, 160) || 'Full-Stack Project';
    const category = sanitizeString(payload.category, 80) || 'Full-Stack Web App';
    const tags = Array.isArray(payload.technologies) ? payload.technologies : extractTagsFromText(`${title} ${payload.notes || ''}`);
    const techCsv = tags.length > 0 ? tags.join(', ') : 'React JS, Node.js, Express.js, MongoDB';
    const notes = sanitizeString(payload.notes || payload.shortDescription || '', 500);

    const fallback = {
      shortDescription: notes || `${title} engineered with ${techCsv} featuring clean modular architecture and responsive UI.`,
      problemContext: `Designed to solve real-world workflow bottlenecks cleanly for users interacting with ${title}.`,
      approachArchitecture: `Built modular client views connected to REST APIs (${techCsv}) with strict input validation and resilient state persistence.`,
      implementedFeatures: [
        `End-to-end UI & workflow built with ${tags[0] || 'React JS'}`,
        `Validated backend services with ${tags.slice(1, 3).join(' & ') || 'Node.js & Express.js'}`,
        'Responsive design and structured error handling'
      ],
      lessonsLearned: `Balanced modular maintainability, clean validation boundaries, and responsive UX across breakpoints.`,
      suggestedTags: tags.length > 0 ? tags : ['React JS', 'Node.js', 'Express.js', 'MongoDB']
    };

    const geminiRes = await callGemini({
      systemInstruction:
        'Generate clean, honest portfolio project documentation for a full-stack developer. Return strictly JSON with keys: shortDescription (max 160 chars), problemContext (max 220 chars), approachArchitecture (max 260 chars), implementedFeatures (array of 3-4 crisp bullet strings), lessonsLearned (max 200 chars), suggestedTags (array of 4-6 tech tags).',
      prompt: `Title: ${title}\nCategory: ${category}\nTech Stack: ${techCsv}\nRepo/Notes: ${notes || 'N/A'}\nGitHub: ${sanitizeString(payload.githubUrl, 200)}`,
      expectJson: true,
      temperature: 0.4,
      maxOutputTokens: 650,
      config
    });

    if (geminiRes.ok && geminiRes.json?.shortDescription) {
      return {
        shortDescription: clampChars(geminiRes.json.shortDescription, 200),
        problemContext: sanitizeString(geminiRes.json.problemContext || fallback.problemContext, 350),
        approachArchitecture: sanitizeString(geminiRes.json.approachArchitecture || fallback.approachArchitecture, 400),
        implementedFeatures: Array.isArray(geminiRes.json.implementedFeatures) && geminiRes.json.implementedFeatures.length > 0
          ? geminiRes.json.implementedFeatures.slice(0, 6).map((s) => sanitizeString(String(s), 160)).filter(Boolean)
          : fallback.implementedFeatures,
        lessonsLearned: sanitizeString(geminiRes.json.lessonsLearned || fallback.lessonsLearned, 320),
        suggestedTags: Array.isArray(geminiRes.json.suggestedTags) && geminiRes.json.suggestedTags.length > 0
          ? geminiRes.json.suggestedTags.slice(0, 8).map((s) => sanitizeString(String(s), 40)).filter(Boolean)
          : fallback.suggestedTags,
        source: 'gemini',
        model: geminiRes.model
      };
    }

    return { ...fallback, source: 'fallback', model: 'local-template' };
  }

  if (act === 'project_case_study') {
    return generateCaseStudyDraft({ ...payload, portfolioState }, config);
  }

  if (act === 'hero_copy') {
    const fallbackVariants = [
      {
        title: 'From blank screen to live product.',
        status: `${ctx.candidate.education.college.split('(')[0].trim()} · ${ctx.candidate.education.cgpa}`,
        primaryCta: 'Explore Live Projects',
        secondaryCta: 'Download Resume'
      },
      {
        title: 'Architecting Scalable MERN & AI Web Systems.',
        status: 'Open to Full-Stack Roles & SWE Internships',
        primaryCta: 'View Case Studies',
        secondaryCta: "Let's Connect"
      },
      {
        title: "Full-Stack Engineer crafting fast, resilient apps.",
        status: `${ctx.projects.length} Live Apps · B.Tech CSE (2028)`,
        primaryCta: 'Browse Projects',
        secondaryCta: 'Get in Touch'
      }
    ];
    const geminiRes = await callGemini({
      systemInstruction:
        'Generate 3 concise editorial hero copy sets tailored to this software engineer portfolio. Return JSON: { "variants": [ { "title": string (max 70 chars), "status": string (max 48 chars), "primaryCta": string (max 24 chars), "secondaryCta": string (max 24 chars) } ] }.',
      prompt: `Candidate Profile:\n${JSON.stringify({ candidate: ctx.candidate, topSkills: ctx.allSkillNames.slice(0, 10), projectTitles: ctx.projects.map((p) => p.title) })}`,
      expectJson: true,
      temperature: 0.65,
      maxOutputTokens: 450,
      config
    });
    if (geminiRes.ok && Array.isArray(geminiRes.json?.variants) && geminiRes.json.variants.length > 0) {
      return {
        variants: geminiRes.json.variants.slice(0, 3).map((v, i) => ({
          title: sanitizeString(v.title || fallbackVariants[i % 3].title, 90),
          status: sanitizeString(v.status || fallbackVariants[i % 3].status, 60),
          primaryCta: sanitizeString(v.primaryCta || 'Explore Projects', 30),
          secondaryCta: sanitizeString(v.secondaryCta || 'Get in Touch', 30)
        })),
        source: 'gemini',
        model: geminiRes.model
      };
    }
    return { variants: fallbackVariants, source: 'fallback', model: 'local-presets' };
  }

  if (act === 'profile_bio_polish') {
    const raw = sanitizeString(payload.text, 600);
    const tone = sanitizeString(payload.tone || 'executive', 30);
    if (!raw) {
      return { polishedText: '', source: 'fallback', model: 'local-noop' };
    }
    const localPolished = clampChars(raw.replace(/\s+/g, ' ').replace(/\s+([.,!?])/g, '$1'), 300);

    const geminiRes = await callGemini({
      systemInstruction:
        `Rewrite this portfolio biography paragraph in a crisp "${tone}" tone. Preserve all factual details (college, CGPA, skills, projects) without adding fabricated metrics. STRICT REQUIREMENT: output MUST be <= 290 characters. Return JSON: { "polishedText": string }.`,
      prompt: raw,
      expectJson: true,
      temperature: 0.35,
      maxOutputTokens: 250,
      config
    });
    if (geminiRes.ok && geminiRes.json?.polishedText) {
      return {
        polishedText: clampChars(geminiRes.json.polishedText, 300),
        source: 'gemini',
        model: geminiRes.model
      };
    }
    return { polishedText: localPolished, source: 'fallback', model: 'local-tightener' };
  }

  if (act === 'message_assist') {
    const senderName = sanitizeString(payload.name || 'Visitor', 100);
    const senderSubject = sanitizeString(payload.subject || 'Portfolio Inquiry', 160);
    const senderBody = sanitizeString(payload.message || '', 2000);
    const lower = `${senderSubject} ${senderBody}`.toLowerCase();

    let intent = 'General Inquiry';
    let priority = 'Medium';
    if (/(intern|hire|hiring|recruiter|opening|position|interview|job|role)/i.test(lower)) {
      intent = 'Hiring / Recruiter';
      priority = 'High';
    } else if (/(freelance|client|build|website|project|quote|budget|contract)/i.test(lower)) {
      intent = 'Freelance / Project';
      priority = 'High';
    } else if (/(collab|hackathon|open source|team|contributor)/i.test(lower)) {
      intent = 'Collaboration';
      priority = 'Medium';
    } else if (/(crypto|casino|seo guarantee|backlink|buy followers)/i.test(lower)) {
      intent = 'Spam / Low Priority';
      priority = 'Low';
    }

    const fallbackReply =
      `Hi ${senderName},\n\nThank you for reaching out regarding "${senderSubject}". I appreciate your note and would be glad to connect.\n\n` +
      (intent === 'Hiring / Recruiter'
        ? `I am currently pursuing my B.Tech CSE (${ctx.candidate.education.cgpa}) and actively open to Full-Stack MERN & software engineering opportunities. Please let me know a suitable time for an introductory call.`
        : `Could you share a few more details on scope, timeline, and expectations so I can review and follow up promptly?`) +
      `\n\nBest regards,\n${ctx.candidate.name}\n${ctx.candidate.email}`;

    const fallbackSummary = clampChars(senderBody, 140) || senderSubject;

    const geminiRes = await callGemini({
      systemInstruction:
        'Analyze an incoming portfolio contact message and draft a polite, tailored reply from Ayush Prajapati. Return strictly JSON: { "intent": "Hiring / Recruiter" | "Freelance / Project" | "Collaboration" | "General Inquiry" | "Spam / Low Priority", "priority": "High" | "Medium" | "Low", "summary": string (max 140 chars), "replyDraft": string }.',
      prompt: `Ayush Profile Summary: ${ctx.candidate.headline}, ${ctx.candidate.education.college}, ${ctx.candidate.education.cgpa}, Email: ${ctx.candidate.email}.\n\nIncoming Message:\nFrom: ${senderName}\nSubject: ${senderSubject}\nBody: ${senderBody}`,
      expectJson: true,
      temperature: 0.35,
      maxOutputTokens: 550,
      config
    });

    if (geminiRes.ok && geminiRes.json?.replyDraft) {
      return {
        intent: sanitizeString(geminiRes.json.intent || intent, 50),
        priority: ['High', 'Medium', 'Low'].includes(geminiRes.json.priority) ? geminiRes.json.priority : priority,
        summary: clampChars(geminiRes.json.summary || fallbackSummary, 160),
        replyDraft: sanitizeString(geminiRes.json.replyDraft, 2000),
        source: 'gemini',
        model: geminiRes.model
      };
    }

    return {
      intent,
      priority,
      summary: fallbackSummary,
      replyDraft: fallbackReply,
      source: 'fallback',
      model: 'local-triage'
    };
  }

  if (act === 'seo_generate') {
    const topSkills = ctx.allSkillNames.slice(0, 7).join(', ') || 'React JS, Node.js, Express.js, MongoDB';
    const topProj = ctx.projects.slice(0, 2).map((p) => p.title).join(' & ');
    const fallbackSeo = {
      siteTitle: `${ctx.candidate.name} — Full-Stack Developer Portfolio`,
      seoTitle: clampChars(`${ctx.candidate.name} | Full-Stack MERN & Systems Developer`, 60),
      seoDescription: clampChars(
        `Portfolio of ${ctx.candidate.name} (${ctx.candidate.education.college}, ${ctx.candidate.education.cgpa}) building full-stack apps (${topProj || 'MERN & AI'}) with ${topSkills}.`,
        160
      ),
      seoKeywords: [ctx.candidate.name, 'Full-Stack Developer', 'MERN Stack', ...ctx.allSkillNames.slice(0, 8), 'Portfolio'].join(', '),
      ogTitle: `${ctx.candidate.name} — Full-Stack Software Engineer`,
      ogDescription: clampChars(`Explore live projects (${topProj}), verified credentials, and technical stack of ${ctx.candidate.name}.`, 160)
    };

    const geminiRes = await callGemini({
      systemInstruction:
        'Generate SEO & OpenGraph metadata for this developer portfolio grounded in live context. Return strictly JSON with: siteTitle (<=60 chars), seoTitle (<=60 chars), seoDescription (<=158 chars), seoKeywords (comma-separated <=180 chars), ogTitle (<=65 chars), ogDescription (<=158 chars).',
      prompt: JSON.stringify({ candidate: ctx.candidate, topSkills: ctx.allSkillNames.slice(0, 12), projects: ctx.projects.map((p) => p.title) }),
      expectJson: true,
      temperature: 0.35,
      maxOutputTokens: 420,
      config
    });

    if (geminiRes.ok && geminiRes.json?.seoTitle) {
      return {
        siteTitle: clampChars(geminiRes.json.siteTitle || fallbackSeo.siteTitle, 70),
        seoTitle: clampChars(geminiRes.json.seoTitle, 65),
        seoDescription: clampChars(geminiRes.json.seoDescription || fallbackSeo.seoDescription, 165),
        seoKeywords: sanitizeString(geminiRes.json.seoKeywords || fallbackSeo.seoKeywords, 220),
        ogTitle: clampChars(geminiRes.json.ogTitle || geminiRes.json.seoTitle, 70),
        ogDescription: clampChars(geminiRes.json.ogDescription || geminiRes.json.seoDescription, 165),
        source: 'gemini',
        model: geminiRes.model
      };
    }
    return { ...fallbackSeo, source: 'fallback', model: 'local-seo' };
  }

  if (act === 'certificate_extract') {
    const rawTitle = sanitizeString(payload.title, 180);
    const rawIssuer = sanitizeString(payload.issuer, 180);
    const imageDataUrl = typeof payload.imageDataUrl === 'string' ? payload.imageDataUrl : '';

    const combined = `${rawTitle} ${rawIssuer}`.toLowerCase();
    const fallbackTags = extractTagsFromText(`${rawTitle} ${rawIssuer}`);
    const fallbackSkills = fallbackTags.length > 0
      ? fallbackTags.join(', ')
      : combined.includes('full stack') || combined.includes('delta') || combined.includes('mern')
        ? 'React JS, Node.js, Express.js, MongoDB, JavaScript, REST APIs'
        : 'Software Engineering, Problem Solving, Clean Architecture';

    let fallbackCategory = 'Technical';
    if (combined.includes('cloud') || combined.includes('aws') || combined.includes('gcp')) fallbackCategory = 'Cloud';
    else if (combined.includes('ai') || combined.includes('ml') || combined.includes('machine learning')) fallbackCategory = 'AI / ML';
    else if (combined.includes('data') || combined.includes('sql')) fallbackCategory = 'Data';
    else if (combined.includes('security') || combined.includes('cyber')) fallbackCategory = 'Security';
    else if (combined.includes('full') || combined.includes('web') || combined.includes('react') || combined.includes('mern')) fallbackCategory = 'Full Stack';

    const fallback = {
      title: rawTitle,
      issuer: rawIssuer,
      category: fallbackCategory,
      issueDate: sanitizeString(payload.issueDate, 40) || String(new Date().getFullYear()),
      credentialId: sanitizeString(payload.credentialId, 80),
      skills: fallbackSkills,
      badgeText: combined.includes('full') ? 'Certified Full-Stack Developer' : 'Verified Credential',
      description: `Accredited certification${rawTitle ? ` in ${rawTitle}` : ''}${rawIssuer ? ` issued by ${rawIssuer}` : ''}, covering ${fallbackSkills}.`
    };

    const geminiRes = await callGemini({
      systemInstruction:
        'Extract or infer structured credential fields from the certificate image (if attached) and/or title/issuer text. Never invent fake credential IDs if none are visible. Return JSON: { "title": string, "issuer": string, "category": "Full Stack"|"Cloud"|"AI / ML"|"Security"|"Data"|"Technical", "issueDate": string, "credentialId": string, "skills": comma-separated string, "badgeText": string, "description": concise 2-sentence curriculum summary }.',
      prompt: `Provided Title: "${rawTitle}"\nProvided Issuer: "${rawIssuer}"\nProvided Date: "${sanitizeString(payload.issueDate, 40)}"\nHas Image Attached: ${Boolean(imageDataUrl)}`,
      imageDataUrl,
      expectJson: true,
      temperature: 0.25,
      maxOutputTokens: 450,
      config
    });

    if (geminiRes.ok && (geminiRes.json?.skills || geminiRes.json?.description || geminiRes.json?.title)) {
      return {
        title: sanitizeString(geminiRes.json.title || fallback.title, 180),
        issuer: sanitizeString(geminiRes.json.issuer || fallback.issuer, 180),
        category: sanitizeString(geminiRes.json.category || fallback.category, 60),
        issueDate: sanitizeString(geminiRes.json.issueDate || fallback.issueDate, 40),
        credentialId: sanitizeString(geminiRes.json.credentialId || fallback.credentialId, 80),
        skills: sanitizeString(geminiRes.json.skills || fallback.skills, 300),
        badgeText: sanitizeString(geminiRes.json.badgeText || fallback.badgeText, 80),
        description: sanitizeString(geminiRes.json.description || fallback.description, 500),
        source: 'gemini',
        model: geminiRes.model
      };
    }

    return { ...fallback, source: 'fallback', model: 'local-extractor' };
  }

  if (act === 'voice_intent') {
    const transcript = sanitizeString(payload.transcript, 240);
    if (!transcript) {
      return { intent: 'unknown', target: '', label: '', source: 'fallback', model: 'local-noop' };
    }
    const lower = transcript.toLowerCase();
    let fallbackTarget = '';
    if (/(message|inbox|mail|sandesh)/i.test(lower)) fallbackTarget = 'messages';
    else if (/(seo|meta|google)/i.test(lower)) fallbackTarget = 'seo';
    else if (/(analytics|traffic|visitor|telemetry)/i.test(lower)) fallbackTarget = 'analytics';
    else if (/(portrait|hero|photo|image)/i.test(lower)) fallbackTarget = 'media';
    else if (/(profile|about|resume|bio)/i.test(lower)) fallbackTarget = 'profile';
    else if (/(certif|credential)/i.test(lower)) fallbackTarget = 'certificates';
    else if (/(milestone|journey|achievement)/i.test(lower)) fallbackTarget = 'milestones';
    else if (/(skill|tech|stack)/i.test(lower)) fallbackTarget = 'skills';
    else if (/(project|app|work)/i.test(lower)) fallbackTarget = 'projects';
    else if (/(terminal|cli|console)/i.test(lower)) fallbackTarget = 'terminal';

    const geminiRes = await callGemini({
      systemInstruction:
        `Map a spoken English, Hindi, or Hinglish Admin CMS voice command to EXACTLY one target in [${Array.from(ALLOWED_VOICE_TARGETS).join(', ')}] or "unknown". Return JSON: { "target": string, "label": short human label }`,
      prompt: `Voice transcript: "${transcript}"`,
      expectJson: true,
      temperature: 0.1,
      maxOutputTokens: 120,
      config
    });

    if (geminiRes.ok && geminiRes.json?.target && ALLOWED_VOICE_TARGETS.has(geminiRes.json.target)) {
      return {
        intent: 'matched',
        target: geminiRes.json.target,
        label: sanitizeString(geminiRes.json.label || geminiRes.json.target, 60),
        source: 'gemini',
        model: geminiRes.model
      };
    }

    return {
      intent: fallbackTarget ? 'matched' : 'unknown',
      target: fallbackTarget,
      label: fallbackTarget ? `Opening ${fallbackTarget}` : 'Unrecognized command',
      source: 'fallback',
      model: 'local-intent'
    };
  }

  if (act === 'analytics_insights') {
    const metrics = payload.metrics || {};
    const topPages = Array.isArray(metrics.topPages) ? metrics.topPages.slice(0, 5) : [];
    const totalViews = Number(metrics.totalPageViews || 0);
    const totalChats = Number(metrics.totalChatQueries || 0);
    const topRoute = topPages[0]?.path || topPages[0]?.label || '/';
    const topRouteHits = topPages[0]?.count || topPages[0]?.views || 0;

    const fallbackInsights = {
      headline: totalViews > 0
        ? `Portfolio logged ${totalViews} views with peak activity on ${topRoute}.`
        : 'Telemetry pipeline active and ready for live visitor traffic.',
      insights: [
        topPages.length > 0
          ? `Highest traffic destination: ${topRoute} (${topRouteHits} interactions).`
          : 'Visit public routes (/projects, /skills, /journey) to build live traffic heatmaps.',
        totalChats > 0
          ? `Ask Ayush AI handled ${totalChats} visitor queries — consider highlighting frequently asked project details directly on your Home CTA.`
          : 'Ask Ayush AI is armed on public routes to track recruiter questions.',
        `Portfolio currently exposes ${ctx.projects.length} live projects and ${ctx.certificates.length} verified certificate(s).`
      ],
      recommendation: 'Pin flagship live demo links near the top of /projects and review unread Messages regularly.'
    };

    const geminiRes = await callGemini({
      systemInstruction:
        'Analyze portfolio visitor telemetry summary and produce concise actionable product/portfolio insights. Return JSON: { "headline": string, "insights": string[] (3 crisp bullets), "recommendation": string }.',
      prompt: `Telemetry Summary JSON:\n${JSON.stringify({ metrics, projectCount: ctx.projects.length, certCount: ctx.certificates.length })}`,
      expectJson: true,
      temperature: 0.35,
      maxOutputTokens: 380,
      config
    });

    if (geminiRes.ok && geminiRes.json?.headline && Array.isArray(geminiRes.json.insights)) {
      return {
        headline: sanitizeString(geminiRes.json.headline, 180),
        insights: geminiRes.json.insights.slice(0, 4).map((s) => sanitizeString(String(s), 220)).filter(Boolean),
        recommendation: sanitizeString(geminiRes.json.recommendation || fallbackInsights.recommendation, 240),
        source: 'gemini',
        model: geminiRes.model
      };
    }

    return { ...fallbackInsights, source: 'fallback', model: 'local-analytics' };
  }

  const err = new Error(`Unsupported AI assist action: ${act}`);
  err.statusCode = 400;
  throw err;
}

module.exports = {
  generateAiAnswer,
  generateAiAnswerLocal,
  generateCaseStudyDraft,
  generateCaseStudyDraftLocal,
  polishPublicContactDraft,
  runAdminAiAssist,
  buildPortfolioContextSummary
};
