/** What counts as an address, and which two are the same one. */

/** The longest address the API takes. */
const MAX_ADDRESS = 254;
/** A link is never an address: `mailto:`, `https://…`, `//host/…`. */
const LINK = /^[a-z][a-z0-9+.-]*:|\/\//i;

/** The address as sent: trimmed; `null` when the value is not one (empty, a link, no single `@`). */
export function asAddress(value: string): string | null {
  const text = value.trim();
  if (text === '' || text.length > MAX_ADDRESS || /\s/.test(text) || LINK.test(text)) return null;
  const at = text.lastIndexOf('@');
  if (at <= 0 || at === text.length - 1 || text.indexOf('@') !== at) return null;
  return text;
}

/**
 * The key an answer is kept under: `A` to `Z` before the `@` and the domain in lower case. A domain whose lower case
 * could be another domain keeps a key of its own, as typed with a space.
 */
export function addressKey(address: string): string {
  const text = address.trim();
  const at = text.lastIndexOf('@') + 1;
  const name = text.slice(0, at).replace(/[A-Z]/g, (c) => c.toLowerCase());
  const domain = text.slice(at).replace(/[^\u0530-\u1dff\u1f00-\uffff]+/g, (typed) => typed.toLowerCase());
  const own = domain.includes('\u03c2') || domain !== domain.normalize('NFC');
  return name + (own ? `${text.slice(at)} ` : domain);
}
