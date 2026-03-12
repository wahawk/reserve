import { motion } from "framer-motion";
import { Link } from "wouter";
import { Search, ArrowRight, ChefHat, CalendarClock } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useRestaurantsData } from "@/hooks/use-restaurants";
import { useReservationsData } from "@/hooks/use-reservations";
import { ReservationCard } from "@/components/reservation-card";
import { useState } from "react";
import { useLocation } from "wouter";

export default function Dashboard() {
  const { data: restaurants = [] } = useRestaurantsData();
  const { data: reservations = [] } = useReservationsData();
  const [searchQuery, setSearchQuery] = useState("");
  const [, setLocation] = useLocation();

  const upcomingReservations = reservations
    .filter(r => r.status === "pending" || r.status === "monitoring")
    .sort((a, b) => new Date(a.desiredDate).getTime() - new Date(b.desiredDate).getTime())
    .slice(0, 3);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      setLocation(`/search?q=${encodeURIComponent(searchQuery)}`);
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col w-full pb-12">
      <section className="relative w-full h-[60vh] min-h-[400px] flex items-center justify-center overflow-hidden">
        <div className="absolute inset-0 z-0">
          <img 
            src={`${import.meta.env.BASE_URL}images/hero-dining.png`} 
            alt="Elegant dining room" 
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-black/60 dark:bg-black/70 mix-blend-multiply" />
          <div className="absolute inset-0 bg-gradient-to-t from-background via-background/20 to-transparent" />
        </div>

        <div className="relative z-10 container max-w-3xl mx-auto px-4 text-center text-white">
          <motion.h1 
            initial={{ y: 20, opacity: 0 }} 
            animate={{ y: 0, opacity: 1 }} 
            transition={{ delay: 0.1 }}
            className="text-4xl md:text-5xl lg:text-6xl font-serif font-bold mb-6 text-white"
          >
            Never miss a booking again.
          </motion.h1>
          <motion.p 
            initial={{ y: 20, opacity: 0 }} 
            animate={{ y: 0, opacity: 1 }} 
            transition={{ delay: 0.2 }}
            className="text-lg md:text-xl text-white/80 mb-10 max-w-2xl mx-auto font-light"
          >
            Track your favorite upscale restaurants, know exactly when tables open, and secure your dining experiences.
          </motion.p>

          <motion.form 
            initial={{ y: 20, opacity: 0 }} 
            animate={{ y: 0, opacity: 1 }} 
            transition={{ delay: 0.3 }}
            onSubmit={handleSearch} 
            className="relative max-w-xl mx-auto"
          >
            <div className="relative flex items-center">
              <Search className="absolute left-4 w-5 h-5 text-muted-foreground" />
              <Input 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search restaurants by name or city..." 
                className="w-full h-14 pl-12 pr-32 rounded-full bg-white/10 backdrop-blur-md border-white/20 text-white placeholder:text-white/50 focus-visible:ring-primary focus-visible:border-primary text-lg shadow-xl"
              />
              <Button type="submit" className="absolute right-1.5 h-11 rounded-full px-6 bg-primary hover:bg-primary/90 text-primary-foreground hover-elevate font-medium">
                Find
              </Button>
            </div>
          </motion.form>
        </div>
      </section>

      <div className="container max-w-7xl mx-auto px-4 md:px-6 -mt-16 relative z-20">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-12">
          <div className="bg-card rounded-2xl p-6 shadow-lg border border-border/50 flex items-center gap-6">
            <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center flex-shrink-0">
              <ChefHat className="w-8 h-8 text-primary" />
            </div>
            <div>
              <p className="text-muted-foreground text-sm font-semibold uppercase tracking-wider mb-1">Tracked Spots</p>
              <h3 className="text-3xl font-serif font-bold text-foreground">{restaurants.length}</h3>
              <Link href="/restaurants" className="text-primary text-sm font-medium inline-flex items-center mt-2 hover:underline">
                Manage list <ArrowRight className="w-3.5 h-3.5 ml-1" />
              </Link>
            </div>
          </div>
          <div className="bg-card rounded-2xl p-6 shadow-lg border border-border/50 flex items-center gap-6">
            <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center flex-shrink-0">
              <CalendarClock className="w-8 h-8 text-primary" />
            </div>
            <div>
              <p className="text-muted-foreground text-sm font-semibold uppercase tracking-wider mb-1">Active Requests</p>
              <h3 className="text-3xl font-serif font-bold text-foreground">
                {reservations.filter(r => r.status === "pending" || r.status === "monitoring").length}
              </h3>
              <Link href="/reservations" className="text-primary text-sm font-medium inline-flex items-center mt-2 hover:underline">
                View schedule <ArrowRight className="w-3.5 h-3.5 ml-1" />
              </Link>
            </div>
          </div>
        </div>

        <div className="mb-8 flex items-center justify-between">
          <h2 className="text-3xl font-serif font-bold text-foreground">Upcoming Requests</h2>
          <Link href="/reservations" className="text-primary font-medium hover:underline text-sm flex items-center">
            View all <ArrowRight className="w-4 h-4 ml-1" />
          </Link>
        </div>

        {upcomingReservations.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {upcomingReservations.map(res => (
              <ReservationCard key={res.id} reservation={res} />
            ))}
          </div>
        ) : (
          <div className="text-center py-16 bg-card border border-dashed border-border rounded-2xl">
            <CalendarClock className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
            <h3 className="text-lg font-serif font-bold mb-2">No upcoming requests</h3>
            <p className="text-muted-foreground max-w-sm mx-auto mb-6">Start tracking a reservation and we'll let you know when the booking window opens.</p>
            <Link href="/reservations" className="inline-flex items-center justify-center h-10 px-6 rounded-md bg-primary text-primary-foreground font-medium hover-elevate">
              Create a Request
            </Link>
          </div>
        )}
      </div>
    </motion.div>
  );
}
