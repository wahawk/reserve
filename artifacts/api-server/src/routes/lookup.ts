import { Router, type IRouter } from "express";
import OpenAI from "openai";
import { LookupRestaurantBody, LookupRestaurantResponse } from "@workspace/api-zod";

const router: IRouter = Router();

const openai = new OpenAI({
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
});

async function searchPlatform(
  platform: "opentable" | "resy" | "tock",
  name: string,
  city: string
): Promise<{ found: boolean; restaurantId: string | null; url: string | null }> {
  try {
    const encodedName = encodeURIComponent(name);
    const encodedCity = encodeURIComponent(city);

    if (platform === "opentable") {
      const url = `https://www.opentable.com/s/?term=${encodedName}&metroId=&covers=2&lang=en-US`;
      const res = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(5000),
      });
      const text = await res.text();
      const nameNorm = name.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (text.toLowerCase().includes(nameNorm.slice(0, 10))) {
        const ridMatch = text.match(/"rid":(\d+)/);
        return { found: true, restaurantId: ridMatch ? ridMatch[1] : null, url };
      }
    } else if (platform === "resy") {
      const res = await fetch(
        `https://api.resy.com/3/venue/search?query=${encodedName}&geo%5Bresy_city_code%5D=${encodedCity.toLowerCase()}&geo%5Bradius%5D=0.3&slot_filter%5Bday%5D=&slot_filter%5Bparty_size%5D=2&per_page=5`,
        {
          headers: {
            "Authorization": 'ResyAPI api_key="VbWk7s3L4KiK5fzlO7JD3Q5EYolJI7n5"',
            "X-Origin": "https://resy.com",
            "User-Agent": "Mozilla/5.0",
          },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (res.ok) {
        const json: { venues?: { url_slug?: string; name?: string }[] } = await res.json();
        const venues = json.venues ?? [];
        const nameNorm = name.toLowerCase().replace(/[^a-z0-9 ]/g, "");
        const match = venues.find((v) =>
          v.name?.toLowerCase().replace(/[^a-z0-9 ]/g, "").includes(nameNorm.slice(0, 8))
        );
        if (match?.url_slug) {
          return {
            found: true,
            restaurantId: match.url_slug,
            url: `https://resy.com/cities/${encodedCity.toLowerCase()}/${match.url_slug}`,
          };
        }
      }
    } else if (platform === "tock") {
      const res = await fetch(
        `https://www.exploretock.com/search?query=${encodedName}&type=experience&context=${encodedCity}`,
        {
          headers: { "User-Agent": "Mozilla/5.0" },
          signal: AbortSignal.timeout(5000),
        }
      );
      const text = await res.text();
      const nameNorm = name.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (text.toLowerCase().includes(nameNorm.slice(0, 8))) {
        const slugMatch = text.match(/exploretock\.com\/([a-z0-9-]+)/);
        return {
          found: true,
          restaurantId: slugMatch ? slugMatch[1] : null,
          url: slugMatch ? `https://www.exploretock.com/${slugMatch[1]}` : null,
        };
      }
    }
  } catch {
    // Platform search failed silently
  }
  return { found: false, restaurantId: null, url: null };
}

router.post("/restaurants/lookup", async (req, res): Promise<void> => {
  const parsed = LookupRestaurantBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { name, city } = parsed.data;

  // Search all three platforms in parallel
  const [otResult, resyResult, tockResult] = await Promise.all([
    searchPlatform("opentable", name, city),
    searchPlatform("resy", name, city),
    searchPlatform("tock", name, city),
  ]);

  const platformHits = [
    otResult.found ? "opentable" : null,
    resyResult.found ? "resy" : null,
    tockResult.found ? "tock" : null,
  ].filter(Boolean);

  const platformHitDetails = {
    opentable: otResult,
    resy: resyResult,
    tock: tockResult,
  };

  // Use AI to determine platform and reservation window
  const systemPrompt = `You are a restaurant reservation expert specializing in Chicago and other major US cities. 
You have deep knowledge of which booking platforms restaurants use (OpenTable, Resy, or Tock) and their reservation window policies.

Given a restaurant name and city, determine:
1. Which booking platform they use (opentable, resy, tock, or unknown)
2. How many days in advance reservations typically open (reservationWindowDays)
3. What time of day reservations open in the restaurant's local timezone (reservationWindowTime, HH:MM 24h format)
4. The restaurant's cuisine type
5. The restaurant's website URL if known
6. A platform-specific ID or slug if known (e.g. for Resy: "girl-and-the-goat-chicago", for Tock: "alinea")

Platform live-search results (may be unreliable):
${platformHits.length > 0 ? `Found on: ${platformHits.join(", ")}` : "Not conclusively found on any platform via live search"}
${otResult.found ? `OpenTable ID: ${otResult.restaurantId}` : ""}
${resyResult.found ? `Resy slug: ${resyResult.restaurantId}` : ""}
${tockResult.found ? `Tock slug: ${tockResult.restaurantId}` : ""}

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

  const userPrompt = `Restaurant: "${name}" in ${city}`;

  const completion = await openai.chat.completions.create({
    model: "gpt-5.2",
    max_completion_tokens: 512,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    response_format: { type: "json_object" },
  });

  const rawContent = completion.choices[0]?.message?.content ?? "{}";
  let aiData: {
    platform?: string;
    platformRestaurantId?: string | null;
    reservationWindowDays?: number | null;
    reservationWindowTime?: string | null;
    cuisine?: string | null;
    websiteUrl?: string | null;
    confidence?: string;
    notes?: string | null;
  } = {};
  try {
    aiData = JSON.parse(rawContent);
  } catch {
    aiData = {};
  }

  // Prefer live search platform result if AI is low confidence or unknown
  let finalPlatform = (aiData.platform ?? "unknown") as string;
  let finalPlatformId = aiData.platformRestaurantId ?? null;

  if ((finalPlatform === "unknown" || aiData.confidence === "low") && platformHits.length > 0) {
    finalPlatform = platformHits[0]!;
    const hit = platformHitDetails[finalPlatform as "opentable" | "resy" | "tock"];
    finalPlatformId = finalPlatformId ?? hit?.restaurantId ?? null;
  }

  const result = LookupRestaurantResponse.parse({
    name,
    city,
    cuisine: aiData.cuisine ?? null,
    platform: finalPlatform,
    platformRestaurantId: finalPlatformId,
    reservationWindowDays: aiData.reservationWindowDays ?? null,
    reservationWindowTime: aiData.reservationWindowTime ?? null,
    websiteUrl: aiData.websiteUrl ?? null,
    confidence: (aiData.confidence as "high" | "medium" | "low") ?? "low",
    notes: aiData.notes ?? null,
  });

  res.json(result);
});

export default router;
