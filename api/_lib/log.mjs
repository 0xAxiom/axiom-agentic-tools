/**
 * Single-line JSON logger. Vercel ingests stdout/stderr as logs.
 * Never throws. jq-parseable. Keys: level, ts, requestId, slug, ...extra.
 */

function emit(stream, level, fields) {
  try {
    const line = JSON.stringify({ level, ts: new Date().toISOString(), ...fields });
    stream.write(line + "\n");
  } catch {
    /* logging must never throw */
  }
}

export function log(fields)   { emit(process.stdout, "info", fields); }
export function warn(fields)  { emit(process.stderr, "warn", fields); }
export function error(fields) { emit(process.stderr, "error", fields); }

export default { log, warn, error };
