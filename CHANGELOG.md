# Changelog

## [1.0.4] - 2026-12-31

- Security fixes. Please update to 1.0.4.

## [1.0.3] - 2026-12-30

- A check whose answer is not our API's own counts as one that may have been charged.

## [1.0.2] - 2026-12-26

- A check without an answer, or with one that cannot be read, has `can_retry` false: it may have used a credit.

## [1.0.1] - 2026-12-25

- Security fixes. Please update to 1.0.1.

## [1.0.0] - 2026-12-23

- A Convex component that checks one address now, one in the background with your own mutation, or a list of up to 500,
  and keeps the answers in a table of its own.
- `estimate` says what a list would cost before anything is sent; `checkList` refuses to go above `maxCredits`.
- As a rule the same address is not paid for twice: a kept answer is free, callers at the same time share one request,
  and a request that got no answer is sent again only with `again: true`. A catch-all and a full mailbox count for a
  day; a check after that costs a credit again.
- `stopOnRemove` makes `stops` true for every answer whose action is `remove`. It is off when you leave it out, and on
  in the samples.
- US or EU, by `EV_REGION`.
- Tested with Convex 1.52.0 on its local server. Not yet used on Convex Cloud or on a real production site.
