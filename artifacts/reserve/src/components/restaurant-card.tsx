import { Restaurant } from "@workspace/api-client-react";
import { PlatformBadge } from "./platform-badge";
import { Card, CardContent } from "@/components/ui/card";
import { MapPin, Utensils, Clock, MoreVertical, Edit2, Trash2, Globe, ExternalLink, RefreshCw, CheckCircle2, AlertTriangle, Radio, StopCircle, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RestaurantFormDialog } from "./forms/restaurant-form";
import { useRestaurantsMutations, useVerifyRestaurant, useCalibrate } from "@/hooks/use-restaurants";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const RESY_CITY_CODES: Record<string, string> = {
  "chicago": "chi",
  "new york": "nyc",
  "new york city": "nyc",
  "los angeles": "la",
  "san francisco": "sf",
  "miami": "mia",
  "boston": "bos",
  "washington": "dc",
  "washington dc": "dc",
  "seattle": "sea",
  "austin": "aus",
  "nashville": "nsv",
  "denver": "den",
  "philadelphia": "phl",
  "houston": "hou",
  "dallas": "dal",
  "atlanta": "atl",
  "minneapolis": "msp",
  "portland": "pdx",
  "las vegas": "lv",
};

function getResyCityCode(city: string): string {
  const key = city.toLowerCase().trim();
  return RESY_CITY_CODES[key] ?? key.replace(/[^a-z0-9]+/g, "-");
}

function getPlatformUrl(restaurant: Restaurant): string | null {
  const { platform, platformRestaurantId, city } = restaurant;

  if (platform === "opentable") {
    if (platformRestaurantId) return `https://www.opentable.com/${platformRestaurantId}`;
    return null;
  }
  if (platform === "resy") {
    if (platformRestaurantId) {
      const cityCode = getResyCityCode(city);
      return `https://resy.com/cities/${cityCode}/${platformRestaurantId}`;
    }
    return null;
  }
  if (platform === "tock") {
    if (platformRestaurantId) return `https://www.exploretock.com/${platformRestaurantId}`;
    return null;
  }
  return null;
}

const platformLabel: Record<string, string> = {
  opentable: "OpenTable",
  resy: "Resy",
  tock: "Tock",
};

function formatVerifiedAt(dateStr: string | null | undefined): string | null {
  if (!dateStr) return null;
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffMins = Math.floor(diffMs / (1000 * 60));

  if (diffMins < 2) return "just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return "yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function RestaurantCard({ restaurant }: { restaurant: Restaurant }) {
  const { remove } = useRestaurantsMutations();
  const verify = useVerifyRestaurant();
  const calibrate = useCalibrate();
  const platformUrl = getPlatformUrl(restaurant);
  const verifiedAgo = formatVerifiedAt(restaurant.windowVerifiedAt);

  const calibStatus = (restaurant as unknown as Record<string, unknown>).windowCalibrationStatus as string | null | undefined;
  const calibObserved = (restaurant as unknown as Record<string, unknown>).windowObservedOpenTime as string | null | undefined;
  const calibFoundHour = (restaurant as unknown as Record<string, unknown>).windowCalibrationFoundHour as string | null | undefined;
  const canCalibrate = restaurant.platform === "opentable" && !!restaurant.reservationWindowDays;
  const isActivelyPolling = calibStatus === "coarse" || calibStatus === "fine";

  return (
    <Card className="overflow-hidden hover:shadow-md transition-shadow duration-300 group">
      <CardContent className="p-0">
        <div className="p-6">
          <div className="flex justify-between items-start mb-4">
            <div>
              <h3 className="font-serif text-xl font-bold text-foreground">{restaurant.name}</h3>
              <div className="flex items-center gap-3 mt-1 text-sm text-muted-foreground">
                <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {restaurant.city}</span>
                <span className="flex items-center gap-1"><Utensils className="w-3.5 h-3.5" /> {restaurant.cuisine}</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <PlatformBadge platform={restaurant.platform} />

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground">
                    <MoreVertical className="w-4 h-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <RestaurantFormDialog
                    restaurant={restaurant}
                    trigger={
                      <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                        <Edit2 className="w-4 h-4 mr-2" /> Edit
                      </DropdownMenuItem>
                    }
                  />
                  <DropdownMenuItem
                    onSelect={() => verify.mutate(restaurant.id)}
                    disabled={verify.isPending}
                  >
                    <RefreshCw className={`w-4 h-4 mr-2 ${verify.isPending ? "animate-spin" : ""}`} />
                    Re-verify Window
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-destructive focus:bg-destructive/10"
                    onSelect={() => remove.mutate({ id: restaurant.id })}
                  >
                    <Trash2 className="w-4 h-4 mr-2" /> Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-border/50 space-y-3">
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" /> Booking Window
              </h4>
              <p className="text-sm font-medium">
                {restaurant.reservationWindowDays ? (
                  <span>Opens <strong className="text-primary">{restaurant.reservationWindowDays} days</strong> in advance</span>
                ) : (
                  <span>Window <strong className="text-primary">unknown</strong></span>
                )}
                {restaurant.reservationWindowTime && (
                  <span> at <strong className="text-primary">{restaurant.reservationWindowTime}</strong></span>
                )}
              </p>
              {restaurant.reservationWindowTime && (
                <p className={`text-xs mt-0.5 flex items-center gap-1 ${
                  restaurant.windowTimeConfidence === "high"
                    ? "text-green-600"
                    : restaurant.windowTimeConfidence === "low"
                    ? "text-amber-600"
                    : "text-muted-foreground"
                }`}>
                  {restaurant.windowTimeConfidence === "low" ? (
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                  ) : null}
                  {restaurant.windowTimeConfidence === "high"
                    ? "Opening time confirmed"
                    : restaurant.windowTimeConfidence === "medium"
                    ? "Opening time estimated — verify before booking"
                    : restaurant.windowTimeConfidence === "low"
                    ? "Opening time uncertain — manually confirm"
                    : "Opening time not yet verified"}
                </p>
              )}

              {/* Verification status row */}
              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  {verifiedAgo ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-green-500 shrink-0" />
                      <span>Verified {verifiedAgo}</span>
                    </>
                  ) : (
                    <span className="italic">Not yet verified</span>
                  )}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 text-xs px-2 text-muted-foreground hover:text-foreground"
                  onClick={() => verify.mutate(restaurant.id)}
                  disabled={verify.isPending}
                >
                  <RefreshCw className={`w-3 h-3 mr-1 ${verify.isPending ? "animate-spin" : ""}`} />
                  {verify.isPending ? "Verifying…" : "Verify"}
                </Button>
              </div>
            </div>

            {/* Calibration section */}
            {(canCalibrate || calibStatus) && (
              <div className="mt-3 pt-3 border-t border-border/40">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs min-w-0">
                    {calibStatus === "coarse" ? (
                      <span className="flex items-center gap-1.5 text-amber-600">
                        <Radio className="w-3.5 h-3.5 animate-pulse shrink-0" />
                        <span>Phase 1: scanning hourly to find opening window…</span>
                      </span>
                    ) : calibStatus === "fine" ? (
                      <span className="flex items-center gap-1.5 text-blue-600">
                        <Radio className="w-3.5 h-3.5 animate-pulse shrink-0" />
                        <span>
                          Phase 2: polling every minute around <strong>{calibFoundHour ? `${calibFoundHour}:00` : "found hour"}</strong>…
                        </span>
                      </span>
                    ) : calibStatus === "calibrated" && calibObserved ? (
                      <span className="flex items-center gap-1.5 text-green-600">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Calibrated: opens at <strong>{calibObserved}</strong></span>
                      </span>
                    ) : calibStatus === "inconclusive" ? (
                      <span className="flex items-center gap-1.5 text-muted-foreground">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span>Inconclusive — no slots detected in window</span>
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5 text-muted-foreground">
                        <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                        <span>Live calibration available</span>
                      </span>
                    )}
                  </div>
                  {isActivelyPolling ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 text-xs px-2 text-muted-foreground hover:text-foreground shrink-0"
                      onClick={() => calibrate.stop.mutate(restaurant.id)}
                      disabled={calibrate.stop.isPending}
                    >
                      <StopCircle className="w-3 h-3 mr-1" />
                      Stop
                    </Button>
                  ) : canCalibrate ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 text-xs px-2 text-muted-foreground hover:text-foreground shrink-0"
                      onClick={() => calibrate.start.mutate(restaurant.id)}
                      disabled={calibrate.start.isPending}
                    >
                      <Radio className="w-3 h-3 mr-1" />
                      {calibStatus ? "Re-calibrate" : "Calibrate"}
                    </Button>
                  ) : null}
                </div>
              </div>
            )}

            {/* Links row */}
            {(restaurant.websiteUrl || platformUrl) && (
              <div className="flex items-center gap-3 flex-wrap">
                {restaurant.websiteUrl && (
                  <a
                    href={restaurant.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    Website
                    <ExternalLink className="w-3 h-3 opacity-60" />
                  </a>
                )}
                {platformUrl && restaurant.platform !== "unknown" && (
                  <a
                    href={platformUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Book on {platformLabel[restaurant.platform] ?? restaurant.platform}
                    <ExternalLink className="w-3 h-3 opacity-60" />
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
