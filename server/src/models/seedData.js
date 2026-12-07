const INITIAL_SEED_DATA = {
  profile: {
    name: "Ayush Prajapati",
    displayName: "AYUSH PRAJAPATI",
    monogram: "AP",
    email: "ayushprajapati9669@gmail.com",
    phone: "(+91) 9669802554",
    location: "Bhopal, Madhya Pradesh, India",
    eyebrow: "COMPUTER SCIENCE STUDENT · DEVELOPER · BUILDER",
    headline: "Hi, I'm Ayush.",
    supportingHeadline: "I build thoughtful web experiences.",
    availabilityLabel: "Open to learning opportunities & SWE internships",
    primaryCtaText: "Explore my work",
    secondaryCtaText: "Download Resume",
    particleSlides: [
      { line1: "AYUSH", line2: "PRAJAPATI" },
      { line1: "FULL STACK", line2: "ENGINEER" },
      { line1: "AI / ML", line2: "LEARNER" }
    ],
    education: {
      degree: "B.Tech in Computer Science and Engineering",
      college: "SISTec (Sagar Institute of Science and Technology)",
      cgpa: "CGPA: 8.12 | (2026)",
      location: "Bhopal, Madhya Pradesh, India"
    },
    aboutBio: [
      "I am a third-year B.Tech Computer Science and Engineering student at SISTec, Bhopal, focused on building full-stack web applications with the MERN stack and strengthening core software engineering fundamentals.",
      "Alongside developing full-stack interfaces and REST APIs with React, Node.js, Express, and MongoDB, I practice Data Structures and Algorithms in C, C++, Java, and Python to sharpen system design and problem-solving skills.",
      "Add or customize projects, certifications, skills, and milestones from the Admin CMS to reflect your live portfolio updates."
    ],
    focusAreas: [
      {
        title: "MERN-Stack Engineering",
        detail: "Building end-to-end web applications with React.js, Node.js, Express.js, MongoDB, and structured REST APIs."
      },
      {
        title: "Data Structures & Algorithms",
        detail: "Consistent problem-solving practice across arrays, trees, graphs, recursion, and dynamic programming."
      },
      {
        title: "AI & ML Exploration",
        detail: "Studying foundational machine learning concepts and building conversational AI web interfaces."
      },
      {
        title: "Engineering Goal",
        detail: "Preparing for software engineering internships and full-time roles at engineering-driven product companies."
      }
    ],
    learningJourney: [
      {
        id: "m-1",
        phase: "EDUCATION · 2024 – 2028",
        metaLabel: "EDUCATION · 2024 – 2028",
        yearBadge: "Present",
        year: "Present",
        title: "B.Tech CSE — SISTec, Bhopal",
        desc: "Pursuing Bachelor of Technology in Computer Science & Engineering at SISTec, Bhopal, focusing on full-stack web systems and core computer science foundations.",
        description: "Pursuing Bachelor of Technology in Computer Science & Engineering at SISTec, Bhopal, focusing on full-stack web systems and core computer science foundations.",
        status: "focus",
        progress: 70,
        rating: 4,
        tags: ["React JS", "Node.js", "Express.js", "MongoDB"],
        icon: "fa-graduation-cap",
        published: true,
        pinned: true,
        spotlight: true
      }
    ],
    socialLinks: {
      github: "https://github.com/ayushprajapati9669-dev",
      linkedin: "https://www.linkedin.com/in/ayush-prajapati-b9042424a/",
      instagram: "https://www.instagram.com/ayush7162/"
    },
    portrait: {
      url: "https://res.cloudinary.com/drbehqnnv/image/upload/v1796497360/dlkznkc2tzfhjyimtrcs.webp",
      alt: "Ayush Prajapati — Full-Stack Developer",
      caption: "Ayush Prajapati · B.Tech CSE",
      isTemporaryStandIn: false,
      scale: 1.0,
      offsetX: 0,
      offsetY: 0,
      particleDensity: 4
    },
    updatedAt: "2026-10-17T16:00:00.000Z"
  },
  projects: [],
  skills: [
    {
      id: "skill-cat-languages",
      category: "Languages",
      description: "Core programming languages used for data structures, coursework, scripting, and full-stack development.",
      displayOrder: 1,
      items: [
        { name: "C", logoKey: "c", note: "Pointers, memory fundamentals, and foundational procedural programming" },
        { name: "Java", logoKey: "java", note: "Object-oriented design, collections framework, and DSA implementation" },
        { name: "Python", logoKey: "python", note: "Scripting, algorithmic problem solving, and AI/ML exploration" },
        { name: "JavaScript", logoKey: "javascript", note: "ES6+, asynchronous workflows, DOM APIs, and full-stack application logic" }
      ]
    },
    {
      id: "skill-cat-frontend",
      category: "Frontend",
      description: "Building responsive, accessible, and interactive user interfaces.",
      displayOrder: 2,
      items: [
        { name: "HTML", logoKey: "html5", note: "Semantic document structure, accessible forms, and SEO conventions" },
        { name: "CSS", logoKey: "css3", note: "Responsive grid/flexbox layouts, custom properties, and fluid typography" },
        { name: "React.js", logoKey: "react", note: "Component architecture, hooks, router navigation, and state management" },
        { name: "Responsive UI Development", logoKey: "responsive", note: "Cross-viewport layouts engineered for desktop, tablet, and mobile screens" }
      ]
    },
    {
      id: "skill-cat-backend",
      category: "Backend",
      description: "Server-side application architecture, routing, authentication, and API validation.",
      displayOrder: 3,
      items: [
        { name: "Node.js", logoKey: "nodejs", note: "Event-driven server runtime, file/stream handling, and modular tooling" },
        { name: "Express.js", logoKey: "express", note: "RESTful routing, middleware pipelines, authentication, and error handling" },
        { name: "REST API Development", logoKey: "postman", note: "Resource modeling, request validation, HTTP status semantics, and API testing with Postman" }
      ]
    },
    {
      id: "skill-cat-databases",
      category: "Databases",
      description: "Document and relational data modeling.",
      displayOrder: 4,
      items: [
        { name: "MongoDB", logoKey: "mongodb", note: "Document schemas, Mongoose modeling, indexing, and CRUD aggregation" },
        { name: "MySQL", logoKey: "mysql", note: "Relational schema design, normalization, joins, and SQL queries" }
      ]
    },
    {
      id: "skill-cat-tools",
      category: "Tools & Workflow",
      description: "Version control, collaborative repositories, and API debugging.",
      displayOrder: 5,
      items: [
        { name: "Git", logoKey: "git", note: "Branching workflows, commit hygiene, and merge conflict resolution" },
        { name: "GitHub", logoKey: "github", note: "Repository hosting, documentation, and project version tracking" },
        { name: "Postman", logoKey: "postman", note: "REST endpoint verification, payload testing, and auth cookie debugging" }
      ]
    },
    {
      id: "skill-cat-dsa",
      category: "Problem Solving",
      description: "Algorithmic thinking and core computer science foundations.",
      displayOrder: 6,
      items: [
        { name: "Data Structures & Algorithms", logoKey: "dsa", note: "Arrays, linked lists, stacks, queues, trees, graphs, sorting, searching, and dynamic programming" }
      ]
    }
  ],
  certificates: [],
  resumes: [],
  media: [],
  messages: [],
  settings: {
    siteTitle: "Ayush Prajapati — Developer Portfolio",
    seoDescription: "Portfolio of Ayush Prajapati, third-year B.Tech Computer Science Engineering student at SISTec, Bhopal, building MERN-stack web experiences and exploring AI/ML.",
    particlesEnabled: true,
    showLeetCodeCard: true,
    contactNote: "",
    updatedAt: "2026-10-17T16:00:00.000Z"
  },
  uiLabels: {
    homeIntroEyebrow: "01 · ABOUT & EDUCATION",
    homeIntroHeading: "Technology is the starting point. *People are the point.*",
    journeyEyebrow: "05 · TRACK RECORD & MILESTONES",
    journeyHeading: "Milestones & *Achievements*",
    journeyDescription: "Verified engineering milestones, hackathon track record, and algorithmic problem-solving progression across my undergraduate journey.",
    homeSkillsEyebrow: "02 · TECHNICAL CAPABILITIES",
    homeSkillsHeading: "Skills & *Tech Stack*",
    skillsDescription: "A complete overview of my technical proficiencies across frontend, backend, databases, programming languages, and developer tools.",
    homeProjectsEyebrow: "03 · FEATURED ENGINEERING WORK",
    homeProjectsHeading: "Live Deployed *Projects*",
    projectsDescription: "A collection of full-stack web applications, interactive dashboards, and AI-powered tools I've designed, built, and deployed.",
    homeCertificatesEyebrow: "04 · VERIFIED ACCREDITATIONS",
    homeCertificatesHeading: "Certifications & *Credentials*",
    certificatesDescription: "Accredited certifications and professional credentials earned across software engineering, cloud computing, and full-stack web development.",
    contactReachBadge: "Open to Work",
    contactReachDesc: "Available for full-stack engineering roles, SDE internships, and technical consulting. Typical turnaround within 24 hours:"
  },
  users: []
};

module.exports = { INITIAL_SEED_DATA };
