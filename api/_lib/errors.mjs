/**
 * Canonical error envelope.
 *
 * Wire shape: { success: false, code, message, requestId }
 *
 * Raw error messages, stack traces, and facilitator detail NEVER reach the
 * client body — they go to structured stderr only.
 */

import crypto from "node:crypto";
import { error as logError } from "./log.mjs";

export const CODES = Object.freeze({
  bad_input:               { status: 400, message: "invalid input" },
  missing_param:           { status: 400, message: "missing required parameter" },
  method_not_allowed:      { status: 405, message: "method not allowed" },
  payment_required:        { status: 402, message: "payment required" },
  payment_invalid:         { status: 402, message: "payment authorization invalid" },
  payment_failed:          { status: 402, message: "payment settlement failed" },
  forbidden:               { status: 403, message: "forbidden" },
  not_found:               { status: 404, message: "not found" },
  method_not_found:        { status: 404, message: "method not found" },
  rate_limited:            { status: 429, message: "rate limit exceeded" },
  tool_disabled:           { status: 410, message: "tool deprecated and removed" },
  tool_error:              { status: 500, message: "tool execution failed" },
  descriptor_invalid:      { status: 500, message: "tool descriptor invalid" },
  output_schema_violation: { status: 500, message: "tool output failed schema validation" },
  upstream_rejected:       { status: 502, message: "upstream provider rejected the request" },
  upstream_unavailable:    { status: 502, message: "upstream provider unavailable" },
  upstream_too_large:      { status: 502, message: "upstream response exceeded size cap" },
  upstream_timeout:        { status: 504, message: "upstream provider timed out" },
});

export class AgenticToolError extends Error {
  constructor(code, detail) {
    const entry = CODES[code] || CODES.tool_error;
    super(detail || entry.message);
    this.code = code;
    this.httpStatus = entry.status;
    this.name = "AgenticToolError";
  }
}

export function getRequestId(req) {
  return (
    req?.headers?.["x-vercel-id"] ||
    req?.headers?.["x-request-id"] ||
    crypto.randomUUID()
  );
}

/**
 * Send a structured error response. Always logs the raw error to stderr.
 * Never includes the raw message in the client body.
 *
 * For `bad_input`, the caller may pass `extra.fieldErrors: [{path,msg}]` and
 * those WILL be surfaced in the response body — schema validation errors are
 * about the caller's own input, not our internals, so they are safe to echo.
 */
export function respondError(res, req, code, err, extra = {}) {
  const entry = CODES[code] || CODES.tool_error;
  const requestId = getRequestId(req);
  const errMsg = err instanceof Error ? err.message : err ? String(err) : null;
  const errName = err instanceof Error ? err.name : null;
  const errCode = err && typeof err === "object" && err.code ? err.code : null;

  logError({
    requestId,
    code,
    errName,
    errCode,
    errMsg,
    path: req?.url,
    method: req?.method,
    ...extra,
  });

  if (res.headersSent) return;
  res.setHeader("x-request-id", requestId);
  res.setHeader("cache-control", "no-store");

  const body = {
    success: false,
    code,
    message: entry.message,
    requestId,
  };

  // Surface schema validation errors to the caller. Each entry is
  // { path: "(root).agent_name", msg: "required" } or similar. Capped at 8
  // so payload stays small.
  if (code === "bad_input" && Array.isArray(extra.fieldErrors) && extra.fieldErrors.length > 0) {
    body.fieldErrors = extra.fieldErrors.slice(0, 8).map(e => ({
      path: typeof e.path === "string" ? e.path : "(root)",
      msg: typeof e.msg === "string" ? e.msg : "invalid",
    }));
  }

  res.status(entry.status).json(body);
}

export default respondError;
