/**
 * Aurora brand emblem (sweeping cyan -> emerald -> violet arcs) rendered inside
 * a recessed neomorphic well on auth screens and the forced password dialog.
 */
export function AuroraMark() {
  return (
    <span className="auth-emblem" aria-hidden="true">
      <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="aurora-auth-arc1" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#22D3EE" />
            <stop offset="50%" stopColor="#00D68F" />
            <stop offset="100%" stopColor="#9D75F8" />
          </linearGradient>
          <linearGradient id="aurora-auth-arc2" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#33E0A8" />
            <stop offset="50%" stopColor="#9D75F8" />
            <stop offset="100%" stopColor="#22D3EE" />
          </linearGradient>
          <linearGradient id="aurora-auth-arc3" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#9D75F8" />
            <stop offset="50%" stopColor="#22D3EE" />
            <stop offset="100%" stopColor="#00D68F" />
          </linearGradient>
        </defs>
        <path
          d="M6,52 Q16,14 32,10 Q48,14 58,52"
          stroke="url(#aurora-auth-arc1)"
          strokeWidth="3.5"
          strokeLinecap="round"
          opacity="0.55"
        />
        <path
          d="M12,50 Q20,18 32,14 Q44,18 52,50"
          stroke="url(#aurora-auth-arc2)"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.78"
        />
        <path
          d="M18,48 Q24,22 32,18 Q40,22 46,48"
          stroke="url(#aurora-auth-arc3)"
          strokeWidth="2.5"
          strokeLinecap="round"
          opacity="0.95"
        />
        <path
          d="M23,46 Q27,26 32,22 Q37,26 41,46"
          stroke="#00D68F"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <line
          x1="4"
          y1="52"
          x2="60"
          y2="52"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
          opacity="0.35"
        />
      </svg>
    </span>
  );
}
