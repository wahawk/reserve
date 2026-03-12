import { ReservationRequest } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Calendar, Clock, Users, Bell, CheckCircle2, XCircle, Trash2, Edit2, AlertCircle } from "lucide-react";
import { format, parseISO } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { ReservationFormDialog } from "./forms/reservation-form";
import { useReservationsMutations } from "@/hooks/use-reservations";
import { Button } from "@/components/ui/button";

export function ReservationCard({ reservation }: { reservation: ReservationRequest }) {
  const { remove } = useReservationsMutations();

  const getStatusBadge = () => {
    switch (reservation.status) {
      case "pending": return <Badge variant="secondary" className="bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300">Pending</Badge>;
      case "monitoring": return <Badge variant="secondary" className="bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300"><Bell className="w-3 h-3 mr-1" /> Monitoring</Badge>;
      case "booked": return <Badge variant="secondary" className="bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300"><CheckCircle2 className="w-3 h-3 mr-1" /> Booked</Badge>;
      case "failed": return <Badge variant="secondary" className="bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300"><AlertCircle className="w-3 h-3 mr-1" /> Failed</Badge>;
      case "cancelled": return <Badge variant="outline" className="text-muted-foreground"><XCircle className="w-3 h-3 mr-1" /> Cancelled</Badge>;
      default: return null;
    }
  };

  const parsedDate = parseISO(reservation.desiredDate);

  const formatTime12h = (time: string) => {
    const [h, m] = time.split(":").map(Number);
    const period = h >= 12 ? "PM" : "AM";
    const hour = h % 12 || 12;
    return `${hour}:${String(m).padStart(2, "0")} ${period}`;
  };

  return (
    <Card className="hover:shadow-md transition-all duration-300 border-border/60">
      <CardContent className="p-6">
        <div className="flex justify-between items-start mb-4">
          <div>
            <h3 className="font-serif text-xl font-bold">{reservation.restaurant.name}</h3>
            <p className="text-sm text-muted-foreground mt-0.5">{reservation.restaurant.city}</p>
          </div>
          {getStatusBadge()}
        </div>

        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="flex flex-col gap-1">
            <span className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" /> Date</span>
            <span className="font-medium text-sm">{format(parsedDate, "MMM d, yyyy")}</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" /> Time</span>
            <span className="font-medium text-sm">{formatTime12h(reservation.desiredTime)}</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> Party</span>
            <span className="font-medium text-sm">{reservation.partySize} guests</span>
          </div>
        </div>

        <div className="bg-accent/50 rounded-lg p-4 mb-4 flex items-start gap-3">
          <div className="mt-0.5 bg-primary/20 p-1.5 rounded-full">
            <Bell className="w-4 h-4 text-primary" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Action Required On</p>
            <p className="text-sm font-medium mt-0.5">
              {reservation.bookingOpenDate ? format(parseISO(reservation.bookingOpenDate), "MMM d, yyyy 'at' h:mm a") : "TBD (Missing info)"}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 mt-4 pt-4 border-t border-border/50">
          <ReservationFormDialog 
            reservation={reservation}
            trigger={
              <Button variant="outline" size="sm" className="hover-elevate">
                <Edit2 className="w-4 h-4 mr-1.5" /> Edit
              </Button>
            }
          />
          <Button 
            variant="ghost" 
            size="sm" 
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => remove.mutate({ id: reservation.id })}
          >
            <Trash2 className="w-4 h-4 mr-1.5" /> Remove
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
