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
  cuisine: string | null;
  websiteUrl: string | null;
  confidence: "high" | "medium" | "low";
  notes: string | null;
}

export async function runRestaurantLookup(name: string, city: string): Promise<LookupResult> {
  const systemPrompt = `You are a restaurant reservation expert specializing in Chicago and other major US cities. 
You have deep knowledge of which booking platforms restaurants use (OpenTable, Resy, or Tock) and their reservation window policies.

Given a restaurant name and city, determine:
1. Which booking platform they use (opentable, resy, tock, or unknown)
2. How many days in advance reservations typically open (reservationWindowDays)
3. What time of day reservations open in the restaurant's local timezone (reservationWindowTime, HH:MM 24h format)
4. The restaurant's cuisine type
5. The restaurant's website URL if known
6. A platform-specific ID or slug if known (e.g. for Resy: "girl-and-the-goat-chicago", for Tock: "alinea")

Respond ONLY with valid JSON matching this exact schema:
{
  "platform": "opentable" | "resy" | "tock" | "unknown",
  "platformRestaurantId": string | null,
  "reservationWindowDays": number | null,
  "reservationWindowTime": "HH:MM" | null,
  "cuisine": string | null,
  "websiteUrl": string | null,
  "confidence": "high" | "medium" | "low",
  "notes": string | null
}

confidence rules:
- "high": you are certain about platform and have solid info on window
- "medium": you know the platform but window is approximate
- "low": you're guessing or have no reliable data`;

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
    cuisine: aiData.cuisine ?? null,
    websiteUrl: aiData.websiteUrl ?? null,
    confidence: (aiData.confidence as "high" | "medium" | "low") ?? "low",
    notes: aiData.notes ?? null,
  };
}
