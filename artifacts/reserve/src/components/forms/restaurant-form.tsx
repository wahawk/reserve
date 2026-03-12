import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Restaurant } from "@workspace/api-client-react";
import { useRestaurantsMutations } from "@/hooks/use-restaurants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useState } from "react";
import { Plus } from "lucide-react";

const formSchema = z.object({
  name: z.string().min(1, "Name is required"),
  city: z.string().min(1, "City is required"),
  cuisine: z.string().min(1, "Cuisine is required"),
  platform: z.enum(["opentable", "resy", "tock", "unknown"]),
  reservationWindowDays: z.coerce.number().optional().nullable(),
  reservationWindowTime: z.string().optional().nullable(),
  platformRestaurantId: z.string().optional().nullable(),
  websiteUrl: z.string().url().optional().or(z.literal("")).nullable(),
  notes: z.string().optional().nullable()
});

interface RestaurantFormDialogProps {
  restaurant?: Restaurant;
  trigger?: React.ReactNode;
}

export function RestaurantFormDialog({ restaurant, trigger }: RestaurantFormDialogProps) {
  const [open, setOpen] = useState(false);
  const { create, update } = useRestaurantsMutations();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: restaurant?.name || "",
      city: restaurant?.city || "",
      cuisine: restaurant?.cuisine || "",
      platform: restaurant?.platform || "unknown",
      reservationWindowDays: restaurant?.reservationWindowDays ?? null,
      reservationWindowTime: restaurant?.reservationWindowTime ?? "",
      platformRestaurantId: restaurant?.platformRestaurantId ?? "",
      websiteUrl: restaurant?.websiteUrl ?? "",
      notes: restaurant?.notes ?? ""
    }
  });

  const onSubmit = (values: z.infer<typeof formSchema>) => {
    if (restaurant) {
      update.mutate({ id: restaurant.id, data: values }, {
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
            <Plus className="w-4 h-4 mr-2" /> Add Restaurant
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl">
            {restaurant ? "Edit Restaurant" : "Track a Restaurant"}
          </DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField control={form.control} name="name" render={({ field }) => (
                <FormItem>
                  <FormLabel>Name</FormLabel>
                  <FormControl><Input placeholder="e.g. The French Laundry" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="city" render={({ field }) => (
                <FormItem>
                  <FormLabel>City</FormLabel>
                  <FormControl><Input placeholder="e.g. Yountville" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField control={form.control} name="cuisine" render={({ field }) => (
                <FormItem>
                  <FormLabel>Cuisine</FormLabel>
                  <FormControl><Input placeholder="e.g. French" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="platform" render={({ field }) => (
                <FormItem>
                  <FormLabel>Booking Platform</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select platform" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="opentable">OpenTable</SelectItem>
                      <SelectItem value="resy">Resy</SelectItem>
                      <SelectItem value="tock">Tock</SelectItem>
                      <SelectItem value="unknown">Unknown</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField control={form.control} name="reservationWindowDays" render={({ field }) => (
                <FormItem>
                  <FormLabel>Window Days Out</FormLabel>
                  <FormControl>
                    <Input type="number" placeholder="e.g. 30" {...field} value={field.value || ""} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="reservationWindowTime" render={({ field }) => (
                <FormItem>
                  <FormLabel>Window Open Time</FormLabel>
                  <FormControl>
                    <Input type="time" {...field} value={field.value || ""} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />
            </div>

            <div className="grid grid-cols-1 gap-4">
              <FormField control={form.control} name="websiteUrl" render={({ field }) => (
                <FormItem>
                  <FormLabel>Website (Optional)</FormLabel>
                  <FormControl><Input type="url" placeholder="https://..." {...field} value={field.value || ""} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="notes" render={({ field }) => (
                <FormItem>
                  <FormLabel>Notes (Optional)</FormLabel>
                  <FormControl>
                    <Textarea placeholder="Any special instructions or tricks..." className="resize-none" {...field} value={field.value || ""} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />
            </div>

            <div className="flex justify-end pt-4">
              <Button type="submit" disabled={isPending} className="hover-elevate active-elevate-2 px-8">
                {isPending ? "Saving..." : restaurant ? "Save Changes" : "Add Restaurant"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
