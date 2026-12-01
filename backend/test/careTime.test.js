import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  CARE_TIME_ZONE,
  CARE_UTC_OFFSET_MINUTES,
  careMidnightInstant,
  careNow,
  careStartOfToday,
  careTodayKey,
  isCareTimeReached,
} from "../utils/careTime.js";

const iso = (date) => date.toISOString();

test("an evening UTC instant is already tomorrow in Bangladesh", () => {
  const now = careNow(new Date("2026-12-01T20:30:00.000Z"));

  assert.equal(now.dateKey, "2026-12-02");
  assert.equal(now.minutesOfDay, 2 * 60 + 30);
  assert.equal(iso(now.date), "2026-12-02T00:00:00.000Z");
});

test("a daytime UTC instant is the same calendar day in Bangladesh", () => {
  const now = careNow(new Date("2026-12-01T09:15:00.000Z"));

  assert.equal(now.dateKey, "2026-12-01");
  assert.equal(now.minutesOfDay, 15 * 60 + 15);
});

test("the calendar day changes exactly at Bangladesh midnight", () => {
  const lastMoment = careNow(new Date("2026-12-01T17:59:59.999Z"));
  const firstMoment = careNow(new Date("2026-12-01T18:00:00.000Z"));

  assert.equal(lastMoment.dateKey, "2026-12-01");
  assert.equal(lastMoment.minutesOfDay, 23 * 60 + 59);
  assert.equal(firstMoment.dateKey, "2026-12-02");
  assert.equal(firstMoment.minutesOfDay, 0);
});

test("UTC midnight is six in the morning of the same Bangladesh day", () => {
  const now = careNow(new Date("2026-12-02T00:00:00.000Z"));

  assert.equal(now.dateKey, "2026-12-02");
  assert.equal(now.minutesOfDay, 6 * 60);
});

test("month, year, and leap-day boundaries roll over in Bangladesh time", () => {
  assert.equal(careTodayKey(new Date("2026-12-31T18:00:00.000Z")), "2027-01-01");
  assert.equal(careTodayKey(new Date("2026-12-31T17:59:00.000Z")), "2026-12-31");
  assert.equal(careTodayKey(new Date("2028-02-28T18:00:00.000Z")), "2028-02-29");
  assert.equal(careTodayKey(new Date("2027-02-28T18:00:00.000Z")), "2027-03-01");
});

test("minutes of day ignore seconds and accept an explicit offset", () => {
  assert.equal(careNow("2026-12-01T10:02:59+06:00").minutesOfDay, 10 * 60 + 2);
  assert.equal(careNow("2026-12-01T23:59:00+06:00").minutesOfDay, 1439);
  assert.equal(careNow("2026-12-01T00:00:00+06:00").minutesOfDay, 0);
  assert.equal(careNow("2026-12-01T00:00:00+06:00").dateKey, "2026-12-01");
});

test("start of today is the stored date-only shape of the Bangladesh day", () => {
  const evening = new Date("2026-12-01T20:30:00.000Z");

  assert.equal(iso(careStartOfToday(evening)), "2026-12-02T00:00:00.000Z");
  assert.equal(careTodayKey(evening), "2026-12-02");
  assert.equal(
    iso(careStartOfToday(new Date("2026-12-01T17:59:59.999Z"))),
    "2026-12-01T00:00:00.000Z",
  );
});

test("midnight instant is the real moment the Bangladesh day began", () => {
  assert.equal(
    iso(careMidnightInstant(new Date("2026-12-01T20:30:00.000Z"))),
    "2026-12-01T18:00:00.000Z",
  );
  assert.equal(
    iso(careMidnightInstant(new Date("2026-12-01T17:59:59.999Z"))),
    "2026-11-30T18:00:00.000Z",
  );
  assert.equal(
    iso(careMidnightInstant(new Date("2026-12-01T18:00:00.000Z"))),
    "2026-12-01T18:00:00.000Z",
  );
});

test("a care time is reached at its own minute and on later days", () => {
  // 11:00 in Bangladesh on 1 December is 05:00 UTC.
  assert.equal(isCareTimeReached("2026-12-01", 660, new Date("2026-12-01T04:59:59.999Z")), false);
  assert.equal(isCareTimeReached("2026-12-01", 660, new Date("2026-12-01T05:00:00.000Z")), true);
  assert.equal(isCareTimeReached("2026-12-01", 660, new Date("2026-12-01T20:30:00.000Z")), true);
  assert.equal(isCareTimeReached("2026-12-02", 660, new Date("2026-12-01T20:30:00.000Z")), false);
  assert.equal(isCareTimeReached("2026-12-03", 0, new Date("2026-12-01T20:30:00.000Z")), false);
  assert.equal(isCareTimeReached("2026-11-30", 1439, new Date("2026-12-01T00:00:00.000Z")), true);
});

test("the clock defaults to the present and rejects invalid instants", () => {
  const before = Date.now();
  const today = careNow();
  const after = Date.now();

  assert.ok(
    [careTodayKey(before), careTodayKey(after)].includes(today.dateKey),
  );
  assert.throws(() => careNow("not a date"), TypeError);
  assert.throws(() => careNow(new Date(Number.NaN)), TypeError);
});

test("input dates are not mutated", () => {
  const input = new Date("2026-12-01T20:30:00.000Z");

  careNow(input);
  careStartOfToday(input);
  careMidnightInstant(input);
  assert.equal(iso(input), "2026-12-01T20:30:00.000Z");
});

test("the offset constants describe Bangladesh time", () => {
  assert.equal(CARE_TIME_ZONE, "Asia/Dhaka");
  assert.equal(CARE_UTC_OFFSET_MINUTES, 360);
});

test("results do not depend on the process time zone", () => {
  const moduleUrl = new URL("../utils/careTime.js", import.meta.url).href;
  const script = `
    import { careNow, careMidnightInstant, isCareTimeReached } from ${JSON.stringify(moduleUrl)};
    const instants = ["2026-12-01T20:30:00.000Z", "2026-12-01T17:59:59.999Z", "2026-12-01T18:00:00.000Z", "2026-07-04T03:10:00.000Z"];
    console.log(JSON.stringify({
      processOffsetMinutes: new Date("2026-12-01T12:00:00.000Z").getTimezoneOffset(),
      results: instants.map((value) => {
        const now = careNow(new Date(value));
        return [now.dateKey, now.minutesOfDay, now.date.toISOString(), careMidnightInstant(value).toISOString(), isCareTimeReached("2026-12-02", 150, value)];
      }),
    }));
  `;
  const expectedResults = [
    ["2026-12-02", 150, "2026-12-02T00:00:00.000Z", "2026-12-01T18:00:00.000Z", true],
    ["2026-12-01", 1439, "2026-12-01T00:00:00.000Z", "2026-11-30T18:00:00.000Z", false],
    ["2026-12-02", 0, "2026-12-02T00:00:00.000Z", "2026-12-01T18:00:00.000Z", false],
    ["2026-07-04", 550, "2026-07-04T00:00:00.000Z", "2026-07-03T18:00:00.000Z", false],
  ];
  // getTimezoneOffset proves each child really ran in a different zone.
  const zones = [
    ["UTC", 0],
    ["America/New_York", 300],
    ["Asia/Dhaka", -360],
    ["Pacific/Kiritimati", -840],
  ];

  for (const [zone, processOffsetMinutes] of zones) {
    const output = execFileSync(
      process.execPath,
      ["--input-type=module", "--eval", script],
      {
        cwd: fileURLToPath(new URL("..", import.meta.url)),
        env: { ...process.env, TZ: zone },
        encoding: "utf8",
      },
    );

    assert.deepEqual(
      JSON.parse(output),
      { processOffsetMinutes, results: expectedResults },
      `TZ=${zone}`,
    );
  }
});
