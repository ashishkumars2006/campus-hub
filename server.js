'use strict';

require('dotenv').config();
const express = require('express');
const path = require('path');
const helmet = require('helmet');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
const rateLimit = require('express-rate-limit');

const app = express();
const isProduction = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT || 3000);

if (isProduction && !process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET must be set in production.');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: isProduction ? { rejectUnauthorized: false } : undefined,
  max: 8,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '25kb' }));

app.use(session({
  store: new PgSession({ pool, tableName: 'user_sessions', createTableIfMissing: true }),
  name: 'campushub.sid',
  secret: process.env.SESSION_SECRET || 'local-development-secret-change-this',
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 24 * 14
  }
}));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: 'draft-8', legacyHeaders: false });
const writeLimiter = rateLimit({ windowMs: 60 * 1000, limit: 45, standardHeaders: 'draft-8', legacyHeaders: false });

function sameOrigin(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next();
  try {
    if (new URL(origin).host !== req.get('host')) return res.status(403).json({ error: 'Request origin could not be verified.' });
  } catch {
    return res.status(403).json({ error: 'Request origin could not be verified.' });
  }
  next();
}
app.use('/api', sameOrigin);
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const seedItems = [
  {
    key: 'dbms-checklist', type: 'academic', icon: '▤', title: 'DBMS mini-project: submission checklist',
    course: 'Database Management Systems', code: 'ISE204',
    description: 'What goes into the report, which files to upload and how the project review is structured.',
    location: 'Course portal · DBMS', source: 'Course coordinator', due: '',
    detail: 'Use this checklist to prepare the DBMS mini-project submission.',
    steps: ['Prepare the report as a single PDF with the problem statement, schema, implementation and screenshots.', 'Include the team contribution page and references.', 'Upload the PDF and project link to the course portal.', 'Keep a copy of the submission confirmation.'],
    extra: 'Check the latest brief and submission instructions shared by the course coordinator.'
  },
  {
    key: 'dbms-deadline', type: 'deadline', icon: '◷', title: 'DBMS mini-project report submission',
    course: 'Database Management Systems', code: 'ISE204',
    description: 'Report PDF and project link need to be submitted through the course portal.',
    location: 'Course portal · DBMS', source: 'Course coordinator', due: 'Upcoming',
    detail: 'Review the project checklist before submitting your report.',
    steps: ['Review the project brief and marking rubric.', 'Export the report as PDF.', 'Upload the report and project link.', 'Confirm that the portal shows a successful submission.'],
    extra: 'Check the official course portal for the current submission date.'
  },
  {
    key: 'faculty-menon', type: 'people', icon: '♙', title: 'Dr. S. Menon · Database Systems',
    course: 'ISE Department', code: '',
    description: 'Faculty contact route, office location and consultation information.',
    location: 'ISE block · Room 204 · 2nd floor', source: 'ISE department office', due: '',
    detail: 'For a project query, bring your schema and a short description of the issue.',
    steps: ['Check the department notice or official faculty channel for current availability.', 'For a project query, bring your schema and a short description of the issue.', 'For urgent changes, contact the department office first.'],
    extra: 'Listed consultation: Tuesday, 2:00–4:00 PM. Confirm availability with the department office before travelling.'
  },
  {
    key: 'computer-lab-3', type: 'places', icon: '⌖', title: 'Computer Lab 3',
    course: 'Campus facilities', code: '',
    description: 'Directions and access information for the computer lab.',
    location: 'CSE block · Ground floor · Near seminar hall', source: 'Lab in-charge', due: '',
    detail: 'Use the main entrance of the CSE block and follow the ground-floor corridor past the seminar hall.',
    steps: ['Enter through the CSE block main entrance.', 'Walk towards the seminar hall.', 'Computer Lab 3 is on the right-hand side.', 'Check with the lab in-charge for access outside scheduled sessions.'],
    extra: 'Check with the lab in-charge for current access hours.'
  },
  {
    key: 'bonafide-guide', type: 'admin', icon: '☷', title: 'How to apply for a bonafide certificate',
    course: 'Academic administration', code: '',
    description: 'An overview of the request, approval and collection process.',
    location: 'Academic section · Admin block', source: 'Academic section', due: '',
    detail: 'A step-by-step guide to help you understand the request journey.',
    steps: ['Check whether your purpose requires a bonafide certificate or another document.', 'Complete the institution’s prescribed request form.', 'Attach the required supporting document, if applicable.', 'Submit the request to the academic section and note the acknowledgement.', 'Follow the collection or digital-delivery instructions given by the office.'],
    extra: 'Confirm the current process and processing time with the academic section.'
  },
  {
    key: 'library-update', type: 'announcements', icon: '✳', title: 'Library hours during examinations',
    course: 'Campus announcement', code: '',
    description: 'Information about revised study hours during the examination period.',
    location: 'Central library', source: 'Library office', due: '',
    detail: 'Check the current library notice for the examination-period schedule.',
    steps: ['Carry your student ID.', 'Check the library notice board for the current schedule.', 'Follow the library’s entry and borrowing rules.'],
    extra: 'For the latest opening and closing times, check with the library office.'
  },
  {
    key: 'os-record-format', type: 'academic', icon: '▤', title: 'Operating Systems: practical record format',
    course: 'Operating Systems', code: 'ISE302',
    description: 'Record structure, experiment write-up expectations and evaluation pointers.',
    location: 'Course portal · OS', source: 'Course faculty', due: '',
    detail: 'A guide to organising a practical record.',
    steps: ['Add the experiment number and title.', 'Include the objective, algorithm and source code.', 'Attach output screenshots and a short conclusion.', 'Follow the format shared by the course faculty.'],
    extra: 'Use the latest faculty-shared format.'
  },
  {
    key: 'elective-preferences', type: 'deadline', icon: '◷', title: 'Elective preference submission',
    course: 'Academic registration', code: '',
    description: 'Submit elective preferences using the academic portal.',
    location: 'ERP portal', source: 'Academic section', due: 'Upcoming',
    detail: 'Review elective descriptions and prerequisite requirements before submitting preferences.',
    steps: ['Review the elective descriptions.', 'Check prerequisite requirements.', 'Rank your preferences.', 'Submit and save the confirmation.'],
    extra: 'Check the academic portal for the current submission window.'
  },
  {
    key: 'fee-help', type: 'admin', icon: '☷', title: 'Who should I contact about a fee issue?',
    course: 'Accounts & fees', code: '',
    description: 'Route fee, receipt and payment-status questions to the appropriate office.',
    location: 'Accounts office · Admin block', source: 'Accounts office', due: '',
    detail: 'A routing guide for fee-related questions.',
    steps: ['Keep your transaction reference or receipt ready.', 'Contact the accounts office through the official channel.', 'Share only the minimum information needed to identify the payment.', 'Ask for an acknowledgement or ticket/reference number.'],
    extra: 'Contact the accounts office to confirm the right process for your query.'
  },
  {
    key: 'seminar-hall-b', type: 'places', icon: '⌖', title: 'Seminar Hall B',
    course: 'Campus facilities', code: '',
    description: 'Location information for project reviews and department events.',
    location: 'ISE block · 3rd floor', source: 'ISE department office', due: '',
    detail: 'Enter the ISE block, take the staircase or lift to the third floor and follow the corridor signs.',
    steps: ['Enter the ISE block.', 'Take the staircase or lift to the third floor.', 'Follow the corridor signs to Seminar Hall B.'],
    extra: 'Room bookings can change. Check the latest event notice before travelling.'
  },
  {
    key: 'faculty-iyer', type: 'people', icon: '♙', title: 'Prof. K. Iyer · Operating Systems',
    course: 'CSE Department', code: '', description: 'Faculty details and office location.',
    location: 'CSE block · Room 118', source: 'CSE department office', due: '',
    detail: 'For course-related questions, check the department channel for consultation arrangements.',
    steps: ['Check the department notice for availability.', 'Bring the relevant practical record or question.', 'Contact the department office if the schedule has changed.'],
    extra: 'Listed consultation: Wednesday, 11:00 AM–1:00 PM. Confirm availability with the department office before visiting.'
  },
  {
    key: 'faculty-nair', type: 'people', icon: '♙', title: 'Dr. P. Nair · Signals & Systems',
    course: 'ECE Department', code: '', description: 'Faculty details and office location.',
    location: 'ECE block · Room 310', source: 'ECE department office', due: '',
    detail: 'For course-related questions, check the department channel for consultation arrangements.',
    steps: ['Check the department notice for availability.', 'Bring the relevant course material or question.', 'Contact the department office if the schedule has changed.'],
    extra: 'Availability has not been confirmed. Check with the ECE department office before visiting.'
  },
  {
    key: 'faculty-das', type: 'people', icon: '♙', title: 'Ms. R. Das · Project coordination',
    course: 'ISE Department', code: '', description: 'Project coordination contact route and office location.',
    location: 'ISE block · Room 212', source: 'ISE department office', due: '',
    detail: 'For project coordination queries, prepare a concise summary of the issue and the action needed.',
    steps: ['Check the department channel for current availability.', 'Bring relevant project details.', 'Contact the department office if the schedule has changed.'],
    extra: 'Listed consultation: Thursday, 1:00–3:00 PM. Confirm availability with the department office before visiting.'
  },
  {
    key: 'computer-science-course', type: 'academic', icon: '▤', title: 'Design & Analysis of Algorithms',
    course: 'Design & Analysis of Algorithms', code: 'ISE206',
    description: 'Course space for briefs, rubrics, practical information and deadlines.',
    location: 'Course portal · DAA', source: 'Course faculty', due: '',
    detail: 'Use the course portal and faculty announcements as the source for current academic instructions.',
    steps: ['Review the current course outline.', 'Keep assignment requirements and due dates together.', 'Check the rubric before submission.'],
    extra: 'Course requirements should be confirmed with the course faculty.'
  }
];

async function initDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      year TEXT NOT NULL DEFAULT '1st year',
      department TEXT NOT NULL DEFAULT 'Other',
      section TEXT NOT NULL DEFAULT 'A',
      role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student','admin')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS campus_items (
      id BIGSERIAL PRIMARY KEY,
      seed_key TEXT UNIQUE,
      type TEXT NOT NULL CHECK (type IN ('academic','deadline','people','places','admin','announcements')),
      icon TEXT NOT NULL DEFAULT '✳',
      title TEXT NOT NULL,
      course TEXT NOT NULL DEFAULT '',
      code TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL,
      verified BOOLEAN NOT NULL DEFAULT FALSE,
      due TEXT NOT NULL DEFAULT '',
      detail TEXT NOT NULL DEFAULT '',
      steps JSONB NOT NULL DEFAULT '[]'::jsonb,
      extra TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published','pending','archived')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS student_actions (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_id BIGINT NOT NULL REFERENCES campus_items(id) ON DELETE CASCADE,
      completed BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(user_id, item_id)
    );
    CREATE TABLE IF NOT EXISTS information_reports (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_id BIGINT REFERENCES campus_items(id) ON DELETE SET NULL,
      entry_title TEXT NOT NULL,
      issue_type TEXT NOT NULL,
      notes TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewing','resolved','dismissed')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS campus_items_type_status_idx ON campus_items(type, status);
    CREATE INDEX IF NOT EXISTS campus_items_updated_idx ON campus_items(updated_at DESC);
    CREATE INDEX IF NOT EXISTS student_actions_user_idx ON student_actions(user_id, completed);
    CREATE INDEX IF NOT EXISTS information_reports_status_idx ON information_reports(status, created_at DESC);
  `);

  for (const item of seedItems) {
    await pool.query(
      `INSERT INTO campus_items (seed_key,type,icon,title,course,code,description,location,source,verified,due,detail,steps,extra,status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,FALSE,$10,$11,$12::jsonb,$13,'published')
       ON CONFLICT (seed_key) DO NOTHING`,
      [item.key,item.type,item.icon,item.title,item.course,item.code,item.description,item.location,item.source,item.due,item.detail,JSON.stringify(item.steps),item.extra]
    );
  }

  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  if (adminEmail && adminPassword) {
    if (adminPassword.length < 12) throw new Error('ADMIN_PASSWORD must be at least 12 characters.');
    const existing = await pool.query('SELECT id, role FROM users WHERE email=$1', [adminEmail]);
    if (existing.rowCount === 0) {
      const hash = await bcrypt.hash(adminPassword, 12);
      await pool.query(
        `INSERT INTO users (email,password_hash,name,role) VALUES ($1,$2,'CampusHub Admin','admin')`,
        [adminEmail, hash]
      );
      console.log(`Initial admin account created for ${adminEmail}`);
    } else if (existing.rows[0].role !== 'admin') {
      const hash = await bcrypt.hash(adminPassword, 12);
      await pool.query("UPDATE users SET password_hash=$1, role='admin', name=CASE WHEN name='' THEN 'CampusHub Admin' ELSE name END WHERE id=$2", [hash, existing.rows[0].id]);
      console.log(`Configured administrator access for ${adminEmail}`);
    }
  }
}

function requireAuth(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: 'Please sign in to continue.' });
  next();
}
function requireAdmin(req, res, next) {
  if (!req.session.user || req.session.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access is required.' });
  next();
}
function cleanText(value, max = 1000) {
  return String(value ?? '').trim().slice(0, max);
}
function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 180;
}
function userShape(row) {
  return { id: row.id, email: row.email, name: row.name, year: row.year, department: row.department, section: row.section, role: row.role };
}
function itemShape(row) {
  return {
    id: String(row.id), type: row.type, icon: row.icon, title: row.title, course: row.course,
    code: row.code, description: row.description, where: row.location, source: row.source,
    verified: row.verified, due: row.due, detail: row.detail,
    steps: Array.isArray(row.steps) ? row.steps : [], extra: row.extra,
    updated: new Date(row.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
    updatedAt: row.updated_at
  };
}
function reportShape(row) {
  return { id: String(row.id), itemId: row.item_id ? String(row.item_id) : null, entry: row.entry_title, type: row.issue_type, notes: row.notes, status: row.status, createdAt: row.created_at, reporter: row.reporter_name, email: row.reporter_email };
}

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch {
    res.status(503).json({ status: 'error', database: 'unavailable' });
  }
});

app.post('/api/auth/register', authLimiter, async (req, res, next) => {
  try {
    const name = cleanText(req.body.name, 80);
    const email = cleanText(req.body.email, 180).toLowerCase();
    const password = String(req.body.password || '');
    const year = cleanText(req.body.year, 20) || '1st year';
    const department = cleanText(req.body.department, 80) || 'Other';
    const section = cleanText(req.body.section, 10) || 'A';
    if (name.length < 2 || !validEmail(email) || password.length < 8 || password.length > 100) {
      return res.status(400).json({ error: 'Enter your name, a valid email, and a password with at least 8 characters.' });
    }
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      `INSERT INTO users (email,password_hash,name,year,department,section,role)
       VALUES ($1,$2,$3,$4,$5,$6,'student') RETURNING id,email,name,year,department,section,role`,
      [email,hash,name,year,department,section]
    );
    const newUser = userShape(result.rows[0]);
    req.session.regenerate(err => {
      if (err) return next(err);
      req.session.user = newUser;
      req.session.save(saveErr => saveErr ? next(saveErr) : res.status(201).json({ user: req.session.user }));
    });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'An account with this email already exists. Sign in instead.' });
    next(err);
  }
});

app.post('/api/auth/login', authLimiter, async (req, res, next) => {
  try {
    const email = cleanText(req.body.email, 180).toLowerCase();
    const password = String(req.body.password || '');
    const result = await pool.query('SELECT * FROM users WHERE email=$1', [email]);
    const user = result.rows[0];
    const valid = user ? await bcrypt.compare(password, user.password_hash) : false;
    if (!valid) return res.status(401).json({ error: 'Email or password is incorrect.' });
    req.session.regenerate(err => {
      if (err) return next(err);
      req.session.user = userShape(user);
      req.session.save(saveErr => saveErr ? next(saveErr) : res.json({ user: req.session.user }));
    });
  } catch (err) { next(err); }
});

app.post('/api/auth/logout', requireAuth, (req, res, next) => {
  req.session.destroy(err => {
    if (err) return next(err);
    res.clearCookie('campushub.sid', { httpOnly: true, secure: isProduction, sameSite: 'lax' });
    res.json({ ok: true });
  });
});

app.get('/api/auth/me', (req, res) => res.json({ user: req.session.user || null }));

app.get('/api/items', requireAuth, async (req, res, next) => {
  try {
    const q = cleanText(req.query.q, 200);
    const type = cleanText(req.query.type, 30);
    const params = [];
    let where = `status='published'`;
    if (type && type !== 'all') { params.push(type); where += ` AND type=$${params.length}`; }
    if (q) {
      params.push(`%${q}%`);
      const p = `$${params.length}`;
      where += ` AND (title ILIKE ${p} OR description ILIKE ${p} OR course ILIKE ${p} OR code ILIKE ${p} OR location ILIKE ${p} OR source ILIKE ${p} OR detail ILIKE ${p} OR extra ILIKE ${p} OR steps::text ILIKE ${p})`;
    }
    const result = await pool.query(`SELECT * FROM campus_items WHERE ${where} ORDER BY updated_at DESC, id`, params);
    res.json({ items: result.rows.map(itemShape) });
  } catch (err) { next(err); }
});

app.get('/api/actions', requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT a.id AS action_id,a.completed,a.created_at AS saved_at,i.*
       FROM student_actions a JOIN campus_items i ON i.id=a.item_id
       WHERE a.user_id=$1 AND i.status='published' ORDER BY a.completed,a.updated_at DESC`,
      [req.session.user.id]
    );
    res.json({ actions: result.rows.map(row => ({ actionId: String(row.action_id), done: row.completed, savedAt: row.saved_at, item: itemShape(row) })) });
  } catch (err) { next(err); }
});

app.post('/api/actions', requireAuth, writeLimiter, async (req, res, next) => {
  try {
    const itemId = Number(req.body.itemId);
    if (!Number.isSafeInteger(itemId) || itemId <= 0) return res.status(400).json({ error: 'Choose a valid information entry.' });
    const exists = await pool.query(`SELECT id FROM campus_items WHERE id=$1 AND status='published'`, [itemId]);
    if (!exists.rowCount) return res.status(404).json({ error: 'That information entry is no longer available.' });
    const result = await pool.query(
      `INSERT INTO student_actions (user_id,item_id) VALUES ($1,$2)
       ON CONFLICT (user_id,item_id) DO NOTHING RETURNING id`, [req.session.user.id,itemId]
    );
    res.status(result.rowCount ? 201 : 200).json({ ok: true, saved: true });
  } catch (err) { next(err); }
});

app.patch('/api/actions/:id', requireAuth, writeLimiter, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id)) return res.status(400).json({ error: 'Invalid action.' });
    const result = await pool.query(
      `UPDATE student_actions SET completed=$1,updated_at=NOW() WHERE id=$2 AND user_id=$3 RETURNING id`,
      [Boolean(req.body.completed),id,req.session.user.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Action not found.' });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

app.delete('/api/actions/:id', requireAuth, writeLimiter, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const result = await pool.query('DELETE FROM student_actions WHERE id=$1 AND user_id=$2 RETURNING id', [id,req.session.user.id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Action not found.' });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

app.delete('/api/actions/completed/all', requireAuth, writeLimiter, async (req, res, next) => {
  try {
    const result = await pool.query('DELETE FROM student_actions WHERE user_id=$1 AND completed=TRUE', [req.session.user.id]);
    res.json({ ok: true, removed: result.rowCount });
  } catch (err) { next(err); }
});

app.post('/api/reports', requireAuth, writeLimiter, async (req, res, next) => {
  try {
    const itemId = req.body.itemId ? Number(req.body.itemId) : null;
    const entry = cleanText(req.body.entry, 180);
    const issueType = cleanText(req.body.type, 80);
    const notes = cleanText(req.body.notes, 2000);
    if (entry.length < 2 || issueType.length < 3 || notes.length < 5) return res.status(400).json({ error: 'Add an entry, issue type and a little more context.' });
    if (itemId && !Number.isSafeInteger(itemId)) return res.status(400).json({ error: 'Invalid information entry.' });
    const result = await pool.query(
      `INSERT INTO information_reports (user_id,item_id,entry_title,issue_type,notes) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [req.session.user.id,itemId,entry,issueType,notes]
    );
    res.status(201).json({ ok: true, id: String(result.rows[0].id) });
  } catch (err) { next(err); }
});

app.put('/api/profile', requireAuth, writeLimiter, async (req, res, next) => {
  try {
    const name = cleanText(req.body.name, 80);
    const year = cleanText(req.body.year, 20);
    const department = cleanText(req.body.department, 80);
    const section = cleanText(req.body.section, 10);
    const years = ['1st year','2nd year','3rd year','4th year'];
    if (name.length < 2 || !years.includes(year) || !department || !section) return res.status(400).json({ error: 'Check the profile details and try again.' });
    const result = await pool.query(
      `UPDATE users SET name=$1,year=$2,department=$3,section=$4 WHERE id=$5
       RETURNING id,email,name,year,department,section,role`,
      [name,year,department,section,req.session.user.id]
    );
    req.session.user = userShape(result.rows[0]);
    res.json({ user: req.session.user });
  } catch (err) { next(err); }
});

app.get('/api/admin/reports', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT r.*,u.name AS reporter_name,u.email AS reporter_email FROM information_reports r
       JOIN users u ON u.id=r.user_id ORDER BY CASE r.status WHEN 'open' THEN 0 WHEN 'reviewing' THEN 1 ELSE 2 END,r.created_at DESC LIMIT 200`
    );
    res.json({ reports: result.rows.map(reportShape) });
  } catch (err) { next(err); }
});

app.patch('/api/admin/reports/:id', requireAuth, requireAdmin, writeLimiter, async (req, res, next) => {
  try {
    const status = cleanText(req.body.status, 20);
    if (!['open','reviewing','resolved','dismissed'].includes(status)) return res.status(400).json({ error: 'Invalid report status.' });
    const result = await pool.query('UPDATE information_reports SET status=$1,updated_at=NOW() WHERE id=$2 RETURNING id', [status,Number(req.params.id)]);
    if (!result.rowCount) return res.status(404).json({ error: 'Report not found.' });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

app.get('/api/admin/items', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const result = await pool.query(`SELECT * FROM campus_items WHERE status='published' ORDER BY verified,id`);
    res.json({ items: result.rows.map(itemShape) });
  } catch (err) { next(err); }
});

app.patch('/api/admin/items/:id/verify', requireAuth, requireAdmin, writeLimiter, async (req, res, next) => {
  try {
    const result = await pool.query('UPDATE campus_items SET verified=$1,updated_at=NOW() WHERE id=$2 AND status=\'published\' RETURNING id', [Boolean(req.body.verified),Number(req.params.id)]);
    if (!result.rowCount) return res.status(404).json({ error: 'Information entry not found.' });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

app.put('/api/admin/items/:id', requireAuth, requireAdmin, writeLimiter, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const type = cleanText(req.body.type, 30);
    const allowed = ['academic','deadline','people','places','admin','announcements'];
    const title = cleanText(req.body.title, 180);
    const description = cleanText(req.body.description, 1200);
    const source = cleanText(req.body.source, 180);
    const course = cleanText(req.body.course, 120);
    const code = cleanText(req.body.code, 40);
    const location = cleanText(req.body.location, 180);
    const due = cleanText(req.body.due, 80);
    const detail = cleanText(req.body.detail, 2000);
    const extra = cleanText(req.body.extra, 1000);
    const steps = Array.isArray(req.body.steps) ? req.body.steps.map(x => cleanText(x,300)).filter(Boolean).slice(0,12) : [];
    if (!Number.isSafeInteger(id) || !allowed.includes(type) || title.length < 3 || description.length < 5 || source.length < 2) {
      return res.status(400).json({ error: 'Complete the category, title, description and source fields.' });
    }
    const icon = ({academic:'▤',deadline:'◷',people:'♙',places:'⌖',admin:'☷',announcements:'✳'})[type];
    const result = await pool.query(
      `UPDATE campus_items SET type=$1,icon=$2,title=$3,course=$4,code=$5,description=$6,location=$7,source=$8,
       verified=$9,due=$10,detail=$11,steps=$12::jsonb,extra=$13,updated_at=NOW()
       WHERE id=$14 AND status='published' RETURNING *`,
      [type,icon,title,course,code,description,location,source,Boolean(req.body.verified),due,detail,JSON.stringify(steps),extra,id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Information entry not found.' });
    res.json({ item: itemShape(result.rows[0]) });
  } catch (err) { next(err); }
});

app.delete('/api/admin/items/:id', requireAuth, requireAdmin, writeLimiter, async (req, res, next) => {
  try {
    const result = await pool.query(
      `UPDATE campus_items SET status='archived',updated_at=NOW() WHERE id=$1 AND status='published' RETURNING id`,
      [Number(req.params.id)]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Information entry not found.' });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

app.post('/api/admin/items', requireAuth, requireAdmin, writeLimiter, async (req, res, next) => {
  try {
    const type = cleanText(req.body.type, 30);
    const allowed = ['academic','deadline','people','places','admin','announcements'];
    const title = cleanText(req.body.title, 180);
    const description = cleanText(req.body.description, 1200);
    const source = cleanText(req.body.source, 180);
    const course = cleanText(req.body.course, 120);
    const code = cleanText(req.body.code, 40);
    const location = cleanText(req.body.location, 180);
    const detail = cleanText(req.body.detail, 2000);
    const steps = Array.isArray(req.body.steps) ? req.body.steps.map(x => cleanText(x,300)).filter(Boolean).slice(0,12) : [];
    if (!allowed.includes(type) || title.length < 3 || description.length < 5 || source.length < 2) return res.status(400).json({ error: 'Complete the category, title, description and source fields.' });
    const icon = ({academic:'▤',deadline:'◷',people:'♙',places:'⌖',admin:'☷',announcements:'✳'})[type];
    const result = await pool.query(
      `INSERT INTO campus_items (type,icon,title,course,code,description,location,source,verified,due,detail,steps,extra,status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,FALSE,'',$9,$10::jsonb,'','published') RETURNING *`,
      [type,icon,title,course,code,description,location,source,detail,JSON.stringify(steps)]
    );
    res.status(201).json({ item: itemShape(result.rows[0]) });
  } catch (err) { next(err); }
});

app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'], maxAge: isProduction ? '1h' : 0, setHeaders: (res, filePath) => { if (filePath.endsWith('.html') || filePath.endsWith('app.js')) res.setHeader('Cache-Control', 'no-cache'); } }));
app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'API route not found.' });
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(404).end();
  res.sendFile(path.join(__dirname, 'public', 'index.html'), err => { if (err) next(err); });
});

app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  if (err.code === '23505') return res.status(409).json({ error: 'That record already exists.' });
  res.status(500).json({ error: isProduction ? 'Something went wrong. Please try again.' : err.message });
});

initDatabase().then(() => {
  app.listen(port, () => console.log(`CampusHub listening on ${port}`));
}).catch(err => {
  console.error('CampusHub could not start:', err);
  process.exit(1);
});

process.on('SIGTERM', async () => {
  await pool.end();
  process.exit(0);
});
