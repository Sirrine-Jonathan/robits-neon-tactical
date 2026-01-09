import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as dotenv from 'dotenv';

dotenv.config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

async function checkUsers() {
  try {
    const res = await pool.query('SELECT * FROM users');
    console.log('Users in DB:', res.rows);
  } catch (error) {
    console.error('Error querying users:', error);
  } finally {
    await pool.end();
  }
}

checkUsers();
