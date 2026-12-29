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

/**
 * Validate and normalize an OHIF bridge measurement payload.
 * - Requires a finite positive numeric value and a recognized unit.
 * - Never saves 2D area as tumor_volume (refuses area-only measurements).
 * - Supports length / longestDiameter (mm, cm) and positive intensity (HU, SUV)
 *   only when not a 2D area measurement.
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

  if (p.mean != null) {
    if (!isFinitePositive(p.mean)) {
      return {
        ok: false,
        reason: "Refused measurement: value must be a finite positive number.",
      };
    }
    const unit = RECOGNIZED_INTENSITY_UNITS[rawUnit];
    if (!unit) {
      return {
        ok: false,
        reason: "Refused measurement: unrecognized unit.",
      };
    }
    return {
      ok: true,
      data: {
        measurement_type: unit === "SUV" ? "suvmax" : "density_hu",
        measurement_name: `[OHIF] ${p.label?.trim() || "ROI Mean"}`,
        value_as_number: Math.round(p.mean * 100) / 100,
        unit,
      },
    };
  }

  return {
    ok: false,
    reason: "Refused measurement: missing finite positive numeric value.",
  };
}
