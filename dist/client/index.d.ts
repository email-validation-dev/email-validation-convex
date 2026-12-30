/**
 * The component from the app's side: `new EmailValidation(components.emailValidation)` in a file of `convex/`. Every
 * method takes the `ctx` of the function that calls it.
 */
import { type FunctionReference, type GenericActionCtx, type GenericDataModel, type GenericMutationCtx, type GenericQueryCtx } from 'convex/server';
import { type Validator } from 'convex/values';
import type { ComponentApi } from '../component/_generated/component.js';
import type { Answer, CheckError, Estimate, Result } from '../component/types.js';
import { VERSION } from '../component/version.js';
export type { Answer, CheckError, ComponentApi, Estimate, Result };
export { VERSION };
type QueryCtx = Pick<GenericQueryCtx<GenericDataModel>, 'runQuery'>;
type MutationCtx = Pick<GenericMutationCtx<GenericDataModel>, 'runMutation'>;
type ActionCtx = Pick<GenericActionCtx<GenericDataModel>, 'runAction'>;
/** Validators for the arguments of an `onResult` mutation: `args: resultArgs`. */
export declare const resultArgs: {
    email: Validator<string>;
    context: Validator<string | null>;
    answer: Validator<Answer, 'required', any>;
};
/** What an `onResult` mutation is called with. */
export type ResultArgs = {
    /** The address as you gave it. */
    email: string;
    /** Your own text, such as a document's id. */
    context: string | null;
    answer: Answer;
};
type OnResult = FunctionReference<'mutation', 'public' | 'internal', ResultArgs>;
/** Whether an address may be paid for although there is an answer, or may have been. */
export interface Wish {
    /** A new check, also when an answer is kept. */
    fresh?: boolean;
    /** Send again although the last check got no answer and may have used a credit. */
    again?: boolean;
}
export interface Options {
    /** Stop on remove: `stops` is also true for an answer whose action is `remove`. Off unless set. */
    stopOnRemove?: boolean;
    /** The statuses `stops` is true for. Unless set: `invalid` and `disposable`. */
    stopStatuses?: readonly string[];
}
export declare class EmailValidation {
    #private;
    readonly component: ComponentApi;
    constructor(component: ComponentApi, options?: Options);
    /**
     * Checks one address now and gives the answer (in an action). An address with a kept answer costs nothing. Never
     * throws for a check that failed: look at `state`.
     */
    check(ctx: ActionCtx, email: string, wish?: Wish): Promise<Answer>;
    /**
     * Checks one address in the background (in a mutation or an action): at most one credit. In a mutation the check
     * starts only if the mutation is saved. `onResult` is a mutation of yours that gets the answer once.
     */
    checkLater(ctx: MutationCtx, email: string, options?: Wish & {
        onResult?: OnResult;
        context?: string;
    }): Promise<Estimate>;
    /**
     * Checks up to 500 addresses in the background, four a second. `maxCredits` is the most you agree to spend: ask
     * `estimate` first. When the list needs more, this throws and nothing is sent.
     */
    checkList(ctx: MutationCtx, emails: string[], options: Wish & {
        maxCredits: number;
        onResult?: OnResult;
        context?: string;
    }): Promise<Estimate>;
    /** What up to 500 addresses would cost at most. Sends nothing. */
    estimate(ctx: QueryCtx, emails: string[], wish?: Wish): Promise<Estimate>;
    /** The kept answer of an address, or null. Sends nothing; a query that uses it updates when the answer comes. */
    get(ctx: QueryCtx, email: string): Promise<Answer | null>;
    /** The kept answers of up to 500 addresses, in your order. Sends nothing. */
    getAll(ctx: QueryCtx, emails: string[]): Promise<(Answer | null)[]>;
    /** Deletes what is kept about up to 500 addresses; gives the number deleted. */
    forget(ctx: MutationCtx, emails: string[]): Promise<number>;
    /** The credits left (in an action): free, and a test of the key. */
    credits(ctx: ActionCtx): Promise<{
        balance: number | null;
        error: CheckError | null;
    }>;
    /**
     * Whether you should not write to this address. Only an answer can say so: without one this is false, so nobody is
     * turned away because a check failed.
     */
    stops(answer: Answer | null): boolean;
}
