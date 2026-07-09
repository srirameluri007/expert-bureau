'use strict';
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { migrate, queryAll, run } = require('./database');

async function seed() {
  await migrate();
  console.log('\n🌱 Seeding TalentBridge database...\n');

  // ── USERS ──
  const adminExists = queryAll('SELECT id FROM users WHERE email = ?', ['admin@talentbridgestaffing.ca']);
  if (!adminExists.length) {
    const hash = await bcrypt.hash('TalentBridge@2025!', 12);
    run('INSERT INTO users (uuid,email,password,name,role) VALUES (?,?,?,?,?)',
      [uuidv4(), 'admin@talentbridgestaffing.ca', hash, 'Admin User', 'admin']);
    const rHash = await bcrypt.hash('Recruiter@2025!', 12);
    run('INSERT INTO users (uuid,email,password,name,role) VALUES (?,?,?,?,?)',
      [uuidv4(), 'recruiter@talentbridgestaffing.ca', rHash, 'Sarah Chen', 'recruiter']);
    console.log('✅ Admin & recruiter users created');
  }

  // ── SAMPLE JOBS ──
  const jobs = [
    { title: 'Senior Cloud / DevOps Engineer', company: 'TechCorp Inc.', location: 'Toronto, ON', work_type: 'hybrid', employment_type: 'permanent', salary_min: 130000, salary_max: 160000, salary_period: 'year', category: 'tech', skills_required: 'AWS,Kubernetes,Terraform,CI/CD', is_featured: 1 },
    { title: 'Cybersecurity Analyst (SIEM/SOC)', company: 'FinShield Technologies', location: 'Toronto, ON', work_type: 'onsite', employment_type: 'permanent', salary_min: 95000, salary_max: 115000, salary_period: 'year', category: 'tech', skills_required: 'SIEM,SOC,ISO 27001,Splunk', is_featured: 0 },
    { title: 'Senior Financial Analyst – FP&A', company: 'Capital Group Canada', location: 'Mississauga, ON', work_type: 'remote', employment_type: 'permanent', salary_min: 100000, salary_max: 120000, salary_period: 'year', category: 'finance', skills_required: 'Excel,Power BI,CPA,FP&A', is_featured: 1 },
    { title: 'Registered Nurse – ICU', company: 'Sunnybrook Health Sciences', location: 'Toronto, ON', work_type: 'onsite', employment_type: 'permanent', salary_min: 85000, salary_max: 100000, salary_period: 'year', category: 'health', skills_required: 'RN License,ICU,Critical Care', is_featured: 0 },
    { title: 'Machine Learning Engineer', company: 'AI Ventures Inc.', location: 'Remote – Canada', work_type: 'remote', employment_type: 'contract', salary_min: 85, salary_max: 110, salary_period: 'hour', category: 'tech', skills_required: 'Python,TensorFlow,MLOps,PyTorch', is_featured: 1 },
    { title: 'Mechanical Engineer – Product Development', company: 'Precision Parts Corp', location: 'Brampton, ON', work_type: 'onsite', employment_type: 'permanent', salary_min: 90000, salary_max: 110000, salary_period: 'year', category: 'engineering', skills_required: 'SolidWorks,P.Eng,GD&T,CAD', is_featured: 0 },
    { title: 'Full Stack Developer – React/Node', company: 'StartupHub Canada', location: 'Toronto, ON', work_type: 'hybrid', employment_type: 'permanent', salary_min: 110000, salary_max: 140000, salary_period: 'year', category: 'tech', skills_required: 'React,Node.js,PostgreSQL,TypeScript', is_featured: 0 },
    { title: 'Project Manager – Infrastructure', company: 'City of Toronto', location: 'Toronto, ON', work_type: 'hybrid', employment_type: 'permanent', salary_min: 95000, salary_max: 120000, salary_period: 'year', category: 'engineering', skills_required: 'PMP,MS Project,Stakeholder Management,Agile', is_featured: 0 }
  ];

  const existingJobs = queryAll('SELECT COUNT(*) as cnt FROM jobs')[0]?.cnt || 0;
  if (!existingJobs) {
    jobs.forEach(j => {
      run(`INSERT INTO jobs (uuid, title, company, location, work_type, employment_type, salary_min, salary_max, salary_period, category, skills_required, is_featured, is_active)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1)`,
        [uuidv4(), j.title, j.company, j.location, j.work_type, j.employment_type,
         j.salary_min, j.salary_max, j.salary_period, j.category, j.skills_required, j.is_featured]);
    });
    console.log(`✅ ${jobs.length} sample jobs created`);
  }

  // ── SAMPLE BLOG POSTS ──
  const userId = queryAll('SELECT id FROM users LIMIT 1')[0]?.id;
  const existingPosts = queryAll('SELECT COUNT(*) as cnt FROM blog_posts')[0]?.cnt || 0;
  if (!existingPosts && userId) {
    const posts = [
      { title: 'Top 10 Cloud & DevOps Roles Companies Are Hiring For in 2025', slug: 'top-cloud-devops-roles-2025', category: 'Technology', excerpt: 'AWS, Azure, and Kubernetes expertise are in record demand. Here\'s where the salary growth is.', content: '<p>The cloud infrastructure market in Canada has never been more competitive for talent. DevOps Engineers, Cloud Architects, and Site Reliability Engineers command some of the highest salaries in tech...</p>' },
      { title: '2025 Canadian Tech Salary Report: What Engineers Are Actually Earning', slug: 'canadian-tech-salary-report-2025', category: 'Salary Guide', excerpt: 'Benchmarks across Toronto, Vancouver, and remote roles backed by 1,200 real placements.', content: '<p>Based on over 1,200 placements made in the past 12 months, TalentBridge has compiled the most comprehensive salary guide for Canadian tech professionals...</p>' },
      { title: 'How AI is Changing Recruitment — And What It Means for Hiring Managers', slug: 'ai-changing-recruitment-2025', category: 'Hiring Strategy', excerpt: 'From ATS optimization to AI-assisted interviews — which trends are hype and which actually matter.', content: '<p>Artificial intelligence is reshaping every aspect of the hiring process, from how candidates optimize their resumes to how recruiters evaluate fit...</p>' }
    ];
    posts.forEach(p => {
      run(`INSERT INTO blog_posts (uuid, title, slug, category, excerpt, content, author_id, is_published, published_at)
           VALUES (?,?,?,?,?,?,?,1,datetime('now'))`,
        [uuidv4(), p.title, p.slug, p.category, p.excerpt, p.content, userId]);
    });
    console.log(`✅ ${posts.length} blog posts created`);
  }

  // ── SAMPLE CANDIDATES ──
  const existingCandidates = queryAll('SELECT COUNT(*) as cnt FROM candidates')[0]?.cnt || 0;
  if (!existingCandidates) {
    const candidates = [
      { first_name: 'James', last_name: 'Sousa', email: 'james.sousa@email.com', job_title: 'Cloud Architect', years_experience: '6-10 years', availability: 'open', status: 'active' },
      { first_name: 'Priya', last_name: 'Lal', email: 'priya.lal@email.com', job_title: 'Data Engineer', years_experience: '3-5 years', availability: 'actively_looking', status: 'new' },
      { first_name: 'Marcus', last_name: 'Williams', email: 'm.williams@email.com', job_title: 'Software Developer', years_experience: '3-5 years', availability: 'actively_looking', status: 'screening' }
    ];
    candidates.forEach(c => {
      run(`INSERT INTO candidates (uuid, first_name, last_name, email, job_title, years_experience, availability, status)
           VALUES (?,?,?,?,?,?,?,?)`,
        [uuidv4(), c.first_name, c.last_name, c.email, c.job_title, c.years_experience, c.availability, c.status]);
    });
    console.log(`✅ ${candidates.length} sample candidates created`);
  }

  console.log('\n✨ Database seeded successfully!\n');
  console.log('Admin credentials:');
  console.log('  Email:    admin@talentbridgestaffing.ca');
  console.log('  Password: TalentBridge@2025!\n');
  process.exit(0);
}

seed().catch(err => { console.error('Seed failed:', err); process.exit(1); });
