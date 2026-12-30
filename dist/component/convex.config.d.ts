import { type ComponentDefinition } from 'convex/server';
import { type VString } from 'convex/values';
/**
 * The component and its two settings. A component cannot read the app's environment variables, so the app hands them
 * over in its own convex.config.ts. EV_REGION is any text here and read by `evRegion` (ask.ts): a value that is not a
 * region stops the checks with a message, and never sends an address to the wrong place.
 */
declare const component: ComponentDefinition<any, {
    EV_API_KEY: VString;
    EV_REGION: VString<string | undefined, 'optional'>;
}>;
export default component;
