import { describe, it, expect, vi, afterEach } from "vitest";
import apiClient from "@/lib/api-client";
import {
  analyzeCase,
  suggestFindings,
  explainExpression,
  refineAnalysis,
} from "../abbyApi";

describe("abbyApi unsupported experimental tooling", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects locally with a clear unavailable error and issues no HTTP requests", async () => {
    const postSpy = vi.spyOn(apiClient, "post");

    await expect(analyzeCase({ prompt: "test" })).rejects.toThrow(/unavailable/i);
    await expect(
      suggestFindings({ category: "diagnosis", description: "fever" }),
    ).rejects.toThrow(/unavailable/i);
    await expect(explainExpression({ foo: "bar" })).rejects.toThrow(/unavailable/i);
    await expect(
      refineAnalysis({ prompt: "refine", expression: {} }),
    ).rejects.toThrow(/unavailable/i);

    expect(postSpy).not.toHaveBeenCalled();
  });
});
