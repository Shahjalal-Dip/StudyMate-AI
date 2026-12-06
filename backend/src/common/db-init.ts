import { Client } from 'pg';

export function sslOption(enabled: boolean) {
  return enabled ? { rejectUnauthorized: false } : false;
}

/** pgvector must exist before TypeORM creates the vector column. */
export async function ensureVectorExtension(url: string, ssl: boolean) {
  const client = new Client({ connectionString: url, ssl: sslOption(ssl) });
  await client.connect();
  try {
    await client.query('CREATE EXTENSION IF NOT EXISTS vector');
  } catch (e: any) {
    throw new Error(
      `Could not enable the pgvector extension (${e.message}). Use a PostgreSQL image/provider with pgvector, e.g. the pgvector/pgvector Docker image, Neon or Supabase.`,
    );
  } finally {
    await client.end();
  }
}
