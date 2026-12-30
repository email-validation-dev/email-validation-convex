import { defineComponent } from 'convex/server';
import { v } from 'convex/values';
/**
 * The component and its two settings. A component cannot read the app's environment variables, so the app hands them
 * over in its own convex.config.ts. EV_REGION is any text here and read by `evRegion` (ask.ts): a value that is not a
 * region stops the checks with a message, and never sends an address to the wrong place.
 */
const component = defineComponent('emailValidation', {
    env: { EV_API_KEY: v.string(), EV_REGION: v.optional(v.string()) },
});
export default component;
