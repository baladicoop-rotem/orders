// Baladi's mark: a tomato with a leaf, drawn inline so it needs no asset.
export default function BrandMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <circle cx="20" cy="23" r="14" fill="#DD4B2A" />
      <ellipse cx="15" cy="19" rx="4" ry="2.5" fill="#F37A5C" opacity="0.7" />
      <path d="M20 10 C 16 4, 9 5, 8 8 C 12 9, 16 9, 20 12 Z" fill="#7BC47F" />
      <path d="M20 10 C 24 5, 31 5, 32 8 C 28 9, 24 10, 20 12 Z" fill="#5AA95F" />
      <rect x="19" y="5" width="2" height="7" rx="1" fill="#3E7D43" />
    </svg>
  );
}
