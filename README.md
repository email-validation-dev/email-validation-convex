# email-validation.org for Convex

A [Convex](https://www.convex.dev/) component that checks email addresses with the
[email-validation.org](https://email-validation.org/) API. It keeps the answers in a table of its own, so as a rule the
same address is not paid for twice, and your queries update when an answer comes. A catch-all and a full mailbox count
for a day; a check after that costs a credit again.

Licence: MIT ([`LICENSE`](LICENSE)).

- **Now:** `check` asks for one address and gives the answer, in an action.
- **In the background:** `checkLater` starts with your own mutation and tells a mutation of yours the answer.
- **A list:** `estimate` says what up to 500 addresses would cost, and `checkList` stays within the credits you name.

**Tested with** Convex 1.52.0 on its own local server (`convex-local-backend`, 2026-12-23) on 2026-12-23, against a
stand-in of our API. The types were also checked against Convex 1.39.1, the oldest version it takes. It has not run on
Convex Cloud, nor on a real production site.
Guide: https://email-validation.org/docs/guides/convex/

## Install

Version 1.0.4 is a security release. **If you have a version before 1.0.4, replace it now.** A downloaded file does not
update by itself: download the new one and install it as in step 1. `npm ls @email-validation/convex` shows the version
you have.

1. Install it from this repository. npm adds its one dependency, our JavaScript client library:

   ```bash
   npm install "git+https://github.com/email-validation-dev/email-validation-convex.git#v1.0.4"
   ```

2. Create a key on the [API keys page](https://email-validation.org/app/api-keys/) with the permission **Validate
   addresses** and a daily credit cap. Set it for each deployment, before you deploy; the command asks for the value:

   ```bash
   npx convex env set EV_API_KEY
   ```

3. Add the component. It cannot read your app's environment, so hand it the two settings:

   ```ts
   // convex/convex.config.ts
   import { defineApp } from 'convex/server';
   import { v } from 'convex/values';
   import emailValidation from '@email-validation/convex/convex.config.js';

   const app = defineApp({ env: { EV_API_KEY: v.string(), EV_REGION: v.optional(v.string()) } });
   app.use(emailValidation, { env: { EV_API_KEY: app.env.EV_API_KEY, EV_REGION: app.env.EV_REGION } });

   export default app;
   ```

4. Run `npx convex dev`, or deploy.

## A sign-up

The user is saved at once. The check follows, and `checked` gets the answer:

```ts
// convex/signup.ts
import { EmailValidation, resultArgs } from '@email-validation/convex';
import { v } from 'convex/values';
import { components, internal } from './_generated/api';
import { internalMutation, mutation } from './_generated/server';

const emailValidation = new EmailValidation(components.emailValidation, { stopOnRemove: true });

export const signUp = mutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    // your sign-in or rate limit goes here
    const user = await ctx.db.insert('users', { email, doNotMail: false });
    await emailValidation.checkLater(ctx, email, { onResult: internal.signup.checked, context: user });
  },
});

export const checked = internalMutation({
  args: resultArgs,
  handler: async (ctx, { email, context, answer }) => {
    const id = context && ctx.db.normalizeId('users', context);
    const user = id && (await ctx.db.get(id));
    // the address may have changed since
    if (user && user.email === email) await ctx.db.patch(user._id, { doNotMail: emailValidation.stops(answer) });
  },
});
```

A full mailbox is not gone: hold the address back from your mailings, try it again after some weeks, and remove it only
when it is still full.

Anybody can call a public Convex function. Put your sign-in or a rate limit, such as Convex's
[Rate Limiter component](https://www.convex.dev/components/rate-limiter), in front of one that starts checks, or
strangers can spend your credits. Do not give strangers `get`, `getAll` or `forget` either: they would learn which
addresses your app knows, or empty the kept answers. The component's own functions cannot be called from a browser.

## The methods

The class `EmailValidation` takes `components.emailValidation` and its options, below. Each method but `stops` takes
the `ctx` of the function that calls it.

| Method | Call it from | What it does |
| --- | --- | --- |
| `check(ctx, email, wish?)` | an action | Asks now and gives the answer |
| `checkLater(ctx, email, { onResult?, context?, …wish })` | a mutation or an action | Asks in the background, one credit at most |
| `checkList(ctx, emails, { maxCredits, onResult?, context?, …wish })` | a mutation or an action | Asks for up to 500 addresses, four a second. Throws `over_max_credits`, and sends nothing, when it would need more than `maxCredits` |
| `estimate(ctx, emails, wish?)` | any | What the list would cost at most. Sends nothing |
| `get(ctx, email)`, `getAll(ctx, emails)` | any | The kept answers, `null` for an address without one. Sends nothing |
| `forget(ctx, emails)` | a mutation or an action | Deletes what is kept about the addresses. An `onResult` not called yet is not called any more |
| `credits(ctx)` | an action | The balance. Free, and a test of the key |
| `stops(answer)` | anywhere | Whether not to write to this address |

A `wish` is `{ fresh?: boolean, again?: boolean }`:

- `fresh: true` asks anew although an answer is kept. It costs a credit like any check.
- `again: true` asks again after a check that got no answer and may have been paid.

The options of the class:

- `stopOnRemove`: `stops` is true for every answer whose action is `remove`. Off when you leave it out; the samples
  have it on, because a known spam trap is `valid` and its action is `remove`.
- `stopStatuses`: the statuses `stops` is true for, `['invalid', 'disposable']` unless you set it.

## The answer

```ts
{
  email: string;                  // as you gave it
  state: 'waiting' | 'asking' | 'answered' | 'failed';
  result: { status, reason, action, did_you_mean, … } | null;
  checked_at: string | null;      // ISO 8601, UTC
  error: { code, message, can_retry, may_have_used_credit, … } | null;
}
```

- `answered`: `result` is what the API said. `unknown` is an answer too, not a verdict.
- `waiting`, `asking`: a check is under way.
- `failed`: no answer, and `error` says why. That says nothing about the address: it is never "valid" or "invalid".
- A `result` while a check is under way, or beside an `error`, is the older answer, from `checked_at`.

`stops` is false whenever there is no `result`, so nobody is turned away because a check failed.

## What is paid once

- **A kept answer** is given back for free, also for another spelling of the same address. It stays until `forget` or a
  check with `fresh`.
- **A catch-all and a full mailbox** are deleted after a day: `get` gives `null` then, and a check costs a credit again.
  `unknown` is free, and the next check asks again.
- **Callers at the same time** share one request.
- **A request without an answer of ours** (a timeout, a lost connection, a server error, a `429` or `503` from
  anything in between) may have been paid. It is reported
  with `may_have_used_credit: true` and sent again only with `again: true`.
- **A function that Convex stops halfway** is given up after 90 seconds, with the code `no_answer`.
- **Our rate limit or busy service** costs nothing. A check in the background waits as long as the API says, for up to
  an hour; `check` says `rate_limited` or `service_unavailable` at once.
- **A refused key, an empty account or the key's daily cap** stops all checks for a minute; those that were due end
  with that code, unpaid. Start the list again once it is solved: only what is missing is sent.

## Settings

| Variable | Meaning |
| --- | --- |
| `EV_API_KEY` | Your secret server key. A browser key is refused |
| `EV_REGION` | `us` (when it is not set) or `eu` for EU data residency. Any other value: no address is sent (`bad_region`) |

With `eu`, addresses go only to `https://api-eu.email-validation.org`. The answers stay in your own deployment: its
region is your choice at Convex.

## Your own tests

With `convex-test` and Vitest's fake timers, add the component to the test, and give `fetch` a stub:

```ts
import emailValidationTest from '@email-validation/convex/test';

const t = convexTest(schema, modules);
emailValidationTest.register(t);
// … call your sign-up, then let the background check run:
await t.finishAllScheduledFunctions(() => vi.advanceTimersByTime(1000));
```

With `vi.runAllTimers` in its place, the 90 seconds after which a check is given up and the day after which a catch-all is
deleted would pass at once too.

## Take it out

1. Remove your calls, the `app.use(emailValidation, …)` line and its import, and deploy. Convex then says
   `Unmounted component emailValidation`. It keeps the tables with the addresses and answers.
2. To delete those too, do this **before** step 1:

   ```bash
   touch empty.jsonl
   npx convex import --component emailValidation --table checks --replace empty.jsonl
   npx convex import --component emailValidation --table tells --replace empty.jsonl
   ```

   Add `--prod` for the production deployment.
3. Run `npm uninstall @email-validation/convex` and `npx convex env remove EV_API_KEY` (and `EV_REGION`), and revoke
   the key on the API keys page.
