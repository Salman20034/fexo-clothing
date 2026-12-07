import React, { useState } from 'react';

interface ProductVisualProps {
  imageUrl?: string | null;
  svgType?: string | null;
  alt: string;
  colourHex?: string;
  angle?: 'front' | 'back' | 'detail';
  className?: string;
}

function adjustShade(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#27272A';
  const num = parseInt(clean, 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 0xff) + amount));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + amount));
  const b = Math.min(255, Math.max(0, (num & 0xff) + amount));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export const ProductVisual: React.FC<ProductVisualProps> = ({
  imageUrl,
  svgType = 'tee',
  alt,
  colourHex = '#5D6B58',
  angle = 'front',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (imageUrl && !imgFailed && angle === 'front') {
    return (
      <img
        src={imageUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`h-full w-full object-cover ${className}`}
      />
    );
  }

  const base = colourHex || '#5D6B58';
  const shadow = adjustShade(base, -24);
  const highlight = adjustShade(base, 22);
  const stroke = base.toLowerCase() === '#f5f2ec' || base.toLowerCase() === '#f5f3ee' ? '#D4D4D8' : adjustShade(base, -40);
  const isBack = angle === 'back';
  const isDetail = angle === 'detail';

  if (isDetail) {
    return (
      <div className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-[#F5F2EC] ${className}`}>
        <svg viewBox="0 0 320 400" className="h-full w-full" aria-label={`${alt} craftsmanship detail`}>
          <defs>
            <pattern id={`weave-${base.replace('#', '')}`} width="16" height="16" patternUnits="userSpaceOnUse">
              <rect width="16" height="16" fill={base} />
              <path d="M0 8 H16 M8 0 V16" stroke={shadow} strokeWidth="1" opacity="0.35" />
              <path d="M0 0 L16 16" stroke={highlight} strokeWidth="0.6" opacity="0.2" />
            </pattern>
          </defs>
          <rect width="320" height="400" fill={`url(#weave-${base.replace('#', '')})`} />
          <circle cx="160" cy="200" r="96" fill="none" stroke={highlight} strokeWidth="1.5" strokeDasharray="4 4" opacity="0.7" />
          <rect x="110" y="176" width="100" height="48" rx="2" fill="#FFFFFF" fillOpacity="0.94" />
          <text x="160" y="198" textAnchor="middle" fill="#111111" fontSize="11" fontWeight="700" letterSpacing="1.6">
            FEXO CRAFT
          </text>
          <text x="160" y="214" textAnchor="middle" fill="#52525B" fontSize="8.5" letterSpacing="1">
            INSPECTED FINISH
          </text>
        </svg>
      </div>
    );
  }

  const renderGarment = () => {
    switch (svgType) {
      case 'trench':
      case 'blazer':
      case 'suit':
        return (
          <g>
            <path d="M98 76 L132 62 L188 62 L222 76 L248 168 L224 176 L208 118 L214 334 L106 334 L112 118 L96 176 L72 168 Z" fill={base} stroke={stroke} strokeWidth="2" />
            {!isBack ? (
              <>
                <path d="M132 62 L160 156 L188 62" fill={shadow} opacity="0.45" />
                <path d="M132 62 L144 134 L160 156 M188 62 L176 134 L160 156" fill="none" stroke={stroke} strokeWidth="1.8" />
                <line x1="160" y1="156" x2="160" y2="334" stroke={stroke} strokeWidth="1.5" />
                <circle cx="146" cy="182" r="4" fill="#27272A" />
                <circle cx="174" cy="182" r="4" fill="#27272A" />
                <circle cx="146" cy="214" r="4" fill="#27272A" />
                <circle cx="174" cy="214" r="4" fill="#27272A" />
                <rect x="116" y="236" width="26" height="6" rx="1" fill={shadow} />
                <rect x="178" y="236" width="26" height="6" rx="1" fill={shadow} />
              </>
            ) : (
              <>
                <path d="M108 132 Q160 144 212 132" fill="none" stroke={stroke} strokeWidth="1.5" />
                <line x1="160" y1="62" x2="160" y2="334" stroke={stroke} strokeWidth="1.4" strokeDasharray="3 3" />
                <rect x="112" y="198" width="96" height="10" rx="2" fill={shadow} />
              </>
            )}
          </g>
        );
      case 'overshirt':
      case 'shirt':
      case 'kurta':
      case 'bandhgala':
        return (
          <g>
            <path d="M96 76 L136 62 L184 62 L224 76 L252 178 L224 186 L208 122 L208 326 L112 326 L112 122 L96 186 L68 178 Z" fill={base} stroke={stroke} strokeWidth="2" />
            {!isBack ? (
              <>
                {svgType === 'bandhgala' ? (
                  <rect x="136" y="54" width="48" height="14" rx="2" fill={highlight} stroke={stroke} strokeWidth="1.6" />
                ) : (
                  <path d="M136 62 L160 88 L184 62" fill={highlight} stroke={stroke} strokeWidth="1.8" />
                )}
                <line x1="160" y1={svgType === 'bandhgala' ? '68' : '88'} x2="160" y2={svgType === 'kurta' ? '185' : '326'} stroke={stroke} strokeWidth="1.8" />
                {[106, 134, 162, 190].map((y) => (
                  <circle key={y} cx="160" cy={y} r="2.6" fill="#27272A" opacity="0.7" />
                ))}
                {svgType === 'overshirt' && (
                  <>
                    <rect x="122" y="128" width="26" height="30" rx="2" fill={shadow} opacity="0.35" stroke={stroke} strokeWidth="1.4" />
                    <rect x="172" y="128" width="26" height="30" rx="2" fill={shadow} opacity="0.35" stroke={stroke} strokeWidth="1.4" />
                  </>
                )}
              </>
            ) : (
              <>
                <path d="M112 108 L208 108" stroke={stroke} strokeWidth="1.6" />
                <path d="M160 108 L160 132" stroke={stroke} strokeWidth="1.4" />
              </>
            )}
          </g>
        );
      case 'polo':
        return (
          <g>
            <path d="M90 88 L134 64 L186 64 L230 88 L254 152 L218 166 L206 130 L206 322 L114 322 L114 130 L102 166 L66 152 Z" fill={base} stroke={stroke} strokeWidth="2" />
            <path d="M134 64 L160 92 L186 64" fill={highlight} stroke={stroke} strokeWidth="1.6" />
            <rect x="155" y="90" width="10" height="46" rx="1" fill={shadow} opacity="0.4" />
            <circle cx="160" cy="106" r="2.2" fill="#27272A" />
            <circle cx="160" cy="122" r="2.2" fill="#27272A" />
          </g>
        );
      case 'trouser':
      case 'jeans':
      case 'chinos':
        return (
          <g>
            <path d="M112 68 L208 68 L220 342 L174 342 L160 172 L146 342 L100 342 Z" fill={base} stroke={stroke} strokeWidth="2" />
            <rect x="112" y="68" width="96" height="18" fill={shadow} stroke={stroke} strokeWidth="1.6" />
            {!isBack ? (
              <>
                <line x1="160" y1="86" x2="160" y2="148" stroke={stroke} strokeWidth="1.6" />
                <path d="M114 96 Q128 118 114 134 M206 96 Q192 118 206 134" fill="none" stroke={stroke} strokeWidth="1.4" />
                <line x1="134" y1="110" x2="124" y2="336" stroke={highlight} strokeWidth="1" opacity="0.45" />
                <line x1="186" y1="110" x2="196" y2="336" stroke={highlight} strokeWidth="1" opacity="0.45" />
              </>
            ) : (
              <>
                <rect x="120" y="106" width="28" height="28" rx="2" fill={shadow} opacity="0.45" stroke={stroke} strokeWidth="1.4" />
                <rect x="172" y="106" width="28" height="28" rx="2" fill={shadow} opacity="0.45" stroke={stroke} strokeWidth="1.4" />
              </>
            )}
          </g>
        );
      case 'shorts':
        return (
          <g>
            <path d="M108 92 L212 92 L226 260 L168 260 L160 184 L152 260 L94 260 Z" fill={base} stroke={stroke} strokeWidth="2" />
            <rect x="108" y="92" width="104" height="18" fill={shadow} stroke={stroke} strokeWidth="1.6" />
            <line x1="160" y1="110" x2="160" y2="164" stroke={stroke} strokeWidth="1.5" />
          </g>
        );
      case 'boots':
        return (
          <g transform="translate(0, 12)">
            <path d="M84 96 L156 96 L168 182 L248 212 Q266 222 262 248 L74 248 L84 186 Z" fill={base} stroke={stroke} strokeWidth="2.2" />
            <rect x="110" y="120" width="24" height="66" rx="10" fill={shadow} opacity="0.65" />
            <rect x="74" y="248" width="188" height="18" rx="2" fill="#18181B" />
          </g>
        );
      case 'sneaker':
      case 'loafer':
      case 'slides':
        return (
          <g transform="translate(0, 30)">
            <path
              d={
                svgType === 'slides'
                  ? 'M52 224 Q160 218 268 224 L264 238 L56 238 Z'
                  : 'M48 228 Q56 176 106 166 L142 138 Q164 156 196 164 L254 196 Q272 208 268 236 L48 236 Z'
              }
              fill={base}
              stroke={stroke}
              strokeWidth="2.2"
            />
            {svgType === 'slides' && (
              <path d="M96 172 Q156 160 206 178 L194 224 L106 224 Z" fill={shadow} stroke={stroke} strokeWidth="2" />
            )}
            <rect x="48" y="236" width="220" height="18" rx="4" fill="#F4F4F5" stroke="#D4D4D8" strokeWidth="1.6" />
            {svgType === 'sneaker' && (
              <>
                <line x1="154" y1="152" x2="188" y2="176" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
                <line x1="164" y1="146" x2="198" y2="170" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
              </>
            )}
          </g>
        );
      case 'tote':
      case 'backpack':
        return (
          <g>
            {svgType === 'backpack' ? (
              <>
                <path d="M124 88 C124 58 196 58 196 88" fill="none" stroke={shadow} strokeWidth="7" strokeLinecap="round" />
                <rect x="88" y="88" width="144" height="224" rx="22" fill={base} stroke={stroke} strokeWidth="2.2" />
                <rect x="106" y="198" width="108" height="92" rx="10" fill={shadow} opacity="0.45" stroke={stroke} strokeWidth="1.6" />
              </>
            ) : (
              <>
                <path d="M124 128 C124 72 196 72 196 128" fill="none" stroke={shadow} strokeWidth="8" strokeLinecap="round" />
                <path d="M84 128 L236 128 L224 316 L96 316 Z" fill={base} stroke={stroke} strokeWidth="2.2" />
                <rect x="136" y="160" width="48" height="10" rx="1" fill="#C9BBA8" opacity="0.85" />
              </>
            )}
          </g>
        );
      case 'wallet':
        return (
          <g>
            <rect x="64" y="136" width="192" height="132" rx="10" fill={base} stroke={stroke} strokeWidth="2.2" />
            <line x1="64" y1="158" x2="256" y2="158" stroke={highlight} strokeWidth="1.2" strokeDasharray="4 4" />
            <line x1="64" y1="246" x2="256" y2="246" stroke={highlight} strokeWidth="1.2" strokeDasharray="4 4" />
            <text x="160" y="210" textAnchor="middle" fill="#C9BBA8" fontSize="14" fontWeight="700" letterSpacing="4">
              FEXO
            </text>
          </g>
        );
      case 'belt':
        return (
          <g>
            <ellipse cx="160" cy="204" rx="92" ry="64" fill="none" stroke={base} strokeWidth="26" />
            <rect x="52" y="182" width="42" height="44" rx="4" fill="none" stroke="#94A3B8" strokeWidth="6" />
            <line x1="56" y1="204" x2="86" y2="204" stroke="#94A3B8" strokeWidth="4" />
          </g>
        );
      case 'watch':
      case 'smartwatch':
        return (
          <g>
            <rect x="134" y="48" width="52" height="92" rx="4" fill={shadow} stroke={stroke} strokeWidth="2" />
            <rect x="134" y="260" width="52" height="92" rx="4" fill={shadow} stroke={stroke} strokeWidth="2" />
            {svgType === 'smartwatch' ? (
              <>
                <rect x="106" y="138" width="108" height="124" rx="22" fill={base} stroke={stroke} strokeWidth="3" />
                <rect x="116" y="148" width="88" height="104" rx="14" fill="#111111" />
                <text x="160" y="205" textAnchor="middle" fill="#F5F2EC" fontSize="20" fontWeight="700">
                  10:08
                </text>
              </>
            ) : (
              <>
                <circle cx="160" cy="200" r="64" fill={base} stroke={stroke} strokeWidth="3" />
                <circle cx="160" cy="200" r="54" fill="#FAF9F6" stroke="#D4D4D8" strokeWidth="1.5" />
                <line x1="160" y1="200" x2="160" y2="162" stroke="#111111" strokeWidth="3" strokeLinecap="round" />
                <line x1="160" y1="200" x2="188" y2="212" stroke="#111111" strokeWidth="2.2" strokeLinecap="round" />
                <circle cx="160" cy="200" r="4" fill="#C9BBA8" />
              </>
            )}
          </g>
        );
      case 'sunglasses':
        return (
          <g transform="translate(0, 20)">
            <rect x="44" y="148" width="96" height="68" rx="14" fill={base} stroke={stroke} strokeWidth="3" />
            <rect x="180" y="148" width="96" height="68" rx="14" fill={base} stroke={stroke} strokeWidth="3" />
            <rect x="54" y="158" width="76" height="48" rx="10" fill="#27272A" opacity="0.88" />
            <rect x="190" y="158" width="76" height="48" rx="10" fill="#27272A" opacity="0.88" />
            <path d="M140 166 Q160 156 180 166" fill="none" stroke={base} strokeWidth="6" />
          </g>
        );
      case 'perfume':
      case 'serum':
      case 'beard_kit':
      case 'groom_kit':
        return (
          <g>
            <rect x="134" y="72" width="52" height="44" rx="4" fill="#111111" />
            <rect x="142" y="116" width="36" height="16" rx="2" fill="#C9BBA8" />
            <rect x="100" y="132" width="120" height="196" rx="8" fill={base} stroke={stroke} strokeWidth="2" opacity="0.92" />
            <rect x="116" y="176" width="88" height="96" rx="2" fill="#FAF9F6" />
            <text x="160" y="216" textAnchor="middle" fill="#111111" fontSize="12" fontWeight="700" letterSpacing="2">
              FEXO
            </text>
            <text x="160" y="236" textAnchor="middle" fill="#52525B" fontSize="8" letterSpacing="1.2">
              {svgType === 'perfume' ? 'EAU DE PARFUM' : 'GROOM ATELIER'}
            </text>
          </g>
        );
      default:
        // tee / hoodie / sweatshirt / gym_set / innerwear
        return (
          <g>
            <path d="M90 88 L134 66 Q160 82 186 66 L230 88 L256 154 L220 168 L206 132 L206 322 L114 322 L114 132 L100 168 L64 154 Z" fill={base} stroke={stroke} strokeWidth="2" />
            <path d="M134 66 Q160 86 186 66" fill="none" stroke={shadow} strokeWidth="5" />
            {svgType === 'hoodie' && <path d="M126 66 Q160 32 194 66" fill={shadow} stroke={stroke} strokeWidth="1.8" />}
            {svgType === 'gym_set' && (
              <rect x="114" y="218" width="92" height="104" fill={shadow} opacity="0.28" stroke={stroke} strokeWidth="1.4" />
            )}
            {isBack && <path d="M128 96 L192 96" stroke={shadow} strokeWidth="1.4" strokeDasharray="3 3" opacity="0.6" />}
          </g>
        );
    }
  };

  return (
    <div className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-[#F5F2EC] ${className}`}>
      <svg viewBox="0 0 320 400" className="h-full w-full transition-transform duration-300" aria-label={alt}>
        <defs>
          <radialGradient id={`studioBg-${base.replace('#', '')}`} cx="50%" cy="42%" r="65%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#F5F2EC" />
          </radialGradient>
        </defs>
        <rect width="320" height="400" fill={`url(#studioBg-${base.replace('#', '')})`} />
        <ellipse cx="160" cy="356" rx="76" ry="10" fill="#111111" opacity="0.07" />
        {renderGarment()}
      </svg>
    </div>
  );
};
