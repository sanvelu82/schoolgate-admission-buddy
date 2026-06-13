import Cropper from "react-easy-crop";
import type { Area, Point } from "react-easy-crop";
import { useState, useCallback } from "react";
import { Button } from "@/components/ui/button";

interface Props {
  imageSrc: string;
  aspect?: number; // default 3/4 (portrait ID card)
  onCropDone: (croppedDataUrl: string) => void;
  onClose: () => void;
}

const MAX_IMAGE_BYTES = 1_000_000;

async function createImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.addEventListener("load", () => resolve(img));
    img.addEventListener("error", reject);
    if (!url.startsWith("data:")) {
      img.setAttribute("crossOrigin", "anonymous");
    }
    img.src = url;
  });
}

async function getCroppedImg(imageSrc: string, pixelCrop: Area): Promise<string> {
  const image = await createImage(imageSrc);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;

  const getDataUrlSize = (dataUrl: string) => {
    const base64 = dataUrl.split(",")[1] ?? "";
    const padding = (base64.match(/=*$/)?.[0]?.length ?? 0);
    return (base64.length * 3) / 4 - padding;
  };

  let scale = 1;
  for (let scaleTry = 0; scaleTry < 6; scaleTry += 1) {
    const outWidth = Math.max(120, Math.floor(pixelCrop.width * scale));
    const outHeight = Math.max(160, Math.floor(pixelCrop.height * scale));
    canvas.width = outWidth;
    canvas.height = outHeight;

    ctx.drawImage(
      image,
      pixelCrop.x,
      pixelCrop.y,
      pixelCrop.width,
      pixelCrop.height,
      0,
      0,
      outWidth,
      outHeight
    );

    for (let quality = 0.9; quality >= 0.3; quality -= 0.1) {
      const dataUrl = canvas.toDataURL("image/jpeg", Number(quality.toFixed(1)));
      if (getDataUrlSize(dataUrl) <= MAX_IMAGE_BYTES) {
        return dataUrl;
      }
    }

    scale *= 0.85;
  }

  return canvas.toDataURL("image/jpeg", 0.3);
}

export function CropModal({ imageSrc, aspect = 3 / 4, onCropDone, onClose }: Props) {
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [applying, setApplying] = useState(false);

  const onCropComplete = useCallback((_: Area, pixels: Area) => {
    setCroppedAreaPixels(pixels);
  }, []);

  const handleApply = async () => {
    if (!croppedAreaPixels) return;
    setApplying(true);
    const dataUrl = await getCroppedImg(imageSrc, croppedAreaPixels);
    onCropDone(dataUrl);
    setApplying(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl overflow-hidden w-full max-w-sm shadow-2xl">
        <div className="px-4 pt-4 pb-2">
          <p className="text-sm font-semibold text-slate-700">Crop Photo</p>
          <p className="text-xs text-slate-400">Drag to position · Scroll or use slider to zoom</p>
        </div>
        <div className="relative h-72 bg-black mx-4 rounded-lg overflow-hidden">
          <Cropper
            image={imageSrc}
            crop={crop}
            zoom={zoom}
            aspect={aspect}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={onCropComplete}
          />
        </div>
        <div className="p-4 space-y-3">
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500 w-10 shrink-0">Zoom</span>
            <input
              type="range"
              min={1} max={3} step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="flex-1 accent-pink-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
            <Button size="sm" onClick={handleApply} disabled={applying}>
              {applying ? "Applying…" : "Apply Crop"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
