import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import { fetchAppSettings, fetchBeaconInfo, updateAppSettings } from "../api/adminApi";

const SETTINGS_KEY = ["admin", "app-settings"];

export const useAppSettings = () => useQuery({ queryKey: SETTINGS_KEY, queryFn: fetchAppSettings });

export const useUpdateAppSettings = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateAppSettings,
    onSuccess: (settings) => queryClient.setQueryData(SETTINGS_KEY, settings),
  });
};

/** The synthetic beta always refuses Beacon requests, so it is not asked. */
export const useBeaconInfo = () => useQuery({ queryKey: ["admin", "beacon-info"], queryFn: fetchBeaconInfo, enabled: !isSyntheticBeta() });
