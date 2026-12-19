import React, { useEffect, useMemo, useState } from 'react';
import { Film } from 'lucide-react';
import { getImageFallbackCandidates } from '../lib/imageUtils';

interface SmartImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  aspectClass?: string;
}

export const SmartImage: React.FC<SmartImageProps> = ({
  src,
  alt,
  className = '',
  fallbackLabel,
  aspectClass = 'aspect-video',
}) => {
  const candidates = useMemo(() => getImageFallbackCandidates(src), [src]);
  const [attemptIdx, setAttemptIdx] = useState(0);

  // Critical fix: reset retry state whenever src changes (e.g. while pasting/updating thumbnail links)
  useEffect(() => {
    setAttemptIdx(0);
  }, [src]);

  const activeSrc = candidates[attemptIdx] || '';

  if (!activeSrc) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-200 to-slate-300 dark:from-[#1B2735] dark:to-[#121B26] text-slate-500 dark:text-slate-400 select-none ${aspectClass} ${className}`}
        role="img"
        aria-label={alt}
      >
        <Film className="w-7 h-7 opacity-60" />
        <span className="text-xs font-medium px-3 text-center line-clamp-2 opacity-80">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      draggable={false}
      onError={() => {
        setAttemptIdx((prev) => prev + 1);
      }}
      className={className}
    />
  );
};
