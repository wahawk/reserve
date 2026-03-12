import { useQueryClient, useMutation } from "@tanstack/react-query";
import { 
  useListRestaurants, 
  useCreateRestaurant, 
  useUpdateRestaurant, 
  useDeleteRestaurant,
  getListRestaurantsQueryKey,
  useSearchRestaurants,
  getSearchRestaurantsQueryKey
} from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";

export function useRestaurantsData() {
  return useListRestaurants();
}

export function useRestaurantSearch(query?: string, city?: string) {
  return useSearchRestaurants({ query, city }, {
    query: {
      enabled: !!query || !!city
    }
  });
}

export function useRestaurantsMutations() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const create = useCreateRestaurant({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListRestaurantsQueryKey() });
        toast({ title: "Restaurant added", description: "Successfully tracked a new restaurant." });
      },
      onError: (error) => {
        toast({ title: "Error", description: "Failed to add restaurant.", variant: "destructive" });
      }
    }
  });

  const update = useUpdateRestaurant({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListRestaurantsQueryKey() });
        toast({ title: "Restaurant updated", description: "Changes saved successfully." });
      },
      onError: (error) => {
        toast({ title: "Error", description: "Failed to update restaurant.", variant: "destructive" });
      }
    }
  });

  const remove = useDeleteRestaurant({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListRestaurantsQueryKey() });
        toast({ title: "Restaurant deleted", description: "Removed from your tracked list." });
      },
      onError: (error) => {
        toast({ title: "Error", description: "Failed to delete restaurant.", variant: "destructive" });
      }
    }
  });

  return { create, update, remove };
}

export function useVerifyRestaurant() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/restaurants/${id}/verify`, { method: "POST" });
      if (!res.ok) throw new Error("Verify failed");
      return res.json() as Promise<{
        restaurant: import("@workspace/api-client-react").Restaurant;
        changes: Record<string, { old: unknown; new: unknown }>;
        confidence: string;
        notes: string | null;
      }>;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: getListRestaurantsQueryKey() });
      const changeCount = Object.keys(data.changes).length;
      if (changeCount > 0) {
        toast({
          title: "Window data updated",
          description: `AI found ${changeCount} change${changeCount > 1 ? "s" : ""} — review the updated details.`,
        });
      } else {
        toast({
          title: "Window verified",
          description: `AI confirmed the booking window is still accurate (${data.confidence} confidence).`,
        });
      }
    },
    onError: () => {
      toast({ title: "Verify failed", description: "Could not reach AI — try again.", variant: "destructive" });
    },
  });
}
