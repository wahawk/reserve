import { motion } from "framer-motion";
import { useReservationsData } from "@/hooks/use-reservations";
import { ReservationCard } from "@/components/reservation-card";
import { ReservationFormDialog } from "@/components/forms/reservation-form";
import { CalendarClock } from "lucide-react";

export default function Reservations() {
  const { data: reservations = [], isLoading } = useReservationsData();

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="container max-w-7xl mx-auto px-4 md:px-6 py-12">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-10 gap-4">
        <div>
          <h1 className="text-4xl font-serif font-bold text-foreground mb-2">Reservation Requests</h1>
          <p className="text-muted-foreground text-lg">Track when booking windows open for your desired dates.</p>
        </div>
        <ReservationFormDialog />
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-48 rounded-xl bg-card border border-border animate-pulse" />
          ))}
        </div>
      ) : reservations.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {reservations.map(reservation => (
            <ReservationCard key={reservation.id} reservation={reservation} />
          ))}
        </div>
      ) : (
        <div className="text-center py-24 bg-card border border-dashed border-border rounded-2xl">
          <CalendarClock className="w-16 h-16 text-muted-foreground/20 mx-auto mb-4" />
          <h3 className="text-2xl font-serif font-bold mb-2">No active requests</h3>
          <p className="text-muted-foreground max-w-md mx-auto mb-8">
            Create a request for a specific date and time, and we'll calculate exactly when you need to be online to book it.
          </p>
          <ReservationFormDialog />
        </div>
      )}
    </motion.div>
  );
}
