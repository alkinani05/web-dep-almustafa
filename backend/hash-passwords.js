const bcrypt = require('bcrypt');
const { Pool } = require('pg');

const pool = new Pool({
  host: '127.0.0.1',
  database: 'exam_system',
  user: 'examapp',
  password: 'ExamApp2026secure',
  port: 5432,
});

const SALT_ROUNDS = 10;

async function hashPasswords() {
  const client = await pool.connect();
  try {
    // Build password map: doctor + LX001-LX077
    const passwords = {};
    passwords['doctor'] = '987987987';
    for (let i = 1; i <= 77; i++) {
      const id = 'LX' + String(i).padStart(3, '0');
      passwords[id] = id + '@25';
    }

    // Get all users
    const { rows } = await client.query('SELECT id, password FROM users');
    let updated = 0;

    for (const user of rows) {
      const plaintext = passwords[user.id];
      if (!plaintext) {
        console.log(`Skipping unknown user: ${user.id}`);
        continue;
      }

      // Check if already properly hashed (bcrypt hashes are 60 chars)
      if (user.password && user.password.length === 60 && user.password.startsWith('$2b$')) {
        console.log(`${user.id}: already hashed, skipping`);
        continue;
      }

      const hash = await bcrypt.hash(plaintext, SALT_ROUNDS);
      await client.query('UPDATE users SET password = $1 WHERE id = $2', [hash, user.id]);
      updated++;
      console.log(`${user.id}: password hashed`);
    }

    console.log(`\nDone. Updated ${updated} passwords.`);
  } finally {
    client.release();
    await pool.end();
  }
}

hashPasswords().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
