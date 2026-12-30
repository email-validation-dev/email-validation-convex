/** The errors of a check: one fixed text per code, never the API's own message, the key or the address. */
import type { CheckError } from './types.js';

const MAYBE_PAID = 'The request may still have reached the service and used a credit.';
const AGAIN = 'It is sent again only when you ask for that with `again`.';

const TEXT: Record<string, string> = {
  timeout: `No answer in time, so the address was not checked. ${MAYBE_PAID} ${AGAIN}`,
  connection_error: `The API could not be reached, so the address was not checked. ${MAYBE_PAID} ${AGAIN}`,
  unexpected_response: `The API gave an answer that could not be read, so the address was not checked. ${MAYBE_PAID} ${AGAIN}`,
  no_answer: `The function that asked was stopped before the answer came. ${MAYBE_PAID} ${AGAIN}`,
  internal_error: `The API had an internal error, so the address was not checked. ${MAYBE_PAID} ${AGAIN}`,
  unauthorized:
    'The API key was refused (wrong or revoked), so the address was not checked. Set a valid key in EV_API_KEY.',
  insufficient_credits: 'The account has no credits left, so the address was not checked. Nothing was charged.',
  forbidden: 'This API key or account may not do this, so nothing was checked. The key needs "Validate addresses".',
  forbidden_origin: 'This API key may not be used from here, so the address was not checked. Use a server key.',
  key_daily_cap: 'The API key has reached its daily limit, so the address was not checked. Nothing was charged.',
  rate_limited: 'Too many checks in a short time, so the address was not checked. Nothing was charged.',
  service_unavailable: 'The service is busy or unavailable, so the address was not checked. Nothing was charged.',
  invalid_request: 'The API refused the request as malformed, so the address was not checked.',
  not_an_address: 'This is not an email address (empty, a link, or without one @), so nothing was sent.',
  bad_region: 'EV_REGION is neither us nor eu, so nothing was sent. Remove it for the US.',
  not_configured: 'EV_API_KEY is not a server key of email-validation.org, so nothing was sent.',
};

const CAN_RETRY = new Set(['internal_error', 'rate_limited', 'service_unavailable']);
const NO_ANSWER = new Set(['timeout', 'connection_error', 'unexpected_response', 'no_answer']);

export function checkError(
  code: string,
  from: { status?: number | null; requestId?: string | null; retryAfter?: number | null } = {},
): CheckError {
  const status = from.status ?? null;
  // our own 503 is never charged (ask.ts names one that is not ours `unexpected_response`); another 5xx can come from between us and the service, after the check
  const maybePaid = NO_ANSWER.has(code) || (status !== null && status >= 500 && status !== 503);
  return {
    code,
    message: TEXT[code] ?? `The API answered with an error (${code}), so the address was not checked.`,
    can_retry: CAN_RETRY.has(code) && !maybePaid, // what may have been paid is never marked for another try
    may_have_used_credit: maybePaid,
    retry_after_seconds: from.retryAfter ?? null,
    http_status: status,
    request_id: from.requestId ?? null,
  };
}
