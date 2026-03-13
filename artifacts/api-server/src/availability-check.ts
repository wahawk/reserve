/**
 * Live platform availability probing.
 *
 * Strategy: probe three dates relative to the stored window boundary.
 *   - atWindow:     today + windowDays      (should be bookable)
 *   - justOutside:  today + windowDays + 1  (first day outside window — should NOT be bookable)
 *   - farOutside:   today + windowDays + 14 (well outside — definitely not bookable if window holds)
 *
 * Results are combined to infer whether the stored window is confirmed, shorter, or longer.
 */

const RESY_CITY_CODES: Record<string, string> = {
  chicago: "chi", "new york": "nyc", "new york city": "nyc",
  "los angeles": "la", "san francisco": "sf", miami: "mia",
  boston: "bos", washington: "dc", "washington dc": "dc",
  seattle: "sea", austin: "aus", nashville: "nsv", denver: "den",
  philadelphia: "phl", houston: "hou", dallas: "dal", atlanta: "atl",
  minneapolis: "msp", portland: "pdx", "las vegas": "lv",
};

function getResyCityCode(city: string): string {
  const key = city.toLowerCase().trim();
  return RESY_CITY_CODES[key] ?? key.replace(/[^a-z0-9]+/g, "-");
}

function addDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split("T")[0];
}

const RESY_KEY = 'ResyAPI api_key="VbWk7s3L4KiK5fzlO7JD3Q5EYolJI7n5"';
const BROWSER_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

// --- Resy ---

async function getResyVenueId(slug: string, cityCode: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://api.resy.com/3/venue/find?url_slug=${encodeURIComponent(slug)}&location=${cityCode}`,
      {
        headers: { Authorization: RESY_KEY, "X-Origin": "https://resy.com", "User-Agent": BROWSER_UA },
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!res.ok) return null;
    const data = await res.json() as { id?: { resy?: string | number } };
    const id = data?.id?.resy;
    return id != null ? String(id) : null;
  } catch {
    return null;
  }
}

async function checkResyDate(venueId: string, date: string, partySize = 2): Promise<boolean | null> {
  try {
    const res = await fetch(
      `https://api.resy.com/4/find?lat=0&long=0&day=${date}&party_size=${partySize}&venue_id=${venueId}`,
      {
        headers: { Authorization: RESY_KEY, "X-Origin": "https://resy.com", "User-Agent": BROWSER_UA },
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!res.ok) return null;
    const data = await res.json() as { results?: { venues?: { slots?: unknown[] }[] } };
    const slots = data?.results?.venues?.[0]?.slots ?? [];
    return Array.isArray(slots) && slots.length > 0;
  } catch {
    return null;
  }
}

// --- OpenTable ---

function parseOpenTableToken(): { atk: string; fullCookie: string } | null {
  const cke = process.env.OPENTABLE_AUTH_CKE;
  if (!cke) return null;
  const match = cke.match(/atk=([^&]+)/);
  if (!match) return null;
  return { atk: match[1], fullCookie: cke };
}

interface OpenTablePageAvailability {
  earliestDate: string | null;   // ISO date string of the next available slot
  latestDate: string | null;     // ISO date string of the furthest available slot
  slotCount: number;             // how many distinct date slots were found on the page
  earliestDaysOut: number | null; // days from today to the earliest slot
}

/**
 * Fetches the OpenTable restaurant page and extracts available reservation dates
 * embedded in the page HTML. OpenTable's direct availability API is WAF-blocked
 * for server-side requests, but the restaurant page loads fine with auth and
 * embeds the next available timeslots in its JSON data.
 */
async function checkOpenTableViaPage(
  slug: string,
  auth: { atk: string; fullCookie: string }
): Promise<OpenTablePageAvailability> {
  const empty: OpenTablePageAvailability = { earliestDate: null, latestDate: null, slotCount: 0, earliestDaysOut: null };
  try {
    // OpenTable URLs use /{slug} (not /r/{slug}) — try slug as-is, then strip
    // common city suffixes if 404 (e.g. "girl-and-the-goat-chicago" → "girl-and-the-goat")
    const citySuffixes = ["-chicago", "-new-york", "-los-angeles", "-san-francisco", "-miami",
      "-boston", "-seattle", "-austin", "-nashville", "-denver", "-houston", "-dallas",
      "-atlanta", "-portland", "-philadelphia", "-washington-dc", "-las-vegas", "-west-loop"];
    const slugsToTry = [slug];
    for (const suffix of citySuffixes) {
      if (slug.endsWith(suffix)) {
        slugsToTry.push(slug.slice(0, -suffix.length));
        break;
      }
    }

    const fetchHeaders = {
      "User-Agent": BROWSER_UA,
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "en-US,en;q=0.9",
      Cookie: `authCke=${auth.fullCookie}`,
      Authorization: `Bearer ${auth.atk}`,
      Referer: "https://www.opentable.com/",
    };

    let html = "";
    for (const s of slugsToTry) {
      const res = await fetch(`https://www.opentable.com/${encodeURIComponent(s)}`, {
        headers: fetchHeaders,
        redirect: "follow",
        signal: AbortSignal.timeout(12000),
      });
      if (res.ok) {
        html = await res.text();
        console.log(`[OpenTable] page fetched for "${s}" (orig: "${slug}"), size=${html.length} bytes`);
        break;
      }
      console.log(`[OpenTable] page fetch HTTP ${res.status} for slug="${s}"`);
    }

    if (!html) return empty;

    // Extract all dateTime values embedded in the page JSON
    const matches = [...html.matchAll(/"dateTime"\s*:\s*"(2\d{3}-\d{2}-\d{2}T[^"]+)"/g)];
    const dateTimes = [...new Set(matches.map(m => m[1]))].sort();

    if (dateTimes.length === 0) {
      console.log(`[OpenTable] no dateTime entries found in page for "${slug}"`);
      return empty;
    }

    const earliestDate = dateTimes[0].split("T")[0];
    const latestDate = dateTimes[dateTimes.length - 1].split("T")[0];

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const earliest = new Date(earliestDate);
    const earliestDaysOut = Math.round((earliest.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));

    console.log(`[OpenTable] "${slug}": ${dateTimes.length} slots found, earliest=${earliestDate} (${earliestDaysOut}d out), latest=${latestDate}`);

    return { earliestDate, latestDate, slotCount: dateTimes.length, earliestDaysOut };
  } catch (err) {
    console.log(`[OpenTable] page check error for "${slug}":`, err);
    return empty;
  }
}

// --- Tock ---

async function checkTockDate(slug: string, date: string, partySize = 2): Promise<boolean | null> {
  try {
    const url = `https://www.exploretock.com/api/experience/${encodeURIComponent(slug)}/inventory?date=${date}&size=${partySize}`;
    const res = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA, Accept: "application/json", "X-Origin": "https://www.exploretock.com" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const text = await res.text();
    try {
      const data = JSON.parse(text) as { items?: unknown[]; inventory?: unknown[] } | unknown[];
      if (Array.isArray(data)) return data.length > 0;
      const items = (data as { items?: unknown[]; inventory?: unknown[] }).items
        ?? (data as { items?: unknown[]; inventory?: unknown[] }).inventory;
      if (Array.isArray(items)) return items.length > 0;
      return null;
    } catch {
      return null;
    }
  } catch {
    return null;
  }
}

// --- Public interface ---

export interface WindowCheckResult {
  status: "confirmed" | "shorter" | "longer" | "unknown";
  details: string;
  method: string;
  checkedDates: { date: string; label: string; hasSlots: boolean | null }[];
  /** Actual window days inferred from live data (e.g. latestDate on OpenTable page). Apply directly to DB. */
  inferredWindowDays?: number;
}

export async function checkWindowAvailability(
  platform: string,
  platformRestaurantId: string | null,
  city: string,
  windowDays: number,
  partySize = 2
): Promise<WindowCheckResult> {
  if (!platformRestaurantId) {
    return { status: "unknown", details: "No platform ID stored — cannot probe availability.", method: "none", checkedDates: [] };
  }

  const dateAtWindow   = addDays(windowDays);
  const dateJustOutside = addDays(windowDays + 1);
  const dateFarOutside  = addDays(windowDays + 14);

  let atWindowSlots: boolean | null = null;
  let justOutsideSlots: boolean | null = null;
  let farOutsideSlots: boolean | null = null;
  let method = platform;

  if (platform === "resy") {
    const cityCode = getResyCityCode(city);
    const venueId = await getResyVenueId(platformRestaurantId, cityCode);
    if (venueId) {
      [atWindowSlots, justOutsideSlots, farOutsideSlots] = await Promise.all([
        checkResyDate(venueId, dateAtWindow, partySize),
        checkResyDate(venueId, dateJustOutside, partySize),
        checkResyDate(venueId, dateFarOutside, partySize),
      ]);
      method = "Resy live availability API";
    } else {
      method = "Resy (venue lookup failed)";
    }
  } else if (platform === "opentable") {
    const auth = parseOpenTableToken();
    if (!auth) {
      return {
        status: "unknown",
        details: "OpenTable auth token not configured. Add OPENTABLE_AUTH_CKE to secrets.",
        method: "OpenTable (no auth)",
        checkedDates: [],
      };
    }

    // Fetch the restaurant page and extract embedded availability dates
    const pageAvail = await checkOpenTableViaPage(platformRestaurantId, auth);
    method = "OpenTable page availability (authenticated)";

    if (pageAvail.slotCount === 0 || pageAvail.earliestDaysOut === null) {
      return {
        status: "unknown",
        details: "No availability data found on OpenTable page — restaurant may have no upcoming availability or the page format has changed.",
        method,
        checkedDates: [],
      };
    }

    const { earliestDate, latestDate, slotCount, earliestDaysOut } = pageAvail;

    // latestDate = furthest date OpenTable shows slots for = actual booking window boundary
    const today2 = new Date();
    today2.setHours(0, 0, 0, 0);
    const latestDaysOut = latestDate
      ? Math.round((new Date(latestDate).getTime() - today2.getTime()) / (24 * 60 * 60 * 1000))
      : null;

    console.log(`[OpenTable] "${platformRestaurantId}": latestDate=${latestDate}, latestDaysOut=${latestDaysOut}`);

    const checkedDatesOT = [
      { date: earliestDate!, label: `earliest available slot (${earliestDaysOut}d out)`, hasSlots: true },
      { date: latestDate!,   label: `latest visible slot (${latestDaysOut}d out — inferred window boundary)`, hasSlots: true },
    ];

    // latestDaysOut is the inferred real window — always surface it so verify can update the DB
    const inferredWindowDays = latestDaysOut ?? undefined;

    // If latest slot is beyond the stored window → window is actually longer
    if (latestDaysOut !== null && latestDaysOut > windowDays + 3) {
      return {
        status: "longer",
        details: `Latest visible slot is ${latestDaysOut} days out (${latestDate}), beyond the stored ${windowDays}-day window. Actual window is ~${latestDaysOut} days.`,
        method,
        checkedDates: checkedDatesOT,
        inferredWindowDays,
      };
    }

    // Earliest available is at or before the window boundary → confirmed
    if (earliestDaysOut !== null && earliestDaysOut <= windowDays) {
      return {
        status: "confirmed",
        details: `Availability found ${earliestDaysOut} days out (${earliestDate}) — within the ${windowDays}-day window. Window appears accurate (latest slot: ${latestDaysOut}d out).`,
        method,
        checkedDates: checkedDatesOT,
        inferredWindowDays,
      };
    }

    // Within a few days of the window — close enough to call confirmed
    return {
      status: "confirmed",
      details: `Earliest available reservation is ${earliestDaysOut} days out (${earliestDate}), close to the stored ${windowDays}-day window (latest slot: ${latestDaysOut}d out).`,
      method,
      checkedDates: checkedDatesOT,
      inferredWindowDays,
    };
  } else if (platform === "tock") {
    [atWindowSlots, justOutsideSlots, farOutsideSlots] = await Promise.all([
      checkTockDate(platformRestaurantId, dateAtWindow, partySize),
      checkTockDate(platformRestaurantId, dateJustOutside, partySize),
      checkTockDate(platformRestaurantId, dateFarOutside, partySize),
    ]);
    method = "Tock live availability API";
  } else {
    return { status: "unknown", details: "Platform not supported for live availability check.", method: "none", checkedDates: [] };
  }

  const checkedDates = [
    { date: dateAtWindow,    label: `window boundary (${windowDays}d out)`,  hasSlots: atWindowSlots },
    { date: dateJustOutside, label: `1 day outside window (${windowDays + 1}d out)`, hasSlots: justOutsideSlots },
    { date: dateFarOutside,  label: `14 days outside window (${windowDays + 14}d out)`, hasSlots: farOutsideSlots },
  ];

  // All nulls — API calls failed
  if (atWindowSlots === null && justOutsideSlots === null && farOutsideSlots === null) {
    return { status: "unknown", details: "Live availability check returned no data — platform API may be unavailable.", method, checkedDates };
  }

  // Slots found well beyond the window → window is longer than stored
  if (farOutsideSlots === true) {
    return {
      status: "longer",
      details: `Slots found ${windowDays + 14} days out — actual window appears longer than ${windowDays} days.`,
      method,
      checkedDates,
    };
  }

  // Just outside also has slots → window at least 1 day longer
  if (justOutsideSlots === true) {
    return {
      status: "longer",
      details: `Slots found ${windowDays + 1} days out — actual window appears to be at least ${windowDays + 1} days.`,
      method,
      checkedDates,
    };
  }

  // At-window date has slots and nothing beyond → confirmed
  if (atWindowSlots === true && justOutsideSlots === false && farOutsideSlots === false) {
    return {
      status: "confirmed",
      details: `Live check confirmed: slots available at ${windowDays} days out, none beyond. Window is accurate.`,
      method,
      checkedDates,
    };
  }

  if (atWindowSlots === true) {
    return {
      status: "confirmed",
      details: `Slots found at the ${windowDays}-day boundary. Window appears accurate (outside dates inconclusive).`,
      method,
      checkedDates,
    };
  }

  // No slots at window date — may be shorter or just no availability
  if (atWindowSlots === false) {
    return {
      status: "shorter",
      details: `No slots found at ${windowDays} days out — window may be shorter than stored, or no availability exists for that date.`,
      method,
      checkedDates,
    };
  }

  return { status: "unknown", details: "Inconclusive — partial data returned from platform.", method, checkedDates };
}
