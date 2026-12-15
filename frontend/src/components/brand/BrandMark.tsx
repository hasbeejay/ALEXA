import { cn } from '../../lib/utils';

interface BrandMarkProps {
  size?: number;
  className?: string;
  rounded?: string;
}

/** The official Air University crest, shown unmodified inside a navy tile so
 * its white artwork keeps the contrast it was designed for. */
export function BrandMark({ size = 40, className, rounded = 'rounded-[14px]' }: BrandMarkProps) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden bg-[#243A64] ring-1 ring-white/25',
        'shadow-[0_8px_20px_-8px_rgba(36,58,100,0.7)]',
        rounded,
        className,
      )}
      style={{ width: size, height: size }}
    >
      <img
        src="/logo/au-logo.jpeg"
        alt="Air University crest"
        className="h-full w-full object-contain"
        width={size}
        height={size}
        draggable={false}
      />
    </span>
  );
}
