import { z } from "zod";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ReservationRequest } from "@workspace/api-client-react";
import { useReservationsMutations } from "@/hooks/use-reservations";
import { useRestaurantsData } from "@/hooks/use-restaurants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useState } from "react";
import { CalendarPlus, CalendarClock } from "lucide-react";

function normalizeTime(val: unknown): unknown {
  if (typeof val !== "string") return val;
  // Convert "07:30 PM" / "7:30PM" → "19:30"
  const match = val.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
  if (match) {
    let hours = parseInt(match[1], 10);
    const minutes = match[2];
    const period = match[3].toUpperCase();
    if (period === "AM" && hours === 12) hours = 0;
    if (period === "PM" && hours !== 12) hours += 12;
    return `${String(hours).padStart(2, "0")}:${minutes}`;
  }
  // Strip seconds if present: "19:30:00" → "19:30"
  const stripped = val.trim().match(/^(\d{2}:\d{2})(?::\d{2})?$/);
  if (stripped) return stripped[1];
  return val;
}

const formSchema = z.object({
  restaurantId: z.coerce.number().min(1, "Restaurant is required"),
  desiredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format: YYYY-MM-DD"),
  desiredTime: z.string().min(1, "Time is required"),
  partySize: z.coerce.number().min(1, "At least 1 person"),
  status: z.enum(["pending", "monitoring", "booked", "failed", "cancelled"]).optional(),
  notes: z.string().optional().nullable()
});

interface ReservationFormDialogProps {
  reservation?: ReservationRequest;
  trigger?: React.ReactNode;
}

function FurthestDateCallout({ restaurantId, restaurants }: {
  restaurantId: number;
  restaurants: import("@workspace/api-client-react").Restaurant[];
}) {
  const restaurant = restaurants.find(r => r.id === restaurantId);
  if (!restaurant || !restaurant.reservationWindowDays) return null;

  const today = new Date();
  const furthest = new Date(today);
  furthest.setDate(today.getDate() + restaurant.reservationWindowDays);

  const formatted = furthest.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const windowTime = restaurant.reservationWindowTime
    ? new Date(`1970-01-01T${restaurant.reservationWindowTime}`).toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
      })
    : null;

  return (
    <div className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm">
      <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      <div>
        <p className="font-medium text-amber-900">
          Reservations available through <span className="font-semibold">{formatted}</span>
        </p>
        <p className="mt-0.5 text-amber-700">
          Dates beyond this aren't bookable yet — they open {restaurant.reservationWindowDays} days in advance
          {windowTime ? ` at ${windowTime}` : ""}.
        </p>
      </div>
    </div>
  );
}

export function ReservationFormDialog({ reservation, trigger }: ReservationFormDialogProps) {
  const [open, setOpen] = useState(false);
  const { create, update } = useReservationsMutations();
  const { data: restaurants = [] } = useRestaurantsData();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      restaurantId: reservation?.restaurantId || 0,
      desiredDate: reservation?.desiredDate || "",
      desiredTime: reservation?.desiredTime || "19:00",
      partySize: reservation?.partySize || 2,
      status: reservation?.status || "pending",
      notes: reservation?.notes || ""
    }
  });

  const onSubmit = (values: z.infer<typeof formSchema>) => {
    const normalized = { ...values, desiredTime: normalizeTime(values.desiredTime) as string };
    if (reservation) {
      update.mutate({ id: reservation.id, data: normalized }, {
        onSuccess: () => setOpen(false)
      });
    } else {
      create.mutate({ data: normalized }, {
        onSuccess: () => {
          setOpen(false);
          form.reset();
        }
      });
    }
  };

  const selectedRestaurantId = useWatch({ control: form.control, name: "restaurantId" });
  const isPending = create.isPending || update.isPending;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button className="hover-elevate">
            <CalendarPlus className="w-4 h-4 mr-2" /> New Request
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl">
            {reservation ? "Edit Request" : "New Reservation Request"}
          </DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-4" noValidate>
            <FormField control={form.control} name="restaurantId" render={({ field }) => (
              <FormItem>
                <FormLabel>Restaurant</FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value ? String(field.value) : undefined} disabled={!!reservation}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Select a restaurant" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {restaurants.map(r => (
                      <SelectItem key={r.id} value={String(r.id)}>{r.name} ({r.city})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )} />

            <FurthestDateCallout restaurantId={Number(selectedRestaurantId)} restaurants={restaurants} />

            <div className="grid grid-cols-2 gap-4">
              <FormField control={form.control} name="desiredDate" render={({ field }) => (
                <FormItem>
                  <FormLabel>Desired Date</FormLabel>
                  <FormControl><Input type="date" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="desiredTime" render={({ field }) => (
                <FormItem>
                  <FormLabel>Desired Time</FormLabel>
                  <FormControl>
                    <Input
                      type="time"
                      {...field}
                      onChange={(e) => field.onChange(normalizeTime(e.target.value))}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <FormField control={form.control} name="partySize" render={({ field }) => (
                <FormItem>
                  <FormLabel>Party Size</FormLabel>
                  <FormControl><Input type="number" min="1" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              
              {reservation && (
                <FormField control={form.control} name="status" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Status</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select status" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="pending">Pending</SelectItem>
                        <SelectItem value="monitoring">Monitoring</SelectItem>
                        <SelectItem value="booked">Booked</SelectItem>
                        <SelectItem value="failed">Failed</SelectItem>
                        <SelectItem value="cancelled">Cancelled</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )} />
              )}
            </div>

            <FormField control={form.control} name="notes" render={({ field }) => (
              <FormItem>
                <FormLabel>Notes (Optional)</FormLabel>
                <FormControl>
                  <Textarea placeholder="E.g., Anniversary dinner, prefer a window seat..." className="resize-none" {...field} value={field.value || ""} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )} />

            <div className="flex justify-end pt-4">
              <Button type="submit" disabled={isPending} className="hover-elevate active-elevate-2 px-8">
                {isPending ? "Saving..." : "Save Request"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
