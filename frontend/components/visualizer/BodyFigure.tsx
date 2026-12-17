'use client';

import React from 'react';
import type { Landmark } from '@/services/api';

/** Pose lines drawn when the person checks what the model found. */
const BONES: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [28, 30], [29, 31], [30, 32]
];

interface Props {
  src: string;
  width: number;
  height: number;
  landmarks?: Landmark[];
  bodyTop?: number;
  bodyBottom?: number;
  heightCm: number;
  showPoints?: boolean;
  className?: string;
}

/** The person's cut-out on a studio backdrop, with a height scale and optional pose points. */
export function BodyFigure({ src, width, height, landmarks, bodyTop, bodyBottom, heightCm, showPoints, className = '' }: Props) {
  const top = (bodyTop ?? 0.04) * height;
  const bottom = (bodyBottom ?? 0.96) * height;
  const pxPerCm = (bottom - top) / heightCm;
  const ticks: number[] = [];
  for (let cm = 0; cm <= heightCm; cm += 10) ticks.push(cm);

  return (
    <figure className={`cf-body-stage relative overflow-hidden rounded ${className}`}>
      <div className="relative mx-auto h-full" style={{ aspectRatio: `${width} / ${height}`, maxWidth: '100%' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="Your body outline" className="absolute inset-0 h-full w-full object-contain select-none" draggable={false} />
        <svg viewBox={`0 0 ${width} ${height}`} className="absolute inset-0 h-full w-full" aria-hidden="true">
          {/* Height scale */}
          <g className="cf-ruler">
            <line x1={width * 0.035} x2={width * 0.035} y1={top} y2={bottom} stroke="#e5192b" strokeWidth={Math.max(1.5, width * 0.004)} />
            {ticks.map(cm => {
              const y = bottom - cm * pxPerCm;
              const major = cm % 50 === 0;
              return (
                <g key={cm}>
                  <line x1={width * 0.035} x2={width * (major ? 0.075 : 0.055)} y1={y} y2={y} stroke="#e5192b" strokeWidth={Math.max(1, width * 0.003)} />
                  {major && cm > 0 && (
                    <text x={width * 0.085} y={y + width * 0.012} fill="rgba(255,255,255,.75)" fontSize={width * 0.032} fontFamily="var(--font-mono, monospace)">
                      {cm}
                    </text>
                  )}
                </g>
              );
            })}
            <text x={width * 0.085} y={top + width * 0.012} fill="#fff" fontSize={width * 0.034} fontWeight={700} fontFamily="var(--font-mono, monospace)">
              {heightCm} cm
            </text>
          </g>

          {showPoints && landmarks && (
            <g>
              {BONES.map(([a, b]) => (
                <line
                  key={`${a}-${b}`}
                  x1={landmarks[a][0] * width}
                  y1={landmarks[a][1] * height}
                  x2={landmarks[b][0] * width}
                  y2={landmarks[b][1] * height}
                  stroke="#fff"
                  strokeOpacity={0.85}
                  strokeWidth={width * 0.005}
                />
              ))}
              {landmarks.slice(11).map((p, i) =>
                p[3] > 0.5 ? <circle key={i} cx={p[0] * width} cy={p[1] * height} r={width * 0.011} fill="#e5192b" stroke="#fff" strokeWidth={width * 0.003} /> : null
              )}
            </g>
          )}
        </svg>
      </div>
    </figure>
  );
}
