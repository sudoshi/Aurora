import type { ImagingStudy } from "../types";

/** Whether the viewer has anything to open for this study. */
export function hasImages(study: ImagingStudy): boolean {
  return study.status === "indexed" || Boolean(study.example_scan);
}
