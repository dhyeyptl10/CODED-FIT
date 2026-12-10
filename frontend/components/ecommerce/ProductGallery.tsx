'use client';

import React, { useState } from 'react';

interface Props {
  images: string[];
  name: string;
}

/** Product photos: one large picture that zooms toward the pointer, and a row of thumbnails when there is more than one. */
export const ProductGallery: React.FC<Props> = ({ images, name }) => {
  const imageList = images && images.length > 0 ? images : ['/images/placeholder.svg'];
  const [activeIdx, setActiveIdx] = useState(0);
  const [origin, setOrigin] = useState('50% 50%');

  return (
    <div className="ed-gallery">
      <div
        className="ed-stage"
        onMouseMove={e => {
          const r = e.currentTarget.getBoundingClientRect();
          setOrigin(`${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`);
        }}
      >
        <img
          key={imageList[activeIdx]}
          src={imageList[activeIdx]}
          alt={name}
          style={{ transformOrigin: origin }}
          onError={e => { e.currentTarget.src = '/images/placeholder.svg'; }}
        />
      </div>
      {imageList.length > 1 && (
        <div className="ed-thumbs" role="group" aria-label="Product photos">
          {imageList.map((img, i) => (
            <button key={i} type="button" onClick={() => setActiveIdx(i)} aria-pressed={activeIdx === i} aria-label={`Show photo ${i + 1} of ${imageList.length}`}>
              <img src={img} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
