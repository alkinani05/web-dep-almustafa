const fs = require('fs');
const { Pool } = require('pg');

const pool = new Pool({
  host: '127.0.0.1',
  database: 'exam_system',
  user: 'examapp',
  password: 'ExamApp2026secure',
  port: 5432,
});

function readJSON(path) {
  const raw = fs.readFileSync(path, 'utf8');
  const data = JSON.parse(raw);
  return data; // null if Firebase path is empty
}

async function importAttendance(client) {
  const data = readJSON('/tmp/fb_attendance.json');
  if (!data) { console.log('  No attendance data'); return; }

  let sessionCount = 0;
  let recordCount = 0;

  for (const [fbId, session] of Object.entries(data)) {
    // Insert attendance session
    const res = await client.query(
      `INSERT INTO attendance (date, type, created_by, created_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (date, type) DO UPDATE SET created_at = EXCLUDED.created_at
       RETURNING id`,
      [session.date, session.type, 'doctor', new Date(session.createdAt)]
    );
    const attendanceId = res.rows[0].id;
    sessionCount++;

    // Insert individual records
    if (session.students) {
      for (const [studentId, status] of Object.entries(session.students)) {
        await client.query(
          `INSERT INTO attendance_records (attendance_id, student_id, status)
           VALUES ($1, $2, $3)
           ON CONFLICT (attendance_id, student_id) DO UPDATE SET status = EXCLUDED.status`,
          [attendanceId, studentId, status]
        );
        recordCount++;
      }
    }
  }
  console.log(`  Imported ${sessionCount} attendance sessions, ${recordCount} records`);
}

async function importExamResults(client) {
  const data = readJSON('/tmp/fb_exam_results.json');
  if (!data) { console.log('  No exam results data'); return; }

  // First, ensure the exam exists
  const examCheck = await client.query(`SELECT id FROM exams WHERE id IS NOT NULL LIMIT 1`);
  let examId;

  if (examCheck.rows.length === 0) {
    // Create the exam entry
    const examRes = await client.query(
      `INSERT INTO exams (title, description, duration, total_points, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      ['Linux Shell Script Exam', 'Linux Shell Script Exam', 300, 25, 'doctor']
    );
    examId = examRes.rows[0].id;
    console.log(`  Created exam entry: ${examId}`);
  } else {
    examId = examCheck.rows[0].id;
  }

  // Track best result per student (Firebase may have duplicates)
  const bestResults = {};
  for (const [fbId, result] of Object.entries(data)) {
    const sid = result.studentId;
    if (!bestResults[sid] || result.score > bestResults[sid].score) {
      bestResults[sid] = result;
    }
  }

  let count = 0;
  for (const [studentId, result] of Object.entries(bestResults)) {
    await client.query(
      `INSERT INTO exam_results (exam_id, student_id, answers, score, total_points, percentage, time_spent, submitted_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (exam_id, student_id) DO UPDATE SET
         answers = EXCLUDED.answers,
         score = EXCLUDED.score,
         total_points = EXCLUDED.total_points,
         percentage = EXCLUDED.percentage,
         time_spent = EXCLUDED.time_spent,
         submitted_at = EXCLUDED.submitted_at`,
      [
        examId,
        studentId,
        JSON.stringify(result.answers || []),
        result.score,
        result.totalPoints,
        result.percentage,
        result.timeSpent || result.duration,
        result.submittedAt ? new Date(result.submittedAt) : new Date(result.timestamp),
      ]
    );
    count++;
  }
  console.log(`  Imported ${count} exam results (best per student)`);
}

async function importStudentMarks(client) {
  const data = readJSON('/tmp/fb_student_marks.json');
  if (!data) { console.log('  No student marks data'); return; }

  let count = 0;
  for (const [studentId, marks] of Object.entries(data)) {
    // marks has: formative, monthly, total, published, publishedAt, updatedAt
    if (marks.formative !== undefined) {
      await client.query(
        `INSERT INTO student_marks (student_id, mark_type, mark, max_mark, percentage, created_by)
         VALUES ($1, 'formative', $2, 100, $3, 'doctor')
         ON CONFLICT (student_id, mark_type) DO UPDATE SET mark = EXCLUDED.mark, percentage = EXCLUDED.percentage`,
        [studentId, marks.formative, marks.formative]
      );
      count++;
    }
    if (marks.monthly !== undefined) {
      await client.query(
        `INSERT INTO student_marks (student_id, mark_type, mark, max_mark, percentage, created_by)
         VALUES ($1, 'monthly', $2, 100, $3, 'doctor')
         ON CONFLICT (student_id, mark_type) DO UPDATE SET mark = EXCLUDED.mark, percentage = EXCLUDED.percentage`,
        [studentId, marks.monthly, marks.monthly]
      );
      count++;
    }
  }
  console.log(`  Imported ${count} student mark entries`);
}

async function importLabActivity(client) {
  const data = readJSON('/tmp/fb_lab_activity.json');
  if (!data) { console.log('  No lab activity data'); return; }

  let count = 0;
  for (const [fbId, entry] of Object.entries(data)) {
    await client.query(
      `INSERT INTO lab_activity (student_id, student_name, lab_id, lab_title, action, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        entry.studentId,
        entry.studentName,
        String(entry.labId),
        entry.labTitle,
        entry.action,
        new Date(entry.timestamp),
      ]
    );
    count++;
  }
  console.log(`  Imported ${count} lab activity entries`);
}

async function main() {
  const client = await pool.connect();
  try {
    console.log('Importing Firebase data into PostgreSQL...\n');

    console.log('1. Attendance:');
    await importAttendance(client);

    console.log('2. Exam Results:');
    await importExamResults(client);

    console.log('3. Student Marks:');
    await importStudentMarks(client);

    console.log('4. Lab Activity:');
    await importLabActivity(client);

    console.log('\nImport complete!');
  } catch (err) {
    console.error('Import error:', err);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
