import pool from './pool.js';
import path from "node:path";
import fs from "node:fs";

async function migrate(): Promise<void> {
    const client = await pool.connect();

    try {
        await client.query(`
            CREATE TABLE IF NOT EXISTS schema_migrations (
                filename   TEXT PRIMARY KEY,
                applied_at timestamptz NOT NULL DEFAULT now()
            )     
        `);

        const migrationDir = path.resolve(process.cwd(), "db/migrations");
        const files = fs
            .readdirSync(migrationDir)
            .filter((name) => name.endsWith(".sql"))
            .sort();

        const { rows } = await client.query<{ filename: string }>(`
            SELECT filename FROM schema_migrations
        `);
        const applied = new Set(rows.map((row) => row.filename));

        for (const filename of files) {
            if (applied.has(filename)) {
                continue;
            }

            const filePath = path.join(migrationDir, filename);
            const fileText = fs.readFileSync(filePath, "utf-8");

            try {
                await client.query("BEGIN");
                await client.query(fileText);
                await client.query(
                    `INSERT INTO schema_migrations (filename) VALUES ($1)`, 
                    [filename]
                );
                await client.query("COMMIT");
                console.log(`Applied migration: ${filename}`);
            } catch (err) {
                await client.query("ROLLBACK");
                console.error(`Migration failed: ${filename}`, err);
                process.exitCode = 1;
                return;
            } 
        } 
    } finally {
        client.release();
        await pool.end();
    }
}

migrate().catch((err) => {
    console.error("Unexpected migration error:", err);
    process.exitCode = 1;
});