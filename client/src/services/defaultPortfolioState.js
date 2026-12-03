import {
  DEFAULT_HOME_INTRO_EYEBROW,
  DEFAULT_HOME_INTRO_HEADING,
  DEFAULT_JOURNEY_EYEBROW,
  DEFAULT_JOURNEY_HEADING,
  DEFAULT_JOURNEY_DESCRIPTION,
  DEFAULT_SKILLS_EYEBROW,
  DEFAULT_SKILLS_HEADING,
  DEFAULT_SKILLS_DESCRIPTION,
  DEFAULT_PROJECTS_EYEBROW,
  DEFAULT_PROJECTS_HEADING,
  DEFAULT_PROJECTS_DESCRIPTION,
  DEFAULT_CERTIFICATES_EYEBROW,
  DEFAULT_CERTIFICATES_HEADING,
  DEFAULT_CERTIFICATES_DESCRIPTION,
  DEFAULT_CONTACT_REACH_BADGE,
  DEFAULT_CONTACT_REACH_DESC
} from '../utils/editorialText';

export const STORAGE_KEY = 'ayush_modern_portfolio_state_v4';
export const SESSION_KEY = 'ayush_modern_portfolio_admin_session_v4';

let cachedDefaultState = null;

export function getDefaultPortfolioState() {
  if (cachedDefaultState) return cachedDefaultState;
  cachedDefaultState = {
    uiLabels: {
      navHome: 'Home',
      navAbout: 'About',
      navJourney: 'Journey',
      navSkills: 'Skills',
      navProjects: 'Projects',
      navCertificates: 'Certificates',
      navContact: 'Contact',
      navResume: 'Resume',
      navCta: 'Hire / Connect',
      navAdmin: 'Admin CMS',
      workbenchRunLabel: '▶ Run Snippet',
      workbenchCopyLabel: 'Copy Code',
      bentoLocationHeading: 'EDUCATION & CGPA',
      bentoFocusHeading: 'ACHIEVEMENTS & FOCUS',
      bentoNextBtn: 'Next Highlight →',
      particleToggleOff: 'Particle FX',
      particleToggleOn: 'Photo View',
      homeIntroEyebrow: DEFAULT_HOME_INTRO_EYEBROW,
      homeIntroHeading: DEFAULT_HOME_INTRO_HEADING,
      journeyEyebrow: DEFAULT_JOURNEY_EYEBROW,
      journeyHeading: DEFAULT_JOURNEY_HEADING,
      journeyDescription: DEFAULT_JOURNEY_DESCRIPTION,
      homeProjectsEyebrow: DEFAULT_PROJECTS_EYEBROW,
      homeProjectsHeading: DEFAULT_PROJECTS_HEADING,
      projectsDescription: DEFAULT_PROJECTS_DESCRIPTION,
      homeProjectsCta: 'View All Projects',
      homeSkillsEyebrow: DEFAULT_SKILLS_EYEBROW,
      homeSkillsHeading: DEFAULT_SKILLS_HEADING,
      skillsDescription: DEFAULT_SKILLS_DESCRIPTION,
      homeSkillsCta: 'Open Full Skills View',
      homeCertificatesEyebrow: DEFAULT_CERTIFICATES_EYEBROW,
      homeCertificatesHeading: DEFAULT_CERTIFICATES_HEADING,
      certificatesDescription: DEFAULT_CERTIFICATES_DESCRIPTION,
      homeCertsEyebrow: DEFAULT_CERTIFICATES_EYEBROW,
      homeCertsHeading: DEFAULT_CERTIFICATES_HEADING,
      homeCertsCta: 'View Certificates',
      homeJourneyEyebrow: '05 · EDUCATION & ACADEMIC PROJECTS',
      homeJourneyHeading: 'Academic Qualifications & Project Highlights',
      homeBannerEyebrow: 'OPEN FOR INTERNSHIPS & FULL-STACK ROLES',
      homeBannerHeading: 'Looking for a dedicated Full-Stack MERN Developer?',
      contactReachBadge: DEFAULT_CONTACT_REACH_BADGE,
      contactReachDesc: DEFAULT_CONTACT_REACH_DESC,
      confirmEyebrow: 'Confirm Action',
      confirmCancel: 'Cancel',
      confirmAction: 'Confirm'
    },
    profile: {
      name: 'Ayush Prajapati',
      displayName: 'AYUSH PRAJAPATI',
      monogram: 'AP',
      email: 'ayushprajapati9669@gmail.com',
      phone: '(+91) 9669802554',
      eyebrow: 'FULL-STACK MERN DEVELOPER · B.TECH CSE (2028)',
      headline: 'From blank screen to live product.',
      supportingHeadline: 'From blank screen to live product.',
      particleSlides: [
        { line1: 'AYUSH', line2: 'PRAJAPATI' },
        { line1: 'FULL STACK', line2: 'ENGINEER' },
        { line1: 'AI / ML', line2: 'LEARNER' }
      ],
      photoUrl: '/uploads/hero_cutout_1794562459704_847.webp',
      portrait: {
        url: '/uploads/hero_cutout_1794562459704_847.webp',
        alt: 'Ayush Prajapati - Hero Portrait',
        isTemporaryStandIn: false
      },
      availabilityLabel: 'CSE @ SISTec, Bhopal · CGPA: 8.42 (2028)',
      primaryCtaText: 'Explore Live Projects',
      secondaryCtaText: 'Download Resume',
      resumeUrl: '/images/Ayush_Prajapati_Resume.pdf',
      resumePreviewUrl: '/images/ayush-resume-preview.jpg',
      resumeSummary: 'Computer Science & Engineering undergraduate at SISTec, Bhopal (CGPA: 8.42, 2028) with strong foundations in C, Java, JavaScript, and Python, and hands-on expertise in building full-stack web applications using HTML, CSS, Bootstrap, React.js, Node.js, Express.js, MySQL, MongoDB, and Cloudinary.',
      education: {
        degree: 'B.Tech in Computer Science & Engineering (CSE)',
        college: 'SISTec (Sagar Institute of Science and Technology), Bhopal',
        cgpa: 'CGPA: 8.42 | (2028)',
        schoolBoard: 'Class XII (MP Board)',
        schoolXII: 'Kasturba Vidhya Mandir, Jamani, Madhya Pradesh',
        schoolScore: '83.5% | 2022',
        location: 'Bhopal, Madhya Pradesh, India'
      },
      achievements: [
        'Won a website-making competition at college.',
        'Completed Apna College Delta Full Stack Web Development Certification.'
      ],
      academicProjects: [
        {
          title: 'Stock Trading Platform',
          stack: 'React.js | Node.js | Express.js | MongoDB',
          points: [
            'Developed a full-stack stock trading platform with modules for holdings, orders, positions, and funds.',
            'Implemented Buy/Sell functionality with Market and Limit order handling and input validation.',
            'Built REST APIs using Node.js and Express.js and integrated MongoDB for data management.'
          ]
        },
        {
          title: 'ChatGPT Clone',
          stack: 'React.js | Node.js | Express.js | MongoDB | Gemini API',
          points: [
            'Developed a ChatGPT-like full-stack application using React.js, Node.js, and Express.js.',
            'Implemented chat threads and message management with persistent data storage using MongoDB.',
            'Integrated the Gemini API to generate AI-powered responses through a REST API.'
          ]
        }
      ],
      aboutBio: [
        'I am Ayush Prajapati, a Computer Science & Engineering (CSE) undergraduate at SISTec, Bhopal (2024–2028 batch) maintaining a CGPA of 8.42, after completing my Class XII (MP Board) from Kasturba Vidhya Mandir, Jamani, Madhya Pradesh with 83.5% in 2022.',
        'My core technical stack spans programming in C, Java, JavaScript, and Python alongside full-stack web engineering with HTML, CSS, Bootstrap, React.js, Node.js, Express.js, MySQL, MongoDB, Git, and GitHub.',
        'I have built and deployed real-world full-stack applications—including a live Airbnb Clone on Render, a Stock Trading Platform with Market/Limit order execution, and a ChatGPT Clone powered by the Gemini API—and won a website-making competition at my college.'
      ],
      focusAreas: [
        {
          title: 'College Website Competition Winner',
          detail: 'Won 1st place in a college website-making competition for modern responsive UI design and full-stack execution.'
        },
        {
          title: 'Full-Stack MERN & Cloud Storage',
          detail: 'Building end-to-end applications with React.js, Node.js, Express.js, MongoDB Atlas, and Cloudinary media pipelines.'
        },
        {
          title: 'Strong Academic Record (8.42 CGPA)',
          detail: 'Consistent academic excellence in B.Tech CSE at SISTec, Bhopal (8.42 CGPA) and 83.5% in MP Board Class XII.'
        },
        {
          title: 'Core Programming & AI APIs',
          detail: 'Problem solving in C, Java, JavaScript, and Python, plus integrating Gemini AI REST APIs into full-stack apps.'
        }
      ],
      learningJourney: [
        {
          id: 'm-workshop-mern-lead',
          phase: 'Workshop · Technical Leadership',
          metaLabel: 'Workshop · Technical Leadership',
          yearBadge: 'Year 3',
          year: 'Year 3',
          title: '🎤 Lead Speaker & Instructor: MERN Stack & Cloud Architecture Workshop',
          desc: '<h3>Hands-on Architecture Workshop</h3><p>Organized and conducted a flagship 2-day technical bootcamp on <strong>MERN Stack Engineering and Cloud Deployment</strong> at SISTec Bhopal. Mentored 120+ engineering students building scalable REST APIs with Express & Node.js, reactive state with React, and robust schema modeling with MongoDB.</p><h3>Live Demo & Lab Outcomes</h3><ul><li>Live-coded a full-stack real-time collaboration app with Socket.io on stage.</li><li>Guided students through Git branching workflows and live cloud deployment on Render and Vercel.</li><li>Rated 4.9/5 across attendee feedback surveys.</li></ul>',
          description: 'Organized and conducted a flagship 2-day technical bootcamp on MERN Stack Engineering and Cloud Deployment at SISTec Bhopal. Mentored 120+ engineering students building scalable REST APIs with Express & Node.js, reactive state with React, and robust schema modeling with MongoDB.',
          status: 'completed',
          progress: 100,
          rating: 5,
          metric: '120+ Attendees · 2-Day Live Coding Lab & Project Deployment',
          tags: [
            'React JS',
            'Node.js',
            'MongoDB',
            'Socket.io',
            'Express.js',
            'Tailwind CSS'
          ],
          skills: [
            'React JS',
            'Node.js',
            'MongoDB',
            'Socket.io',
            'Express.js',
            'Tailwind CSS'
          ],
          icon: 'fa-chalkboard-user',
          image: '/images/ayush-workshop-lead.jpg',
          imageAlt: 'Ayush Prajapati delivering MERN Stack Workshop on stage in front of students',
          link: 'https://github.com/ayushprajapati9669-dev',
          published: true,
          pinned: true,
          spotlight: true,
          views: 320,
          createdAt: '2026-10-24T19:30:00.000Z'
        },
        {
          id: 'm-1',
          phase: 'EDUCATION · 2024 – 2028',
          metaLabel: 'EDUCATION · 2024 – 2028',
          yearBadge: 'Year 3',
          year: 'Year 3',
          title: 'B.Tech CSE — SISTec, Bhopal (CGPA: 8.42)',
          desc: 'Pursuing Bachelor of Technology in Computer Science & Engineering at SISTec, Bhopal with an 8.42 CGPA (Batch 2024 – 2028). Completed Class XII (MP Board) from Kasturba Vidhya Mandir, Jamani with 83.5% (2022).',
          description: 'Pursuing Bachelor of Technology in Computer Science & Engineering at SISTec, Bhopal with an 8.42 CGPA (Batch 2024 – 2028). Completed Class XII (MP Board) from Kasturba Vidhya Mandir, Jamani with 83.5% (2022).',
          status: 'focus',
          progress: 70,
          rating: 4,
          published: true,
          pinned: false,
          spotlight: false
        },
        {
          id: 'm-2',
          phase: 'ACADEMIC PROJECTS · MERN & AI',
          metaLabel: 'ACADEMIC PROJECTS · MERN & AI',
          yearBadge: 'Year 1-2',
          year: 'Year 1-2',
          title: 'Stock Trading Platform & Gemini AI ChatGPT Clone',
          desc: 'Engineered a full-stack Stock Trading Platform (holdings, orders, positions, funds, Market/Limit Buy & Sell) and a ChatGPT Clone using React.js, Node.js, Express.js, MongoDB, and Gemini API.',
          description: 'Engineered a full-stack Stock Trading Platform (holdings, orders, positions, funds, Market/Limit Buy & Sell) and a ChatGPT Clone using React.js, Node.js, Express.js, MongoDB, and Gemini API.',
          status: 'completed',
          progress: 100,
          rating: 5,
          published: true,
          pinned: false,
          spotlight: false
        },
        {
          id: 'm-3',
          phase: 'ACHIEVEMENTS & LIVE DEPLOYMENTS',
          metaLabel: 'ACHIEVEMENTS & LIVE DEPLOYMENTS',
          yearBadge: 'Present',
          year: 'Present',
          title: 'Airbnb Clone Live Deployment & Competition Winner',
          desc: 'Won a website-making competition at college, completed the Apna College Delta Full-Stack Web Development course, and deployed a live Airbnb Clone on Render.',
          description: 'Won a website-making competition at college, completed the Apna College Delta Full-Stack Web Development course, and deployed a live Airbnb Clone on Render.',
          status: 'completed',
          progress: 100,
          rating: 5,
          published: true,
          pinned: false,
          spotlight: false
        }
      ],
      workbenchSnippets: [
        {
          id: 'profile',
          filename: 'ayushResume.js',
          code: `const ayush = {
  name: "Ayush Prajapati",
  email: "ayushprajapati9669@gmail.com",
  phone: "(+91) 9669802554",
  education: "CSE | SISTec, Bhopal (CGPA: 8.42)",
  skills: ["C", "Java", "JS", "Python", "MERN", "MySQL"]
};`,
          output: '✓ Verified Resume Profile: CGPA 8.42 | SISTec, Bhopal (2026)'
        },
        {
          id: 'db',
          filename: 'mongoCloudinary.js',
          code: `const project = await Project.create({
  title: "Airbnb Clone",
  liveDemoUrl: "https://airbnbclone2-8519.onrender.com",
  image: cloudinaryUpload.secure_url,
  db: "MongoDB Atlas"
});`,
          output: '✓ MongoDB Document Saved + Cloudinary Image Linked.'
        }
      ],
      socialLinks: {
        github: 'https://github.com/ayushprajapati9669-dev',
        linkedin: 'https://www.linkedin.com/in/ayush-prajapati-b9042424a/',
        instagram: 'https://www.instagram.com/ayush7162/'
      },
      portrait: {
        url: '/uploads/hero_cutout_1794562459704_847.webp',
        alt: 'Ayush Prajapati - Hero Portrait',
        scale: 1.0,
        offsetX: 0,
        offsetY: 0,
        particleDensity: 4
      },
      updatedAt: '2026-10-18T10:00:00.000Z'
    },
    projects: [
  {
    "id": "proj-airbnb-clone",
    "title": "Full-Stack Airbnb Clone",
    "slug": "airbnb-clone",
    "category": "Full-Stack Web App",
    "shortDescription": "Full-stack rental marketplace built with React, Node.js, Express, and MongoDB, featuring authentication, Cloudinary media uploads, dynamic listings, and booking management.",
    "problemContext": "Designed to solve end-to-end property discovery, booking workflow, and user review management with a responsive interface.",
    "approachArchitecture": "Decoupled MERN stack with RESTful API endpoints, JWT-based user authentication, and Cloudinary storage pipeline for listing images.",
    "implementedFeatures": [
      "JWT Authentication & Session Management",
      "Dynamic Property Search with Filters",
      "Multi-Image Upload via Cloudinary",
      "Interactive User Reviews & Rating System",
      "Responsive Mobile-First Interface"
    ],
    "lessonsLearned": "Mastered multi-part form data processing with Multer, MongoDB relational referencing, and resilient deployment on Render.",
    "disclaimer": "",
    "technologies": [
      "React JS",
      "Node.js",
      "Express.js",
      "MongoDB",
      "Cloudinary"
    ],
    "thumbnailType": "image",
    "thumbnailUrl": "/images/airbnb-clone-preview.jpg",
    "galleryImages": [],
    "githubUrl": "https://github.com/ayushprajapati9669-dev",
    "liveDemoUrl": "https://airbnbclone2-8519.onrender.com",
    "featured": true,
    "status": "published",
    "displayOrder": 1,
    "createdAt": "2026-10-31T08:13:37.186Z",
    "updatedAt": "2026-11-20T15:51:19.328Z"
  },
  {
    "id": "proj-ai-agentic-workspace",
    "title": "AI Agentic Workspace",
    "slug": "ai-agentic-workspace",
    "category": "AI & Machine Learning",
    "shortDescription": "Autonomous multi-agent workspace built with modern full-stack tools, featuring contextual task workflows and intelligent orchestration.",
    "problemContext": "Simplifies developer workflows through autonomous task breakdown, tool coordination, and real-time state tracking.",
    "approachArchitecture": "Modular agent architecture executing multi-step reasoning tasks with contextual tool execution.",
    "implementedFeatures": [
      "Multi-Agent Task Orchestration",
      "Context Memory & Execution History",
      "Interactive Web UI with Real-Time Feedback",
      "Live Cloud Deployment on Render"
    ],
    "lessonsLearned": "Managing asynchronous agent states, event queues, and error recovery in distributed workflows.",
    "disclaimer": "",
    "technologies": [
      "React JS",
      "Node.js",
      "Express.js",
      "MongoDB"
    ],
    "thumbnailType": "image",
    "thumbnailUrl": "/images/ai-agentic-preview.webp",
    "galleryImages": [],
    "githubUrl": "https://github.com/ayushprajapati9669-dev",
    "liveDemoUrl": "https://agentic-workspace.onrender.com",
    "featured": true,
    "status": "published",
    "displayOrder": 2,
    "createdAt": "2026-10-31T08:13:37.316Z",
    "updatedAt": "2026-11-20T15:51:19.328Z"
  },
  {
    "id": "proj-ai-chat-assistant",
    "title": "AI Chat Assistant",
    "slug": "ai-chat-assistant",
    "category": "AI & Machine Learning",
    "shortDescription": "Conversational AI assistant built with React, Node.js, Express, and Google Gemini API, with persistent chat thread and message management in MongoDB.",
    "problemContext": "Provides intelligent contextual assistance through clean chat threads, markdown message rendering, and automated conversational memory.",
    "approachArchitecture": "Full-stack conversational application integrating Google Gemini generative API with persistent MongoDB chat history storage.",
    "implementedFeatures": [
      "Gemini API LLM Integration",
      "Persistent Chat Threads in MongoDB",
      "Markdown Formatting & Code Syntax Highlighting",
      "Responsive Dark-Themed Chat Interface"
    ],
    "lessonsLearned": "Handling API streaming tokens, error resilience, and structured prompt engineering.",
    "disclaimer": "",
    "technologies": [
      "React JS",
      "Node.js",
      "Express.js",
      "MongoDB",
      "Gemini API"
    ],
    "thumbnailType": "image",
    "thumbnailUrl": "/images/ai-chat-preview.webp",
    "galleryImages": [],
    "githubUrl": "https://github.com/ayushprajapati9669-dev",
    "liveDemoUrl": "",
    "featured": true,
    "status": "published",
    "displayOrder": 3,
    "createdAt": "2026-10-31T08:13:37.247Z",
    "updatedAt": "2026-11-20T15:51:19.328Z"
  },
  {
    "id": "proj-stock-trading-sim",
    "title": "Stock Trading Simulation Platform",
    "slug": "stock-trading-platform",
    "category": "Full-Stack Web App",
    "shortDescription": "Full-stack trading application featuring portfolio holdings, positions, real-time funds calculation, and Buy/Sell execution with Market and Limit orders.",
    "problemContext": "Simulates financial trading environment with accurate balance updates, order validation, and position tracking.",
    "approachArchitecture": "FinTech dashboard with modular holdings, positions, and order book execution with transactional MongoDB updates.",
    "implementedFeatures": [
      "Market & Limit Order Execution",
      "Holdings & Positions Calculation",
      "Available Funds & Margin Validation",
      "Interactive Data Tables & Portfolio Summary"
    ],
    "lessonsLearned": "Financial data precision, transactional integrity, and state consistency across order life cycles.",
    "disclaimer": "",
    "technologies": [
      "React JS",
      "Node.js",
      "Express.js",
      "MongoDB"
    ],
    "thumbnailType": "image",
    "thumbnailUrl": "/images/ai-chat-preview.webp",
    "galleryImages": [],
    "githubUrl": "https://github.com/ayushprajapati9669-dev",
    "liveDemoUrl": "",
    "featured": true,
    "status": "published",
    "displayOrder": 4,
    "createdAt": "2026-10-31T08:13:37.348Z",
    "updatedAt": "2026-11-20T15:51:19.328Z"
  }
],
    skills: [
      {
        id: 'skill-languages',
        category: 'Languages',
        tabIcon: 'languages',
        description: 'Programming languages used for DSA and full-stack engineering.',
        displayOrder: 1,
        items: [
          { name: 'C', logoKey: 'c' },
          { name: 'C++', logoKey: 'cpp' },
          { name: 'Java', logoKey: 'java' },
          { name: 'JavaScript', logoKey: 'javascript' },
          { name: 'Python', logoKey: 'python' }
        ]
      },
      {
        id: 'skill-frontend',
        category: 'Frontend',
        tabIcon: 'frontend',
        description: 'Frontend web technologies for responsive, modern user interfaces.',
        displayOrder: 2,
        items: [
          { name: 'React JS', logoKey: 'react' },
          { name: 'HTML', logoKey: 'html' },
          { name: 'CSS', logoKey: 'css' },
          { name: 'Tailwind CSS', logoKey: 'tailwind' },
          { name: 'Bootstrap', logoKey: 'bootstrap' },
          { name: 'Responsive UI', logoKey: 'responsive' },
          { name: 'Vite JS', logoKey: 'vite' },
          { name: 'Next.js', logoKey: 'nextjs' }
        ]
      },
      {
        id: 'skill-backend',
        category: 'Backend',
        tabIcon: 'backend',
        description: 'Server runtimes and REST API architecture.',
        displayOrder: 3,
        items: [
          { name: 'Node.js', logoKey: 'nodejs' },
          { name: 'Express.js', logoKey: 'express' },
          { name: 'REST APIs', logoKey: 'api' }
        ]
      },
      {
        id: 'skill-databases',
        category: 'Databases',
        tabIcon: 'databases',
        description: 'Relational and NoSQL document database management.',
        displayOrder: 4,
        items: [
          { name: 'MongoDB', logoKey: 'mongodb' },
          { name: 'MySQL', logoKey: 'mysql' }
        ]
      },
      {
        id: 'skill-tools',
        category: 'Tools & Workflow',
        tabIcon: 'tools',
        description: 'Version control, cloud media storage, and developer workflow tools.',
        displayOrder: 5,
        items: [
          { name: 'Git', logoKey: 'git' },
          { name: 'GitHub', logoKey: 'github' },
          { name: 'Postman', logoKey: 'postman' },
          { name: 'VS Code', logoKey: 'vscode' },
          { name: 'Cloudinary', logoKey: 'cloudinary' }
        ]
      },
      {
        id: 'skill-dsa',
        category: 'Problem Solving',
        tabIcon: 'dsa',
        description: 'Data structures, algorithms, and core computer science fundamentals.',
        displayOrder: 6,
        items: [
          { name: 'Data Structures & Algorithms', logoKey: 'dsa' }
        ]
      }
    ],
    certificates: [
  {
    "id": "cert-apna-college-delta",
    "title": "Delta Full Stack Web Development",
    "issuer": "Apna College",
    "issueDate": "2024",
    "credentialId": "DELTA-FSWD-2024",
    "credentialUrl": "",
    "skillsCovered": "React JS, Node.js, Express.js, MongoDB, JavaScript, REST APIs, Git & GitHub",
    "imageUrl": "",
    "featured": true,
    "createdAt": "2024-06-15T00:00:00.000Z",
    "skills": "React JS, Node.js, Express.js, MongoDB, JavaScript, REST APIs, Git & GitHub",
    "badgeText": "Certified MERN Developer",
    "status": "verified",
    "published": true,
    "displayOrder": 1,
    "updatedAt": "2026-11-20T15:51:20.049Z"
  }
],
    resumes: [],
    messages: [],
    settings: {
      siteTitle: 'Ayush Prajapati — Full-Stack Developer Portfolio',
      siteName: 'Ayush Prajapati',
      seoTitle: 'Ayush Prajapati | Full-Stack Developer & Software Engineer',
      seoDescription: 'Portfolio of Ayush Prajapati, B.Tech CSE student at SISTec, Bhopal (CGPA: 8.42) specializing in MERN stack development, C, Java, Python, MySQL, and MongoDB.',
      seoKeywords: 'Ayush Prajapati, Full-Stack Developer, MERN Stack, React.js, Node.js, SISTec Bhopal, Software Engineer, Portfolio',
      ogTitle: 'Ayush Prajapati — Full-Stack Developer & Software Engineer',
      ogDescription: 'Portfolio of Ayush Prajapati, B.Tech CSE student at SISTec, Bhopal (CGPA: 8.42) specializing in MERN stack development, C, Java, Python, MySQL, and MongoDB.',
      ogImage: '/og-image.png',
      canonicalUrl: 'https://ayushprajapati.dev',
      robotsIndex: 'index, follow',
      author: 'Ayush Prajapati',
      themeMode: 'dark',
      accentColor: '#dfb740',
      bgBase: '#000000',
      bgSurface: '#0a0a0f',
      fontHeading: "'Plus Jakarta Sans', sans-serif",
      fontBody: "'Plus Jakarta Sans', sans-serif",
      glowIntensity: 'medium',
      particlesEnabled: true,
      showLeetCodeCard: true,
      maintenanceMode: false,
      copyrightText: `© ${new Date().getFullYear()} Ayush Prajapati. All rights reserved.`
    }
  };
  return cachedDefaultState;
}
