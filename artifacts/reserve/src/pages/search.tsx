import { motion } from "framer-motion";
import { useLocation } from "wouter";
import { useRestaurantSearch } from "@/hooks/use-restaurants";
import { RestaurantCard } from "@/components/restaurant-card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search as SearchIcon, ArrowLeft } from "lucide-react";
import { useState, useEffect } from "react";

export default function Search() {
  const [location, setLocation] = useLocation();
  const searchParams = new URLSearchParams(window.location.search);
  const initialQuery = searchParams.get("q") || "";
  
  const [query, setQuery] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery);

  const { data: results = [], isLoading } = useRestaurantSearch(activeQuery, undefined);

  useEffect(() => {
    setActiveQuery(initialQuery);
    setQuery(initialQuery);
  }, [initialQuery]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      setLocation(`/search?q=${encodeURIComponent(query)}`);
    } else {
      setLocation(`/search`);
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="container max-w-7xl mx-auto px-4 md:px-6 py-12">
      <div className="max-w-3xl mx-auto mb-12">
        <Button variant="ghost" className="mb-6 -ml-4 text-muted-foreground" onClick={() => setLocation("/")}>
          <ArrowLeft className="w-4 h-4 mr-2" /> Back to Dashboard
        </Button>
        <h1 className="text-4xl font-serif font-bold text-foreground mb-6">Discover Restaurants</h1>
        
        <form onSubmit={handleSearch} className="flex gap-4">
          <div className="relative flex-1">
            <SearchIcon className="absolute left-4 top-3.5 w-5 h-5 text-muted-foreground" />
            <Input 
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by restaurant name or city..." 
              className="pl-12 h-12 text-base rounded-xl"
            />
          </div>
          <Button type="submit" className="h-12 px-8 rounded-xl hover-elevate">Search</Button>
        </form>
      </div>

      {activeQuery && (
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-xl font-medium">
            Results for <span className="font-serif font-bold italic">"{activeQuery}"</span>
          </h2>
          <span className="text-muted-foreground text-sm">{results.length} found</span>
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-64 rounded-xl bg-card border border-border animate-pulse" />
          ))}
        </div>
      ) : results.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {results.map(restaurant => (
            <RestaurantCard key={restaurant.id} restaurant={restaurant} />
          ))}
        </div>
      ) : activeQuery ? (
        <div className="text-center py-24">
          <SearchIcon className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
          <h3 className="text-xl font-serif font-bold mb-2">No restaurants found</h3>
          <p className="text-muted-foreground">Try adjusting your search terms or add a new restaurant to your tracked list.</p>
        </div>
      ) : null}
    </motion.div>
  );
}
