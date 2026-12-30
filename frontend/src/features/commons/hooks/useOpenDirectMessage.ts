import { useNavigate } from "react-router-dom";
import { toast } from "@/components/ui/Toast";
import { apiErrorMessage } from "@/lib/api-error";
import { useCreateDirectMessage } from "../api";

/** Opens the direct conversation with a person, creating it the first time. */
export function useOpenDirectMessage(): (userId: number) => void {
  const navigate = useNavigate();
  const create = useCreateDirectMessage();
  return (userId) => create.mutate(userId, {
    onSuccess: (channel) => navigate(`/commons/${channel.slug}`),
    onError: (error) => toast.error(apiErrorMessage(error, "The conversation could not be opened.")),
  });
}
