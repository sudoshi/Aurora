import { QueryClient } from "@tanstack/react-query";
import { retryDelay, shouldRetry } from "./throttle";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      retry: shouldRetry,
      retryDelay,
      refetchOnWindowFocus: false,
    },
  },
});
