/**
 * One request to the API, through our JavaScript SDK: one attempt, redirects never followed, the key only to our US or
 * EU address. What comes back holds only fields we know, and never a piece of the key.
 */
import {
  ACTIONS,
  DEFAULT_BASE_URL,
  EmailValidation,
  EmailValidationError,
  EU_BASE_URL,
  SDK_VERSION,
  STATUSES,
} from '@email-validation/sdk';
import { checkError } from './messages.js';
import type { CheckError, Result } from './types.js';
import { VERSION } from './version.js';

export const USER_AGENT = `email-validation-convex/${VERSION} (email-validation-js/${SDK_VERSION})`;
/** Seconds the service may spend on a check. */
const CHECK_SECONDS = 10;
/** Milliseconds the answer may take: more than the service spends, so a paid answer is not thrown away. */
export const TIMEOUT_MS = 15_000;
/** A browser key works only from the pages of its allowed origins, never from a server. */
const BROWSER_KEY = /^ev_live_[0-9A-Za-z]{22}browser[0-9A-Za-z]{50}$/;

export interface Settings {
  apiKey: string;
  origin: string;
}
/** What the component's environment holds. */
export interface Env {
  EV_API_KEY?: string | undefined;
  EV_REGION?: string | undefined;
}
export type Outcome = { result: Result; error: null } | { result: null; error: CheckError };

/** The region a setting names. Not set is `us`; `us` and `eu` count in any case, with spaces around. Null for any other
 * value, a blank one too: then nothing is checked. */
export function evRegion(value: unknown): 'us' | 'eu' | null {
  if (value === undefined) return 'us';
  const named = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return named === 'us' || named === 'eu' ? named : null;
}

/** The settings, or why nothing can be sent. */
export function settingsOf(env: Env): Settings | CheckError {
  const apiKey = (env.EV_API_KEY ?? '').trim();
  if (!/^ev_[\x21-\x7e]+$/.test(apiKey) || BROWSER_KEY.test(apiKey)) return checkError('not_configured');
  const region = evRegion(env.EV_REGION);
  if (region === null) return checkError('bad_region');
  return { apiKey, origin: region === 'eu' ? EU_BASE_URL : DEFAULT_BASE_URL };
}

/** The SDK's transport: our address only, our name, no redirects. */
export function sendTo(origin: string): typeof globalThis.fetch {
  return (input, init = {}) => {
    const url = new URL(String(input));
    if (url.origin !== origin) return Promise.reject(new TypeError('Another host than the API.'));
    const headers = new Headers(init.headers);
    headers.set('user-agent', USER_AGENT);
    return globalThis.fetch(url.href, { ...init, headers, redirect: 'manual' });
  };
}

function clientOf(settings: Settings): EmailValidation {
  return new EmailValidation({
    apiKey: settings.apiKey,
    baseUrl: settings.origin,
    timeoutMs: TIMEOUT_MS,
    // a request without an answer may have been paid: it is never sent a second time by itself
    maxRetries: 0,
    fetch: sendTo(settings.origin),
  });
}

/** True when `text` holds 12 or more characters of the key in a row. */
function sharesKey(text: string, key: string): boolean {
  for (let i = 0; i + 12 <= key.length; i++) if (text.includes(key.slice(i, i + 12))) return true;
  return false;
}

/** Our API's codes for a 429 or a 503: no check ran. */
const BUSY = ['rate_limited', 'abuse_throttled', 'key_daily_cap', 'service_unavailable', 'upstream_capacity'];

function errorOf(error: unknown, key: string): CheckError {
  if (!(error instanceof EmailValidationError)) return checkError('connection_error');
  const code = /^[a-z][a-z0-9_]{0,63}$/.test(error.code) && !sharesKey(error.code, key) ? error.code : '';
  const id = requestId(error.requestId, key);
  // a 429 or 503 is our API's own only with one of these codes and our request id: else the check may have been paid
  const ours = (id !== null && BUSY.includes(code)) || (error.status !== 429 && error.status !== 503);
  return checkError((ours && code) || 'unexpected_response', {
    status: error.status || null,
    requestId: id,
    retryAfter: error.retryAfterS,
  });
}

function requestId(value: unknown, key: string): string | null {
  return typeof value === 'string' && /^req_[A-Za-z0-9]{1,60}$/.test(value) && !sharesKey(value, key) ? value : null;
}

/** The answer's fields that we know, each only in its own form; null when it is no answer of ours. */
export function resultOf(answer: unknown, key: string): Result | null {
  if (typeof answer !== 'object' || answer === null) return null;
  const a = answer as Record<string, unknown>;
  if (!(STATUSES as readonly unknown[]).includes(a.status)) return null;
  const flag = (value: unknown) => (typeof value === 'boolean' ? value : null);
  const meant = a.did_you_mean;
  return {
    status: a.status as string,
    reason:
      typeof a.reason === 'string' && /^[a-z_]{1,64}$/.test(a.reason) && !sharesKey(a.reason, key) ? a.reason : '',
    action: (ACTIONS as readonly unknown[]).includes(a.action) ? (a.action as string) : null,
    did_you_mean: typeof meant === 'string' && meant.length <= 320 && !sharesKey(meant, key) ? meant : null,
    free_email: flag(a.free_email),
    role_account: flag(a.role_account),
    disposable: flag(a.disposable),
    catch_all_domain: flag(a.catch_all_domain),
    credits_used: a.credits_used === 0 || a.credits_used === 1 ? a.credits_used : null,
    request_id: requestId(a.request_id, key),
  };
}

/** Checks one address. Never throws: without an answer it says why. */
export async function ask(settings: Settings, email: string, fresh: boolean): Promise<Outcome> {
  try {
    const answer: unknown = await clientOf(settings).validate(email, {
      timeout: CHECK_SECONDS,
      ...(fresh ? { fresh: true } : {}),
    });
    const result = resultOf(answer, settings.apiKey);
    return result
      ? { result, error: null }
      : { result: null, error: checkError('unexpected_response', { status: 200 }) };
  } catch (error) {
    return { result: null, error: errorOf(error, settings.apiKey) };
  }
}

/** The account's balance: free, and a test of the key. */
export async function balance(
  settings: Settings,
): Promise<{ balance: number; error: null } | { balance: null; error: CheckError }> {
  try {
    const credits = await clientOf(settings).credits();
    return typeof credits?.balance === 'number'
      ? { balance: credits.balance, error: null }
      : { balance: null, error: unpaid(checkError('unexpected_response', { status: 200 })) };
  } catch (error) {
    return { balance: null, error: unpaid(errorOf(error, settings.apiKey)) };
  }
}

/** Reading the balance costs nothing, whatever became of the request. */
function unpaid(error: CheckError): CheckError {
  const message = 'The balance could not be read. Reading it costs nothing.';
  return error.may_have_used_credit ? { ...error, can_retry: true, may_have_used_credit: false, message } : error;
}
