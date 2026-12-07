import React from 'react';

interface FexoLogoProps {
  variant?: 'dark' | 'white';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const FexoLogo: React.FC<FexoLogoProps> = ({
  variant = 'dark',
  size = 'md',
  className = '',
}) => {
  const src = variant === 'white' ? '/assets/fexo-logo-white.png' : '/assets/fexo-logo-dark.png';
  const sizeClass =
    size === 'sm'
      ? 'h-8 w-auto'
      : size === 'lg'
        ? 'h-12 sm:h-14 w-auto'
        : 'h-9 sm:h-11 w-auto';

  return (
    <img
      src={src}
      alt="FEXO — Beyond Ordinary"
      className={`${sizeClass} aspect-[75/42] object-contain select-none shrink-0 ${className}`}
    />
  );
};
