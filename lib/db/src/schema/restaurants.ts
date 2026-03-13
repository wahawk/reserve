import { pgTable, text, serial, integer, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const restaurantsTable = pgTable("restaurants", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  cuisine: text("cuisine").notNull(),
  platform: text("platform").notNull().default("unknown"),
  reservationWindowDays: integer("reservation_window_days"),
  reservationWindowTime: text("reservation_window_time"),
  platformRestaurantId: text("platform_restaurant_id"),
  websiteUrl: text("website_url"),
  notes: text("notes"),
  windowSource: text("window_source"),
  windowTimeConfidence: text("window_time_confidence"),
  windowVerifiedAt: timestamp("window_verified_at", { withTimezone: true }),
  windowCalibrationStatus: text("window_calibration_status"),
  windowObservedOpenTime: text("window_observed_open_time"),
  windowCalibrationStartedAt: timestamp("window_calibration_started_at", { withTimezone: true }),
  windowCalibrationFoundHour: text("window_calibration_found_hour"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertRestaurantSchema = createInsertSchema(restaurantsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertRestaurant = z.infer<typeof insertRestaurantSchema>;
export type Restaurant = typeof restaurantsTable.$inferSelect;
