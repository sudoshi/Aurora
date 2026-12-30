import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchAbbyProfile, resetAbbyProfile, updateAbbyProfile } from "../api/abbyApi";

const KEY = ["abby-profile"];

export function useAbbyProfile() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: KEY });
  const query = useQuery({ queryKey: KEY, queryFn: fetchAbbyProfile, staleTime: 5 * 60 * 1000 });
  const update = useMutation({ mutationFn: updateAbbyProfile, onSuccess: refresh });
  const reset = useMutation({ mutationFn: resetAbbyProfile, onSuccess: refresh });
  return { profile: query.data?.data, isLoading: query.isLoading, error: query.error, refetch: query.refetch, update, reset };
}
