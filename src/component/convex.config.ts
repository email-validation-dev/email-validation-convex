import { type ComponentDefinition, defineComponent } from 'convex/server';
import { type VString, v } from 'convex/values';

/**
 * The component and its two settings. A component cannot read the app's environment variables, so the app hands them
 * over in its own convex.config.ts. EV_REGION is any text here and read by `evRegion` (ask.ts): a value that is not a
 * region stops the checks with a message, and never sends an address to the wrong place.
 */
const component: ComponentDefinition<
  // biome-ignore lint/suspicious/noExplicitAny: Convex's own default for a component's exports
  any,
  { EV_API_KEY: VString; EV_REGION: VString<string | undefined, 'optional'> }
> = defineComponent('emailValidation', {
  env: { EV_API_KEY: v.string(), EV_REGION: v.optional(v.string()) },
});

export default component;
