import test from "node:test";
import assert from "node:assert/strict";
import { studioIso, studioInput } from "../admin/time.ts";

test("studio times are independent of browser timezone, including seasonal offsets", () => {
  assert.equal(
    studioIso("2026-11-12T14:00", "America/Detroit"),
    "2026-11-12T19:00:00.000Z",
  );
  assert.equal(
    studioIso("2027-06-12T14:00", "America/Detroit"),
    "2027-06-12T18:00:00.000Z",
  );
  assert.equal(
    studioInput("2026-11-12T19:00:00.000Z", "America/Detroit"),
    "2026-11-12T14:00",
  );
});
test("ambiguous and missing daylight-saving times require another selection", () => {
  assert.throws(
    () => studioIso("2026-11-01T01:30", "America/Detroit"),
    /occurs twice/,
  );
  assert.throws(
    () => studioIso("2027-03-14T02:30", "America/Detroit"),
    /does not exist/,
  );
});
