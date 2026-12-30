/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type { ApiFromModules, FilterApi, FunctionReference } from 'convex/server';
import { anyApi, componentsGeneric } from 'convex/server';
import type * as address from '../address.js';
import type * as ask from '../ask.js';
import type * as lib from '../lib.js';
import type * as messages from '../messages.js';
import type * as shapes from '../shapes.js';
import type * as types from '../types.js';
import type * as version from '../version.js';

const fullApi: ApiFromModules<{
  address: typeof address;
  ask: typeof ask;
  lib: typeof lib;
  messages: typeof messages;
  shapes: typeof shapes;
  types: typeof types;
  version: typeof version;
}> = anyApi as any;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export const api: FilterApi<typeof fullApi, FunctionReference<any, 'public'>> = anyApi as any;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export const internal: FilterApi<typeof fullApi, FunctionReference<any, 'internal'>> = anyApi as any;

export const components = componentsGeneric() as unknown as {};
