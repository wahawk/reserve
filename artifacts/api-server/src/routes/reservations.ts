import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, reservationsTable, restaurantsTable } from "@workspace/db";
import {
  CreateReservationBody,
  UpdateReservationBody,
  UpdateReservationParams,
  DeleteReservationParams,
  GetReservationParams,
} from "@workspace/api-zod";
import { sendSms, isSmsConfigured } from "../sms";

const router: IRouter = Router();

function computeBookingOpenDate(
  desiredDate: string,
  reservationWindowDays: number | null,
  reservationWindowTime: string | null
): string | null {
  if (reservationWindowDays === null || reservationWindowDays === undefined) {
    return null;
  }

  const [year, month, day] = desiredDate.split("-").map(Number);
  const desired = new Date(Date.UTC(year, month - 1, day));
  desired.setUTCDate(desired.getUTCDate() - reservationWindowDays);

  const openTime = reservationWindowTime ?? "00:00";
  const [hours, minutes] = openTime.split(":").map(Number);

  desired.setUTCHours(hours, minutes, 0, 0);
  return desired.toISOString();
}

async function withRestaurant(row: typeof reservationsTable.$inferSelect) {
  const [restaurant] = await db
    .select()
    .from(restaurantsTable)
    .where(eq(restaurantsTable.id, row.restaurantId));

  const bookingOpenDate = restaurant
    ? computeBookingOpenDate(
        row.desiredDate,
        restaurant.reservationWindowDays,
        restaurant.reservationWindowTime
      )
    : null;

  return {
    ...row,
    restaurant: restaurant ?? null,
    bookingOpenDate,
  };
}

router.get("/reservations", async (_req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(reservationsTable)
    .orderBy(reservationsTable.createdAt);

  const results = await Promise.all(rows.map(withRestaurant));
  res.json(results);
});

router.post("/reservations", async (req, res): Promise<void> => {
  const parsed = CreateReservationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [restaurant] = await db
    .select()
    .from(restaurantsTable)
    .where(eq(restaurantsTable.id, parsed.data.restaurantId));

  if (!restaurant) {
    res.status(400).json({ error: "Restaurant not found" });
    return;
  }

  const [row] = await db
    .insert(reservationsTable)
    .values(parsed.data)
    .returning();

  const bookingOpenDate = computeBookingOpenDate(
    row.desiredDate,
    restaurant.reservationWindowDays,
    restaurant.reservationWindowTime
  );

  if (isSmsConfigured()) {
    const formatDate = (d: string) => {
      const [y, m, day] = d.split("-").map(Number);
      return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString("en-US", {
        weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC"
      });
    };
    const formatTime = (t: string) => {
      const [h, min] = t.split(":").map(Number);
      return `${h % 12 || 12}:${String(min).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
    };
    const platformLabel: Record<string, string> = { opentable: "OpenTable", resy: "Resy", tock: "Tock" };
    const openStr = bookingOpenDate
      ? new Date(bookingOpenDate).toLocaleString("en-US", {
          weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC"
        }) + " UTC"
      : "TBD";

    const msg =
      `✅ Reservation request tracked!\n\n` +
      `🍽 ${restaurant.name} (${restaurant.city})\n` +
      `📅 ${formatDate(row.desiredDate)} at ${formatTime(row.desiredTime)}\n` +
      `👥 ${row.partySize} guest${row.partySize > 1 ? "s" : ""} · ${platformLabel[restaurant.platform] ?? restaurant.platform}\n\n` +
      `⏰ Booking window opens: ${openStr}\n` +
      `You'll get reminders 24h and 30min before.`;

    sendSms(msg).catch((err) => console.error("[SMS] Confirmation failed:", err));
  }

  res.status(201).json({ ...row, restaurant, bookingOpenDate });
});

router.get("/reservations/:id", async (req, res): Promise<void> => {
  const params = GetReservationParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [row] = await db
    .select()
    .from(reservationsTable)
    .where(eq(reservationsTable.id, params.data.id));

  if (!row) {
    res.status(404).json({ error: "Reservation not found" });
    return;
  }

  const result = await withRestaurant(row);
  res.json(result);
});

router.patch("/reservations/:id", async (req, res): Promise<void> => {
  const params = UpdateReservationParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdateReservationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [row] = await db
    .update(reservationsTable)
    .set(parsed.data)
    .where(eq(reservationsTable.id, params.data.id))
    .returning();

  if (!row) {
    res.status(404).json({ error: "Reservation not found" });
    return;
  }

  const result = await withRestaurant(row);
  res.json(result);
});

router.delete("/reservations/:id", async (req, res): Promise<void> => {
  const params = DeleteReservationParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [row] = await db
    .delete(reservationsTable)
    .where(eq(reservationsTable.id, params.data.id))
    .returning();

  if (!row) {
    res.status(404).json({ error: "Reservation not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
