import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

function migration(name: string) {
  return readFileSync(new URL('../../../supabase/migrations/' + name + '.sql', import.meta.url), 'utf8')
}

// Execute the self-contained functions and isolate expressions from RPCs that
// otherwise need Supabase Auth, PostGIS and a fully populated marketplace.
const schema = migration('0001_banlis_core_schema')
export const sql = migration('0002_banlis_rpc_and_transitions')

export function extract(source: string, pattern: RegExp) {
  const match = source.match(pattern)
  if (!match) throw new Error('Migration contract missing: ' + pattern)
  return match[1] ?? match[0]
}

export async function setup(db: PGlite) {
  await db.exec(extract(schema, /CREATE TYPE public\.order_status AS ENUM [^;]+;/))
  for (const name of ['zatca_tlv_tag', 'build_zatca_phase1_tlv_base64', 'is_valid_order_transition']) {
    const start = sql.indexOf('CREATE OR REPLACE FUNCTION public.' + name + '(')
    if (start < 0) throw new Error('Missing function ' + name)
    await db.exec(extract(sql.slice(start), /^[\s\S]*?\$\$;/))
  }
}
