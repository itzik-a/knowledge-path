import { expect, it } from "vitest";
import { lastJson } from "../shared/last-json.ts";

it("finds the JSON after the searching", () => {
  const text = 'I searched {for} it.\n\n```json\n{"name": "Cottage {5%}", "values": {"kcal": 95}, "cannot": null}\n```';
  expect(lastJson(text)).toEqual({ name: "Cottage {5%}", values: { kcal: 95 }, cannot: null });
  expect(lastJson("no json here")).toBeUndefined();
  expect(lastJson('{"a": 1} then {broken')).toEqual({ a: 1 });
});
