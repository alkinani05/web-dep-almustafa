const express = require('express');
const http = require('http');
const { WebSocketServer, WebSocket } = require('ws');
const Docker = require('dockerode');
const cors = require('cors');
const crypto = require('crypto');
const { Pool } = require('pg');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// ─── Configuration ───────────────────────────────────────────────────────────

const PORT = 4500;
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const JWT_EXPIRES_IN = '24h';
const IMAGE = 'sql-lab:latest';
const MAX_SESSIONS = 50;
const SESSION_TIMEOUT = 30 * 60 * 1000; // 30 minutes
const UPLOAD_DIR = path.join(__dirname, 'uploads');

// Ensure uploads directory exists
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// ─── PostgreSQL Pool ─────────────────────────────────────────────────────────

const pool = new Pool({
  host: process.env.PG_HOST || '127.0.0.1',
  port: parseInt(process.env.PG_PORT || '5432'),
  database: process.env.PG_DATABASE || 'exam_system',
  user: process.env.PG_USER,
  password: process.env.PG_PASSWORD,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});

pool.on('error', (err) => {
  console.error('[db] Unexpected pool error:', err.message);
});

// ─── Express App Setup ───────────────────────────────────────────────────────

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });
const docker = new Docker({ socketPath: '/var/run/docker.sock' });

// Active Docker sessions: sessionId -> { container, createdAt }
const dockerSessions = new Map();

app.use(cors({
  origin: true,
  credentials: true
}));
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());
app.use('/uploads', express.static(UPLOAD_DIR));

// ─── Multer for file uploads ─────────────────────────────────────────────────

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const uniqueName = Date.now() + '-' + crypto.randomBytes(4).toString('hex') + path.extname(file.originalname);
    cb(null, uniqueName);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
  fileFilter: (req, file, cb) => {
    const allowed = ['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.txt', '.zip', '.png', '.jpg', '.jpeg', '.gif'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('File type not allowed'));
    }
  }
});

// ─── JWT Auth Middleware ─────────────────────────────────────────────────────

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : req.cookies?.token;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
}

// Optional auth - sets req.user if token present but doesn't block
function optionalAuth(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : req.cookies?.token;
  if (token) {
    try {
      req.user = jwt.verify(token, JWT_SECRET);
    } catch {}
  }
  next();
}

// ─── Health Check ────────────────────────────────────────────────────────────

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', sessions: dockerSessions.size, db: 'connected' });
  } catch {
    res.json({ status: 'degraded', sessions: dockerSessions.size, db: 'disconnected' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// AUTH ROUTES
// ═════════════════════════════════════════════════════════════════════════════

app.post('/api/auth/login', async (req, res) => {
  const { id, username, password } = req.body;
  const userId = id || username;

  if (!userId || !password) {
    return res.status(400).json({ error: 'ID/username and password are required' });
  }

  try {
    const { rows } = await pool.query('SELECT id, name, role, password FROM users WHERE UPPER(id) = UPPER($1)', [userId]);
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = rows[0];
    const validPassword = await bcrypt.compare(password.toUpperCase(), user.password);
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Update last_login
    await pool.query('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = $1', [user.id]);

    const tokenPayload = { id: user.id, name: user.name, role: user.role };
    const token = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

    // Store session in DB
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    try {
      await pool.query(
        'INSERT INTO sessions (user_id, token, ip_address, user_agent, expires_at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (token) DO UPDATE SET is_valid = true, expires_at = $5',
        [user.id, token, req.ip, req.headers['user-agent'], expiresAt]
      );
    } catch (e) { /* non-critical */ }

    res.json({
      token,
      user: { id: user.id, name: user.name, role: user.role }
    });
  } catch (err) {
    console.error('[auth] Login error:', err.message);
    res.status(500).json({ error: 'Login failed' });
  }
});

app.post('/api/auth/logout', authenticateToken, async (req, res) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : req.cookies?.token;
    if (token) {
      await pool.query('UPDATE sessions SET is_valid = false WHERE token = $1', [token]);
    }
    res.json({ message: 'Logged out successfully' });
  } catch (err) {
    console.error('[auth] Logout error:', err.message);
    res.status(500).json({ error: 'Logout failed' });
  }
});

app.get('/api/auth/me', authenticateToken, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT id, name, role, created_at, last_login FROM users WHERE id = $1', [req.user.id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    console.error('[auth] Me error:', err.message);
    res.status(500).json({ error: 'Failed to get user info' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// DASHBOARD STATS ROUTE
// ═════════════════════════════════════════════════════════════════════════════

app.get('/api/dashboard/stats', authenticateToken, async (req, res) => {
  try {
    if (req.user.role === 'doctor') {
      // Student count
      const { rows: countRows } = await pool.query("SELECT COUNT(*) as count FROM users WHERE role = 'student'");
      const studentCount = parseInt(countRows[0].count);

      // Attendance rate
      const { rows: attRows } = await pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'present') as present,
          COUNT(*) FILTER (WHERE status = 'absent') as absent,
          COUNT(*) FILTER (WHERE status = 'late') as late
        FROM attendance_records
      `);
      const attendanceRate = {
        present: parseInt(attRows[0].present) || 0,
        absent: parseInt(attRows[0].absent) || 0,
        late: parseInt(attRows[0].late) || 0
      };

      // Marks distribution (grade ranges)
      const { rows: marksRows } = await pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE percentage >= 90) as excellent,
          COUNT(*) FILTER (WHERE percentage >= 80 AND percentage < 90) as very_good,
          COUNT(*) FILTER (WHERE percentage >= 70 AND percentage < 80) as good,
          COUNT(*) FILTER (WHERE percentage >= 60 AND percentage < 70) as pass,
          COUNT(*) FILTER (WHERE percentage < 60) as fail
        FROM student_marks
      `);
      const marksDistribution = {
        excellent: parseInt(marksRows[0].excellent) || 0,
        very_good: parseInt(marksRows[0].very_good) || 0,
        good: parseInt(marksRows[0].good) || 0,
        pass: parseInt(marksRows[0].pass) || 0,
        fail: parseInt(marksRows[0].fail) || 0
      };

      // Exam average
      const { rows: examAvgRows } = await pool.query('SELECT COALESCE(AVG(percentage), 0) as avg FROM exam_results');
      const examAverage = parseFloat(parseFloat(examAvgRows[0].avg).toFixed(2));

      // Recent logins (last 5 students)
      const { rows: recentLogins } = await pool.query(`
        SELECT id, name, last_login FROM users
        WHERE role = 'student' AND last_login IS NOT NULL
        ORDER BY last_login DESC LIMIT 5
      `);

      // Average marks
      const { rows: avgMarksRows } = await pool.query(`
        SELECT COALESCE(AVG(total), 0) as avg FROM (
          SELECT student_id, SUM(mark) as total
          FROM student_marks GROUP BY student_id
        ) t
      `);
      const avgMarks = parseFloat(parseFloat(avgMarksRows[0].avg).toFixed(2));

      // Announcement count
      const { rows: annRows } = await pool.query('SELECT COUNT(*) as count FROM announcements');
      const announcementCount = parseInt(annRows[0].count);

      // Material count
      const { rows: matRows } = await pool.query('SELECT COUNT(*) as count FROM materials');
      const materialCount = parseInt(matRows[0].count);

      // Weekly marks average
      let weeklyMarksAvg = 0;
      try {
        const { rows: wmRows } = await pool.query(`
          SELECT COALESCE(AVG(total), 0) as avg FROM (
            SELECT student_id, SUM(mark) as total FROM weekly_marks GROUP BY student_id
          ) t
        `);
        weeklyMarksAvg = parseFloat(parseFloat(wmRows[0].avg).toFixed(1));
      } catch (e) { /* table may not exist */ }

      res.json({
        studentCount,
        attendanceStats: attendanceRate,
        avgMarks,
        marksDistribution,
        examAverage,
        recentLogins,
        announcementCount,
        materialCount,
        weeklyMarksAvg
      });

    } else {
      // Student dashboard
      const studentId = req.user.id;

      // Attendance
      const { rows: attRows } = await pool.query(`
        SELECT
          COUNT(*) as total,
          COUNT(*) FILTER (WHERE status = 'present') as present,
          COUNT(*) FILTER (WHERE status = 'absent') as absent,
          COUNT(*) FILTER (WHERE status = 'late') as late
        FROM attendance_records
        WHERE student_id = $1
      `, [studentId]);
      const total = parseInt(attRows[0].total) || 0;
      const attendance = {
        present: parseInt(attRows[0].present) || 0,
        absent: parseInt(attRows[0].absent) || 0,
        late: parseInt(attRows[0].late) || 0,
        total,
        rate: total > 0 ? parseFloat(((parseInt(attRows[0].present) / total) * 100).toFixed(2)) : 0
      };

      // Marks
      const { rows: marks } = await pool.query(
        'SELECT * FROM student_marks WHERE student_id = $1 ORDER BY mark_type',
        [studentId]
      );

      // Exam results
      const { rows: examResults } = await pool.query(`
        SELECT er.*, e.title as exam_title
        FROM exam_results er
        LEFT JOIN exams e ON e.id = er.exam_id
        WHERE er.student_id = $1
        ORDER BY er.submitted_at DESC
      `, [studentId]);

      // Recent announcements (last 3)
      const { rows: recentAnnouncements } = await pool.query(
        'SELECT * FROM announcements WHERE is_visible = true ORDER BY created_at DESC LIMIT 3'
      );

      // Weekly marks
      let weeklyMarks = { weeks: [], total: 0, maxTotal: 50 };
      try {
        const { rows: weekRows } = await pool.query(
          'SELECT week_number, mark, notes, updated_at FROM weekly_marks WHERE student_id = $1 ORDER BY week_number',
          [studentId]
        );
        weeklyMarks = {
          weeks: weekRows,
          total: weekRows.reduce((sum, r) => sum + (parseFloat(r.mark) || 0), 0),
          maxTotal: 50
        };
      } catch (e) {
        // Table may not exist yet
      }

      res.json({
        attendance,
        marks,
        examResults,
        recentAnnouncements,
        weeklyMarks
      });
    }
  } catch (err) {
    console.error('[dashboard] Stats error:', err.message);
    res.status(500).json({ error: 'Failed to fetch dashboard stats' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// STUDENTS ROUTES
// ═════════════════════════════════════════════════════════════════════════════

app.get('/api/students', authenticateToken, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT id, name, role, created_at, last_login FROM users WHERE role = 'student' ORDER BY id"
    );
    res.json(rows);
  } catch (err) {
    console.error('[students] List error:', err.message);
    res.status(500).json({ error: 'Failed to fetch students' });
  }
});

// ─── Students Overview (aggregated) - MUST be before :id route ───────────────

app.get('/api/students/overview', authenticateToken, requireRole('doctor'), async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT
        u.id,
        u.name,
        u.last_login,
        COALESCE(att.total, 0) as total_classes,
        COALESCE(att.present, 0) as present_count,
        CASE WHEN COALESCE(att.total, 0) > 0
          THEN ROUND((att.present::numeric / att.total) * 100, 2)
          ELSE 0
        END as attendance_rate,
        COALESCE(mk.total_marks, 0) as total_marks,
        COALESCE(wm.weekly_total, 0) as weekly_total
      FROM users u
      LEFT JOIN (
        SELECT student_id,
          COUNT(*) as total,
          COUNT(*) FILTER (WHERE status = 'present') as present
        FROM attendance_records
        GROUP BY student_id
      ) att ON att.student_id = u.id
      LEFT JOIN (
        SELECT student_id, SUM(mark) as total_marks
        FROM student_marks
        GROUP BY student_id
      ) mk ON mk.student_id = u.id
      LEFT JOIN (
        SELECT student_id, SUM(mark) as weekly_total
        FROM weekly_marks
        GROUP BY student_id
      ) wm ON wm.student_id = u.id
      WHERE u.role = 'student'
      ORDER BY u.id
    `);
    res.json(rows);
  } catch (err) {
    console.error('[students] Overview error:', err.message);
    res.status(500).json({ error: 'Failed to fetch students overview' });
  }
});

app.get('/api/students/:id', authenticateToken, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT id, name, role, created_at, last_login FROM users WHERE id = $1 AND role = 'student'",
      [req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Student not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    console.error('[students] Get error:', err.message);
    res.status(500).json({ error: 'Failed to fetch student' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// ANNOUNCEMENTS ROUTES
// ═════════════════════════════════════════════════════════════════════════════

app.get('/api/announcements', authenticateToken, async (req, res) => {
  try {
    let query, params;
    if (req.user.role === 'doctor') {
      query = 'SELECT * FROM announcements ORDER BY is_pinned DESC, created_at DESC';
      params = [];
    } else {
      query = 'SELECT * FROM announcements WHERE is_visible = true ORDER BY is_pinned DESC, created_at DESC';
      params = [];
    }
    const { rows } = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    console.error('[announcements] List error:', err.message);
    res.status(500).json({ error: 'Failed to fetch announcements' });
  }
});

app.post('/api/announcements', authenticateToken, requireRole('doctor'), async (req, res) => {
  const { title, content, type, is_pinned, is_visible } = req.body;
  if (!title || !content) {
    return res.status(400).json({ error: 'Title and content are required' });
  }

  // Map 'important' to 'error' - DB allows only ['info','warning','success','error']
  const mappedType = type === 'important' ? 'error' : (type || 'info');

  try {
    const { rows } = await pool.query(
      `INSERT INTO announcements (title, content, type, is_pinned, is_visible, created_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [title, content, mappedType, is_pinned || false, is_visible !== false, req.user.id]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    console.error('[announcements] Create error:', err.message);
    res.status(500).json({ error: 'Failed to create announcement' });
  }
});

app.put('/api/announcements/:id', authenticateToken, requireRole('doctor'), async (req, res) => {
  const { title, content, type, is_pinned, is_visible } = req.body;

  // Map 'important' to 'error' - DB allows only ['info','warning','success','error']
  const mappedType = type === 'important' ? 'error' : type;

  try {
    const { rows } = await pool.query(
      `UPDATE announcements SET
        title = COALESCE($1, title),
        content = COALESCE($2, content),
        type = COALESCE($3, type),
        is_pinned = COALESCE($4, is_pinned),
        is_visible = COALESCE($5, is_visible)
      WHERE id = $6 RETURNING *`,
      [title, content, mappedType, is_pinned, is_visible, req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Announcement not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    console.error('[announcements] Update error:', err.message);
    res.status(500).json({ error: 'Failed to update announcement' });
  }
});

app.delete('/api/announcements/:id', authenticateToken, requireRole('doctor'), async (req, res) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM announcements WHERE id = $1', [req.params.id]);
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Announcement not found' });
    }
    res.json({ message: 'Announcement deleted' });
  } catch (err) {
    console.error('[announcements] Delete error:', err.message);
    res.status(500).json({ error: 'Failed to delete announcement' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// MATERIALS ROUTES
// ═════════════════════════════════════════════════════════════════════════════

app.get('/api/materials', authenticateToken, async (req, res) => {
  try {
    let query;
    if (req.user.role === 'doctor') {
      query = 'SELECT * FROM materials ORDER BY uploaded_at DESC';
    } else {
      query = 'SELECT * FROM materials WHERE is_visible = true ORDER BY uploaded_at DESC';
    }
    const { rows } = await pool.query(query);
    res.json(rows);
  } catch (err) {
    console.error('[materials] List error:', err.message);
    res.status(500).json({ error: 'Failed to fetch materials' });
  }
});

app.post('/api/materials', authenticateToken, requireRole('doctor'), (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: 'File too large. Maximum size is 50MB.' });
      }
      return res.status(400).json({ error: 'Upload error: ' + err.message });
    } else if (err) {
      return res.status(400).json({ error: err.message });
    }
    next();
  });
}, async (req, res) => {
  const { title, description, type, url, is_visible } = req.body;
  if (!title || !type) {
    return res.status(400).json({ error: 'Title and type are required' });
  }

  try {
    let fileUrl = url || '';
    let filePath = null;
    let fileSize = null;

    if (req.file) {
      fileUrl = '/uploads/' + req.file.filename;
      filePath = req.file.path;
      fileSize = req.file.size;
    }

    if (!fileUrl) {
      return res.status(400).json({ error: 'Either a file or URL is required' });
    }

    const { rows } = await pool.query(
      `INSERT INTO materials (title, description, type, url, file_path, file_size, uploaded_by, is_visible)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [title, description || null, type, fileUrl, filePath, fileSize, req.user.id, is_visible !== false]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    console.error('[materials] Create error:', err.message);
    res.status(500).json({ error: 'Failed to create material' });
  }
});

app.put('/api/materials/:id', authenticateToken, requireRole('doctor'), async (req, res) => {
  const { title, description, type, url, is_visible } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE materials SET
        title = COALESCE($1, title),
        description = COALESCE($2, description),
        type = COALESCE($3, type),
        url = COALESCE($4, url),
        is_visible = COALESCE($5, is_visible)
      WHERE id = $6 RETURNING *`,
      [title, description, type, url, is_visible, req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Material not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    console.error('[materials] Update error:', err.message);
    res.status(500).json({ error: 'Failed to update material' });
  }
});

app.delete('/api/materials/:id', authenticateToken, requireRole('doctor'), async (req, res) => {
  try {
    // Get file path before deleting
    const { rows } = await pool.query('SELECT file_path FROM materials WHERE id = $1', [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Material not found' });
    }

    // Delete the file if it exists on disk
    if (rows[0].file_path && fs.existsSync(rows[0].file_path)) {
      fs.unlinkSync(rows[0].file_path);
    }

    await pool.query('DELETE FROM materials WHERE id = $1', [req.params.id]);
    res.json({ message: 'Material deleted' });
  } catch (err) {
    console.error('[materials] Delete error:', err.message);
    res.status(500).json({ error: 'Failed to delete material' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// ATTENDANCE ROUTES
// ═════════════════════════════════════════════════════════════════════════════

app.get('/api/attendance/student/:id', authenticateToken, async (req, res) => {
  // Students can only view their own attendance
  if (req.user.role === 'student' && req.user.id !== req.params.id) {
    return res.status(403).json({ error: 'Access denied' });
  }

  try {
    const { rows } = await pool.query(`
      SELECT a.id, a.date, a.type, ar.status
      FROM attendance_records ar
      JOIN attendance a ON a.id = ar.attendance_id
      WHERE ar.student_id = $1
      ORDER BY a.date DESC
    `, [req.params.id]);
    res.json(rows);
  } catch (err) {
    console.error('[attendance] Student error:', err.message);
    res.status(500).json({ error: 'Failed to fetch student attendance' });
  }
});

app.get('/api/attendance', authenticateToken, async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT a.*,
        (SELECT json_agg(json_build_object(
          'id', ar.id, 'student_id', ar.student_id, 'status', ar.status
        )) FROM attendance_records ar WHERE ar.attendance_id = a.id) AS records
      FROM attendance a
      ORDER BY a.date DESC
    `);
    res.json(rows);
  } catch (err) {
    console.error('[attendance] List error:', err.message);
    res.status(500).json({ error: 'Failed to fetch attendance' });
  }
});

app.get('/api/attendance/:id', authenticateToken, async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT a.*,
        (SELECT json_agg(json_build_object(
          'id', ar.id, 'student_id', ar.student_id, 'status', ar.status
        )) FROM attendance_records ar WHERE ar.attendance_id = a.id) AS records
      FROM attendance a WHERE a.id = $1
    `, [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Attendance record not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    console.error('[attendance] Get error:', err.message);
    res.status(500).json({ error: 'Failed to fetch attendance record' });
  }
});

app.post('/api/attendance', authenticateToken, requireRole('doctor'), async (req, res) => {
  const { date, type, records } = req.body;
  if (!date || !type || !Array.isArray(records)) {
    return res.status(400).json({ error: 'Date, type, and records array are required' });
  }

  // Map 'lecture' to 'theory' - DB constraint only allows 'theory' and 'lab'
  const mappedType = type === 'lecture' ? 'theory' : type;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: attendanceRows } = await client.query(
      'INSERT INTO attendance (date, type, created_by) VALUES ($1, $2, $3) RETURNING *',
      [date, mappedType, req.user.id]
    );
    const attendance = attendanceRows[0];

    for (const record of records) {
      await client.query(
        'INSERT INTO attendance_records (attendance_id, student_id, status) VALUES ($1, $2, $3)',
        [attendance.id, record.student_id, record.status]
      );
    }

    await client.query('COMMIT');

    // Fetch the complete record with records
    const { rows: result } = await pool.query(`
      SELECT a.*,
        (SELECT json_agg(json_build_object(
          'id', ar.id, 'student_id', ar.student_id, 'status', ar.status
        )) FROM attendance_records ar WHERE ar.attendance_id = a.id) AS records
      FROM attendance a WHERE a.id = $1
    `, [attendance.id]);

    res.status(201).json(result[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Attendance record for this date and type already exists' });
    }
    console.error('[attendance] Create error:', err.message);
    res.status(500).json({ error: 'Failed to create attendance record' });
  } finally {
    client.release();
  }
});

app.put('/api/attendance/:id', authenticateToken, requireRole('doctor'), async (req, res) => {
  const { records } = req.body;
  if (!Array.isArray(records)) {
    return res.status(400).json({ error: 'Records array is required' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Verify the attendance record exists before modifying
    const { rows: existCheck } = await client.query('SELECT id FROM attendance WHERE id = $1', [req.params.id]);
    if (existCheck.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Attendance record not found' });
    }

    // Delete old records and insert new ones
    await client.query('DELETE FROM attendance_records WHERE attendance_id = $1', [req.params.id]);

    for (const record of records) {
      await client.query(
        'INSERT INTO attendance_records (attendance_id, student_id, status) VALUES ($1, $2, $3)',
        [req.params.id, record.student_id, record.status]
      );
    }

    await client.query('COMMIT');

    // Fetch updated record
    const { rows } = await pool.query(`
      SELECT a.*,
        (SELECT json_agg(json_build_object(
          'id', ar.id, 'student_id', ar.student_id, 'status', ar.status
        )) FROM attendance_records ar WHERE ar.attendance_id = a.id) AS records
      FROM attendance a WHERE a.id = $1
    `, [req.params.id]);

    res.json(rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[attendance] Update error:', err.message);
    res.status(500).json({ error: 'Failed to update attendance record' });
  } finally {
    client.release();
  }
});

app.delete('/api/attendance/:id', authenticateToken, requireRole('doctor'), async (req, res) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM attendance WHERE id = $1', [req.params.id]);
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Attendance record not found' });
    }
    res.json({ message: 'Attendance record deleted' });
  } catch (err) {
    console.error('[attendance] Delete error:', err.message);
    res.status(500).json({ error: 'Failed to delete attendance record' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// EXAMS ROUTES
// ═════════════════════════════════════════════════════════════════════════════

app.get('/api/exams', authenticateToken, async (req, res) => {
  try {
    let query;
    if (req.user.role === 'doctor') {
      query = 'SELECT * FROM exams ORDER BY created_at DESC';
    } else {
      query = 'SELECT id, title, description, duration, total_points, is_active, start_time, end_time, created_at FROM exams WHERE is_active = true ORDER BY created_at DESC';
    }
    const { rows } = await pool.query(query);
    res.json(rows);
  } catch (err) {
    console.error('[exams] List error:', err.message);
    res.status(500).json({ error: 'Failed to fetch exams' });
  }
});

app.get('/api/exams/:id', authenticateToken, async (req, res) => {
  try {
    const { rows: examRows } = await pool.query('SELECT * FROM exams WHERE id = $1', [req.params.id]);
    if (examRows.length === 0) {
      return res.status(404).json({ error: 'Exam not found' });
    }

    const exam = examRows[0];

    // Students can only see active exams
    if (req.user.role === 'student' && !exam.is_active) {
      return res.status(404).json({ error: 'Exam not found' });
    }

    // Fetch questions
    const { rows: questions } = await pool.query(
      'SELECT * FROM exam_questions WHERE exam_id = $1 ORDER BY order_index',
      [req.params.id]
    );

    // For students, hide correct answers
    if (req.user.role === 'student') {
      questions.forEach(q => { delete q.correct_answer; });
    }

    exam.questions = questions;
    res.json(exam);
  } catch (err) {
    console.error('[exams] Get error:', err.message);
    res.status(500).json({ error: 'Failed to fetch exam' });
  }
});

app.post('/api/exams', authenticateToken, requireRole('doctor'), async (req, res) => {
  const { title, description, duration, total_points, is_active, start_time, end_time, settings, questions } = req.body;
  if (!title || !duration || !total_points) {
    return res.status(400).json({ error: 'Title, duration, and total_points are required' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: examRows } = await client.query(
      `INSERT INTO exams (title, description, duration, total_points, is_active, start_time, end_time, created_by, settings)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [title, description, duration, total_points, is_active || false, start_time || null, end_time || null, req.user.id, settings ? JSON.stringify(settings) : null]
    );
    const exam = examRows[0];

    if (Array.isArray(questions)) {
      for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        await client.query(
          `INSERT INTO exam_questions (exam_id, question_text, question_type, points, options, correct_answer, order_index, metadata)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [exam.id, q.question_text, q.question_type, q.points, q.options ? JSON.stringify(q.options) : null, q.correct_answer, q.order_index || i + 1, q.metadata ? JSON.stringify(q.metadata) : null]
        );
      }
    }

    await client.query('COMMIT');

    // Fetch complete exam with questions
    const { rows: questions2 } = await pool.query(
      'SELECT * FROM exam_questions WHERE exam_id = $1 ORDER BY order_index', [exam.id]
    );
    exam.questions = questions2;

    res.status(201).json(exam);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[exams] Create error:', err.message);
    res.status(500).json({ error: 'Failed to create exam' });
  } finally {
    client.release();
  }
});

app.put('/api/exams/:id', authenticateToken, requireRole('doctor'), async (req, res) => {
  const { title, description, duration, total_points, is_active, start_time, end_time, settings, questions } = req.body;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `UPDATE exams SET
        title = COALESCE($1, title),
        description = COALESCE($2, description),
        duration = COALESCE($3, duration),
        total_points = COALESCE($4, total_points),
        is_active = COALESCE($5, is_active),
        start_time = COALESCE($6, start_time),
        end_time = COALESCE($7, end_time),
        settings = COALESCE($8, settings)
      WHERE id = $9 RETURNING *`,
      [title, description, duration, total_points, is_active, start_time, end_time, settings ? JSON.stringify(settings) : null, req.params.id]
    );

    if (rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Exam not found' });
    }

    // Update questions if provided
    if (Array.isArray(questions)) {
      await client.query('DELETE FROM exam_questions WHERE exam_id = $1', [req.params.id]);
      for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        await client.query(
          `INSERT INTO exam_questions (exam_id, question_text, question_type, points, options, correct_answer, order_index, metadata)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [req.params.id, q.question_text, q.question_type, q.points, q.options ? JSON.stringify(q.options) : null, q.correct_answer, q.order_index || i + 1, q.metadata ? JSON.stringify(q.metadata) : null]
        );
      }
    }

    await client.query('COMMIT');

    const exam = rows[0];
    const { rows: qRows } = await pool.query(
      'SELECT * FROM exam_questions WHERE exam_id = $1 ORDER BY order_index', [req.params.id]
    );
    exam.questions = qRows;
    res.json(exam);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[exams] Update error:', err.message);
    res.status(500).json({ error: 'Failed to update exam' });
  } finally {
    client.release();
  }
});

app.delete('/api/exams/:id', authenticateToken, requireRole('doctor'), async (req, res) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM exams WHERE id = $1', [req.params.id]);
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Exam not found' });
    }
    res.json({ message: 'Exam deleted' });
  } catch (err) {
    console.error('[exams] Delete error:', err.message);
    res.status(500).json({ error: 'Failed to delete exam' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// EXAM RESULTS ROUTES
// ═════════════════════════════════════════════════════════════════════════════

app.get('/api/exam-results', authenticateToken, async (req, res) => {
  try {
    let query, params;
    if (req.user.role === 'doctor') {
      query = `SELECT er.*, u.name as student_name, e.title as exam_title
               FROM exam_results er
               LEFT JOIN users u ON u.id = er.student_id
               LEFT JOIN exams e ON e.id = er.exam_id
               ORDER BY er.submitted_at DESC`;
      params = [];
    } else {
      query = `SELECT er.*, e.title as exam_title
               FROM exam_results er
               LEFT JOIN exams e ON e.id = er.exam_id
               WHERE er.student_id = $1
               ORDER BY er.submitted_at DESC`;
      params = [req.user.id];
    }
    const { rows } = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    console.error('[exam-results] List error:', err.message);
    res.status(500).json({ error: 'Failed to fetch exam results' });
  }
});

app.get('/api/exam-results/student/:id', authenticateToken, async (req, res) => {
  if (req.user.role === 'student' && req.user.id !== req.params.id) {
    return res.status(403).json({ error: 'Access denied' });
  }

  try {
    const { rows } = await pool.query(`
      SELECT er.*, e.title as exam_title
      FROM exam_results er
      LEFT JOIN exams e ON e.id = er.exam_id
      WHERE er.student_id = $1
      ORDER BY er.submitted_at DESC
    `, [req.params.id]);
    res.json(rows);
  } catch (err) {
    console.error('[exam-results] Student error:', err.message);
    res.status(500).json({ error: 'Failed to fetch student exam results' });
  }
});

app.get('/api/exam-results/exam/:examId', authenticateToken, requireRole('doctor'), async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT er.*, u.name as student_name
      FROM exam_results er
      LEFT JOIN users u ON u.id = er.student_id
      WHERE er.exam_id = $1
      ORDER BY er.percentage DESC
    `, [req.params.examId]);
    res.json(rows);
  } catch (err) {
    console.error('[exam-results] Exam error:', err.message);
    res.status(500).json({ error: 'Failed to fetch exam results' });
  }
});

app.post('/api/exam-results', authenticateToken, async (req, res) => {
  const { exam_id, answers, score, total_points, percentage, time_spent } = req.body;
  if (!exam_id || !answers || score === undefined || !total_points || percentage === undefined) {
    return res.status(400).json({ error: 'exam_id, answers, score, total_points, and percentage are required' });
  }

  const studentId = req.user.role === 'student' ? req.user.id : req.body.student_id;
  if (!studentId) {
    return res.status(400).json({ error: 'student_id is required' });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO exam_results (exam_id, student_id, answers, score, total_points, percentage, time_spent)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [exam_id, studentId, JSON.stringify(answers), score, total_points, percentage, time_spent || null]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Student has already submitted results for this exam' });
    }
    console.error('[exam-results] Create error:', err.message);
    res.status(500).json({ error: 'Failed to submit exam results' });
  }
});

app.put('/api/exam-results/:id', authenticateToken, requireRole('doctor'), async (req, res) => {
  const { score, percentage, graded_at } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE exam_results SET
        score = COALESCE($1, score),
        percentage = COALESCE($2, percentage),
        graded_at = COALESCE($3, CURRENT_TIMESTAMP),
        graded_by = $4
      WHERE id = $5 RETURNING *`,
      [score, percentage, graded_at, req.user.id, req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Exam result not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    console.error('[exam-results] Update error:', err.message);
    res.status(500).json({ error: 'Failed to update exam result' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// STUDENT MARKS ROUTES
// ═════════════════════════════════════════════════════════════════════════════

app.get('/api/student-marks', authenticateToken, async (req, res) => {
  try {
    let query, params;
    if (req.user.role === 'doctor') {
      query = `SELECT sm.*, u.name as student_name
               FROM student_marks sm
               LEFT JOIN users u ON u.id = sm.student_id
               ORDER BY sm.student_id, sm.mark_type`;
      params = [];
    } else {
      query = `SELECT * FROM student_marks WHERE student_id = $1 ORDER BY mark_type`;
      params = [req.user.id];
    }
    const { rows } = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    console.error('[student-marks] List error:', err.message);
    res.status(500).json({ error: 'Failed to fetch student marks' });
  }
});

app.get('/api/student-marks/summary', authenticateToken, async (req, res) => {
  try {
    let query, params;
    if (req.user.role === 'doctor') {
      query = `
        SELECT
          u.id as student_id,
          u.name as student_name,
          MAX(CASE WHEN sm.mark_type = 'monthly' THEN sm.mark END) as monthly,
          MAX(CASE WHEN sm.mark_type = 'formative' THEN sm.mark END) as formative,
          COALESCE(SUM(sm.mark), 0) as total
        FROM users u
        LEFT JOIN student_marks sm ON sm.student_id = u.id
        WHERE u.role = 'student'
        GROUP BY u.id, u.name
        ORDER BY u.id
      `;
      params = [];
    } else {
      query = `
        SELECT
          sm.student_id,
          u.name as student_name,
          MAX(CASE WHEN sm.mark_type = 'monthly' THEN sm.mark END) as monthly,
          MAX(CASE WHEN sm.mark_type = 'formative' THEN sm.mark END) as formative,
          COALESCE(SUM(sm.mark), 0) as total
        FROM student_marks sm
        LEFT JOIN users u ON u.id = sm.student_id
        WHERE sm.student_id = $1
        GROUP BY sm.student_id, u.name
        ORDER BY sm.student_id
      `;
      params = [req.user.id];
    }

    const { rows } = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    console.error('[student-marks] Summary error:', err.message);
    res.status(500).json({ error: 'Failed to fetch marks summary' });
  }
});

app.get('/api/student-marks/student/:id', authenticateToken, async (req, res) => {
  if (req.user.role === 'student' && req.user.id !== req.params.id) {
    return res.status(403).json({ error: 'Access denied' });
  }

  try {
    const { rows } = await pool.query(
      'SELECT * FROM student_marks WHERE student_id = $1 ORDER BY mark_type',
      [req.params.id]
    );
    res.json(rows);
  } catch (err) {
    console.error('[student-marks] Student error:', err.message);
    res.status(500).json({ error: 'Failed to fetch student marks' });
  }
});

app.post('/api/student-marks', authenticateToken, requireRole('doctor'), async (req, res) => {
  const { student_id, mark_type, mark, max_mark, percentage, notes } = req.body;
  if (!student_id || !mark_type || mark === undefined || max_mark === undefined || percentage === undefined) {
    return res.status(400).json({ error: 'student_id, mark_type, mark, max_mark, and percentage are required' });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO student_marks (student_id, mark_type, mark, max_mark, percentage, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [student_id, mark_type, mark, max_mark, percentage, notes || null, req.user.id]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Mark for this student and type already exists. Use PUT to update.' });
    }
    console.error('[student-marks] Create error:', err.message);
    res.status(500).json({ error: 'Failed to create mark' });
  }
});

app.put('/api/student-marks/:studentId', authenticateToken, requireRole('doctor'), async (req, res) => {
  const { mark_type, mark, max_mark, percentage, notes } = req.body;
  if (!mark_type) {
    return res.status(400).json({ error: 'mark_type is required' });
  }

  try {
    const pct = percentage != null ? percentage : (max_mark > 0 ? ((mark / max_mark) * 100) : 0);
    const { rows } = await pool.query(
      `INSERT INTO student_marks (student_id, mark_type, mark, max_mark, percentage, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (student_id, mark_type) DO UPDATE SET
         mark = EXCLUDED.mark,
         max_mark = EXCLUDED.max_mark,
         percentage = EXCLUDED.percentage,
         notes = COALESCE(EXCLUDED.notes, student_marks.notes),
         created_by = EXCLUDED.created_by,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [req.params.studentId, mark_type, mark, max_mark || 25, pct, notes || null, req.user.id]
    );
    res.json(rows[0]);
  } catch (err) {
    console.error('[student-marks] Upsert error:', err.message);
    res.status(500).json({ error: 'Failed to save mark' });
  }
});

app.post('/api/student-marks/batch', authenticateToken, requireRole('doctor'), async (req, res) => {
  const { marks } = req.body;
  if (!Array.isArray(marks)) {
    return res.status(400).json({ error: 'marks array is required' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const results = [];

    for (const m of marks) {
      const { rows } = await client.query(
        `INSERT INTO student_marks (student_id, mark_type, mark, max_mark, percentage, notes, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (student_id, mark_type) DO UPDATE SET
           mark = EXCLUDED.mark,
           max_mark = EXCLUDED.max_mark,
           percentage = EXCLUDED.percentage,
           notes = EXCLUDED.notes,
           created_by = EXCLUDED.created_by,
           updated_at = CURRENT_TIMESTAMP
         RETURNING *`,
        [m.student_id, m.mark_type, m.mark, m.max_mark, m.percentage, m.notes || null, req.user.id]
      );
      results.push(rows[0]);
    }

    await client.query('COMMIT');
    res.json(results);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[student-marks] Batch error:', err.message);
    res.status(500).json({ error: 'Failed to batch update marks' });
  } finally {
    client.release();
  }
});

app.delete('/api/student-marks/:id', authenticateToken, requireRole('doctor'), async (req, res) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM student_marks WHERE id = $1', [req.params.id]);
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Mark not found' });
    }
    res.json({ message: 'Mark deleted' });
  } catch (err) {
    console.error('[student-marks] Delete error:', err.message);
    res.status(500).json({ error: 'Failed to delete mark' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// WEEKLY MARKS ROUTES
// ═════════════════════════════════════════════════════════════════════════════

// Ensure weekly_marks table exists
(async () => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS weekly_marks (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        student_id VARCHAR(20) NOT NULL REFERENCES users(id),
        week_number INTEGER NOT NULL CHECK(week_number BETWEEN 1 AND 10),
        mark NUMERIC(3,1) NOT NULL CHECK(mark BETWEEN 0 AND 5),
        notes TEXT,
        created_by VARCHAR(20) REFERENCES users(id),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(student_id, week_number)
      );
    `);
    console.log('[startup] weekly_marks table ready');
  } catch (err) {
    console.error('[startup] weekly_marks table error:', err.message);
  }
})();

// Ensure assignments + submissions tables exist
(async () => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS assignments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        title VARCHAR(255) NOT NULL,
        description TEXT,
        deadline TIMESTAMP,
        is_active BOOLEAN DEFAULT true,
        created_by VARCHAR(20) REFERENCES users(id),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS submissions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
        student_id VARCHAR(20) NOT NULL REFERENCES users(id),
        file_url TEXT NOT NULL,
        file_name VARCHAR(255),
        file_size BIGINT,
        notes TEXT,
        submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(assignment_id, student_id)
      );
    `);
    // Add grading columns if they don't exist
    await pool.query(`
      ALTER TABLE submissions ADD COLUMN IF NOT EXISTS grade NUMERIC(3,1) CHECK(grade >= 0 AND grade <= 10);
      ALTER TABLE submissions ADD COLUMN IF NOT EXISTS feedback TEXT;
      ALTER TABLE submissions ADD COLUMN IF NOT EXISTS graded_by VARCHAR(20) REFERENCES users(id);
      ALTER TABLE submissions ADD COLUMN IF NOT EXISTS graded_at TIMESTAMP;
    `);
    console.log('[startup] assignments + submissions tables ready');
  } catch (err) {
    console.error('[startup] assignments tables error:', err.message);
  }
})();

// GET /api/weekly-marks - Doctor: all students pivoted, Student: own marks
app.get('/api/weekly-marks', authenticateToken, async (req, res) => {
  try {
    if (req.user.role === 'doctor') {
      const { rows: students } = await pool.query(
        "SELECT id, name FROM users WHERE role = 'student' ORDER BY name"
      );
      const { rows: marks } = await pool.query(
        'SELECT student_id, week_number, mark, notes, updated_at FROM weekly_marks ORDER BY student_id, week_number'
      );
      // Pivot: group marks by student
      const marksByStudent = {};
      marks.forEach(m => {
        if (!marksByStudent[m.student_id]) marksByStudent[m.student_id] = {};
        marksByStudent[m.student_id][m.week_number] = { mark: parseFloat(m.mark) || 0, notes: m.notes, updated_at: m.updated_at };
      });
      const result = students.map(s => ({
        student_id: s.id,
        student_name: s.name,
        weeks: marksByStudent[s.id] || {},
        total: Object.values(marksByStudent[s.id] || {}).reduce((sum, w) => sum + w.mark, 0)
      }));
      res.json(result);
    } else {
      const { rows } = await pool.query(
        'SELECT week_number, mark, notes, updated_at FROM weekly_marks WHERE student_id = $1 ORDER BY week_number',
        [req.user.id]
      );
      const total = rows.reduce((sum, r) => sum + (parseFloat(r.mark) || 0), 0);
      res.json({ weeks: rows, total, maxTotal: 50 });
    }
  } catch (err) {
    console.error('[weekly-marks] GET error:', err.message);
    res.status(500).json({ error: 'Failed to fetch weekly marks' });
  }
});

// PUT /api/weekly-marks - Upsert a single weekly mark (doctor only)
app.put('/api/weekly-marks', authenticateToken, async (req, res) => {
  if (req.user.role !== 'doctor') return res.status(403).json({ error: 'Forbidden' });
  const { student_id, week_number, mark, notes } = req.body;
  if (!student_id || week_number === undefined || week_number === null || mark === undefined) {
    return res.status(400).json({ error: 'student_id, week_number, and mark are required' });
  }
  if (week_number < 1 || week_number > 10) {
    return res.status(400).json({ error: 'week_number must be between 1 and 10' });
  }
  if (mark < 0 || mark > 5) {
    return res.status(400).json({ error: 'mark must be between 0 and 5' });
  }
  try {
    const { rows } = await pool.query(`
      INSERT INTO weekly_marks (student_id, week_number, mark, notes, created_by)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (student_id, week_number)
      DO UPDATE SET mark = $3, notes = $4, updated_at = CURRENT_TIMESTAMP
      RETURNING *
    `, [student_id, week_number, mark, notes || null, req.user.id]);
    res.json(rows[0]);
  } catch (err) {
    console.error('[weekly-marks] PUT error:', err.message);
    res.status(500).json({ error: 'Failed to save weekly mark' });
  }
});

// PUT /api/weekly-marks/batch - Batch upsert weekly marks (doctor only)
app.put('/api/weekly-marks/batch', authenticateToken, async (req, res) => {
  if (req.user.role !== 'doctor') return res.status(403).json({ error: 'Forbidden' });
  const { marks } = req.body; // Array of { student_id, week_number, mark, notes }
  if (!Array.isArray(marks) || marks.length === 0) {
    return res.status(400).json({ error: 'marks array is required' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let saved = 0;
    for (const m of marks) {
      if (!m.student_id || !m.week_number || m.mark === undefined) continue;
      if (m.week_number < 1 || m.week_number > 10 || m.mark < 0 || m.mark > 5) continue;
      await client.query(`
        INSERT INTO weekly_marks (student_id, week_number, mark, notes, created_by)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (student_id, week_number)
        DO UPDATE SET mark = $3, notes = $4, updated_at = CURRENT_TIMESTAMP
      `, [m.student_id, m.week_number, m.mark, m.notes || null, req.user.id]);
      saved++;
    }
    await client.query('COMMIT');
    res.json({ success: true, saved });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[weekly-marks] Batch error:', err.message);
    res.status(500).json({ error: 'Failed to batch save weekly marks' });
  } finally {
    client.release();
  }
});

// GET /api/weekly-marks/summary - Summary stats (doctor only)
app.get('/api/weekly-marks/summary', authenticateToken, async (req, res) => {
  if (req.user.role !== 'doctor') return res.status(403).json({ error: 'Forbidden' });
  try {
    const { rows } = await pool.query(`
      SELECT
        COUNT(DISTINCT student_id) as students_with_marks,
        COUNT(*) as total_entries,
        ROUND(AVG(mark), 2) as avg_mark,
        MAX(week_number) as latest_week
      FROM weekly_marks
    `);
    res.json(rows[0]);
  } catch (err) {
    console.error('[weekly-marks] Summary error:', err.message);
    res.status(500).json({ error: 'Failed to fetch summary' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// ASSIGNMENTS & SUBMISSIONS ROUTES (التكاليف)
// ═════════════════════════════════════════════════════════════════════════════

// Submissions upload: PDF/DOC/DOCX only
const SUBMISSIONS_DIR = path.join(__dirname, 'uploads', 'submissions');
if (!fs.existsSync(SUBMISSIONS_DIR)) {
  fs.mkdirSync(SUBMISSIONS_DIR, { recursive: true });
}

const submissionStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, SUBMISSIONS_DIR),
  filename: (req, file, cb) => {
    const uniqueName = Date.now() + '-' + crypto.randomBytes(4).toString('hex') + path.extname(file.originalname);
    cb(null, uniqueName);
  }
});

const submissionUpload = multer({
  storage: submissionStorage,
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB
  fileFilter: (req, file, cb) => {
    const allowed = ['.pdf', '.doc', '.docx'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('يُسمح فقط بملفات PDF و DOC و DOCX'));
    }
  }
});

// GET /api/assignments - list assignments
app.get('/api/assignments', authenticateToken, async (req, res) => {
  try {
    if (req.user.role === 'doctor') {
      const { rows } = await pool.query(`
        SELECT a.*,
          (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id) as submission_count,
          (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id AND s.grade IS NOT NULL) as graded_count
        FROM assignments a
        ORDER BY a.created_at DESC
      `);
      res.json(rows);
    } else {
      const { rows } = await pool.query(`
        SELECT a.*,
          (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id AND s.student_id = $1) as my_submission_count
        FROM assignments a
        WHERE a.is_active = true
        ORDER BY a.created_at DESC
      `, [req.user.id]);
      res.json(rows);
    }
  } catch (err) {
    console.error('[assignments] List error:', err.message);
    res.status(500).json({ error: 'Failed to fetch assignments' });
  }
});

// POST /api/assignments - create assignment (doctor only)
app.post('/api/assignments', authenticateToken, requireRole('doctor'), async (req, res) => {
  const { title, description, deadline } = req.body;
  if (!title) {
    return res.status(400).json({ error: 'Title is required' });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO assignments (title, description, deadline, created_by)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [title, description || null, deadline || null, req.user.id]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    console.error('[assignments] Create error:', err.message);
    res.status(500).json({ error: 'Failed to create assignment' });
  }
});

// PUT /api/assignments/:id - update assignment (doctor only)
app.put('/api/assignments/:id', authenticateToken, requireRole('doctor'), async (req, res) => {
  const { title, description, deadline, is_active } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE assignments SET
        title = COALESCE($1, title),
        description = COALESCE($2, description),
        deadline = COALESCE($3, deadline),
        is_active = COALESCE($4, is_active)
      WHERE id = $5 RETURNING *`,
      [title, description, deadline, is_active, req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Assignment not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    console.error('[assignments] Update error:', err.message);
    res.status(500).json({ error: 'Failed to update assignment' });
  }
});

// DELETE /api/assignments/:id - delete assignment (doctor only, cascades submissions)
app.delete('/api/assignments/:id', authenticateToken, requireRole('doctor'), async (req, res) => {
  try {
    // Delete submission files from disk
    const { rows: subs } = await pool.query(
      'SELECT file_url FROM submissions WHERE assignment_id = $1', [req.params.id]
    );
    for (const sub of subs) {
      const filePath = path.join(__dirname, sub.file_url);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }

    const { rowCount } = await pool.query('DELETE FROM assignments WHERE id = $1', [req.params.id]);
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Assignment not found' });
    }
    res.json({ message: 'Assignment deleted' });
  } catch (err) {
    console.error('[assignments] Delete error:', err.message);
    res.status(500).json({ error: 'Failed to delete assignment' });
  }
});

// GET /api/assignments/:id/submissions - get submissions for an assignment
app.get('/api/assignments/:id/submissions', authenticateToken, async (req, res) => {
  try {
    if (req.user.role === 'doctor') {
      const { rows } = await pool.query(`
        SELECT s.*, u.name as student_name
        FROM submissions s
        LEFT JOIN users u ON u.id = s.student_id
        WHERE s.assignment_id = $1
        ORDER BY s.submitted_at DESC
      `, [req.params.id]);
      res.json(rows);
    } else {
      const { rows } = await pool.query(
        'SELECT * FROM submissions WHERE assignment_id = $1 AND student_id = $2',
        [req.params.id, req.user.id]
      );
      res.json(rows);
    }
  } catch (err) {
    console.error('[submissions] List error:', err.message);
    res.status(500).json({ error: 'Failed to fetch submissions' });
  }
});

// POST /api/assignments/:id/submit - student uploads a submission
app.post('/api/assignments/:id/submit', authenticateToken, (req, res, next) => {
  submissionUpload.single('file')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: 'حجم الملف كبير جداً. الحد الأقصى 20MB' });
      }
      return res.status(400).json({ error: 'خطأ في رفع الملف: ' + err.message });
    } else if (err) {
      return res.status(400).json({ error: err.message });
    }
    next();
  });
}, async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'الملف مطلوب' });
  }

  try {
    // Check assignment exists and is active
    const { rows: asgn } = await pool.query(
      'SELECT * FROM assignments WHERE id = $1', [req.params.id]
    );
    if (asgn.length === 0) {
      // Clean up uploaded file
      fs.unlinkSync(req.file.path);
      return res.status(404).json({ error: 'التكليف غير موجود' });
    }

    const assignment = asgn[0];
    if (!assignment.is_active) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'التكليف مغلق' });
    }

    // Check deadline
    if (assignment.deadline && new Date(assignment.deadline) < new Date()) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'انتهت مهلة التسليم' });
    }

    const fileUrl = '/uploads/submissions/' + req.file.filename;
    const { notes } = req.body;

    const { rows } = await pool.query(
      `INSERT INTO submissions (assignment_id, student_id, file_url, file_name, file_size, notes)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [req.params.id, req.user.id, fileUrl, req.file.originalname, req.file.size, notes || null]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    // Clean up file on error
    if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    if (err.code === '23505') {
      return res.status(409).json({ error: 'لقد قمت بتسليم هذا التكليف مسبقاً' });
    }
    console.error('[submissions] Submit error:', err.message);
    res.status(500).json({ error: 'فشل رفع التسليم' });
  }
});

// PUT /api/submissions/:id/grade - doctor grades a submission (0-10)
app.put('/api/submissions/:id/grade', authenticateToken, requireRole('doctor'), async (req, res) => {
  const { grade, feedback } = req.body;
  if (grade === undefined || grade === null) {
    return res.status(400).json({ error: 'الدرجة مطلوبة' });
  }
  if (grade < 0 || grade > 10) {
    return res.status(400).json({ error: 'الدرجة يجب أن تكون بين 0 و 10' });
  }
  try {
    const { rows } = await pool.query(
      `UPDATE submissions SET
        grade = $1,
        feedback = $2,
        graded_by = $3,
        graded_at = CURRENT_TIMESTAMP
      WHERE id = $4 RETURNING *`,
      [grade, feedback || null, req.user.id, req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'التسليم غير موجود' });
    }
    res.json(rows[0]);
  } catch (err) {
    console.error('[submissions] Grade error:', err.message);
    res.status(500).json({ error: 'فشل حفظ الدرجة' });
  }
});

// DELETE /api/submissions/:id - student deletes own submission (before deadline)
app.delete('/api/submissions/:id', authenticateToken, async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT s.*, a.deadline FROM submissions s
      JOIN assignments a ON a.id = s.assignment_id
      WHERE s.id = $1
    `, [req.params.id]);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'التسليم غير موجود' });
    }

    const submission = rows[0];

    // Only the submitting student or a doctor can delete
    if (req.user.role !== 'doctor' && submission.student_id !== req.user.id) {
      return res.status(403).json({ error: 'لا يمكنك حذف تسليم طالب آخر' });
    }

    // Students can only delete before deadline
    if (req.user.role !== 'doctor' && submission.deadline && new Date(submission.deadline) < new Date()) {
      return res.status(400).json({ error: 'لا يمكن حذف التسليم بعد انتهاء المهلة' });
    }

    // Delete file from disk
    const filePath = path.join(__dirname, submission.file_url);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);

    await pool.query('DELETE FROM submissions WHERE id = $1', [req.params.id]);
    res.json({ message: 'تم حذف التسليم' });
  } catch (err) {
    console.error('[submissions] Delete error:', err.message);
    res.status(500).json({ error: 'فشل حذف التسليم' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// LAB ACTIVITY ROUTES
// ═════════════════════════════════════════════════════════════════════════════

app.get('/api/lab-activity', authenticateToken, async (req, res) => {
  try {
    let query, params;
    if (req.user.role === 'doctor') {
      query = 'SELECT * FROM lab_activity ORDER BY created_at DESC';
      params = [];
    } else {
      query = 'SELECT * FROM lab_activity WHERE student_id = $1 ORDER BY created_at DESC';
      params = [req.user.id];
    }
    const { rows } = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    console.error('[lab-activity] List error:', err.message);
    res.status(500).json({ error: 'Failed to fetch lab activity' });
  }
});

app.post('/api/lab-activity', authenticateToken, async (req, res) => {
  const { lab_id, lab_title, action } = req.body;
  if (!lab_id || !action) {
    return res.status(400).json({ error: 'lab_id and action are required' });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO lab_activity (student_id, student_name, lab_id, lab_title, action)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [req.user.id, req.user.name, lab_id, lab_title || null, action]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    console.error('[lab-activity] Create error:', err.message);
    res.status(500).json({ error: 'Failed to log lab activity' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// SESSIONS (DB) ROUTES
// ═════════════════════════════════════════════════════════════════════════════

app.get('/api/sessions', authenticateToken, requireRole('doctor'), async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT s.*, u.name as user_name
      FROM sessions s
      LEFT JOIN users u ON u.id = s.user_id
      WHERE s.is_valid = true AND s.expires_at > CURRENT_TIMESTAMP
      ORDER BY s.created_at DESC
    `);
    res.json(rows);
  } catch (err) {
    console.error('[sessions] List error:', err.message);
    res.status(500).json({ error: 'Failed to fetch sessions' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// DOCKER SESSION ROUTES (preserved from original)
// ═════════════════════════════════════════════════════════════════════════════

app.post('/api/session', authenticateToken, async (req, res) => {
  if (dockerSessions.size >= MAX_SESSIONS) {
    return res.status(503).json({ error: 'Too many active sessions. Try again later.' });
  }

  try {
    const sessionId = crypto.randomUUID();
    const container = await docker.createContainer({
      Image: IMAGE,
      Cmd: ['bash'],
      Tty: true,
      OpenStdin: true,
      AttachStdin: true,
      AttachStdout: true,
      AttachStderr: true,
      NetworkDisabled: true,
      HostConfig: {
        Memory: 64 * 1024 * 1024,
        MemorySwap: 64 * 1024 * 1024,
        CpuPeriod: 100000,
        CpuQuota: 25000,
        PidsLimit: 50,
        ReadonlyRootfs: false,
        AutoRemove: true
      }
    });

    await container.start();
    dockerSessions.set(sessionId, { container, createdAt: Date.now() });

    setTimeout(() => cleanupDockerSession(sessionId), SESSION_TIMEOUT);

    const proto = req.headers['x-forwarded-proto'] || 'http';
    const host = req.headers['host'] || req.hostname;
    const wsProto = proto === 'https' ? 'wss' : 'ws';
    const terminalUrl = wsProto + '://' + host + '/ws/' + sessionId;

    console.log('[session] Created:', sessionId);
    res.json({ sessionId, terminalUrl, status: 'running' });
  } catch (err) {
    console.error('[session] Error creating:', err.message);
    res.status(500).json({ error: 'Failed to create session: ' + err.message });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// DEEPSEEK AI CHAT (preserved from original)
// ═════════════════════════════════════════════════════════════════════════════

const DEEPSEEK_API_KEY = 'sk-145a1217e9d94386b8ba8fdf623a4c27';
const DEEPSEEK_BASE = 'https://api.deepseek.com';

const AI_SYSTEM_PROMPT = `You are a helpful AI teaching assistant for a Database Theory I course at Al Mustafa University, taught by Dr. Husam Alkinani. You help 2nd-year Computer Science students learn SQL and relational database concepts.

Your expertise includes:
- SQL queries (SELECT, INSERT, UPDATE, DELETE, JOIN, GROUP BY, HAVING, subqueries)
- Database design (ER diagrams, normalization: 1NF, 2NF, 3NF, BCNF)
- Relational algebra and relational calculus
- Transaction management (ACID properties)
- Indexing and query optimization

Guidelines:
- Respond in the same language the student uses (Arabic or English or mix)
- Provide clear SQL examples when relevant
- Explain concepts step by step
- Be encouraging and supportive
- If a student asks something outside database topics, gently redirect them
- Keep responses concise but thorough`;

app.post('/api/ai/chat', authenticateToken, async (req, res) => {
  const { messages } = req.body;
  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'messages array is required' });
  }

  try {
    const apiMessages = [
      { role: 'system', content: AI_SYSTEM_PROMPT },
      ...messages.slice(-20)
    ];

    const response = await fetch(`${DEEPSEEK_BASE}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages: apiMessages,
        max_tokens: 2048,
        temperature: 0.7
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('[ai] DeepSeek error:', response.status, errText);
      return res.status(response.status).json({ error: 'AI service error: ' + response.status });
    }

    const data = await response.json();
    const reply = data.choices?.[0]?.message?.content || 'No response from AI';
    res.json({ reply });
  } catch (err) {
    console.error('[ai] Error:', err.message);
    res.status(500).json({ error: 'Failed to reach AI service' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// CLAUDE AI SQL HELPER
// ═════════════════════════════════════════════════════════════════════════════

const CLAUDE_API_KEY = process.env.CLAUDE_API_KEY || '';
const CLAUDE_MODEL = 'claude-haiku-4-5-20251001';

const SQL_HELPER_SYSTEM = `أنت مساعد ذكي لتعليم SQL باللغة العربية. أنت تساعد الطلاب في مختبر SQL تفاعلي يحتوي على قاعدة بيانات جامعية (SQLite) بالجداول التالية:

- students (student_id, first_name, last_name, email, phone, birth_date, gender, gpa, dept_id, enrollment_date, address)
- departments (dept_id, dept_name, head_of_dept, budget, established_date, building)
- courses (course_id, course_name, dept_id, professor_id, credits, semester, description)
- professors (professor_id, first_name, last_name, dept_id, email, hire_date, salary, specialization)
- enrollments (enrollment_id, student_id, course_id, semester, enrollment_date, status)
- grades (grade_id, enrollment_id, midterm_score, final_score, assignment_score, total_score, letter_grade)
- prerequisites (prereq_id, course_id, prereq_course_id)
- classrooms (room_id, building, room_number, capacity, has_projector, has_computers)
- schedule (schedule_id, course_id, room_id, day_of_week, start_time, end_time)
- projects (project_id, project_name, course_id, student_id, start_date, deadline, status, score)
- library_books (book_id, title, author, isbn, category, publication_year, copies_available)
- book_loans (loan_id, book_id, student_id, loan_date, due_date, return_date)

القواعد:
- اشرح المفاهيم بوضوح مع أمثلة عملية من هذه الجداول
- استخدم أمثلة SQL واضحة ومناسبة لمستوى الطالب
- اجعل اجاباتك مختصرة ومفيدة (لا تطل كثيراً)
- رد باللغة التي يستخدمها الطالب
- استخدم code blocks لكتابة SQL
- اذا سأل الطالب عن شيء خارج SQL، وجهه بلطف للموضوع`;

app.post('/api/ai/sql-help', authenticateToken, async (req, res) => {
  const { messages } = req.body;
  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'messages array is required' });
  }

  try {
    // Filter to only user/assistant messages (skip system messages from client)
    const chatMessages = messages
      .filter(m => m.role === 'user' || m.role === 'assistant')
      .slice(-20);

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': CLAUDE_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: CLAUDE_MODEL,
        max_tokens: 1500,
        system: SQL_HELPER_SYSTEM,
        messages: chatMessages
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('[ai-sql] Claude error:', response.status, errText);
      return res.status(response.status).json({ error: 'AI service error: ' + response.status });
    }

    const data = await response.json();
    const reply = data.content?.[0]?.text || 'No response from AI';
    res.json({ reply });
  } catch (err) {
    console.error('[ai-sql] Error:', err.message);
    res.status(500).json({ error: 'Failed to reach AI service' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// WEBSOCKET HANDLER (preserved from original)
// ═════════════════════════════════════════════════════════════════════════════

server.on('upgrade', (req, socket, head) => {
  const url = req.url || '';
  const match = url.match(/^\/ws\/([a-f0-9-]+)$/);
  if (!match) {
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => {
    const sessionId = match[1];
    handleTerminalWs(ws, sessionId);
  });
});

async function handleTerminalWs(ws, sessionId) {
  const session = dockerSessions.get(sessionId);
  if (!session) {
    ws.send('Session not found or expired.\r\n');
    ws.close();
    return;
  }

  try {
    const exec = await session.container.exec({
      Cmd: ['bash', '-c', 'printf "\\n  Welcome to SQL Lab! (sqlite3)\\n  Database Theory I - Dr. Husam Alkinani\\n\\n  Tables: students, departments, professors, courses, enrollments,\\n          grades, prerequisites, classrooms, schedule, projects,\\n          library_books, book_loans\\n  Views:  student_transcript, course_roster\\n\\n  22 students | 14 courses | 8 professors | 46 enrollments\\n  Type .tables to list all, .schema TABLE to see structure\\n\\n" && exec sqlite3 -header -column /data/lab.db'],
      Tty: true,
      AttachStdin: true,
      AttachStdout: true,
      AttachStderr: true
    });

    const stream = await exec.start({ hijack: true, stdin: true, Tty: true });

    stream.on('data', (chunk) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(chunk.toString('utf8'));
      }
    });

    stream.on('end', () => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send('\r\n[Session ended]\r\n');
        ws.close();
      }
    });

    ws.on('message', (data) => {
      try {
        const str = data.toString();
        try {
          const msg = JSON.parse(str);
          if (msg.type === 'resize' && msg.cols && msg.rows) {
            exec.resize({ h: msg.rows, w: msg.cols }).catch(() => {});
            return;
          }
        } catch {}
        stream.write(data);
      } catch {}
    });

    ws.on('close', () => {
      try { stream.end(); } catch {}
    });

  } catch (err) {
    console.error('[ws] Error:', err.message);
    ws.send('Error connecting to container: ' + err.message + '\r\n');
    ws.close();
  }
}

// ─── Docker Session Cleanup ──────────────────────────────────────────────────

async function cleanupDockerSession(sessionId) {
  const session = dockerSessions.get(sessionId);
  if (!session) return;

  dockerSessions.delete(sessionId);
  try {
    await session.container.stop({ t: 2 });
    console.log('[cleanup] Stopped:', sessionId);
  } catch {
    // Container may have already stopped (AutoRemove)
  }
}

// Periodic cleanup of stale Docker sessions
setInterval(() => {
  const now = Date.now();
  for (const [id, session] of dockerSessions) {
    if (now - session.createdAt > SESSION_TIMEOUT) {
      cleanupDockerSession(id);
    }
  }
}, 60000);

// Periodic cleanup of expired DB sessions
setInterval(async () => {
  try {
    await pool.query("UPDATE sessions SET is_valid = false WHERE expires_at < CURRENT_TIMESTAMP AND is_valid = true");
  } catch {}
}, 5 * 60 * 1000);

// ─── Graceful Shutdown ───────────────────────────────────────────────────────

process.on('SIGTERM', async () => {
  console.log('[shutdown] Cleaning up sessions...');
  for (const [id] of dockerSessions) {
    await cleanupDockerSession(id);
  }
  await pool.end();
  process.exit(0);
});

// ─── Start Server ────────────────────────────────────────────────────────────

async function start() {
  try {
    // Test DB connection
    const client = await pool.connect();
    console.log('[db] Connected to PostgreSQL (examapp@exam_system)');
    client.release();

    server.listen(PORT, '127.0.0.1', () => {
      console.log('[exam-session-api] Listening on 127.0.0.1:' + PORT);
      console.log('[exam-session-api] JWT secret ' + (process.env.JWT_SECRET ? 'loaded from env' : 'generated (in-memory)'));
    });
  } catch (err) {
    console.error('[startup] Failed:', err.message);
    process.exit(1);
  }
}

start();
