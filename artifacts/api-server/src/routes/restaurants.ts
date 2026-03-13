import { Router, type IRouter } from "express";
import { eq, ilike, and } from "drizzle-orm";
import { db, restaurantsTable } from "@workspace/db";
import {
  CreateRestaurantBody,
  UpdateRestaurantBody,
  UpdateRestaurantParams,
  DeleteRestaurantParams,
  GetRestaurantParams,
  GetRestaurantResponse,
  UpdateRestaurantResponse,
  ListRestaurantsResponse,
  SearchRestaurantsResponse,
  SearchRestaurantsQueryParams,
} from "@workspace/api-zod";
import { runRestaurantLookup, refineBookingWindowTime } from "../restaurant-lookup";
import { checkWindowAvailability } from "../availability-check";

const router: IRouter = Router();

router.get("/restaurants/search", async (req, res): Promise<void> => {
  const params = SearchRestaurantsQueryParams.safeParse(req.query);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const { query, city } = params.data;

  const conditions = [];
  if (query) {
    conditions.push(ilike(restaurantsTable.name, `%${query}%`));
  }
  if (city) {
    conditions.push(ilike(restaurantsTable.city, `%${city}%`));
  }

  const restaurants = await db
    .select()
    .from(restaurantsTable)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(restaurantsTable.name);

  res.json(SearchRestaurantsResponse.parse(restaurants));
});

router.get("/restaurants", async (_req, res): Promise<void> => {
  const restaurants = await db
    .select()
    .from(restaurantsTable)
    .orderBy(restaurantsTable.name);

  res.json(ListRestaurantsResponse.parse(restaurants));
});

router.post("/restaurants", async (req, res): Promise<void> => {
  const parsed = CreateRestaurantBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [restaurant] = await db
    .insert(restaurantsTable)
    .values(parsed.data)
    .returning();

  res.status(201).json(GetRestaurantResponse.parse(restaurant));
});

router.get("/restaurants/:id", async (req, res): Promise<void> => {
  const params = GetRestaurantParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [restaurant] = await db
    .select()
    .from(restaurantsTable)
    .where(eq(restaurantsTable.id, params.data.id));

  if (!restaurant) {
    res.status(404).json({ error: "Restaurant not found" });
    return;
  }

  res.json(GetRestaurantResponse.parse(restaurant));
});

router.patch("/restaurants/:id", async (req, res): Promise<void> => {
  const params = UpdateRestaurantParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdateRestaurantBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [restaurant] = await db
    .update(restaurantsTable)
    .set(parsed.data)
    .where(eq(restaurantsTable.id, params.data.id))
    .returning();

  if (!restaurant) {
    res.status(404).json({ error: "Restaurant not found" });
    return;
  }

  res.json(UpdateRestaurantResponse.parse(restaurant));
});

router.delete("/restaurants/:id", async (req, res): Promise<void> => {
  const params = DeleteRestaurantParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [restaurant] = await db
    .delete(restaurantsTable)
    .where(eq(restaurantsTable.id, params.data.id))
    .returning();

  if (!restaurant) {
    res.status(404).json({ error: "Restaurant not found" });
    return;
  }

  res.sendStatus(204);
});

router.post("/restaurants/:id/verify", async (req, res): Promise<void> => {
  const params = GetRestaurantParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [existing] = await db
    .select()
    .from(restaurantsTable)
    .where(eq(restaurantsTable.id, params.data.id));

  if (!existing) {
    res.status(404).json({ error: "Restaurant not found" });
    return;
  }

  // Run AI lookup + live platform availability check in parallel
  const [lookup, availability] = await Promise.all([
    runRestaurantLookup(existing.name, existing.city),
    existing.reservationWindowDays
      ? checkWindowAvailability(
          existing.platform,
          existing.platformRestaurantId,
          existing.city,
          existing.reservationWindowDays
        )
      : Promise.resolve(null),
  ]);

  // After we have live data, run a targeted time-refinement call with that context
  const liveEarliestDaysOut = availability && "checkedDates" in availability
    ? (availability.checkedDates[0]?.hasSlots
        ? (() => {
            const d = availability.checkedDates[0]?.date;
            if (!d) return null;
            const diff = Math.round((new Date(d).getTime() - Date.now()) / (24 * 60 * 60 * 1000));
            return diff;
          })()
        : null)
    : null;
  const liveLatestDate = availability && "checkedDates" in availability
    ? availability.checkedDates.at(-1)?.date ?? null
    : null;

  const timeRefinement = await refineBookingWindowTime(
    existing.name,
    existing.city,
    existing.platform,
    existing.reservationWindowDays ?? 30,
    liveEarliestDaysOut,
    liveLatestDate ?? null
  );

  // Build windowSource reflecting what was actually used
  const liveCheckDone = availability && availability.status !== "unknown" && availability.method !== "none";
  const windowSource = liveCheckDone
    ? `Live platform check (${availability!.method}) + AI (${lookup.confidence} confidence)`
    : `AI lookup (${lookup.confidence} confidence)`;

  const changes: Record<string, { old: unknown; new: unknown }> = {};

  // Live-inferred window days (from latestDate on OpenTable page) — highest confidence source
  const liveWindowDays = availability?.inferredWindowDays ?? null;
  if (liveWindowDays !== null && liveWindowDays !== existing.reservationWindowDays) {
    changes.reservationWindowDays = { old: existing.reservationWindowDays, new: liveWindowDays };
  }

  // Apply time refinement (always — time is critical)
  const refinedTime = timeRefinement.reservationWindowTime;
  if (refinedTime && refinedTime !== existing.reservationWindowTime) {
    changes.reservationWindowTime = { old: existing.reservationWindowTime, new: refinedTime };
  }

  // AI changes for platform (applied when confidence is high and live check didn't contradict)
  if (lookup.confidence === "high" && availability?.status !== "shorter") {
    if (lookup.platform !== "unknown" && lookup.platform !== existing.platform) {
      changes.platform = { old: existing.platform, new: lookup.platform };
    }
  }

  // AI days fallback — only use if live data gave us nothing
  if (liveWindowDays === null && lookup.confidence === "high" && availability?.status !== "shorter") {
    if (lookup.reservationWindowDays !== null && lookup.reservationWindowDays !== existing.reservationWindowDays) {
      changes.reservationWindowDays = { old: existing.reservationWindowDays, new: lookup.reservationWindowDays };
    }
  }

  const updatePayload: Partial<typeof existing> = {
    windowVerifiedAt: new Date(),
    windowSource,
    windowTimeConfidence: timeRefinement.windowTimeConfidence,
  };

  // Apply live-inferred window days — takes priority over everything
  if (liveWindowDays !== null) updatePayload.reservationWindowDays = liveWindowDays;

  // Apply refined time from the dedicated time-refinement call
  if (refinedTime) updatePayload.reservationWindowTime = refinedTime;

  // Apply AI platform/ID at high confidence
  if (lookup.confidence === "high") {
    if (lookup.platform !== "unknown") updatePayload.platform = lookup.platform as typeof existing.platform;
    if (lookup.platformRestaurantId && !existing.platformRestaurantId) {
      updatePayload.platformRestaurantId = lookup.platformRestaurantId;
    }
  }

  // Apply AI days as fallback when live data is unavailable — any confidence level
  // (live data already applied above and takes priority; this only runs when liveWindowDays is null)
  if (liveWindowDays === null && lookup.reservationWindowDays !== null) {
    updatePayload.reservationWindowDays = lookup.reservationWindowDays;
  }

  const [updated] = await db
    .update(restaurantsTable)
    .set(updatePayload)
    .where(eq(restaurantsTable.id, params.data.id))
    .returning();

  res.json({
    restaurant: updated,
    changes,
    confidence: lookup.confidence,
    notes: lookup.notes,
    availability: availability ?? null,
  });
});

// --- Calibration routes ---

router.post("/restaurants/:id/calibrate", async (req, res): Promise<void> => {
  const params = GetRestaurantParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Invalid ID" }); return; }

  const [existing] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, params.data.id));
  if (!existing) { res.status(404).json({ error: "Restaurant not found" }); return; }

  if (!existing.reservationWindowDays) {
    res.status(400).json({ error: "Restaurant must have a reservation window (days) set before calibration can start." });
    return;
  }

  if (existing.platform !== "opentable") {
    res.status(400).json({ error: `Live calibration is currently only supported for OpenTable restaurants. This restaurant is on ${existing.platform}.` });
    return;
  }

  const today = new Date();
  const targetDate = new Date(today);
  targetDate.setDate(today.getDate() + existing.reservationWindowDays);
  const targetDateStr = targetDate.toISOString().split("T")[0];

  const [updated] = await db.update(restaurantsTable).set({
    windowCalibrationStatus: "polling",
    windowCalibrationStartedAt: new Date(),
  }).where(eq(restaurantsTable.id, params.data.id)).returning();

  res.json({
    restaurant: updated,
    message: `Calibration started. Polling every 60 seconds for "${existing.name}" — watching for ${targetDateStr} (${existing.reservationWindowDays} days out) to become bookable.`,
    targetDate: targetDateStr,
  });
});

router.delete("/restaurants/:id/calibrate", async (req, res): Promise<void> => {
  const params = GetRestaurantParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Invalid ID" }); return; }

  const [updated] = await db.update(restaurantsTable).set({
    windowCalibrationStatus: null,
    windowCalibrationStartedAt: null,
  }).where(eq(restaurantsTable.id, params.data.id)).returning();

  if (!updated) { res.status(404).json({ error: "Restaurant not found" }); return; }
  res.json({ restaurant: updated, message: "Calibration stopped." });
});

export default router;
