import { z } from "zod";
import { useForm } from "react-hook-form";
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
import { CalendarPlus } from "lucide-react";

const formSchema = z.object({
  restaurantId: z.coerce.number().min(1, "Restaurant is required"),
  desiredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format: YYYY-MM-DD"),
  desiredTime: z.string().regex(/^\d{2}:\d{2}$/, "Format: HH:MM"),
  partySize: z.coerce.number().min(1, "At least 1 person"),
  status: z.enum(["pending", "monitoring", "booked", "failed", "cancelled"]).optional(),
  notes: z.string().optional().nullable()
});

interface ReservationFormDialogProps {
  reservation?: ReservationRequest;
  trigger?: React.ReactNode;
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
      desiredTime: reservation?.desiredTime || "",
      partySize: reservation?.partySize || 2,
      status: reservation?.status || "pending",
      notes: reservation?.notes || ""
    }
  });

  const onSubmit = (values: z.infer<typeof formSchema>) => {
    if (reservation) {
      update.mutate({ id: reservation.id, data: values }, {
        onSuccess: () => setOpen(false)
      });
    } else {
      create.mutate({ data: values }, {
        onSuccess: () => {
          setOpen(false);
          form.reset();
        }
      });
    }
  };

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
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-4">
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
                  <FormControl><Input type="time" {...field} /></FormControl>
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
