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
const BROWSER_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36";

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

async function checkOpenTableDate(restaurantId: string, date: string, partySize = 2): Promise<boolean | null> {
  try {
    const url = `https://www.opentable.com/restref/api/availability?rest_id=${restaurantId}&party_size=${partySize}&format=json&lang=en-US&date=${date}T19%3A00%3A00`;
    const res = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const text = await res.text();
    // OpenTable returns an array of time slots or an empty result
    try {
      const data = JSON.parse(text) as { availability?: unknown[] } | unknown[];
      if (Array.isArray(data)) return data.length > 0;
      const arr = (data as { availability?: unknown[] }).availability;
      if (Array.isArray(arr)) return arr.length > 0;
      return null;
    } catch {
      // If the response mentions available times it's a good sign
      return text.includes('"time"') || text.includes('"dateTime"') ? true : null;
    }
  } catch {
    return null;
  }
}

// --- Tock ---

async function checkTockDate(slug: string, date: string, partySize = 2): Promise<boolean | null> {
  try {
    // Tock public experience inventory endpoint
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
    [atWindowSlots, justOutsideSlots, farOutsideSlots] = await Promise.all([
      checkOpenTableDate(platformRestaurantId, dateAtWindow, partySize),
      checkOpenTableDate(platformRestaurantId, dateJustOutside, partySize),
      checkOpenTableDate(platformRestaurantId, dateFarOutside, partySize),
    ]);
    method = "OpenTable live availability API";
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
