/** The same shapes as in types.ts, as Convex validators. */
import { v } from 'convex/values';
const text = v.union(v.string(), v.null());
const flag = v.union(v.boolean(), v.null());
const count = v.union(v.number(), v.null());
export const resultFields = v.object({
    status: v.string(),
    reason: v.string(),
    action: text,
    did_you_mean: text,
    free_email: flag,
    role_account: flag,
    disposable: flag,
    catch_all_domain: flag,
    credits_used: count,
    request_id: text,
});
export const errorFields = v.object({
    code: v.string(),
    message: v.string(),
    can_retry: v.boolean(),
    may_have_used_credit: v.boolean(),
    retry_after_seconds: count,
    http_status: count,
    request_id: text,
});
export const state = v.union(v.literal('waiting'), v.literal('asking'), v.literal('answered'), v.literal('failed'));
export const answerFields = v.object({
    email: v.string(),
    state,
    result: v.union(resultFields, v.null()),
    checked_at: text,
    error: v.union(errorFields, v.null()),
});
const number = v.number();
export const estimateFields = v.object({
    given: number,
    not_addresses: number,
    unique: number,
    kept: number,
    underway: number,
    unclear: number,
    to_check: number,
    max_credits: number,
});
