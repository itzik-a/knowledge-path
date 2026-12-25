/* Character codes in HTML (&#8217; or &#x1F389;) as text. A page can hold a number that is no character, and
   String.fromCodePoint throws on one: until 2026-12-25 that lost the page, the recipe, or the whole feed it was in. */

/** The character a code stands for; � when it can't be one (0, half of a pair, past the last one), as in a browser. */
export const charOf = (code: number): string =>
  code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "\uFFFD";
