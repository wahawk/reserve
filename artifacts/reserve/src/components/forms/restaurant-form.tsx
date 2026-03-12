import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Restaurant, useLookupRestaurant } from "@workspace/api-client-react";
import { useRestaurantsMutations } from "@/hooks/use-restaurants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { useState } from "react";
import { Plus, Search, Loader2, CheckCircle, AlertCircle, HelpCircle, ChevronDown } from "lucide-react";

const formSchema = z.object({
  name: z.string().min(1, "Name is required"),
  city: z.string().min(1, "City is required"),
  cuisine: z.string().min(1, "Cuisine is required"),
  platform: z.enum(["opentable", "resy", "tock", "unknown"]),
  reservationWindowDays: z.coerce.number().optional().nullable(),
  reservationWindowTime: z.string().optional().nullable(),
  platformRestaurantId: z.string().optional().nullable(),
  websiteUrl: z.string().url("Must be a valid URL").optional().or(z.literal("")).nullable(),
  notes: z.string().optional().nullable(),
  windowSource: z.string().optional().nullable(),
});

const confidenceConfig = {
  high: {
    icon: CheckCircle,
    label: "High confidence",
    className: "bg-green-50 text-green-700 border-green-200",
    description: "Platform and booking window verified.",
  },
  medium: {
    icon: AlertCircle,
    label: "Medium confidence",
    className: "bg-yellow-50 text-yellow-700 border-yellow-200",
    description: "Platform detected, window is approximate — please verify.",
  },
  low: {
    icon: HelpCircle,
    label: "Low confidence",
    className: "bg-orange-50 text-orange-700 border-orange-200",
    description: "Could not find reliable data — please fill in details manually.",
  },
};

const platformLabels: Record<string, string> = {
  opentable: "OpenTable",
  resy: "Resy",
  tock: "Tock",
  unknown: "Unknown",
};

interface RestaurantFormDialogProps {
  restaurant?: Restaurant;
  trigger?: React.ReactNode;
}

export function RestaurantFormDialog({ restaurant, trigger }: RestaurantFormDialogProps) {
  const [open, setOpen] = useState(false);
  const [lookupName, setLookupName] = useState("");
  const [lookupCity, setLookupCity] = useState("");
  const [lookupDone, setLookupDone] = useState(false);
  const [lookupConfidence, setLookupConfidence] = useState<"high" | "medium" | "low" | null>(null);
  const [lookupNotes, setLookupNotes] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const { create, update } = useRestaurantsMutations();
  const lookup = useLookupRestaurant();

  const isEditing = !!restaurant;

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: restaurant?.name || "",
      city: restaurant?.city || "",
      cuisine: restaurant?.cuisine || "",
      platform: (restaurant?.platform as z.infer<typeof formSchema>["platform"]) || "unknown",
      reservationWindowDays: restaurant?.reservationWindowDays ?? null,
      reservationWindowTime: restaurant?.reservationWindowTime ?? "",
      platformRestaurantId: restaurant?.platformRestaurantId ?? "",
      websiteUrl: restaurant?.websiteUrl ?? "",
      notes: restaurant?.notes ?? "",
      windowSource: restaurant?.windowSource ?? "",
    },
  });

  const handleLookup = () => {
    if (!lookupName.trim() || !lookupCity.trim()) return;
    lookup.mutate(
      { data: { name: lookupName.trim(), city: lookupCity.trim() } },
      {
        onSuccess: (result) => {
          setLookupDone(true);
          setLookupConfidence(result.confidence as "high" | "medium" | "low");
          setLookupNotes(result.notes ?? null);
          form.reset({
            name: result.name,
            city: result.city,
            cuisine: result.cuisine || "",
            platform: (result.platform as z.infer<typeof formSchema>["platform"]) || "unknown",
            reservationWindowDays: result.reservationWindowDays ?? null,
            reservationWindowTime: result.reservationWindowTime ?? "",
            platformRestaurantId: result.platformRestaurantId ?? "",
            websiteUrl: result.websiteUrl ?? "",
            notes: "",
            windowSource: `AI lookup (${result.confidence} confidence)`,
          });
          setShowAdvanced(true);
        },
      }
    );
  };

  const onSubmit = (values: z.infer<typeof formSchema>) => {
    const payload = {
      ...values,
      reservationWindowDays: values.reservationWindowDays ?? null,
      reservationWindowTime: values.reservationWindowTime || null,
      platformRestaurantId: values.platformRestaurantId || null,
      websiteUrl: values.websiteUrl || null,
      notes: values.notes || null,
      windowSource: values.windowSource || (isEditing ? undefined : "Manually entered") || null,
    };

    if (isEditing) {
      update.mutate({ id: restaurant.id, data: payload }, {
        onSuccess: () => setOpen(false),
      });
    } else {
      create.mutate({ data: payload }, {
        onSuccess: () => {
          setOpen(false);
          form.reset();
          setLookupName("");
          setLookupCity("");
          setLookupDone(false);
          setLookupConfidence(null);
          setLookupNotes(null);
          setShowAdvanced(false);
        },
      });
    }
  };

  const isPending = create.isPending || update.isPending;
  const confidence = lookupConfidence ? confidenceConfig[lookupConfidence] : null;
  const ConfidenceIcon = confidence?.icon;

  const handleOpenChange = (val: boolean) => {
    setOpen(val);
    if (!val && !isEditing) {
      setLookupName("");
      setLookupCity("");
      setLookupDone(false);
      setLookupConfidence(null);
      setLookupNotes(null);
      setShowAdvanced(false);
      form.reset();
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {trigger || (
          <Button className="hover-elevate">
            <Plus className="w-4 h-4 mr-2" /> Add Restaurant
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[620px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl">
            {isEditing ? "Edit Restaurant" : "Track a Restaurant"}
          </DialogTitle>
          {!isEditing && (
            <p className="text-sm text-muted-foreground">
              Enter the name and city — we'll look up the booking platform and window automatically.
            </p>
          )}
        </DialogHeader>

        <div className="space-y-5 py-2">
          {/* Lookup Section — only for new restaurants */}
          {!isEditing && (
            <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-sm font-medium">Restaurant Name</label>
                  <Input
                    placeholder="e.g. Alinea"
                    value={lookupName}
                    onChange={(e) => setLookupName(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleLookup()}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium">City</label>
                  <Input
                    placeholder="e.g. Chicago"
                    value={lookupCity}
                    onChange={(e) => setLookupCity(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleLookup()}
                  />
                </div>
              </div>
              <Button
                type="button"
                onClick={handleLookup}
                disabled={lookup.isPending || !lookupName.trim() || !lookupCity.trim()}
                className="w-full hover-elevate"
              >
                {lookup.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Looking up...
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4 mr-2" />
                    Look Up
                  </>
                )}
              </Button>

              {/* Confidence badge after lookup */}
              {lookupDone && confidence && ConfidenceIcon && (
                <div className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${confidence.className}`}>
                  <ConfidenceIcon className="w-4 h-4 mt-0.5 shrink-0" />
                  <div>
                    <span className="font-medium">{confidence.label}:</span>{" "}
                    {confidence.description}
                    {lookupNotes && (
                      <p className="mt-1 text-xs opacity-80">{lookupNotes}</p>
                    )}
                  </div>
                </div>
              )}

              {lookup.isError && (
                <p className="text-sm text-destructive">
                  Lookup failed — please fill in the details manually below.
                </p>
              )}
            </div>
          )}

          {/* Form — shown after lookup (new) or always (edit) */}
          {(isEditing || lookupDone || lookup.isError) && (
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                      <FormControl><Input placeholder="e.g. Chicago" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField control={form.control} name="cuisine" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Cuisine</FormLabel>
                      <FormControl><Input placeholder="e.g. Modern American" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="platform" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Booking Platform</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select platform" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {Object.entries(platformLabels).map(([val, label]) => (
                            <SelectItem key={val} value={val}>{label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField control={form.control} name="reservationWindowDays" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Days in Advance</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          placeholder="e.g. 30"
                          {...field}
                          value={field.value ?? ""}
                          onChange={(e) => field.onChange(e.target.value === "" ? null : Number(e.target.value))}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="reservationWindowTime" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Window Opens At</FormLabel>
                      <FormControl>
                        <Input type="time" {...field} value={field.value || ""} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>

                {/* Advanced fields - collapsible */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <ChevronDown className={`w-4 h-4 transition-transform ${showAdvanced ? "rotate-180" : ""}`} />
                    {showAdvanced ? "Hide" : "Show"} optional details
                  </button>

                  {showAdvanced && (
                    <div className="space-y-4 pt-1">
                      <FormField control={form.control} name="platformRestaurantId" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Platform ID / Slug <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                          <FormControl>
                            <Input placeholder="e.g. alinea or 12345" {...field} value={field.value || ""} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={form.control} name="websiteUrl" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Website <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                          <FormControl>
                            <Input type="url" placeholder="https://..." {...field} value={field.value || ""} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={form.control} name="notes" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Notes <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                          <FormControl>
                            <Textarea
                              placeholder="Any tips, tricks, or special booking notes..."
                              className="resize-none"
                              {...field}
                              value={field.value || ""}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={form.control} name="windowSource" render={({ field }) => (
                        <FormItem>
                          <FormLabel>How window was determined <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                          <FormControl>
                            <Input
                              placeholder='e.g. "AI lookup (high confidence)" or "Called restaurant"'
                              {...field}
                              value={field.value || ""}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-2">
                  <Button type="submit" disabled={isPending} className="hover-elevate active-elevate-2 px-8">
                    {isPending ? "Saving..." : isEditing ? "Save Changes" : "Add Restaurant"}
                  </Button>
                </div>
              </form>
            </Form>
          )}

          {/* Prompt to search if no lookup yet (new restaurant) */}
          {!isEditing && !lookupDone && !lookup.isError && !lookup.isPending && (
            <p className="text-center text-sm text-muted-foreground py-2">
              Enter a restaurant name and city above, then click <strong>Look Up</strong>.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
