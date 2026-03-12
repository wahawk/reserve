import { Restaurant } from "@workspace/api-client-react";
import { PlatformBadge } from "./platform-badge";
import { Card, CardContent } from "@/components/ui/card";
import { MapPin, Utensils, Clock, MoreVertical, Edit2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RestaurantFormDialog } from "./forms/restaurant-form";
import { useRestaurantsMutations } from "@/hooks/use-restaurants";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export function RestaurantCard({ restaurant }: { restaurant: Restaurant }) {
  const { remove } = useRestaurantsMutations();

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
                  <DropdownMenuItem className="text-destructive focus:bg-destructive/10" onSelect={() => remove.mutate({ id: restaurant.id })}>
                    <Trash2 className="w-4 h-4 mr-2" /> Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-border/50">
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
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
