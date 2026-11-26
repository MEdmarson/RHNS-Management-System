const XLSX = require('xlsx');
const pool = require('./config/db');
const bcrypt = require('bcryptjs');

const fileName = process.argv[2];

if (!fileName) {
  console.error('❌ Error: Missing arguments.');
  console.log('👉 Usage: node import_teachers.js <filename.xlsx | filename.csv>');
  process.exit(1);
}

console.log(`📂 Reading file: ${fileName}`);

// Works for both .xlsx and .csv
const workbook = XLSX.readFile(fileName);
const sheet = workbook.Sheets[workbook.SheetNames[0]];
const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

// Column layout: A = Timestamp, B = Name, C = Email, D = Position
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const seen = new Set();
const teachers = [];

for (let i = 1; i < rows.length; i++) { // i = 1 skips the header row
  const name = String(rows[i][1] || '').trim();
  const email = String(rows[i][2] || '').trim().toLowerCase();

  if (!name || !email) continue;

  if (!emailRegex.test(email)) {
    console.log(`  ⚠️  Skipped row ${i + 1}: invalid email "${email}"`);
    continue;
  }

  if (seen.has(email)) {
    console.log(`  ⚠️  Skipped row ${i + 1}: duplicate in file (${email})`);
    continue;
  }

  seen.add(email);
  teachers.push({ name, email });
}

(async () => {
  console.log(`Found ${teachers.length} teachers. Starting import...`);

  let successCount = 0;
  let failCount = 0;

  try {
    for (const teacher of teachers) {
      try {
        // Skip if the email is already in the database
        const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [teacher.email]);
        if (existing.length) {
          console.log(`  ⚠️  Skipped: ${teacher.name} (email already exists)`);
          failCount++;
          continue;
        }

        // Default password = the teacher's email
        const password_hash = await bcrypt.hash(teacher.email, 10);

        // Teachers only live in the users table (no section, no gender, no LRN)
        await pool.query(
          'INSERT INTO users (full_name, email, password_hash, role, is_first_login) VALUES (?, ?, ?, "teacher", TRUE)',
          [teacher.name, teacher.email, password_hash]
        );

        console.log(`  ✅ Imported TEACHER: ${teacher.name} (${teacher.email})`);
        successCount++;
      } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
          console.log(`  ⚠️  Skipped: ${teacher.name} (already exists)`);
        } else {
          console.error(`  ❌ Failed: ${teacher.name} - ${err.message}`);
        }
        failCount++;
      }
    }

    console.log(`\n🏁 Import Complete! Success: ${successCount}, Skipped/Failed: ${failCount}`);
    process.exit();
  } catch (err) {
    console.error('❌ Database Error:', err);
    process.exit(1);
  }
})();