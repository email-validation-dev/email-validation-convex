/** The answer as the component gives it. */
/** What the API said about an address, under the API's own names. */
export interface Result {
    /** `valid`, `invalid`, `catch_all`, `disposable` or `unknown`. */
    status: string;
    reason: string;
    /** `send`, `send_with_caution`, `remove` or `retry_later`; `null` when the answer named none of them. */
    action: string | null;
    did_you_mean: string | null;
    free_email: boolean | null;
    role_account: boolean | null;
    disposable: boolean | null;
    catch_all_domain: boolean | null;
    /** 1 when the check cost a credit. */
    credits_used: number | null;
    request_id: string | null;
}
/** Why there is no answer: a fixed code and text, never the key or the address. */
export interface CheckError {
    code: string;
    message: string;
    /** Asking again later may give an answer. */
    can_retry: boolean;
    /** The request may have reached the service and used a credit. */
    may_have_used_credit: boolean;
    retry_after_seconds: number | null;
    http_status: number | null;
    request_id: string | null;
}
/**
 * One address. `answered`: `result` is the answer (`unknown` is an answer too, not a verdict). `waiting` and `asking`: a
 * check is under way. `failed`: no answer, `error` says why; this says nothing about the address. A `result` beside any
 * other state or beside an `error` is the older answer, from `checked_at`.
 */
export interface Answer {
    email: string;
    state: 'waiting' | 'asking' | 'answered' | 'failed';
    result: Result | null;
    /** When the answer came: ISO 8601, UTC. */
    checked_at: string | null;
    error: CheckError | null;
}
/** What a set of addresses would cost, before anything is sent. */
export interface Estimate {
    /** The values given. */
    given: number;
    /** Values that are not an address: never sent. */
    not_addresses: number;
    /** Different addresses among the rest. */
    unique: number;
    /** Addresses with a kept answer: free. */
    kept: number;
    /** Addresses that wait or are being asked already. */
    underway: number;
    /** Addresses whose last check got no answer and may have been paid: not sent again without `again`. */
    unclear: number;
    /** Addresses that would be sent, one at most a credit each. */
    to_check: number;
    max_credits: number;
}
