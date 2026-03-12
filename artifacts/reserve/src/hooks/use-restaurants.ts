import { useQueryClient } from "@tanstack/react-query";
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
