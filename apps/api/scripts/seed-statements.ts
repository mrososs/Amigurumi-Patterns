/**
 * Prints the synthetic seed as JSON `[{ sql, params }]`, WITHOUT touching any database.
 * Used to seed the isolated staging database through the connector or `wrangler d1 execute` (see docs/infrastructure).
 * Administrators are never included: a staging admin must be created with a password only its owner knows
 * (scripts/create-admin-sql.ts).
 */
import { createDb } from '../src/db/client.ts';
import { seedSynthetic } from '../src/seed/synthetic.ts';

interface Recorded {
  sql: string;
  params: unknown[];
}
const recorded: Recorded[] = [];

const stub = {
  prepare(sql: string) {
    const entry: Recorded = { sql, params: [] };
    const statement = {
      bind(...params: unknown[]) {
        entry.params = params;
        return statement;
      },
      run() {
        recorded.push(entry);
        return Promise.resolve({ success: true, results: [], meta: {} });
      },
      raw() {
        recorded.push(entry);
        return Promise.resolve([]);
      },
    };
    return statement;
  },
} as unknown as D1Database;

await seedSynthetic(createDb(stub), { includeAdmins: false });
process.stdout.write(JSON.stringify(recorded));
