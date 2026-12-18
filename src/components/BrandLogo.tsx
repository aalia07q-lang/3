import React, { useState } from 'react';

interface BrandLogoProps {
  src?: string;
  sizeClass?: string;
  alt?: string;
}

export function BrandLogo({
  src,
  sizeClass = 'w-10 h-10',
  alt = 'Unlimited Pay',
}: BrandLogoProps) {
  const [failed, setFailed] = useState(false);
  const resolvedSrc = !failed && src && src.trim() ? src.trim() : '/brand-logo.svg';

  return (
    <div
      className={`${sizeClass} rounded-xl overflow-hidden bg-gradient-to-br from-[#e12d4a] via-[#c81e3a] to-[#5c0a19] flex items-center justify-center shrink-0 select-none`}
    >
      {failed ? (
        <span className="text-white font-display font-extrabold text-sm tracking-tight">
          UP
        </span>
      ) : (
        <img
          src={resolvedSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      )}
    </div>
  );
}
