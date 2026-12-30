import apiClient from "@/lib/api-client";
import type { AbbyProfileResponse, AbbyProfileUpdateRequest } from "../types/memory";

export async function fetchAbbyProfile(): Promise<AbbyProfileResponse> {
  const { data } = await apiClient.get<AbbyProfileResponse>("/abby/profile");
  return data;
}

export async function updateAbbyProfile(payload: AbbyProfileUpdateRequest): Promise<AbbyProfileResponse> {
  const { data } = await apiClient.put<AbbyProfileResponse>("/abby/profile", payload);
  return data;
}

export async function resetAbbyProfile(): Promise<void> {
  await apiClient.post("/abby/profile/reset");
}
