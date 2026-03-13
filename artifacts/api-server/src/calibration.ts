/**
 * Window Calibration Service
 *
 * Polls booking platforms every 60 seconds to detect the exact minute a new
 * day becomes bookable (i.e., when `today + windowDays` first shows availability).
 *
 * How it works:
 *   1. User triggers calibration for a restaurant.
 *   2. We compute the "target date" = today + reservationWindowDays.
 *   3. Every 60s we query the platform for that specific date.
 *   4. The moment it returns slots, we record the wall-clock time → that IS
 *      the booking window opening time.
 *   5. We update reservationWindowTime, set windowTimeConfidence = "high",
 *      and store windowObservedOpenTime.
 *
 * Platform support:
 *   - OpenTable: page scrape with ?dateTime= param targeting the specific date
 *   - Resy / Tock: not yet supported (live API unreliable)
 */

import { eq, inArray } from "drizzle-orm";
import { db, restaurantsTable } from "@workspace/db";

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

/** Max calibration duration: 3 hours. If no opening detected, mark inconclusive. */
const MAX_CALIBRATION_MS = 3 * 60 * 60 * 1000;

function parseOpenTableToken(): { atk: string; fullCookie: string } | null {
  const cke = process.env.OPENTABLE_AUTH_CKE;
  if (!cke) return null;
  const match = cke.match(/atk=([^&]+)/);
  if (!match) return null;
  return { atk: match[1], fullCookie: cke };
}

/** Add N days to today, returns "YYYY-MM-DD" */
function targetDate(windowDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + windowDays);
  return d.toISOString().split("T")[0];
}

/** Current local time formatted as HH:MM */
function nowHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

/**
 * Probes OpenTable for a specific date by requesting the page with a dateTime
 * query param. Returns true if that date appears in the embedded slot data.
 */
async function probeOpenTableDate(slug: string, date: string, auth: { atk: string; fullCookie: string }): Promise<boolean> {
  try {
    // Try with a dateTime query param so OT focuses on that date
    const urls = [
      `https://www.opentable.com/${encodeURIComponent(slug)}?dateTime=${date}T00:00:00`,
      `https://www.opentable.com/${encodeURIComponent(slug)}?startDate=${date}`,
      `https://www.opentable.com/${encodeURIComponent(slug)}`,
    ];

    for (const url of urls) {
      const res = await fetch(url, {
        headers: {
          "User-Agent": BROWSER_UA,
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "en-US,en;q=0.9",
          Cookie: `authCke=${auth.fullCookie}`,
          Authorization: `Bearer ${auth.atk}`,
          Referer: "https://www.opentable.com/",
        },
        redirect: "follow",
        signal: AbortSignal.timeout(12000),
      });

      if (!res.ok) continue;

      const html = await res.text();
      const matches = [...html.matchAll(/"dateTime"\s*:\s*"(2\d{3}-\d{2}-\d{2}T[^"]+)"/g)];
      const dates = [...new Set(matches.map((m) => m[1].split("T")[0]))];

      console.log(`[Calibration] OpenTable "${slug}" (${url.includes('dateTime=') ? 'dateTime' : url.includes('startDate=') ? 'startDate' : 'plain'} param): found dates: ${dates.join(", ")} | target: ${date}`);

      if (dates.includes(date)) {
        console.log(`[Calibration] ✅ Target date ${date} detected for "${slug}"!`);
        return true;
      }
      // Only need to try the first working URL
      break;
    }
    return false;
  } catch (err) {
    console.log(`[Calibration] OpenTable probe error for "${slug}":`, err);
    return false;
  }
}

async function runCalibrationCycle() {
  const polling = await db
    .select()
    .from(restaurantsTable)
    .where(inArray(restaurantsTable.windowCalibrationStatus, ["polling"]));

  if (polling.length === 0) return;

  const now = new Date();
  console.log(`[Calibration] Checking ${polling.length} restaurant(s) in calibration mode`);

  for (const restaurant of polling) {
    const { id, name, platform, platformRestaurantId, reservationWindowDays, windowCalibrationStartedAt } = restaurant;

    // Expire after MAX_CALIBRATION_MS
    if (windowCalibrationStartedAt && now.getTime() - windowCalibrationStartedAt.getTime() > MAX_CALIBRATION_MS) {
      console.log(`[Calibration] ⏱ Calibration timed out for "${name}" after 3h — marking inconclusive`);
      await db.update(restaurantsTable).set({
        windowCalibrationStatus: "inconclusive",
      }).where(eq(restaurantsTable.id, id));
      continue;
    }

    if (!reservationWindowDays) {
      console.log(`[Calibration] Skipping "${name}" — no window days stored`);
      continue;
    }

    if (platform === "opentable") {
      const auth = parseOpenTableToken();
      if (!auth) {
        console.log(`[Calibration] No OpenTable auth — skipping "${name}"`);
        continue;
      }
      if (!platformRestaurantId) {
        console.log(`[Calibration] No platform ID for "${name}" — skipping`);
        continue;
      }

      const target = targetDate(reservationWindowDays);
      const detected = await probeOpenTableDate(platformRestaurantId, target, auth);

      if (detected) {
        const observedTime = nowHHMM();
        console.log(`[Calibration] 🎯 "${name}" window opened at ${observedTime} for date ${target}`);
        await db.update(restaurantsTable).set({
          windowCalibrationStatus: "calibrated",
          windowObservedOpenTime: observedTime,
          reservationWindowTime: observedTime,
          windowTimeConfidence: "high",
          windowSource: `Live calibration (observed ${observedTime} on ${new Date().toISOString().split("T")[0]})`,
          windowVerifiedAt: now,
        }).where(eq(restaurantsTable.id, id));
      }
    } else {
      console.log(`[Calibration] Platform "${platform}" not yet supported for live calibration — skipping "${name}"`);
    }
  }
}

export function startCalibrationScheduler() {
  console.log("[Calibration] Scheduler started — polling every 60 seconds");
  setInterval(async () => {
    try {
      await runCalibrationCycle();
    } catch (err) {
      console.error("[Calibration] Cycle error:", err);
    }
  }, 60_000);
}
