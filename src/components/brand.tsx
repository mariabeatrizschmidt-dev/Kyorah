type WordmarkVariant = "kyorah" | "fusion";

const KYORAH_LETTERS = ["k", "y", "o", "r", "a", "h"] as const;
const FUSION_CORE_LETTERS = ["f", "u", "s", "i", "o", "n", "space", "c", "o", "r", "e"] as const;

function GeometricLetters({
  letters,
  label,
  className = "",
}: {
  letters: readonly string[];
  label: string;
  className?: string;
}) {
  return (
    <span className={`kyorah-wordmark ${className}`} role="img" aria-label={label}>
      {letters.map((letter, index) => (
        <span
          aria-hidden="true"
          className={`kyorah-glyph ${letter === "space" ? "kyorah-glyph-space" : `kyorah-glyph-${letter}`}`}
          key={`${letter}-${index}`}
        />
      ))}
    </span>
  );
}

export function KyorahWordmark({
  variant = "kyorah",
  className = "",
}: {
  variant?: WordmarkVariant;
  className?: string;
}) {
  if (variant === "fusion") {
    return (
      <span className={`kyorah-fusion-wordmark ${className}`}>
        <GeometricLetters letters={KYORAH_LETTERS} label="Kyorah" />
        <GeometricLetters
          letters={FUSION_CORE_LETTERS}
          label="Fusion Core"
          className="kyorah-wordmark-subtitle"
        />
      </span>
    );
  }

  return <GeometricLetters letters={KYORAH_LETTERS} label="Kyorah" className={className} />;
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`kyorah-brand${compact ? " is-compact" : ""}`}>
      <span className="kyorah-symbol-frame">
        <svg viewBox="0 0 64 64" className="kyorah-symbol" aria-hidden="true" focusable="false">
          <path d="M8 8h19L9 43c-2 5 1 10 5 8 3-1 5-7 8-12L42 8h15L29 37c-5 7-8 18-15 18-8 0-10-8-6-16L8 8Z" fill="currentColor" />
          <path d="M31 55c3-17 13-28 23-28 8 0 12 10 12 28H49c-1-8-4-13-8-13-4 0-7 5-10 13Z" fill="currentColor" />
        </svg>
      </span>
      {!compact && <KyorahWordmark />}
    </span>
  );
}
