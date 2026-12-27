import React, {useState} from 'react';
import {Croissant} from 'lucide-react';

interface ProductThumbnailProps {
  src?: string;
  alt: string;
  className?: string;
}

export const ProductThumbnail: React.FC<ProductThumbnailProps> = ({
  src,
  alt,
  className = 'w-14 h-14 rounded-lg',
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${className} bg-gradient-to-br from-[#F7EDE2] to-[#EED9C4] border border-[#E7DFD3] flex items-center justify-center text-[#9A3412] shrink-0`}
        title={alt}
      >
        <Croissant className="w-1/2 h-1/2 opacity-75" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover border border-[#E7DFD3] shrink-0 bg-[#FAF7F2]`}
    />
  );
};
