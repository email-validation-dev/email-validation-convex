/// <reference types="vite/client" />
/**
 * For your own tests with `convex-test`: `register(t)` adds the component to a test. Its checks go through the global
 * `fetch`, so give that a stub.
 */

import { componentsGeneric, type GenericSchema, type SchemaDefinition } from 'convex/server';
import type { TestConvex } from 'convex-test';
import type { ComponentApi } from './component/_generated/component.js';
import schema from './component/schema.js';

const modules = import.meta.glob('./component/**/*.ts');

export function register(
  t: TestConvex<SchemaDefinition<GenericSchema, boolean>>,
  name: string = 'emailValidation',
): ComponentApi {
  t.registerComponent(name, schema, modules);
  return componentsGeneric()[name] as unknown as ComponentApi;
}

export default { register, schema, modules };
