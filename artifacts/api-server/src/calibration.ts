/**
 * Window Calibration Service — Two-Phase
 *
 * Phase 1 "coarse" (status = "coarse"):
 *   Poll once per hour for up to 26 hours.
 *   The moment today+windowDays has available slots, record the hour.
 *   Transition to status = "fine".
 *
 * Phase 2 "fine" (status = "fine"):
 *   The next day, during the ±30-minute window around the found hour,
 *   poll every minute.
 *   The first minute slots appear is the exact opening time.
 *   Transition to status = "calibrated".
 *
 * Platform support: OpenTable only (Resy/Tock APIs are unreliable).
 *
 * The scheduler runs every 60 seconds.
 *   - Coarse restaurants: poll only when minute == 0.
 *   - Fine restaurants: poll every tick IF within the active window.
 */

import { eq, inArray } from "drizzle-orm";
import { db, restaurantsTable } from "@workspace/db";

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

/** Max duration for the coarse phase before giving up (26 hours) */
const COARSE_MAX_MS = 26 * 60 * 60 * 1000;

/** How many minutes before/after the found hour to poll in fine phase */
const FINE_WINDOW_MINUTES = 30;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parseOpenTableToken(): { atk: string; fullCookie: string } | null {
  const cke = process.env.OPENTABLE_AUTH_CKE;
  if (!cke) return null;
  const match = cke.match(/atk=([^&]+)/);
  if (!match) return null;
  return { atk: match[1], fullCookie: cke };
}

/** Returns "YYYY-MM-DD" for today + N days */
function dateOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split("T")[0]!;
}

/** Current wall-clock hour (0-23) */
function nowHour(): number {
  return new Date().getHours();
}

/** Current wall-clock minute (0-59) */
function nowMinute(): number {
  return new Date().getMinutes();
}

/** Current time formatted as HH:MM */
function nowHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// OpenTable probe
// ---------------------------------------------------------------------------

/**
 * Probes OpenTable for a specific date.
 * Returns true if that date's slots appear in the HTML response.
 */
async function probeOpenTableDate(
  slug: string,
  date: string,
  auth: { atk: string; fullCookie: string }
): Promise<boolean> {
  const urls = [
    `https://www.opentable.com/${encodeURIComponent(slug)}?dateTime=${date}T00:00:00`,
    `https://www.opentable.com/${encodeURIComponent(slug)}?startDate=${date}`,
    `https://www.opentable.com/${encodeURIComponent(slug)}`,
  ];

  for (const url of urls) {
    try {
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
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) continue;

      const html = await res.text();
      const matches = [...html.matchAll(/"dateTime"\s*:\s*"(2\d{3}-\d{2}-\d{2}T[^"]+)"/g)];
      const dates = [...new Set(matches.map((m) => m[1]!.split("T")[0]))];

      const label = url.includes("dateTime=") ? "dateTime" : url.includes("startDate=") ? "startDate" : "plain";
      console.log(`[Calibration] "${slug}" (${label}): dates in response: [${dates.join(", ")}] | target: ${date}`);

      if (dates.includes(date)) {
        console.log(`[Calibration] ✅ Target date ${date} found for "${slug}"`);
        return true;
      }
      break; // tried first valid URL; stop
    } catch (err) {
      console.log(`[Calibration] Probe error for "${slug}":`, err);
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Phase 1: Coarse (hourly)
// ---------------------------------------------------------------------------

async function runCoarseCycle() {
  const minute = nowMinute();
  // Only fire at the top of the hour (minute 0).
  // We allow minutes 0-2 to account for scheduler drift.
  if (minute > 2) return;

  const restaurants = await db
    .select()
    .from(restaurantsTable)
    .where(inArray(restaurantsTable.windowCalibrationStatus, ["coarse"]));

  if (restaurants.length === 0) return;

  const auth = parseOpenTableToken();
  if (!auth) {
    console.log("[Calibration:coarse] No OpenTable auth token — skipping");
    return;
  }

  const now = new Date();
  console.log(`[Calibration:coarse] Hourly check for ${restaurants.length} restaurant(s)`);

  for (const r of restaurants) {
    const { id, name, platformRestaurantId, reservationWindowDays, windowCalibrationStartedAt } = r;

    if (!reservationWindowDays || !platformRestaurantId) {
      console.log(`[Calibration:coarse] Skipping "${name}" — missing window days or platform ID`);
      continue;
    }

    // Expire after COARSE_MAX_MS
    if (windowCalibrationStartedAt && now.getTime() - windowCalibrationStartedAt.getTime() > COARSE_MAX_MS) {
      console.log(`[Calibration:coarse] ⏱ "${name}" exceeded 26h — inconclusive`);
      await db.update(restaurantsTable).set({ windowCalibrationStatus: "inconclusive" }).where(eq(restaurantsTable.id, id));
      continue;
    }

    const target = dateOffset(reservationWindowDays);
    const found = await probeOpenTableDate(platformRestaurantId, target, auth);

    if (found) {
      const hour = String(nowHour()).padStart(2, "0");
      console.log(`[Calibration:coarse] 🕐 "${name}" window opens around ${hour}:xx — starting fine phase`);
      await db.update(restaurantsTable).set({
        windowCalibrationStatus: "fine",
        windowCalibrationFoundHour: hour,
        windowCalibrationStartedAt: now, // reset timer for fine phase
      }).where(eq(restaurantsTable.id, id));
    } else {
      console.log(`[Calibration:coarse] "${name}": no slots yet for ${target} — will retry next hour`);
    }
  }
}

// ---------------------------------------------------------------------------
// Phase 2: Fine (per-minute, within ±FINE_WINDOW_MINUTES of found hour)
// ---------------------------------------------------------------------------

async function runFineCycle() {
  const restaurants = await db
    .select()
    .from(restaurantsTable)
    .where(inArray(restaurantsTable.windowCalibrationStatus, ["fine"]));

  if (restaurants.length === 0) return;

  const auth = parseOpenTableToken();
  if (!auth) {
    console.log("[Calibration:fine] No OpenTable auth token — skipping");
    return;
  }

  const nowH = nowHour();
  const nowM = nowMinute();
  const nowTotalMinutes = nowH * 60 + nowM;

  console.log(`[Calibration:fine] Per-minute check for ${restaurants.length} restaurant(s) at ${String(nowH).padStart(2, "0")}:${String(nowM).padStart(2, "0")}`);

  for (const r of restaurants) {
    const { id, name, platformRestaurantId, reservationWindowDays, windowCalibrationFoundHour, windowCalibrationStartedAt } = r;

    if (!reservationWindowDays || !platformRestaurantId || !windowCalibrationFoundHour) {
      console.log(`[Calibration:fine] Skipping "${name}" — missing data`);
      continue;
    }

    const foundHour = parseInt(windowCalibrationFoundHour, 10);
    const foundTotalMinutes = foundHour * 60;
    const windowStart = foundTotalMinutes - FINE_WINDOW_MINUTES;
    const windowEnd = foundTotalMinutes + FINE_WINDOW_MINUTES;

    // Check if we're within today's polling window
    const inWindow = nowTotalMinutes >= windowStart && nowTotalMinutes <= windowEnd;

    if (!inWindow) {
      // If we've passed today's window, check if we've been in fine phase for > 25h (expired)
      const phaseAge = windowCalibrationStartedAt
        ? Date.now() - windowCalibrationStartedAt.getTime()
        : 0;
      if (phaseAge > 25 * 60 * 60 * 1000) {
        console.log(`[Calibration:fine] ⏱ "${name}" — fine phase expired without catching opening — inconclusive`);
        await db.update(restaurantsTable).set({ windowCalibrationStatus: "inconclusive" }).where(eq(restaurantsTable.id, id));
      } else {
        console.log(`[Calibration:fine] "${name}": outside active window (target: ${windowCalibrationFoundHour}:00 ±${FINE_WINDOW_MINUTES}min) — waiting`);
      }
      continue;
    }

    const target = dateOffset(reservationWindowDays);
    console.log(`[Calibration:fine] 🔍 "${name}": polling for ${target} (within fine window)`);
    const found = await probeOpenTableDate(platformRestaurantId, target, auth);

    if (found) {
      const observedTime = nowHHMM();
      const now = new Date();
      console.log(`[Calibration:fine] 🎯 "${name}" window opened at exactly ${observedTime}!`);
      await db.update(restaurantsTable).set({
        windowCalibrationStatus: "calibrated",
        windowObservedOpenTime: observedTime,
        reservationWindowTime: observedTime,
        windowTimeConfidence: "high",
        windowSource: `Live calibration — observed ${observedTime} on ${now.toISOString().split("T")[0]}`,
        windowVerifiedAt: now,
      }).where(eq(restaurantsTable.id, id));
    } else {
      console.log(`[Calibration:fine] "${name}": no slots yet at ${nowHHMM()} — retrying next minute`);
    }
  }
}

// ---------------------------------------------------------------------------
// Scheduler entry point
// ---------------------------------------------------------------------------

export function startCalibrationScheduler() {
  console.log("[Calibration] Two-phase scheduler started");
  console.log("[Calibration]   Phase 1 (coarse): poll hourly for up to 26 hours");
  console.log("[Calibration]   Phase 2 (fine):   poll every minute ±30 min around found hour");

  setInterval(async () => {
    try {
      await runCoarseCycle();
      await runFineCycle();
    } catch (err) {
      console.error("[Calibration] Cycle error:", err);
    }
  }, 60_000);
}
