// Exact portfolio data mirrored from https://avinashroffl.github.io/professional/

export const PROFILE = {
  name: "Avinash R",
  eyebrow: "Full Stack Engineering",
  roleTitle: "Member Technical Staff @ Zoho",
  roleSubtitle: "Full Stack Developer — Java · Spring Boot · MySQL",
  stackLine: "Redis · Kafka · Docker",
  lede:
    "I design and own production software systems for enterprise SaaS. At Zoho, my work reclaims 100+ TB of storage daily, cuts critical API latency by 95%, and keeps high-traffic file workflows reliable for customers worldwide.",
  meta: [
    "Chennai / Greater Madurai",
    "Best Outgoing Student · TCE IT ’23",
    "Available for full stack & software developer roles",
  ],
  email: "avinashroffl@gmail.com",
  mailto: "mailto:avinashroffl@gmail.com?subject=Opportunity%20with%20Avinash%20R",
  linkedin: "https://www.linkedin.com/in/avinashrofficial/",
  github: "https://github.com/avinashroffl",
  professionalUrl: "../professional/",
  macPortfolioUrl: "../",
  ragPortfolioUrl: "https://avinashroffl.github.io/rag-portfolio/",
  portrait: "../profile.jpeg",
};

export const IMPACT_METRICS = [
  {
    id: "storage",
    value: "100+ TB",
    label: "storage reclaimed every day in production",
    color: 0x2dd4bf,
  },
  {
    id: "latency",
    value: "95%",
    label: "faster large-file API responses",
    color: 0x38bdf8,
  },
  {
    id: "ssl",
    value: "<4 hrs",
    label: "SSL / custom-domain enablement (was 3 days)",
    color: 0xf59e0b,
  },
  {
    id: "issues",
    value: "1,000+",
    label: "production issues owned end-to-end",
    color: 0xf43f5e,
  },
];

export const ZONES = {
  hero: {
    id: "hero",
    index: "00",
    title: "Avinash R — Full Stack Engineer",
    subtitle: "Member Technical Staff @ Zoho · Java · Spring Boot · MySQL",
    badge: "START PLAZA",
    color: "#2dd4bf",
    hex: 0x2dd4bf,
    position: { x: 0, z: 0 },
    triggerRadius: 7.5,
    summary:
      "I design and own production software systems for enterprise SaaS. Drive around the campus to explore production metrics, Zoho engineering work, skills, projects, and education — or use the warp bar anytime.",
    sections: [
      {
        heading: "About Avinash R",
        meta: "Chennai / Greater Madurai · Best Outgoing Student · TCE IT ’23",
        bullets: [
          "Member Technical Staff @ Zoho — Full Stack · production owner.",
          "Core stack: Java · Spring Boot · MySQL · Redis · Kafka · Docker.",
          "Reclaims 100+ TB of storage daily and cuts critical API latency by 95%.",
          "Available for full stack & software developer roles.",
        ],
      },
    ],
    links: [
      { label: "Email Avinash", href: PROFILE.mailto, primary: true },
      { label: "🤖 Ask AI About Me", href: PROFILE.ragPortfolioUrl, external: true },
      { label: "LinkedIn", href: PROFILE.linkedin, external: true },
      { label: "GitHub", href: PROFILE.github, external: true },
      { label: "Classic Resume", href: PROFILE.professionalUrl },
    ],
  },

  impact: {
    id: "impact",
    index: "⚡",
    title: "Production Impact Arena",
    subtitle: "Measurable scale shipped across 8+ global data centers",
    badge: "IMPACT ARENA",
    color: "#38bdf8",
    hex: 0x38bdf8,
    position: { x: -56, z: -52 },
    triggerRadius: 8.5,
    summary:
      "Four production milestones from owning enterprise SaaS file workflows at Zoho. Knock down the 10-pin API Bowling Alley nearby while you're here!",
    metrics: IMPACT_METRICS,
    sections: [
      {
        heading: "Scale Highlights",
        meta: "Enterprise SaaS · Production Metrics",
        bullets: [
          "100+ TB storage reclaimed every day in production via version-retention settings across 8+ global data centers.",
          "95% faster large-file API responses so heavy assets can be tracked and cleaned up instantly.",
          "<4 hrs SSL / custom-domain enablement (automated down from 3 days).",
          "1,000+ production issues owned end-to-end across uploads, downloads, and custom domains.",
        ],
      },
    ],
    links: [
      { label: "View Experience Zone", action: "warp:experience", primary: true },
      { label: "Classic Resume", href: PROFILE.professionalUrl },
    ],
  },

  experience: {
    id: "experience",
    index: "01",
    title: "Experience",
    subtitle: "What I’ve shipped in production — and the numbers behind it.",
    badge: "ZOHO & LEADERSHIP",
    color: "#2dd4bf",
    hex: 0x2dd4bf,
    position: { x: 58, z: -52 },
    triggerRadius: 8.5,
    summary:
      "Full stack ownership at Zoho Corporation (Madurai) plus national campus leadership across IIT, IIM, and ACM programs.",
    sections: [
      {
        heading: "Member Technical Staff — Zoho Corporation",
        meta: "Jun 2023 – Present · Madurai · Java · Spring · MySQL",
        bullets: [
          "Built version-retention settings across 8+ global data centers, reclaiming 100+ TB of storage daily for high-volume sync customers.",
          "Owned large-file management APIs that cut API response time by 95%, so heavy assets can be tracked and cleaned up instantly.",
          "Automated SSL purchase and domain verification — enablement dropped from 3 days to under 4 hours.",
          "Shipped storage monitoring with threshold alerts for capacity planning, and rebuilt admin surfaces operators actually use.",
          "Closed 1,000+ production issues on uploads, downloads, and custom domains; mentored juniors and raised review quality.",
        ],
      },
      {
        heading: "Project Trainee — Full Stack — Zoho Corporation",
        meta: "Jan 2023 – May 2023 · Java · REST APIs · SQL",
        bullets: [
          "Delivered bulk version deletion with selective retention for milestone versions.",
          "Built restore-deleted-versions so users recover data in one click.",
          "Contributed to core software development: SQL tuning, debugging, and clear API documentation.",
        ],
      },
      {
        heading: "Campus leadership — IIT / IIM / ACM ambassador programs",
        meta: "2020 – 2021",
        bullets: [
          "Represented programs across IIT Madras, IIT Hyderabad, IIT Bombay, IIM Bangalore, and others — communication, ownership, and community building outside the IDE.",
        ],
      },
    ],
    links: [
      { label: "Explore Skills Yard", action: "warp:skills", primary: true },
      { label: "LinkedIn Profile", href: PROFILE.linkedin, external: true },
    ],
  },

  skills: {
    id: "skills",
    index: "02",
    title: "Skills & Engineering Craft",
    subtitle: "What I use day-to-day to ship and support full stack systems — not a keyword dump.",
    badge: "SKILLS YARD",
    color: "#f59e0b",
    hex: 0xf59e0b,
    position: { x: -74, z: 24 },
    triggerRadius: 8.5,
    summary:
      "Smash through the physics skill crates or launch off the Turbo Ramp! Everything here powers real production services.",
    sections: [
      {
        heading: "Core Full Stack",
        meta: "Primary Production Stack",
        tags: [
          "Java",
          "Spring Boot",
          "Spring Data JPA",
          "REST API design",
          "MySQL",
          "Redis",
          "Apache Kafka",
        ],
      },
      {
        heading: "Also productive with",
        meta: "Backend, Infra & Testing",
        tags: [
          "Servlets",
          "JSP",
          "JDBC",
          "Swagger",
          "Docker",
          "Maven",
          "Git",
          "JUnit",
          "Postman",
          "GCP",
        ],
      },
      {
        heading: "How I build",
        meta: "Architecture & Reliability",
        tags: [
          "System design (HLD / LLD)",
          "OOP",
          "Layered architecture",
          "Code reviews",
          "Production debugging",
        ],
      },
      {
        heading: "Tooling",
        meta: "Daily Workflow",
        tags: [
          "IntelliJ IDEA",
          "GitHub",
          "GitHub Copilot",
          "Cursor",
          "VS Code",
          "Python (secondary)",
        ],
      },
    ],
    links: [
      { label: "Drive to Projects", action: "warp:projects", primary: true },
      { label: "GitHub Repos", href: PROFILE.github, external: true },
    ],
  },

  projects: {
    id: "projects",
    index: "03",
    title: "Projects",
    subtitle: "Proof I can take a product from idea to something users depend on.",
    badge: "PROJECTS SPEEDWAY",
    color: "#a78bfa",
    hex: 0xa78bfa,
    position: { x: 74, z: 24 },
    triggerRadius: 8.5,
    summary:
      "Three shipped products spanning Spring Boot e-commerce, framework-free OS-style web UX, and real-time civic tracking.",
    projects: [
      {
        code: "P01",
        title: "Full-Stack E-Commerce Platform",
        stack: "Java · Spring Boot · Vue.js · Docker",
        description:
          "Admin + customer portals with auth, cart, checkout, orders, ratings, and inventory — containerized and cloud-hosted. Shows I can own full stack APIs and still ship intuitive UI.",
        linkLabel: "Demo →",
        href: "https://youtube.com/watch?v=qt3w1hJhvSU",
        external: true,
      },
      {
        code: "P02",
        title: "Interactive Portfolio (macOS / iPhone)",
        stack: "HTML · CSS · JavaScript",
        description:
          "Dual-shell personal site with desktop and mobile experiences — attention to detail, polish, and shipping without a framework.",
        linkLabel: "Visit →",
        href: PROFILE.macPortfolioUrl,
        external: false,
      },
      {
        code: "P03",
        title: "Madurai District Corona Counter",
        stack: "HTML · CSS · JS · Chart.js · PHP",
        description:
          "Real-time district COVID tracker during lockdown — open API, live charts, built under real urgency.",
        linkLabel: "Live →",
        href: "https://coronatrackermadurai.000webhostapp.com/",
        external: true,
      },
    ],
    links: [
      { label: "P01 Demo", href: "https://youtube.com/watch?v=qt3w1hJhvSU", external: true, primary: true },
      { label: "P02 macOS/iPhone Site", href: PROFILE.macPortfolioUrl },
      { label: "P03 Live Tracker", href: "https://coronatrackermadurai.000webhostapp.com/", external: true },
    ],
  },

  education: {
    id: "education",
    index: "04",
    title: "Education & Credentials",
    subtitle: "Strong fundamentals — and proof I finish what I start.",
    badge: "TCE QUAD",
    color: "#34d399",
    hex: 0x34d399,
    position: { x: -50, z: 72 },
    triggerRadius: 8.5,
    summary:
      "B.Tech Information Technology at Thiagarajar College of Engineering — Best Outgoing Student (2019–2023) — plus industry certifications.",
    sections: [
      {
        heading: "B.Tech, Information Technology — Thiagarajar College of Engineering",
        meta: "Jun 2019 – May 2023 · Madurai",
        bullets: [
          "Best Outgoing Student (2019–2023) — academics, leadership, and technical contribution.",
          "Department General Secretary & Placement Coordinator — mentored juniors, ran campus tech events.",
          "Published papers and presented at conferences (incl. NIT Patna); reached finals at IIT/NIT events.",
        ],
      },
      {
        heading: "Higher Secondary — Velammal Matriculation HSS",
        meta: "2016 – 2018 · First Class",
        bullets: ["Completed Higher Secondary education with First Class distinction."],
      },
      {
        heading: "SSLC — Sri Aurobindo Matriculation HSS",
        meta: "2010 – 2016 · Top rank · NCC & sports",
        bullets: ["Top rank holder with active participation in NCC & sports."],
      },
      {
        heading: "Relevant certifications",
        meta: "Verified Credentials",
        tags: [
          "Spring Boot (Udemy)",
          "HackerRank REST API (Java)",
          "SQL 50",
          "Google Cloud Facilitator (Highest Milestone)",
        ],
      },
    ],
    links: [
      { label: "Drive to Contact Pit-Stop", action: "warp:contact", primary: true },
      { label: "Classic Resume", href: PROFILE.professionalUrl },
    ],
  },

  contact: {
    id: "contact",
    index: "05",
    title: "Hire a Full Stack Developer Who Ships at Scale",
    subtitle: "Ready to talk — Contact Pit-Stop",
    badge: "CONTACT PIT-STOP",
    color: "#fb7185",
    hex: 0xfb7185,
    position: { x: 50, z: 72 },
    triggerRadius: 8.5,
    summary:
      "If you need someone who owns Java / Spring services, cares about latency and data, and closes the loop in production — let’s talk. Want quick answers before reaching out? Interview Avinash’s RAG AI Assistant!",
    aiPitch: {
      title: "Evaluating Avinash for your team? Ask his AI Portfolio",
      description:
        "Chat directly with an AI trained on Avinash’s Zoho production impact, Java/Spring Boot architecture, projects, and TCE background to quickly evaluate role fit.",
      prompts: [
        "“How did Avinash cut large-file API latency by 95%?”",
        "“Tell me about his 100+ TB/day version-retention system.”",
        "“Is he a strong fit for a Senior / Full Stack Java role?”",
      ],
      ctaLabel: "🤖 Launch AI Recruiter Q&A →",
      href: "https://avinashroffl.github.io/rag-portfolio/",
    },
    sections: [
      {
        heading: "Direct Channels",
        meta: "Chennai / Greater Madurai · Open to Full Stack & SDE Roles",
        bullets: [
          "Email: avinashroffl@gmail.com",
          "LinkedIn: linkedin.com/in/avinashrofficial",
          "GitHub: github.com/avinashroffl",
          "AI Q&A Assistant: avinashroffl.github.io/rag-portfolio",
          "Classic Resume: avinashroffl.github.io/professional",
        ],
      },
    ],
    links: [
      { label: "🤖 Ask AI About Avinash", href: PROFILE.ragPortfolioUrl, external: true, primary: true },
      { label: "Email Avinash", href: PROFILE.mailto },
      { label: "LinkedIn", href: PROFILE.linkedin, external: true },
      { label: "GitHub", href: PROFILE.github, external: true },
      { label: "Classic Resume", href: PROFILE.professionalUrl },
    ],
  },
};

export const WARP_ORDER = [
  "hero",
  "impact",
  "experience",
  "skills",
  "projects",
  "education",
  "contact",
];
