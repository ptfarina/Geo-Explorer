import React, { useState } from 'react';
import type { AnnotationShape } from '../../shared/annotations';

interface AnnotatedImageProps {
  src: string;
  alt: string;
  annotations?: AnnotationShape[];
  className?: string;
}

function Label({
  x, y, text, color, fontSize,
}: { x: number; y: number; text: string; color: string; fontSize: number }) {
  return (
    <text
      x={x}
      y={y}
      fill={color}
      fontSize={fontSize}
      fontWeight="700"
      stroke="#0b1020"
      strokeWidth={Math.max(2, fontSize * 0.18)}
      paintOrder="stroke"
      style={{ fontFamily: 'Inter, system-ui, sans-serif' }}
    >
      {text}
    </text>
  );
}

const AnnotatedImage: React.FC<AnnotatedImageProps> = ({ src, alt, annotations, className = '' }) => {
  const [dims, setDims] = useState({ w: 1000, h: 750 });
  const [visible, setVisible] = useState(true);
  const shapes = annotations ?? [];
  const swBase = Math.max(2, dims.w / 260);
  const labelSize = Math.max(12, dims.w / 48);

  return (
    <div className="relative inline-block mt-3 max-w-full">
      <img
        src={src}
        alt={alt}
        className={`block max-w-full rounded-lg shadow-xl ${className}`}
        onLoad={(e) => {
          const img = e.currentTarget;
          if (img.naturalWidth && img.naturalHeight) {
            setDims({ w: img.naturalWidth, h: img.naturalHeight });
          }
        }}
      />
      {shapes.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            className="absolute top-2 right-2 bg-gray-900/85 text-gray-100 text-[10px] font-semibold rounded px-2 py-1 border border-white/20 hover:bg-gray-800"
            title="Mostrar ou ocultar anotações do modelo"
          >
            {visible ? 'Ocultar anotações' : 'Mostrar anotações'} ({shapes.length})
          </button>
          {visible && (
            <svg
              viewBox={`0 0 ${dims.w} ${dims.h}`}
              className="absolute inset-0 h-full w-full pointer-events-none rounded-lg"
              aria-label="Anotações do modelo sobre a imagem"
            >
              {shapes.map((s, i) => {
                const color = s.color || '#ef4444';
                const sw = 'width' in s && s.width ? s.width * (dims.w / 1000) : swBase;
                if (s.type === 'circle') {
                  const cx = s.x * dims.w;
                  const cy = s.y * dims.h;
                  const r = s.r * Math.min(dims.w, dims.h);
                  return (
                    <g key={i}>
                      <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={sw} />
                      {s.label && <Label x={cx - r} y={Math.max(labelSize, cy - r - labelSize * 0.3)} text={s.label} color={color} fontSize={labelSize} />}
                    </g>
                  );
                }
                if (s.type === 'rect') {
                  const x = s.x * dims.w;
                  const y = s.y * dims.h;
                  return (
                    <g key={i}>
                      <rect x={x} y={y} width={s.w * dims.w} height={s.h * dims.h} fill="none" stroke={color} strokeWidth={sw} />
                      {s.label && <Label x={x} y={Math.max(labelSize, y - labelSize * 0.3)} text={s.label} color={color} fontSize={labelSize} />}
                    </g>
                  );
                }
                if (s.type === 'line') {
                  const x1 = s.x1 * dims.w;
                  const y1 = s.y1 * dims.h;
                  const x2 = s.x2 * dims.w;
                  const y2 = s.y2 * dims.h;
                  return (
                    <g key={i}>
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={sw} strokeLinecap="round" />
                      {s.label && <Label x={(x1 + x2) / 2} y={(y1 + y2) / 2 - labelSize * 0.3} text={s.label} color={color} fontSize={labelSize} />}
                    </g>
                  );
                }
                const size = s.size ? s.size * (dims.w / 1000) : labelSize * 1.15;
                return <Label key={i} x={s.x * dims.w} y={Math.max(size, s.y * dims.h)} text={s.text} color={color} fontSize={size} />;
              })}
            </svg>
          )}
        </>
      )}
    </div>
  );
};

export default AnnotatedImage;
