import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';
import { answerFields, errorFields, resultFields, state } from './shapes.js';
export default defineSchema({
    /** One row per address: the kept answer and the check that is under way. */
    checks: defineTable({
        key: v.string(),
        email: v.string(),
        state,
        result: v.union(resultFields, v.null()),
        checked_at: v.union(v.string(), v.null()),
        error: v.union(errorFields, v.null()),
        /** Which attempt this is: an answer to an older one is not written over a newer one. */
        run: v.number(),
        fresh: v.boolean(),
        /** Set for a check in the background: until when a rate limit may still be waited out (milliseconds). */
        wait_until: v.union(v.number(), v.null()),
        /** The scheduled function that asks (`waiting`) or that gives the check up (`asking`). */
        job: v.union(v.id('_scheduled_functions'), v.null()),
        /** The app's functions to call with the answer. */
        listeners: v.array(v.object({ handle: v.string(), email: v.string(), context: v.union(v.string(), v.null()) })),
    }).index('by_key', ['key']),
    /** The app's functions that are about to be called, each with its answer: deleted when that is done. */
    tells: defineTable({
        key: v.string(),
        handle: v.string(),
        email: v.string(),
        context: v.union(v.string(), v.null()),
        answer: answerFields,
    }).index('by_key', ['key']),
    /** At most one row: until when nothing is sent, and why. */
    pauses: defineTable({ until: v.number(), stop: v.boolean(), error: errorFields }),
});
