const RECOGNIZED_LENGTH_UNITS: Record<string, string> = {
  mm: "mm",
  cm: "cm",
};

const RECOGNIZED_INTENSITY_UNITS: Record<string, string> = {
  hu: "HU",
  suv: "SUV",
};

export interface OhifMeasurementPayload {
  uid: string;
  StudyInstanceUID?: string;
  SeriesInstanceUID?: string;
  SOPInstanceUID?: string;
  label?: string;
  type?: string;
  displayText?: string[];
  length?: number | null;
  area?: number | null;
  longestDiameter?: number | null;
  shortestDiameter?: number | null;
  mean?: number | null;
  stdDev?: number | null;
  min?: number | null;
  max?: number | null;
  unit?: string;
}

export interface ValidatedOhifMeasurement {
  measurement_type: "longest_diameter" | "density_hu" | "suvmax";
  measurement_name: string;
  value_as_number: number;
  unit: string;
}

export type OhifMeasurementValidationResult =
  | { ok: true; data: ValidatedOhifMeasurement }
  | { ok: false; reason: string };

function isFinitePositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** SUVmax is the region's highest value. Its mean is a different measure and is never stored as SUVmax. */
function suvMaximum({ max, label }: OhifMeasurementPayload): OhifMeasurementValidationResult {
  if (!isFinitePositive(max)) {
    return { ok: false, reason: "Refused measurement: the viewer did not send the maximum SUV of this region." };
  }
  return { ok: true, data: { measurement_type: "suvmax", measurement_name: `[OHIF] ${label?.trim() || "ROI maximum"}`, value_as_number: round(max), unit: "SUV" } };
}

/** Water is 0 HU; fat and lung are below it. */
function meanDensity({ mean, label }: OhifMeasurementPayload): OhifMeasurementValidationResult {
  if (typeof mean !== "number" || !Number.isFinite(mean)) {
    return { ok: false, reason: "Refused measurement: the mean density must be a number." };
  }
  return { ok: true, data: { measurement_type: "density_hu", measurement_name: `[OHIF] ${label?.trim() || "ROI Mean"}`, value_as_number: round(mean), unit: "HU" } };
}

/**
 * Validate and normalize an OHIF bridge measurement payload.
 * - Requires a finite value and a recognized unit; only density may be zero or negative.
 * - Never saves 2D area as tumor_volume (refuses area-only measurements).
 * - Supports length / longestDiameter (mm, cm), mean density (HU) and maximum
 *   uptake (SUV), only when not a 2D area measurement.
 */
export function validateOhifMeasurement(
  p: OhifMeasurementPayload,
): OhifMeasurementValidationResult {
  const rawUnit = typeof p.unit === "string" ? p.unit.trim().toLowerCase() : "";

  if (p.length != null) {
    if (!isFinitePositive(p.length)) {
      return { ok: false, reason: "Refused measurement: length must be a finite positive number." };
    }
    const unit = RECOGNIZED_LENGTH_UNITS[rawUnit];
    if (!unit) {
      return {
        ok: false,
        reason: "Refused measurement: length requires a recognized unit (mm or cm).",
      };
    }
    return {
      ok: true,
      data: {
        measurement_type: "longest_diameter",
        measurement_name: `[OHIF] ${p.label?.trim() || "Length"}`,
        value_as_number: Math.round(p.length * 100) / 100,
        unit,
      },
    };
  }

  if (p.longestDiameter != null) {
    if (!isFinitePositive(p.longestDiameter)) {
      return {
        ok: false,
        reason: "Refused measurement: longest diameter must be a finite positive number.",
      };
    }
    const unit = RECOGNIZED_LENGTH_UNITS[rawUnit];
    if (!unit) {
      return {
        ok: false,
        reason: "Refused measurement: diameter requires a recognized unit (mm or cm).",
      };
    }
    return {
      ok: true,
      data: {
        measurement_type: "longest_diameter",
        measurement_name: `[OHIF] ${p.label?.trim() || "Bidimensional"}`,
        value_as_number: Math.round(p.longestDiameter * 100) / 100,
        unit,
      },
    };
  }

  if (p.area != null) {
    return {
      ok: false,
      reason: "2D area measurements are not saved as 3D tumor volume. Use a length measurement instead.",
    };
  }

  if (p.mean != null || p.max != null) {
    const unit = RECOGNIZED_INTENSITY_UNITS[rawUnit];
    if (!unit) return { ok: false, reason: "Refused measurement: unrecognized unit." };
    return unit === "SUV" ? suvMaximum(p) : meanDensity(p);
  }

  return {
    ok: false,
    reason: "Refused measurement: missing finite positive numeric value.",
  };
}
