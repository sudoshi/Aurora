import { useQuery } from "@tanstack/react-query";
import { useDebounce } from "@/hooks/useDebounce";
import apiClient from "@/lib/api-client";

interface Person { id: number; name: string }

async function searchPeople(query: string): Promise<Person[]> {
  const { data } = await apiClient.get<{ data: Person[] }>("/people", { params: { q: query } });
  return data.data;
}

/** Active colleagues whose name contains the text, without the person searching. */
export function usePeopleSearch(query: string) {
  const term = useDebounce(query.trim(), 250);
  return useQuery({
    queryKey: ["people", term],
    queryFn: () => searchPeople(term),
    enabled: term.length >= 2 && term.length <= 80,
    staleTime: 30_000,
  });
}
