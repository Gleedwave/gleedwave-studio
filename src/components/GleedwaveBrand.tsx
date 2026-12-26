interface GleedwaveEmblemProps {
  size?: number;
  className?: string;
  alt?: string;
}

/**
 * Self-hosted Gleedwave Studio emblem (COEP-safe same-origin SVG).
 * Uses the stroke-optimized sidebar icon at <=36px and the detailed master emblem above 36px.
 */
export function GleedwaveEmblem({
  size = 26,
  className,
  alt = '',
}: GleedwaveEmblemProps) {
  const src =
    size <= 36
      ? '/brand/gleedwave-sidebar-icon.svg'
      : '/brand/gleedwave-emblem.svg';

  return (
    <img
      src={src}
      width={size}
      height={size}
      alt={alt}
      aria-hidden={alt === '' ? true : undefined}
      draggable={false}
      className={className}
      style={{
        display: 'block',
        width: size,
        height: size,
        flexShrink: 0,
      }}
    />
  );
}

interface GleedwaveBrandLockupProps {
  productName?: string;
  emblemSize?: number;
  className?: string;
}

/**
 * Horizontal brand lockup combining the Gleedwave emblem and Studio typography
 * (supports route-specific names such as "Gleedwave Audio", "Gleedwave Stage", etc.).
 */
export function GleedwaveBrandLockup({
  productName = 'Gleedwave Studio',
  emblemSize = 26,
  className,
}: GleedwaveBrandLockupProps) {
  return (
    <span className={className ? `gw-brand-lockup ${className}` : 'gw-brand-lockup'}>
      <GleedwaveEmblem size={emblemSize} />
      <span className="brand-title">{productName}</span>
    </span>
  );
}
