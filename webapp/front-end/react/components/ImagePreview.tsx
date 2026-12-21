import React from "react";
import { isVideoFile } from "../utils/visionMedia";

interface ImagePreviewProps {
  visionImage: File | null;
  imageSrc: string;
}

export default function ImagePreview({ visionImage, imageSrc }: ImagePreviewProps) {
  return (
    <div
      id="artifact-container"
      className="p-2"
      style={{ display: visionImage === null ? "none" : undefined }}
    >
      {visionImage && isVideoFile(visionImage) ? (
        <video
          className="w-full p-1"
          src={imageSrc}
          controls
          preload="metadata"
          aria-label="Video preview"
        />
      ) : (
        <img
          id="image-preview"
          className="w-full p-1"
          src={imageSrc || undefined}
          alt="Image preview"
        />
      )}
    </div>
  );
}
