import { eq, isNull, inArray } from "drizzle-orm";
import { db, reservationsTable, restaurantsTable } from "@workspace/db";
import { sendSms, isSmsConfigured } from "./sms";

function computeBookingOpenDate(
  desiredDate: string,
  reservationWindowDays: number | null,
  reservationWindowTime: string | null
): Date | null {
  if (!reservationWindowDays) return null;
  const [year, month, day] = desiredDate.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 1, day));
  d.setUTCDate(d.getUTCDate() - reservationWindowDays);
  const [hours, minutes] = (reservationWindowTime ?? "00:00").split(":").map(Number);
  d.setUTCHours(hours, minutes, 0, 0);
  return d;
}

function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const period = h >= 12 ? "PM" : "AM";
  const hour = h % 12 || 12;
  return `${hour}:${String(m).padStart(2, "0")} ${period}`;
}

function platformLabel(platform: string): string {
  return { opentable: "OpenTable", resy: "Resy", tock: "Tock" }[platform] ?? platform;
}

async function checkAndSendReminders() {
  const now = new Date();

  const rows = await db
    .select()
    .from(reservationsTable)
    .where(inArray(reservationsTable.status, ["pending", "monitoring"]));

  for (const row of rows) {
    const [restaurant] = await db
      .select()
      .from(restaurantsTable)
      .where(eq(restaurantsTable.id, row.restaurantId));

    if (!restaurant) continue;

    const openDate = computeBookingOpenDate(
      row.desiredDate,
      restaurant.reservationWindowDays,
      restaurant.reservationWindowTime
    );

    if (!openDate) continue;

    const msUntilOpen = openDate.getTime() - now.getTime();
    const hoursUntil = msUntilOpen / (1000 * 60 * 60);
    const minutesUntil = msUntilOpen / (1000 * 60);

    const openTimeStr = openDate.toLocaleTimeString("en-US", {
      hour: "numeric", minute: "2-digit", timeZone: "UTC"
    });

    // 24h reminder: window is 23h–25h from now
    if (hoursUntil >= 23 && hoursUntil <= 25 && !row.reminder24hSentAt) {
      const msg =
        `🔔 Reserve Reminder: The booking window for ${restaurant.name} opens TOMORROW at ${openTimeStr} UTC.\n\n` +
        `Your target: ${formatDate(row.desiredDate)} at ${formatTime(row.desiredTime)} for ${row.partySize} guest${row.partySize > 1 ? "s" : ""}.\n\n` +
        `Platform: ${platformLabel(restaurant.platform)} — be ready to book the moment it opens!`;

      await sendSms(msg);
      await db
        .update(reservationsTable)
        .set({ reminder24hSentAt: now })
        .where(eq(reservationsTable.id, row.id));

      console.log(`[Reminders] Sent 24h reminder for reservation ${row.id} (${restaurant.name})`);
    }

    // 30min reminder: window is 25–35 min from now
    if (minutesUntil >= 25 && minutesUntil <= 35 && !row.reminder30mSentAt) {
      const msg =
        `⚡ Reserve Alert: The booking window for ${restaurant.name} opens in ~30 MINUTES at ${openTimeStr} UTC!\n\n` +
        `Your target: ${formatDate(row.desiredDate)} at ${formatTime(row.desiredTime)} for ${row.partySize} guest${row.partySize > 1 ? "s" : ""}.\n\n` +
        `Open ${platformLabel(restaurant.platform)} NOW and be ready to book!`;

      await sendSms(msg);
      await db
        .update(reservationsTable)
        .set({ reminder30mSentAt: now })
        .where(eq(reservationsTable.id, row.id));

      console.log(`[Reminders] Sent 30min reminder for reservation ${row.id} (${restaurant.name})`);
    }
  }
}

export function startReminderScheduler() {
  if (!isSmsConfigured()) {
    console.warn("[Reminders] Twilio not configured — SMS reminders disabled");
    return;
  }

  console.log("[Reminders] SMS reminder scheduler started (checking every 60s)");

  // Run immediately on start, then every 60 seconds
  checkAndSendReminders().catch(console.error);
  setInterval(() => {
    checkAndSendReminders().catch(console.error);
  }, 60_000);
}
