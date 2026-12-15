import type { ReactNode } from "react";

/**
 * Renders text with specific phrases highlighted (wrapped in <strong>).
 * Used to bold key phrases in the About section while keeping the text
 * as a single translatable string in the dictionary.
 *
 * Phrases are matched case-insensitively and in order of appearance.
 */
export function renderWithHighlights(
  text: string,
  phrases: readonly string[],
  highlightClass = "font-bold text-ink"
): ReactNode {
  if (!phrases.length) return text;

  // Escape regex special chars in phrases
  const escaped = phrases.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(`(${escaped.join("|")})`, "gi");

  const parts = text.split(pattern);

  return parts.map((part, i) => {
    const isHighlight = phrases.some(
      (p) => p.toLowerCase() === part.toLowerCase()
    );
    return isHighlight ? (
      <strong key={i} className={highlightClass}>
        {part}
      </strong>
    ) : (
      <span key={i}>{part}</span>
    );
  });
}
