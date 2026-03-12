import { useQueryClient } from "@tanstack/react-query";
import { 
  useListReservations, 
  useCreateReservation, 
  useUpdateReservation, 
  useDeleteReservation,
  getListReservationsQueryKey
} from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";

export function useReservationsData() {
  return useListReservations();
}

export function useReservationsMutations() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const create = useCreateReservation({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListReservationsQueryKey() });
        toast({ title: "Request created", description: "Now tracking your new reservation request." });
      },
      onError: (error) => {
        toast({ title: "Error", description: "Failed to create request.", variant: "destructive" });
      }
    }
  });

  const update = useUpdateReservation({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListReservationsQueryKey() });
        toast({ title: "Request updated", description: "Your request details have been updated." });
      },
      onError: (error) => {
        toast({ title: "Error", description: "Failed to update request.", variant: "destructive" });
      }
    }
  });

  const remove = useDeleteReservation({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListReservationsQueryKey() });
        toast({ title: "Request deleted", description: "Reservation request has been removed." });
      },
      onError: (error) => {
        toast({ title: "Error", description: "Failed to delete request.", variant: "destructive" });
      }
    }
  });

  return { create, update, remove };
}
