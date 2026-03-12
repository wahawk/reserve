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
import { runRestaurantLookup } from "../restaurant-lookup";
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

  // Build windowSource reflecting what was actually used
  const liveCheckDone = availability && availability.status !== "unknown" && availability.method !== "none";
  const windowSource = liveCheckDone
    ? `Live platform check (${availability!.method}) + AI (${lookup.confidence} confidence)`
    : `AI lookup (${lookup.confidence} confidence)`;

  const changes: Record<string, { old: unknown; new: unknown }> = {};

  // If live check says window is longer, update stored windowDays
  if (availability?.status === "longer" && existing.reservationWindowDays) {
    const suggestedDays = existing.reservationWindowDays + 14;
    changes.reservationWindowDays = { old: existing.reservationWindowDays, new: `≥${suggestedDays} (detected by live check)` };
  }

  // AI changes (applied when confidence is high and live check didn't contradict)
  if (lookup.confidence === "high" && availability?.status !== "shorter") {
    if (lookup.reservationWindowDays !== null && lookup.reservationWindowDays !== existing.reservationWindowDays) {
      changes.reservationWindowDays = { old: existing.reservationWindowDays, new: lookup.reservationWindowDays };
    }
    if (lookup.reservationWindowTime !== null && lookup.reservationWindowTime !== existing.reservationWindowTime) {
      changes.reservationWindowTime = { old: existing.reservationWindowTime, new: lookup.reservationWindowTime };
    }
    if (lookup.platform !== "unknown" && lookup.platform !== existing.platform) {
      changes.platform = { old: existing.platform, new: lookup.platform };
    }
  }

  const updatePayload: Partial<typeof existing> = {
    windowVerifiedAt: new Date(),
    windowSource,
  };

  if (lookup.confidence === "high") {
    if (lookup.reservationWindowDays !== null) updatePayload.reservationWindowDays = lookup.reservationWindowDays;
    if (lookup.reservationWindowTime !== null) updatePayload.reservationWindowTime = lookup.reservationWindowTime;
    if (lookup.platform !== "unknown") updatePayload.platform = lookup.platform as typeof existing.platform;
    if (lookup.platformRestaurantId && !existing.platformRestaurantId) {
      updatePayload.platformRestaurantId = lookup.platformRestaurantId;
    }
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

export default router;
