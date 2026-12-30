/**
 * The component from the app's side: `new EmailValidation(components.emailValidation)` in a file of `convex/`. Every
 * method takes the `ctx` of the function that calls it.
 */
import { createFunctionHandle, } from 'convex/server';
import { v } from 'convex/values';
import { answerFields } from '../component/shapes.js';
import { VERSION } from '../component/version.js';
export { VERSION };
/** Validators for the arguments of an `onResult` mutation: `args: resultArgs`. */
export const resultArgs = {
    email: v.string(),
    context: v.union(v.string(), v.null()),
    answer: answerFields,
};
const STATUSES = ['valid', 'invalid', 'catch_all', 'unknown', 'disposable'];
export class EmailValidation {
    component;
    #stopOnRemove;
    #stopStatuses;
    constructor(component, options = {}) {
        const { stopOnRemove = false, stopStatuses = ['invalid', 'disposable'] } = options;
        if (typeof stopOnRemove !== 'boolean')
            throw new TypeError('EmailValidation: stopOnRemove is true or false.');
        const wrong = stopStatuses.find((status) => !STATUSES.includes(status));
        if (wrong !== undefined)
            throw new TypeError(`EmailValidation: stopStatuses has no status "${wrong}".`);
        this.component = component;
        this.#stopOnRemove = stopOnRemove;
        this.#stopStatuses = [...stopStatuses];
    }
    /**
     * Checks one address now and gives the answer (in an action). An address with a kept answer costs nothing. Never
     * throws for a check that failed: look at `state`.
     */
    async check(ctx, email, wish = {}) {
        return await ctx.runAction(this.component.lib.check, { email, ...wish });
    }
    /**
     * Checks one address in the background (in a mutation or an action): at most one credit. In a mutation the check
     * starts only if the mutation is saved. `onResult` is a mutation of yours that gets the answer once.
     */
    async checkLater(ctx, email, options = {}) {
        return await this.checkList(ctx, [email], { ...options, maxCredits: 1 });
    }
    /**
     * Checks up to 500 addresses in the background, four a second. `maxCredits` is the most you agree to spend: ask
     * `estimate` first. When the list needs more, this throws and nothing is sent.
     */
    async checkList(ctx, emails, options) {
        const { maxCredits, onResult, context, fresh, again } = options;
        return await ctx.runMutation(this.component.lib.start, {
            emails,
            max_credits: maxCredits,
            ...(fresh === undefined ? {} : { fresh }),
            ...(again === undefined ? {} : { again }),
            ...(onResult === undefined ? {} : { on_result: await createFunctionHandle(onResult) }),
            ...(context === undefined ? {} : { context }),
        });
    }
    /** What up to 500 addresses would cost at most. Sends nothing. */
    async estimate(ctx, emails, wish = {}) {
        return await ctx.runQuery(this.component.lib.estimate, { emails, ...wish });
    }
    /** The kept answer of an address, or null. Sends nothing; a query that uses it updates when the answer comes. */
    async get(ctx, email) {
        return (await this.getAll(ctx, [email]))[0] ?? null;
    }
    /** The kept answers of up to 500 addresses, in your order. Sends nothing. */
    async getAll(ctx, emails) {
        return await ctx.runQuery(this.component.lib.answers, { emails });
    }
    /** Deletes what is kept about up to 500 addresses; gives the number deleted. */
    async forget(ctx, emails) {
        return await ctx.runMutation(this.component.lib.forget, { emails });
    }
    /** The credits left (in an action): free, and a test of the key. */
    async credits(ctx) {
        return await ctx.runAction(this.component.lib.credits, {});
    }
    /**
     * Whether you should not write to this address. Only an answer can say so: without one this is false, so nobody is
     * turned away because a check failed.
     */
    stops(answer) {
        const result = answer?.result;
        if (!result)
            return false;
        return (this.#stopOnRemove && result.action === 'remove') || this.#stopStatuses.includes(result.status);
    }
}
