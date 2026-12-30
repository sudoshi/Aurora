import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  fetchRoles,
  fetchPermissions,
  createRole,
  updateRole,
  deleteRole,
} from "../api/adminApi";

/** Super-admins only; pass false for anyone else. */
export const useRoles = (enabled = true) =>
  useQuery({ queryKey: ["admin", "roles"], queryFn: fetchRoles, enabled });

export const usePermissions = () =>
  useQuery({ queryKey: ["admin", "permissions"], queryFn: fetchPermissions });

export const useCreateRole = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createRole,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "roles"] }),
  });
};

export const useUpdateRole = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: Parameters<typeof updateRole>[1] }) =>
      updateRole(id, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "roles"] }),
  });
};

export const useDeleteRole = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: deleteRole,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "roles"] }),
  });
};
