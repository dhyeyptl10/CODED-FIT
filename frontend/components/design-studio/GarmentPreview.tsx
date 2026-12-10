'use client';
import React, { useEffect, useRef, useState } from 'react';
import type { GarmentType } from '@coded-fit/shared';
import type { StudioDesign, PrintLayer, PrintSide } from './types';

// Real studio garment photography (white/neutral bases tint cleanly to any colour)
const REAL_GARMENTS: Record<GarmentType, { front: string; back: string; printBox: { top: number; left: number; width: number; height: number } }> = {
  tshirt: {
    front: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=1000&q=85',
    back: 'https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?w=1000&q=85',
    printBox: { top: 24, left: 28, width: 44, height: 48 },
  },
  'oversized-tee': {
    front: 'https://images.unsplash.com/photo-1622445275576-721325763afe?w=1000&q=85',
    back: 'https://images.unsplash.com/photo-1503341504253-dff4815485f1?w=1000&q=85',
    printBox: { top: 24, left: 26, width: 48, height: 50 },
  },
  hoodie: {
    front: 'https://images.unsplash.com/photo-1578768079052-aa76e52ff62e?w=1000&q=85',
    back: 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=1000&q=85',
    printBox: { top: 28, left: 29, width: 42, height: 42 },
  },
  shirt: {
    front: 'https://images.unsplash.com/photo-1596755094514-f87e34085b2c?w=1000&q=85',
    back: 'https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?w=1000&q=85',
    printBox: { top: 25, left: 29, width: 42, height: 46 },
  },
  jacket: {
    front: 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=1000&q=85',
    back: 'https://images.unsplash.com/photo-1551028719-00167b16eac5?w=1000&q=85',
    printBox: { top: 26, left: 28, width: 44, height: 44 },
  },
  pants: {
    front: 'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?w=1000&q=85',
    back: 'https://images.unsplash.com/photo-1624378439575-d8705ad7ae80?w=1000&q=85',
    printBox: { top: 26, left: 28, width: 44, height: 48 },
  },
};

interface GarmentPreviewProps {
  design: StudioDesign;
  side: PrintSide;
  rotate: boolean;
  captureRef: React.MutableRefObject<null | (() => string)>;
  selectedLayerId?: string;
  onSelectLayer?: (id: string) => void;
  onMoveLayer?: (id: string, x: number, y: number) => void;
}

export function GarmentPreview({
  design,
  side,
  rotate,
  captureRef,
  selectedLayerId,
  onSelectLayer,
  onMoveLayer,
}: GarmentPreviewProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [zoom, setZoom] = useState(1);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const garmentConfig = REAL_GARMENTS[design.garmentType] || REAL_GARMENTS.tshirt;
  const imageUrl = side === 'back' ? garmentConfig.back : garmentConfig.front;
  const sideLayers = design.layers.filter((l) => l.side === side);
  const isWhiteBase = design.colorHex.toLowerCase() === '#ffffff';
  const fitScale =
    design.fit === 'oversized' ? 1.07 : design.fit === 'relaxed' ? 1.03 : design.fit === 'slim' ? 0.96 : 1;

  // High-resolution PNG export (real garment + color tint + all layers)
  useEffect(() => {
    captureRef.current = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1000;
      canvas.height = 1200;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';

      ctx.fillStyle = '#f5f5f5';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const baseImg = imgRef.current;
      if (baseImg && baseImg.complete && baseImg.naturalWidth > 0) {
        try {
          const ratio = Math.min(canvas.width / baseImg.naturalWidth, canvas.height / baseImg.naturalHeight);
          const drawW = baseImg.naturalWidth * ratio;
          const drawH = baseImg.naturalHeight * ratio;
          const drawX = (canvas.width - drawW) / 2;
          const drawY = (canvas.height - drawH) / 2;
          ctx.drawImage(baseImg, drawX, drawY, drawW, drawH);

          if (!isWhiteBase) {
            ctx.save();
            ctx.globalCompositeOperation = 'multiply';
            ctx.globalAlpha = 0.65;
            ctx.fillStyle = design.colorHex;
            ctx.fillRect(drawX, drawY, drawW, drawH);
            ctx.restore();
          }
        } catch {
          ctx.fillStyle = design.colorHex;
          ctx.fillRect(100, 100, 800, 1000);
        }
      }

      const box = garmentConfig.printBox;
      const boxX = (box.left / 100) * canvas.width;
      const boxY = (box.top / 100) * canvas.height;
      const boxW = (box.width / 100) * canvas.width;
      const boxH = (box.height / 100) * canvas.height;

      for (const layer of sideLayers) {
        ctx.save();
        const lx = boxX + ((layer.x - 20) / 60) * boxW;
        const ly = boxY + ((layer.y - 20) / 60) * boxH;
        ctx.translate(lx, ly);
        ctx.rotate((layer.rotation * Math.PI) / 180);
        const sizePx = (layer.scale / 100) * boxW * 1.1;

        if (layer.kind === 'image' && layer.image) {
          const artImg = new Image();
          artImg.src = layer.image;
          if (artImg.complete && artImg.naturalWidth > 0) {
            const aspect = artImg.naturalHeight / artImg.naturalWidth;
            const w = sizePx;
            const h = sizePx * aspect;
            ctx.drawImage(artImg, -w / 2, -h / 2, w, h);
          }
        } else {
          ctx.fillStyle = layer.color;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const fontSize = layer.kind === 'art' ? sizePx * 0.9 : Math.max(22, sizePx * 0.42);
          ctx.font = `900 ${fontSize}px ${layer.font}`;
          ctx.fillText(layer.text, 0, 0, boxW * 0.95);
        }
        ctx.restore();
      }

      return canvas.toDataURL('image/png');
    };
    return () => {
      captureRef.current = null;
    };
  }, [captureRef, design, garmentConfig, isWhiteBase, sideLayers]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingId || !onMoveLayer || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * 100;
    const relY = ((e.clientY - rect.top) / rect.height) * 100;
    const clampedX = Math.round(Math.max(20, Math.min(80, 20 + relX * 0.6)));
    const clampedY = Math.round(Math.max(20, Math.min(80, 20 + relY * 0.6)));
    onMoveLayer(draggingId, clampedX, clampedY);
  };

  return (
    <div className="studio-preview relative w-full overflow-hidden rounded-xl bg-[#f4f4f6] border border-black/10 select-none">
      {/* Top Studio Overlay Bar */}
      <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between pointer-events-none">
        <span className="px-2.5 py-1 rounded bg-white/90 backdrop-blur text-[10px] font-mono font-bold tracking-wider uppercase text-black border border-black/10 shadow-xs">
          {side.toUpperCase()} VIEW · {design.fit.toUpperCase()} FIT · {design.colorName.toUpperCase()}
        </span>
        <div className="flex items-center gap-1 pointer-events-auto">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.9, Number((z - 0.15).toFixed(2))))}
            className="w-7 h-7 rounded bg-white/90 hover:bg-white text-black font-mono text-xs font-bold border border-black/10 shadow-xs"
            title="Zoom out"
          >
            −
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="px-2 h-7 rounded bg-white/90 hover:bg-white text-black font-mono text-[10px] font-bold border border-black/10 shadow-xs"
            title="Reset zoom"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
            className="w-7 h-7 rounded bg-white/90 hover:bg-white text-black font-mono text-xs font-bold border border-black/10 shadow-xs"
            title="Zoom in"
          >
            +
          </button>
        </div>
      </div>

      {/* Photorealistic Garment Stage */}
      <div
        className="relative w-full h-[460px] sm:h-[520px] flex items-center justify-center overflow-hidden transition-transform duration-300"
        style={{
          transform: `scale(${zoom * fitScale}) ${rotate ? 'rotateY(12deg)' : ''}`,
        }}
      >
        {/* Real Garment Image */}
        <div className="relative w-full h-full flex items-center justify-center">
          <img
            ref={imgRef}
            src={imageUrl}
            crossOrigin="anonymous"
            alt={`${design.garmentType} ${side} preview`}
            className="w-full h-full object-contain pointer-events-none"
          />

          {/* Realistic Fabric Colorway Tint Layer */}
          {!isWhiteBase && (
            <div
              className="absolute inset-0 pointer-events-none transition-colors duration-200"
              style={{
                backgroundColor: design.colorHex,
                mixBlendMode: 'multiply',
                opacity: 0.52,
              }}
            />
          )}

          {/* Interactive Print Zone (Shopify-style editable bounding area) */}
          <div
            ref={stageRef}
            onPointerMove={handlePointerMove}
            onPointerUp={() => setDraggingId(null)}
            onPointerLeave={() => setDraggingId(null)}
            className={`absolute transition-all ${
              sideLayers.length > 0
                ? 'border border-dashed border-black/30 bg-white/5'
                : 'border border-dashed border-black/15'
            }`}
            style={{
              top: `${garmentConfig.printBox.top}%`,
              left: `${garmentConfig.printBox.left}%`,
              width: `${garmentConfig.printBox.width}%`,
              height: `${garmentConfig.printBox.height}%`,
            }}
          >
            {sideLayers.length === 0 && (
              <div className="w-full h-full flex items-center justify-center pointer-events-none">
                <span className="px-2 py-1 rounded bg-white/80 text-[9px] font-mono uppercase tracking-widest text-gray-500">
                  {side} print area
                </span>
              </div>
            )}

            {sideLayers.map((layer) => {
              const isSelected = selectedLayerId === layer.id;
              const leftPct = ((layer.x - 20) / 60) * 100;
              const topPct = ((layer.y - 20) / 60) * 100;
              const sizePct = Math.max(18, layer.scale);

              return (
                <div
                  key={layer.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectLayer?.(layer.id);
                    setDraggingId(layer.id);
                  }}
                  style={{
                    position: 'absolute',
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: layer.kind === 'image' ? `${sizePct}%` : 'auto',
                    maxWidth: '95%',
                    transform: `translate(-50%, -50%) rotate(${layer.rotation}deg)`,
                    cursor: onMoveLayer ? 'grab' : 'pointer',
                    mixBlendMode: 'normal',
                  }}
                  className={`group select-none ${
                    isSelected ? 'ring-2 ring-[#e5192b] ring-offset-2 rounded-sm' : 'hover:ring-1 hover:ring-black/40 rounded-sm'
                  }`}
                >
                  {layer.kind === 'image' && layer.image ? (
                    <img
                      src={layer.image}
                      alt={layer.text || 'Custom artwork'}
                      className="w-full h-auto object-contain pointer-events-none drop-shadow-sm"
                    />
                  ) : (
                    <span
                      style={{
                        color: layer.color,
                        fontFamily: layer.font,
                        fontWeight: 900,
                        fontSize:
                          layer.kind === 'art'
                            ? `${Math.max(22, layer.scale * 0.9)}px`
                            : `${Math.max(13, layer.scale * 0.44)}px`,
                        lineHeight: 1.05,
                        whiteSpace: 'nowrap',
                        textShadow: '0 1px 2px rgba(0,0,0,0.18)',
                      }}
                    >
                      {layer.text}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
