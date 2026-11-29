/**
 * Client-side input limits.
 *
 * These mirror the backend Pydantic bounds so the UI rejects oversized input
 * before the round trip — keep them in sync with apps/backend/app/ai_limits.py.
 */

/** Mirror of backend MAX_JOB_CHARACTERS for pasted job descriptions. */
export const MAX_JOB_DESCRIPTION_LENGTH = 100_000;
