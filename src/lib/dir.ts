/* A line's direction from its first strong letter (Hebrew or Arabic: rtl; Latin, Greek, Cyrillic: ltr), set
   explicitly where `dir="auto"` isn't enough: on a row whose text sits in children (Safari doesn't always
   right-align those) or on a flex row whose badge should sit on the right for Hebrew. */
const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const LTR = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/;

export function textDir(s: string | undefined): "rtl" | "ltr" | undefined {
  for (const c of s ?? "") {
    if (RTL.test(c)) return "rtl";
    if (LTR.test(c)) return "ltr";
  }
  return undefined;
}
