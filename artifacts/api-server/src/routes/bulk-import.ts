import { Router, type IRouter } from "express";
import { ilike, or } from "drizzle-orm";
import { db, restaurantsTable } from "@workspace/db";
import { runRestaurantLookup } from "../restaurant-lookup";

const router: IRouter = Router();

interface ImportCandidate {
  name: string;
  city: string;
}

router.post("/restaurants/bulk-import", async (req, res): Promise<void> => {
  const candidates: ImportCandidate[] = req.body?.restaurants;
  if (!Array.isArray(candidates) || candidates.length === 0) {
    res.status(400).json({ error: "Provide { restaurants: [{ name, city }] }" });
    return;
  }

  // Fetch existing restaurant names to skip duplicates
  const existing = await db.select({ name: restaurantsTable.name, city: restaurantsTable.city }).from(restaurantsTable);
  const existingKey = (name: string, city: string) => `${name.toLowerCase().trim()}|${city.toLowerCase().trim()}`;
  const existingSet = new Set(existing.map(r => existingKey(r.name, r.city)));

  const deduped = candidates.filter(c => {
    const key = existingKey(c.name, c.city);
    if (existingSet.has(key)) return false;
    existingSet.add(key); // prevent duplicate within the batch itself
    return true;
  });

  const alreadyExisted = candidates.length - deduped.length;

  // Run AI lookups in parallel (batches of 8 to avoid overwhelming the API)
  const BATCH_SIZE = 8;
  const imported: { name: string; city: string; platform: string; windowDays: number | null }[] = [];
  const skipped: { name: string; city: string; reason: string }[] = [];
  const failed: { name: string; city: string; error: string }[] = [];

  for (let i = 0; i < deduped.length; i += BATCH_SIZE) {
    const batch = deduped.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map(async (candidate) => {
        const lookup = await runRestaurantLookup(candidate.name, candidate.city);

        // Skip restaurants with no known reservation platform
        if (lookup.platform === "unknown") {
          skipped.push({ name: candidate.name, city: candidate.city, reason: "No reservation platform found (likely walk-in only)" });
          return;
        }

        const [inserted] = await db.insert(restaurantsTable).values({
          name: candidate.name,
          city: candidate.city,
          cuisine: lookup.cuisine ?? "Unknown",
          platform: lookup.platform as "opentable" | "resy" | "tock" | "unknown",
          platformRestaurantId: lookup.platformRestaurantId,
          reservationWindowDays: lookup.reservationWindowDays,
          reservationWindowTime: lookup.reservationWindowTime,
          websiteUrl: lookup.websiteUrl,
          notes: lookup.notes,
          windowSource: `AI lookup (${lookup.confidence} confidence)`,
          windowTimeConfidence: lookup.windowTimeConfidence,
        }).returning();

        imported.push({
          name: inserted.name,
          city: inserted.city,
          platform: inserted.platform,
          windowDays: inserted.reservationWindowDays,
        });
      })
    );

    results.forEach((r, idx) => {
      if (r.status === "rejected") {
        failed.push({ name: batch[idx].name, city: batch[idx].city, error: String(r.reason) });
      }
    });
  }

  res.json({
    summary: {
      requested: candidates.length,
      alreadyExisted,
      imported: imported.length,
      skipped: skipped.length,
      failed: failed.length,
    },
    imported,
    skipped,
    failed,
  });
});

export default router;
