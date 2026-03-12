import { motion } from "framer-motion";
import { useRestaurantsData } from "@/hooks/use-restaurants";
import { RestaurantCard } from "@/components/restaurant-card";
import { RestaurantFormDialog } from "@/components/forms/restaurant-form";
import { ChefHat } from "lucide-react";

export default function Restaurants() {
  const { data: restaurants = [], isLoading } = useRestaurantsData();

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="container max-w-7xl mx-auto px-4 md:px-6 py-12">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-10 gap-4">
        <div>
          <h1 className="text-4xl font-serif font-bold text-foreground mb-2">Your Restaurants</h1>
          <p className="text-muted-foreground text-lg">The curated list of spots you want to dine at.</p>
        </div>
        <RestaurantFormDialog />
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-64 rounded-xl bg-card border border-border animate-pulse" />
          ))}
        </div>
      ) : restaurants.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {restaurants.map(restaurant => (
            <RestaurantCard key={restaurant.id} restaurant={restaurant} />
          ))}
        </div>
      ) : (
        <div className="text-center py-24 bg-card border border-dashed border-border rounded-2xl">
          <ChefHat className="w-16 h-16 text-muted-foreground/20 mx-auto mb-4" />
          <h3 className="text-2xl font-serif font-bold mb-2">Your list is empty</h3>
          <p className="text-muted-foreground max-w-md mx-auto mb-8">
            Add your first restaurant to start tracking reservation windows. We'll help you secure that table.
          </p>
          <RestaurantFormDialog />
        </div>
      )}
    </motion.div>
  );
}
