/**
 * Generated `ComponentApi` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */
import type { FunctionReference } from 'convex/server';
/**
 * A utility for referencing a Convex component's exposed API.
 *
 * Useful when expecting a parameter like `components.myComponent`.
 * Usage:
 * ```ts
 * async function myFunction(ctx: QueryCtx, component: ComponentApi) {
 *   return ctx.runQuery(component.someFile.someQuery, { ...args });
 * }
 * ```
 */
export type ComponentApi<Name extends string | undefined = string | undefined> = {
    lib: {
        answers: FunctionReference<'query', 'internal', {
            emails: Array<string>;
        }, Array<{
            checked_at: string | null;
            email: string;
            error: {
                can_retry: boolean;
                code: string;
                http_status: number | null;
                may_have_used_credit: boolean;
                message: string;
                request_id: string | null;
                retry_after_seconds: number | null;
            } | null;
            result: {
                action: string | null;
                catch_all_domain: boolean | null;
                credits_used: number | null;
                did_you_mean: string | null;
                disposable: boolean | null;
                free_email: boolean | null;
                reason: string;
                request_id: string | null;
                role_account: boolean | null;
                status: string;
            } | null;
            state: 'waiting' | 'asking' | 'answered' | 'failed';
        } | null>, Name>;
        check: FunctionReference<'action', 'internal', {
            again?: boolean;
            email: string;
            fresh?: boolean;
        }, {
            checked_at: string | null;
            email: string;
            error: {
                can_retry: boolean;
                code: string;
                http_status: number | null;
                may_have_used_credit: boolean;
                message: string;
                request_id: string | null;
                retry_after_seconds: number | null;
            } | null;
            result: {
                action: string | null;
                catch_all_domain: boolean | null;
                credits_used: number | null;
                did_you_mean: string | null;
                disposable: boolean | null;
                free_email: boolean | null;
                reason: string;
                request_id: string | null;
                role_account: boolean | null;
                status: string;
            } | null;
            state: 'waiting' | 'asking' | 'answered' | 'failed';
        }, Name>;
        credits: FunctionReference<'action', 'internal', {}, {
            balance: number | null;
            error: {
                can_retry: boolean;
                code: string;
                http_status: number | null;
                may_have_used_credit: boolean;
                message: string;
                request_id: string | null;
                retry_after_seconds: number | null;
            } | null;
        }, Name>;
        estimate: FunctionReference<'query', 'internal', {
            again?: boolean;
            emails: Array<string>;
            fresh?: boolean;
        }, {
            given: number;
            kept: number;
            max_credits: number;
            not_addresses: number;
            to_check: number;
            unclear: number;
            underway: number;
            unique: number;
        }, Name>;
        forget: FunctionReference<'mutation', 'internal', {
            emails: Array<string>;
        }, number, Name>;
        start: FunctionReference<'mutation', 'internal', {
            again?: boolean;
            context?: string;
            emails: Array<string>;
            fresh?: boolean;
            max_credits: number;
            on_result?: string;
        }, {
            given: number;
            kept: number;
            max_credits: number;
            not_addresses: number;
            to_check: number;
            unclear: number;
            underway: number;
            unique: number;
        }, Name>;
    };
};
