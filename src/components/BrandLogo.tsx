import brandLogoUrl from '../assets/brand-logo.jpg';

interface BrandLogoProps {
  size?: 'sm' | 'lg';
}

export function BrandLogo({ size = 'sm' }: BrandLogoProps) {
  const dimensions =
    size === 'lg'
      ? 'w-64 h-28 rounded-2xl object-contain bg-black p-2'
      : 'w-16 h-10 rounded-lg object-contain bg-black px-1';
  return (
    <img
      src={brandLogoUrl}
      alt="Alkalá Xpress"
      className={`${dimensions} border border-amber-500/30 shadow-sm shrink-0`}
    />
  );
}
