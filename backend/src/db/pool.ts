import { Pool } from 'pg';
import { config } from '../config.js';

const pool = new Pool({
  connectionString: config.DATABASE_URL, 
  max : 5,
});

pool.on('error', (err) => console.error('Idle database client error', err));

export default pool;