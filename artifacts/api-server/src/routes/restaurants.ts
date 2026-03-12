import { Router, type IRouter } from "express";
import { eq, ilike, and, or } from "drizzle-orm";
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

export default router;
