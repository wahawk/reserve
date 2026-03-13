import OpenAI from "openai";

const openai = new OpenAI({
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
});

export interface LookupResult {
  platform: string;
  platformRestaurantId: string | null;
  reservationWindowDays: number | null;
  reservationWindowTime: string | null;
  windowTimeConfidence: "high" | "medium" | "low";
  cuisine: string | null;
  websiteUrl: string | null;
  confidence: "high" | "medium" | "low";
  notes: string | null;
}

const PLATFORM_TIME_CONTEXT = `
PLATFORM-SPECIFIC BOOKING WINDOW OPENING TIMES (use these as strong defaults):

OpenTable:
- Default: 00:00 (midnight) local restaurant time — this is OpenTable's standard release time for the overwhelming majority of restaurants
- Some high-end restaurants use 09:00 or 10:00 — only use these if you have specific knowledge
- When in doubt: use 00:00 for OpenTable

Resy:
- Default: 09:00 local restaurant time — Resy's platform default for most restaurants
- Some restaurants use 10:00 or 08:00
- A few elite NYC/Chicago spots have well-documented release times (e.g. Le Bernardin: 09:00)

Tock:
- Highly variable — Tock gives restaurants full control over release times
- Alinea (Chicago): 00:00 local time
- Smyth (Chicago): 10:00 local time
- Many Tock restaurants release on a rolling basis with no fixed time — use 09:00 as a fallback

CRITICAL: The window opening TIME is just as important as the day count.
A wrong time means the user gets the reminder at the wrong moment and misses the booking entirely.
Return your best estimate with appropriate confidence. If you are not sure about the time, 
use the platform default above and set windowTimeConfidence to "medium".
`;

export async function runRestaurantLookup(name: string, city: string): Promise<LookupResult> {
  const systemPrompt = `You are a restaurant reservation expert specializing in Chicago and other major US cities.
You have deep knowledge of which booking platforms restaurants use (OpenTable, Resy, or Tock) and their reservation window policies.

Given a restaurant name and city, determine:
1. Which booking platform they use (opentable, resy, tock, or unknown)
2. How many days in advance reservations typically open (reservationWindowDays)
3. What time of day the booking window OPENS in the restaurant's local timezone (reservationWindowTime, HH:MM 24h format)
4. Your confidence in the window opening TIME specifically (windowTimeConfidence)
5. The restaurant's cuisine type
6. The restaurant's website URL if known
7. A platform-specific slug if known (used in the booking URL)

${PLATFORM_TIME_CONTEXT}

Respond ONLY with valid JSON matching this exact schema:
{
  "platform": "opentable" | "resy" | "tock" | "unknown",
  "platformRestaurantId": string | null,
  "reservationWindowDays": number | null,
  "reservationWindowTime": "HH:MM" | null,
  "windowTimeConfidence": "high" | "medium" | "low",
  "cuisine": string | null,
  "websiteUrl": string | null,
  "confidence": "high" | "medium" | "low",
  "notes": string | null
}

confidence (overall) rules:
- "high": certain about platform and have solid info on window days
- "medium": know the platform but window days is approximate
- "low": guessing or have no reliable data

windowTimeConfidence rules:
- "high": you know the specific documented release time for this restaurant
- "medium": using the platform default which is almost certainly correct
- "low": guessing`;

  const completion = await openai.chat.completions.create({
    model: "gpt-5.2",
    max_completion_tokens: 512,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: `Restaurant: "${name}" in ${city}` },
    ],
    response_format: { type: "json_object" },
  });

  const rawContent = completion.choices[0]?.message?.content ?? "{}";
  let aiData: Partial<LookupResult> = {};
  try {
    aiData = JSON.parse(rawContent);
  } catch {
    aiData = {};
  }

  return {
    platform: (aiData.platform as string) ?? "unknown",
    platformRestaurantId: aiData.platformRestaurantId ?? null,
    reservationWindowDays: aiData.reservationWindowDays ?? null,
    reservationWindowTime: aiData.reservationWindowTime ?? null,
    windowTimeConfidence: (aiData.windowTimeConfidence as "high" | "medium" | "low") ?? "low",
    cuisine: aiData.cuisine ?? null,
    websiteUrl: aiData.websiteUrl ?? null,
    confidence: (aiData.confidence as "high" | "medium" | "low") ?? "low",
    notes: aiData.notes ?? null,
  };
}

export interface TimeRefinementResult {
  reservationWindowTime: string | null;
  windowTimeConfidence: "high" | "medium" | "low";
  reasoning: string;
}

/**
 * Specialized AI call to sharpen the window opening TIME estimate,
 * given live availability data as additional context.
 */
export async function refineBookingWindowTime(
  name: string,
  city: string,
  platform: string,
  currentWindowDays: number,
  liveEarliestDaysOut: number | null,
  liveLatestDate: string | null
): Promise<TimeRefinementResult> {
  const liveContext = liveEarliestDaysOut !== null
    ? `Live check found the earliest available reservation is ${liveEarliestDaysOut} days from today (stored window: ${currentWindowDays} days). Latest visible slot: ${liveLatestDate ?? "unknown"}.`
    : `No live availability data available.`;

  const systemPrompt = `You are a restaurant reservation timing expert. 
Your ONLY job is to determine the exact time of day that a restaurant's booking window opens.
This time is critical — being even 5 minutes late can mean losing the reservation.

${PLATFORM_TIME_CONTEXT}

Additional live context: ${liveContext}

Respond ONLY with valid JSON:
{
  "reservationWindowTime": "HH:MM",
  "windowTimeConfidence": "high" | "medium" | "low",
  "reasoning": "brief explanation of how you determined this time"
}`;

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-5.2",
      max_completion_tokens: 256,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: `Restaurant: "${name}" in ${city}, platform: ${platform}` },
      ],
      response_format: { type: "json_object" },
    });

    const raw = completion.choices[0]?.message?.content ?? "{}";
    const data = JSON.parse(raw) as Partial<TimeRefinementResult>;
    return {
      reservationWindowTime: data.reservationWindowTime ?? null,
      windowTimeConfidence: (data.windowTimeConfidence as "high" | "medium" | "low") ?? "low",
      reasoning: data.reasoning ?? "",
    };
  } catch {
    return { reservationWindowTime: null, windowTimeConfidence: "low", reasoning: "AI call failed" };
  }
}
