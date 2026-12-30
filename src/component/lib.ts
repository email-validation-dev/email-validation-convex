/**
 * The component's functions. A check is claimed in one transaction, sent once, and written back in another:
 * - an address with a kept answer is not sent again (a catch-all and a full mailbox: not for a day);
 * - two callers of one address share one request;
 * - a request without an answer may have been paid, so it is sent again only when somebody says so (`again`);
 * - a rate limit or a busy service costs nothing: a check in the background waits and goes on, for up to an hour.
 * Convex keeps the arguments of a scheduled function for seven days, so those hold ids only, never an address.
 */
import type { FunctionHandle } from 'convex/server';
import { ConvexError, v } from 'convex/values';
import { internal } from './_generated/api.js';
import type { Doc, Id } from './_generated/dataModel.js';
import {
  action,
  env,
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
  mutation,
  type QueryCtx,
  query,
} from './_generated/server.js';
import { addressKey, asAddress } from './address.js';
import { ask, balance, type Outcome, settingsOf } from './ask.js';
import { checkError } from './messages.js';
import { answerFields, errorFields, estimateFields, resultFields } from './shapes.js';
import type { Answer, CheckError, Estimate } from './types.js';

/** The most addresses one call takes. */
export const MAX_ADDRESSES = 500;
/** Milliseconds between the starts of a list's checks: four a second. */
export const SPACING_MS = 250;
/** How long a catch-all and a full mailbox are kept: these change. */
export const DAY_MS = 24 * 60 * 60 * 1000;
/** How long a background check waits out rate limits before it gives up. */
export const MAX_WAIT_MS = 60 * 60 * 1000;
/** After this long without word from the function that asked, the check is given up. */
export const GIVE_UP_MS = 90_000;
/** How long nothing is sent after a refused key, an empty account or a daily cap. */
export const STOP_MS = 60_000;
/** How long nothing is sent after a 429 or 503 that does not say. */
export const PAUSE_MS = 30_000;
/** The most functions one mutation starts here for those who wait: Convex allows 1,000. */
const TELL_AT_ONCE = 500;
/** How long a caller waits for a check that another caller has under way. */
const JOIN_MS = 20_000;
const LOOK_EVERY_MS = 500;

type Check = Doc<'checks'>;
type Standing = 'kept' | 'underway' | 'unclear' | 'send';
interface Wish {
  fresh?: boolean | undefined;
  again?: boolean | undefined;
}

/** What asking for this address now would mean. */
function standing(check: Check | null, wish: Wish, now: number): Standing {
  if (!check) return 'send';
  if (check.state === 'waiting' || check.state === 'asking') return 'underway';
  if (check.result && !wish.fresh && keeps(check.result, check.checked_at, now)) return 'kept';
  return check.error?.may_have_used_credit && !wish.again ? 'unclear' : 'send';
}

/** Whether an answer still stands. `unknown` is no verdict and was free. */
function keeps(result: { status: string; reason: string }, checkedAt: string | null, now: number): boolean {
  return result.status !== 'unknown' && !(lastsADay(result) && isOver(checkedAt, now));
}

const lastsADay = (result: { status: string; reason: string }) =>
  result.status === 'catch_all' || result.reason === 'mailbox_full';
const isOver = (checkedAt: string | null, now: number) => checkedAt === null || now - Date.parse(checkedAt) >= DAY_MS;

/** The row's answer, without one whose day is over: `expire` deletes that, and may come a little later. */
function lasting({ result, checked_at }: Check): Pick<Check, 'result' | 'checked_at'> {
  const over = result && lastsADay(result) && isOver(checked_at, Date.now());
  return over ? { result: null, checked_at: null } : { result, checked_at };
}

/** Whether a row still says something without its answer: a check under way, or one that may have been paid. */
const saysMore = (check: Check) =>
  check.state === 'waiting' || check.state === 'asking' || check.error?.may_have_used_credit === true;

/** What there is to say about an address; null when its answer's day is over and there is nothing else. */
function answerOf(check: Check, email: string): Answer | null {
  const { result, checked_at } = lasting(check);
  if (check.result && !result && !saysMore(check)) return null;
  const state = check.state === 'answered' && !result ? 'failed' : check.state;
  return { email, state, result, checked_at, error: check.error };
}

/** An address that was not sent. */
function notSent(email: string, error: CheckError, check: Check | null = null): Answer {
  const { result, checked_at } = check ? lasting(check) : { result: null, checked_at: null };
  return { email, state: result ? 'answered' : 'failed', result, checked_at, error };
}

function find(ctx: QueryCtx, email: string): Promise<Check | null> {
  const key = addressKey(email);
  return ctx.db
    .query('checks')
    .withIndex('by_key', (q) => q.eq('key', key))
    .unique();
}

function atMost(emails: readonly string[]): void {
  if (emails.length > MAX_ADDRESSES) {
    throw new ConvexError({ code: 'too_many_addresses', given: emails.length, max: MAX_ADDRESSES });
  }
}

interface Row {
  email: string;
  check: Check | null;
  standing: Standing;
}

/** Each different address of a list with its row, and what the list would cost. */
async function plan(ctx: QueryCtx, emails: readonly string[], wish: Wish): Promise<{ rows: Row[]; cost: Estimate }> {
  atMost(emails);
  const now = Date.now();
  const byKey = new Map<string, string>();
  let notAddresses = 0;
  for (const value of emails) {
    const email = asAddress(value);
    if (email === null) notAddresses++;
    else if (!byKey.has(addressKey(email))) byKey.set(addressKey(email), email);
  }
  const rows = await Promise.all(
    [...byKey.values()].map(async (email) => {
      const check = await find(ctx, email);
      return { email, check, standing: standing(check, wish, now) };
    }),
  );
  const how = (is: Standing) => rows.filter((row) => row.standing === is).length;
  return {
    rows,
    cost: {
      given: emails.length,
      not_addresses: notAddresses,
      unique: rows.length,
      kept: how('kept'),
      underway: how('underway'),
      unclear: how('unclear'),
      to_check: how('send'),
      max_credits: how('send'),
    },
  };
}

interface Listener {
  handle: string;
  email: string;
  context: string | null;
}

/** Has the app's functions called with the answer, each in a transaction of its own (`tellOne`). */
async function tell(ctx: MutationCtx, listeners: readonly Listener[], answer: Answer): Promise<void> {
  const ids: Id<'tells'>[] = [];
  for (const listener of listeners) {
    const { email } = listener;
    ids.push(await ctx.db.insert('tells', { ...listener, key: keyOf(email), answer: { ...answer, email } }));
  }
  await startTelling(ctx, ids);
}

async function startTelling(ctx: MutationCtx, ids: Id<'tells'>[]): Promise<void> {
  for (const id of ids.slice(0, TELL_AT_ONCE)) await ctx.scheduler.runAfter(0, internal.lib.tellOne, { id });
  const rest = ids.slice(TELL_AT_ONCE);
  if (rest.length > 0) await ctx.scheduler.runAfter(0, internal.lib.tellMore, { ids: rest });
}

/** What `forget` finds it by: something that is no address counts as it was given. */
const keyOf = (value: string) => (asAddress(value) === null ? value : addressKey(value));

async function cancel(ctx: MutationCtx, check: Check): Promise<void> {
  if (check.job) await ctx.scheduler.cancel(check.job);
}

/** The pause that is on now, its error saying how long it still lasts. */
async function pauseNow(ctx: QueryCtx): Promise<{ until: number; stop: boolean; error: CheckError } | null> {
  const pause = await ctx.db.query('pauses').first();
  const left = pause ? pause.until - Date.now() : 0;
  if (!pause || left <= 0) return null;
  const error = { ...pause.error, retry_after_seconds: Math.ceil(left / 1000) };
  return { until: pause.until, stop: pause.stop, error };
}

/** Stops sending for a while after an answer that every other check would get too. */
async function pauseFor(ctx: MutationCtx, error: CheckError): Promise<number | null> {
  const { http_status: status, code } = error;
  const stop = status === 401 || status === 402 || status === 403 || code === 'key_daily_cap';
  // a 429 or 503 that is not ours may have been paid: not sent again by itself
  if (!stop && (error.may_have_used_credit || (status !== 429 && status !== 503))) return null;
  const asked = (error.retry_after_seconds ?? 0) * 1000 || PAUSE_MS;
  const until = Date.now() + (stop ? STOP_MS : Math.min(Math.max(1000, asked), MAX_WAIT_MS));
  const pause = await ctx.db.query('pauses').first();
  if (!pause) await ctx.db.insert('pauses', { until, stop, error });
  // a longer pause that is on already stays; a stop takes the place of a wait
  else if (until > pause.until || (stop && !pause.stop)) await ctx.db.replace(pause._id, { until, stop, error });
  return stop ? null : until;
}

type Ticket = { id: Id<'checks'>; run: number };

/** Marks the check as being asked, with a function that gives it up if no word comes. */
async function claimed(ctx: MutationCtx, check: Check, fresh: boolean): Promise<Ticket> {
  const run = check.run + 1;
  const job = await ctx.scheduler.runAfter(GIVE_UP_MS, internal.lib.giveUp, { id: check._id, run });
  await ctx.db.patch(check._id, { state: 'asking', run, job, fresh, error: null });
  return { id: check._id, run };
}

/** No answer: keeps the older one, says why, and tells who waits for it. */
async function failed(ctx: MutationCtx, check: Check, error: CheckError): Promise<Answer> {
  const answer = notSent(check.email, error, check);
  const { state, result, checked_at } = answer;
  await ctx.db.patch(check._id, { state, result, checked_at, error, job: null, wait_until: null, listeners: [] });
  await tell(ctx, check.listeners, answer);
  return answer;
}

const wish = { fresh: v.optional(v.boolean()), again: v.optional(v.boolean()) };
const ticket = { id: v.id('checks'), run: v.number() };

/** What a list would cost. Sends nothing. */
export const estimate = query({
  args: { emails: v.array(v.string()), ...wish },
  returns: estimateFields,
  handler: async (ctx, args): Promise<Estimate> => (await plan(ctx, args.emails, args)).cost,
});

/** The kept answers, in the order given; `null` for an address without one. Sends nothing. */
export const answers = query({
  args: { emails: v.array(v.string()) },
  returns: v.array(v.union(answerFields, v.null())),
  handler: async (ctx, args): Promise<(Answer | null)[]> => {
    atMost(args.emails);
    return await Promise.all(
      args.emails.map(async (value: string) => {
        const email = asAddress(value);
        if (email === null) return notSent(value, checkError('not_an_address'));
        const check = await find(ctx, email);
        return check && answerOf(check, email);
      }),
    );
  },
});

/**
 * Checks addresses in the background, four a second. Throws `over_max_credits`, and starts nothing, when more would be
 * sent than `max_credits` allows. `on_result` (a function handle of a mutation) is called once per different address,
 * at once for one with a kept answer.
 */
export const start = mutation({
  args: {
    emails: v.array(v.string()),
    max_credits: v.number(),
    ...wish,
    on_result: v.optional(v.string()),
    context: v.optional(v.string()),
  },
  returns: estimateFields,
  handler: async (ctx, args): Promise<Estimate> => {
    const { rows, cost } = await plan(ctx, args.emails, args);
    if (!(cost.to_check <= args.max_credits)) {
      throw new ConvexError({ code: 'over_max_credits', to_check: cost.to_check, max_credits: args.max_credits });
    }
    const handle = args.on_result;
    const listen = (email: string): Listener[] =>
      handle === undefined ? [] : [{ handle, email, context: args.context ?? null }];
    for (const value of new Set<string>(args.emails)) {
      if (asAddress(value) !== null) continue;
      await tell(ctx, listen(value), notSent(value, checkError('not_an_address')));
    }
    let place = 0;
    for (const { email, check, standing: is } of rows) {
      if (is === 'send') {
        const row = {
          email,
          state: 'waiting' as const,
          error: null,
          fresh: args.fresh ?? false,
          wait_until: Date.now() + MAX_WAIT_MS,
          listeners: listen(email),
        };
        const id =
          check?._id ??
          (await ctx.db.insert('checks', {
            ...row,
            key: addressKey(email),
            result: null,
            checked_at: null,
            run: 0,
            job: null,
          }));
        const job = await ctx.scheduler.runAfter(place++ * SPACING_MS, internal.lib.work, { id });
        await ctx.db.patch(id, { ...row, job });
      } else if (is === 'underway' && check) {
        await ctx.db.patch(check._id, {
          listeners: [...check.listeners, ...listen(email)],
          // one that a caller of `check` has under way waits out a rate limit from now on
          wait_until: check.wait_until ?? Date.now() + MAX_WAIT_MS,
        });
      } else if (check) {
        const answer = answerOf(check, email);
        if (answer) await tell(ctx, listen(email), answer);
      }
    }
    return cost;
  },
});

/** Checks one address now and waits for the answer. For actions. */
export const check = action({
  args: { email: v.string(), ...wish },
  returns: answerFields,
  handler: async (ctx, args): Promise<Answer> => {
    const email = asAddress(args.email);
    if (email === null) return notSent(args.email, checkError('not_an_address'));
    const settings = settingsOf(env);
    const stopped = 'code' in settings ? settings : null;
    const { fresh, again } = args;
    const until = Date.now() + JOIN_MS;
    for (;;) {
      const claim = await ctx.runMutation(internal.lib.claim, { email, fresh, again, stopped });
      if (claim.ticket && !('code' in settings)) {
        const outcome = await ask(settings, email, claim.fresh);
        const answer = await ctx.runMutation(internal.lib.finish, { ...claim.ticket, ...outcome });
        // the row was removed meanwhile: the answer is given all the same
        return answer ? { ...answer, email } : lone(email, outcome);
      }
      if (claim.answer) return claim.answer;
      // another caller has this address under way: its answer is ours too, also when it is a failure
      const joined = await joinedAnswer(ctx.runQuery, email, until);
      if (joined) return joined;
    }
  },
});

function lone(email: string, outcome: Outcome): Answer {
  if (outcome.error) return notSent(email, outcome.error);
  return { email, state: 'answered', result: outcome.result, checked_at: new Date().toISOString(), error: null };
}

type RunQuery = (reference: typeof internal.lib.look, args: { email: string }) => Promise<Answer | null>;

/** Waits for a check that is under way. Null when its row is gone. */
async function joinedAnswer(runQuery: RunQuery, email: string, until: number): Promise<Answer | null> {
  for (;;) {
    const answer = await runQuery(internal.lib.look, { email });
    if (answer?.state !== 'asking' || Date.now() >= until) return answer;
    await new Promise((resolve) => setTimeout(resolve, LOOK_EVERY_MS));
  }
}

/** The account's credits: free, and a test of the key. For actions. */
export const credits = action({
  args: {},
  returns: v.object({ balance: v.union(v.number(), v.null()), error: v.union(errorFields, v.null()) }),
  handler: async (): Promise<{ balance: number | null; error: CheckError | null }> => {
    const settings = settingsOf(env);
    return 'code' in settings ? { balance: null, error: settings } : await balance(settings);
  },
});

/**
 * Deletes everything kept about these addresses. A check under way is given up; one already sent may be paid. A
 * function of the app that was not called yet is not called any more.
 */
export const forget = mutation({
  args: { emails: v.array(v.string()) },
  returns: v.number(),
  handler: async (ctx, args): Promise<number> => {
    atMost(args.emails);
    let deleted = 0;
    for (const value of args.emails) {
      const tells = await ctx.db
        .query('tells')
        .withIndex('by_key', (q) => q.eq('key', keyOf(value)))
        .collect();
      for (const one of tells) await ctx.db.delete(one._id);
      const email = asAddress(value);
      const found = email === null ? null : await find(ctx, email);
      if (found) {
        await cancel(ctx, found);
        await ctx.db.delete(found._id);
      }
      if (found || tells.length > 0) deleted++;
    }
    return deleted;
  },
});

export const look = internalQuery({
  args: { email: v.string() },
  returns: v.union(answerFields, v.null()),
  handler: async (ctx, { email }): Promise<Answer | null> => {
    const found = await find(ctx, email);
    return found && answerOf(found, email);
  },
});

/** For `check`: a ticket to send, or the answer there is, or neither when another caller is asking now. */
export const claim = internalMutation({
  args: { email: v.string(), ...wish, stopped: v.union(errorFields, v.null()) },
  returns: v.object({
    ticket: v.union(v.object(ticket), v.null()),
    fresh: v.boolean(),
    answer: v.union(answerFields, v.null()),
  }),
  handler: async (ctx, args): Promise<{ ticket: Ticket | null; fresh: boolean; answer: Answer | null }> => {
    const { email } = args;
    const found = await find(ctx, email);
    const is = standing(found, args, Date.now());
    const none = { ticket: null, fresh: false };
    if (found?.state === 'asking') return { ...none, answer: null };
    if (found && (is === 'kept' || is === 'unclear')) return { ...none, answer: answerOf(found, email) };
    const refused = args.stopped ?? (await pauseNow(ctx))?.error;
    if (refused) return { ...none, answer: notSent(email, refused, found) };
    if (found) {
      // a check that waits in the background is asked now instead
      await cancel(ctx, found);
      const fresh = args.fresh === true || (found.state === 'waiting' && found.fresh);
      return { ticket: await claimed(ctx, found, fresh), fresh, answer: null };
    }
    const fresh = args.fresh === true;
    const id = await ctx.db.insert('checks', {
      key: addressKey(email),
      email,
      state: 'waiting',
      result: null,
      checked_at: null,
      error: null,
      run: 0,
      fresh,
      wait_until: null,
      job: null,
      listeners: [],
    });
    const added = await ctx.db.get(id);
    return { ticket: added && (await claimed(ctx, added, fresh)), fresh, answer: null };
  },
});

/**
 * The turn of a check that waits. A mutation, because Convex runs a scheduled mutation for certain and a scheduled
 * action at most once: from here on, `giveUp` stands behind the action that sends.
 */
export const work = internalMutation({
  args: { id: v.id('checks') },
  returns: v.null(),
  handler: async (ctx, { id }): Promise<null> => {
    const waiting = await ctx.db.get(id);
    if (waiting?.state !== 'waiting') return null;
    const pause = await pauseNow(ctx);
    if (!pause) {
      await ctx.scheduler.runAfter(0, internal.lib.send, await claimed(ctx, waiting, waiting.fresh));
    } else if (pause.stop || !(await waitOn(ctx, waiting, pause.until))) {
      await failed(ctx, waiting, pause.error);
    }
    return null;
  },
});

/** Sends one check of the background. */
export const send = internalAction({
  args: ticket,
  returns: v.null(),
  handler: async (ctx, mine): Promise<null> => {
    const due = await ctx.runMutation(internal.lib.due, mine);
    if (!due) return null;
    const settings = settingsOf(env);
    const outcome: Outcome =
      'code' in settings ? { result: null, error: settings } : await ask(settings, due.email, due.fresh);
    await ctx.runMutation(internal.lib.finish, { ...mine, ...outcome });
    return null;
  },
});

/**
 * What to send, or null when the check was given up or forgotten before its action got to run. The time after which it
 * is given up begins anew: on a small plan the action may have waited for its turn.
 */
export const due = internalMutation({
  args: ticket,
  returns: v.union(v.object({ email: v.string(), fresh: v.boolean() }), v.null()),
  handler: async (ctx, { id, run }): Promise<{ email: string; fresh: boolean } | null> => {
    const mine = await ctx.db.get(id);
    if (mine?.state !== 'asking' || mine.run !== run) return null;
    await cancel(ctx, mine);
    const job = await ctx.scheduler.runAfter(GIVE_UP_MS, internal.lib.giveUp, { id, run });
    await ctx.db.patch(id, { job });
    return { email: mine.email, fresh: mine.fresh };
  },
});

/** Puts a background check back until the pause is over. False when it has waited long enough. */
async function waitOn(ctx: MutationCtx, waiting: Check, until: number): Promise<boolean> {
  if (waiting.wait_until === null || until > waiting.wait_until) return false;
  // spread over ten seconds, so a list does not come back all at once
  const at = until + Math.floor(Math.random() * 10_000);
  const job = await ctx.scheduler.runAt(at, internal.lib.work, { id: waiting._id });
  await ctx.db.patch(waiting._id, { state: 'waiting', job });
  return true;
}

/** Writes what came of a request. Null when the row is gone or a newer attempt has it. */
export const finish = internalMutation({
  args: { ...ticket, result: v.union(resultFields, v.null()), error: v.union(errorFields, v.null()) },
  returns: v.union(answerFields, v.null()),
  handler: async (ctx, args): Promise<Answer | null> => {
    const { id, run, result, error } = args;
    const asked = await ctx.db.get(id);
    if (!asked || asked.run !== run) return null;
    if (result) {
      // also after the check was given up: a paid answer that comes late is kept
      if (asked.state === 'asking') await cancel(ctx, asked);
      const answer: Answer = {
        email: asked.email,
        state: 'answered',
        result,
        checked_at: new Date().toISOString(),
        error: null,
      };
      const { state, checked_at } = answer;
      await ctx.db.patch(id, { state, result, checked_at, error: null, job: null, wait_until: null, listeners: [] });
      if (checked_at && lastsADay(result)) {
        await ctx.scheduler.runAfter(DAY_MS, internal.lib.expire, { id, checked_at });
      }
      await tell(ctx, asked.listeners, answer);
      return answer;
    }
    if (asked.state !== 'asking' || !error) return answerOf(asked, asked.email);
    await cancel(ctx, asked);
    const until = await pauseFor(ctx, error);
    if (until !== null && (await waitOn(ctx, asked, until))) {
      return answerOf({ ...asked, state: 'waiting' }, asked.email);
    }
    return await failed(ctx, asked, error);
  },
});

/** The function that asked never came back. */
export const giveUp = internalMutation({
  args: ticket,
  returns: v.null(),
  handler: async (ctx, { id, run }): Promise<null> => {
    const asked = await ctx.db.get(id);
    if (asked?.state === 'asking' && asked.run === run) await failed(ctx, asked, checkError('no_answer'));
    return null;
  },
});

/** A catch-all or a full mailbox has lasted its day: the answer goes, unless a newer one took its place. */
export const expire = internalMutation({
  args: { id: v.id('checks'), checked_at: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, checked_at }): Promise<null> => {
    const old = await ctx.db.get(id);
    if (old?.checked_at !== checked_at) return null;
    if (saysMore(old)) {
      const state = old.state === 'answered' ? 'failed' : old.state;
      await ctx.db.patch(id, { state, result: null, checked_at: null });
    } else await ctx.db.delete(id);
    return null;
  },
});

/** Calls one function of the app with its answer. When that throws, only its own work is undone. */
export const tellOne = internalMutation({
  args: { id: v.id('tells') },
  returns: v.null(),
  handler: async (ctx, { id }): Promise<null> => {
    const one = await ctx.db.get(id);
    if (!one) return null;
    const { handle, email, context, answer } = one;
    await ctx.db.delete(id);
    try {
      await ctx.runMutation(handle as FunctionHandle<'mutation'>, { email, context, answer });
    } catch (error) {
      // the app's own error, for the app's own log
      console.error('email-validation: the onResult function failed.', error);
    }
    return null;
  },
});

/** The rest of a long row of functions to call. */
export const tellMore = internalMutation({
  args: { ids: v.array(v.id('tells')) },
  returns: v.null(),
  handler: async (ctx, { ids }): Promise<null> => {
    await startTelling(ctx, ids);
    return null;
  },
});
