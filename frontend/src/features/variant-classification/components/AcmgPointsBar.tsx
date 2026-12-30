import { CLASSIFICATION_LABEL, CLASSIFICATION_TONE, type AcmgClassification } from "../types";

interface AcmgPointsBarProps {
  classification: AcmgClassification;
  points: number;
}

/** Bands of the point scale. Each spans the points it is drawn over, so the pin sits at its true place. */
const BANDS: { call: AcmgClassification; range: string; from: number; to: number }[] = [
  { call: "benign", range: "≤ −7", from: -12, to: -6.5 },
  { call: "likely_benign", range: "−6 to −1", from: -6.5, to: -0.5 },
  { call: "vus", range: "0 to 5", from: -0.5, to: 5.5 },
  { call: "likely_pathogenic", range: "6 to 9", from: 5.5, to: 9.5 },
  { call: "pathogenic", range: "≥ 10", from: 9.5, to: 14.5 },
];
const LOW = BANDS[0].from;
const HIGH = BANDS[BANDS.length - 1].to;

export function AcmgPointsBar({ classification, points }: AcmgPointsBarProps) {
  const signed = points > 0 ? `+${points}` : `${points}`.replace("-", "−");
  const position = ((Math.min(Math.max(points, LOW + 0.5), HIGH - 0.5) - LOW) / (HIGH - LOW)) * 100;
  return (
    <div className="neo-well acmg">
      <p className="acmg-call">
        <strong className={`call ${CLASSIFICATION_TONE[classification]}`}>{CLASSIFICATION_LABEL[classification]}</strong>
        <span className="num">{signed} points</span>
      </p>
      <div className="acmg-scale" style={{ gridTemplateColumns: BANDS.map((b) => `minmax(0, ${b.to - b.from}fr)`).join(" ") }}>
        <span className="acmg-pin" style={{ left: `${position}%` }} aria-hidden="true" />
        {BANDS.map((band) => (
          <div key={band.call} className={`acmg-band ${CLASSIFICATION_TONE[band.call]} ${band.call === classification ? "is-current" : ""}`}>
            {band.call === classification ? "This call" : CLASSIFICATION_LABEL[band.call]}
            <span>{band.range}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
