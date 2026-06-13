import { StudentFormData } from "@/lib/admissionTypes";
import { lookupParentPhotos } from "@/lib/firestoreService";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Camera, CheckCircle2, Crop, Upload } from "lucide-react";
import { useRef, useEffect, useState } from "react";
import { CropModal } from "./CropModal";
import { Button } from "@/components/ui/button";

interface Props {
  data: StudentFormData;
  onChange: (updates: Partial<StudentFormData>) => void;
}



function PhotoUploadBox({
  label,
  photo,
  onUpload,
  inherited,
}: {
  label: string;
  photo: string | null;
  onUpload: (base64: string) => void;
  inherited?: boolean;
}) {
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [pendingDataUrl, setPendingDataUrl] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string>("");

  const stopCamera = () => {
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  const closeCamera = () => {
    setCameraOpen(false);
    stopCamera();
  };

  const openCamera = async () => {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraInputRef.current?.click();
      return;
    }

    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
    } catch {
      setCameraError("Camera access failed. You can use Upload instead.");
      cameraInputRef.current?.click();
    }
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError("Camera is not ready yet. Please try again.");
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setCameraError("Unable to capture from camera.");
      return;
    }

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    setPendingDataUrl(canvas.toDataURL("image/jpeg", 0.92));
    closeCamera();
  };

  useEffect(() => {
    if (!cameraOpen || !videoRef.current || !streamRef.current) return;
    videoRef.current.srcObject = streamRef.current;
    videoRef.current.play().catch(() => {
      setCameraError("Unable to start camera preview.");
    });
  }, [cameraOpen]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  useEffect(() => {
    if (pendingDataUrl) {
      closeCamera();
    }
  }, [pendingDataUrl]);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPendingDataUrl(reader.result as string);
    reader.readAsDataURL(file);
    // Reset input so same file can be re-selected
    e.target.value = "";
  };

  return (
    <>
      <div className="flex flex-col items-center gap-3">
        <div
          onClick={() => uploadInputRef.current?.click()}
          className="w-36 h-44 rounded-lg border-2 border-dashed border-input bg-muted cursor-pointer hover:border-primary flex items-center justify-center overflow-hidden transition-colors"
        >
          {photo ? (
            <img src={photo} alt={label} className="w-full h-full object-cover" />
          ) : (
            <div className="flex flex-col items-center gap-2 text-muted-foreground">
              <Camera className="h-8 w-8" />
              <span className="text-xs text-center">Click to upload</span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-sm font-medium text-foreground">{label}</span>
          {inherited && <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
          {photo && (
            <button
              onClick={() => uploadInputRef.current?.click()}
              className="text-xs text-blue-500 hover:underline flex items-center gap-0.5"
            >
              <Crop className="h-3 w-3" /> Change
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => uploadInputRef.current?.click()}>
            <Upload className="h-3.5 w-3.5 mr-1" /> Upload
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={openCamera}>
            <Camera className="h-3.5 w-3.5 mr-1" /> Camera
          </Button>
        </div>

        <input ref={uploadInputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
        <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} />
      </div>

      {pendingDataUrl && (
        <CropModal
          imageSrc={pendingDataUrl}
          aspect={3 / 4}
          onCropDone={(cropped) => {
            onUpload(cropped);
            setPendingDataUrl(null);
          }}
          onClose={() => setPendingDataUrl(null)}
        />
      )}

      {cameraOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl overflow-hidden w-full max-w-md shadow-2xl">
            <div className="px-4 pt-4 pb-2">
              <p className="text-sm font-semibold text-slate-700">Capture {label}</p>
              <p className="text-xs text-slate-400">Use camera and capture photo</p>
            </div>
            <div className="mx-4 mb-3 rounded-lg overflow-hidden bg-black aspect-[3/4]">
              <video ref={videoRef} className="w-full h-full object-cover" playsInline autoPlay muted />
            </div>
            {cameraError && (
              <p className="px-4 pb-2 text-xs text-red-500">{cameraError}</p>
            )}
            <div className="p-4 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={closeCamera}
              >
                Cancel
              </Button>
              <Button type="button" size="sm" onClick={captureFromCamera}>
                Capture
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export const Step6Photos = ({ data, onChange }: Props) => {
  const [parentFound, setParentFound] = useState(false);
  const [checking, setChecking] = useState(false);
  const checkedPhone = useRef<string>("");

  useEffect(() => {
    const phone = (data.fatherMobile ?? "").replace(/\D/g, "").slice(0, 10);

    if (!phone) {
      checkedPhone.current = "";
      setParentFound(false);
      setChecking(false);
      return;
    }

    if (phone.length < 10) {
      checkedPhone.current = "";
      setParentFound(false);
      setChecking(false);
      return;
    }

    if (phone === checkedPhone.current) return;
    checkedPhone.current = phone;

    let cancelled = false;

    setChecking(true);
    lookupParentPhotos(phone)
      .then(({ fatherPhotoUrl, motherPhotoUrl, found }) => {
        if (cancelled || checkedPhone.current !== phone) return;
        if (found) {
          setParentFound(true);
          onChange({
            fatherPhoto: fatherPhotoUrl ?? data.fatherPhoto,
            motherPhoto: motherPhotoUrl ?? data.motherPhoto,
          });
        } else {
          setParentFound(false);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          console.error("[Step6Photos] lookupParentPhotos failed", { phone, error });
          checkedPhone.current = "";
          setParentFound(false);
        }
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [data.fatherMobile, data.fatherPhoto, data.motherPhoto, onChange]);

  return (
    <div className="animate-fade-in space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Photo Upload</CardTitle>
        </CardHeader>
        <CardContent>
          {checking && (
            <p className="text-sm text-blue-500 mb-4">Checking parent records…</p>
          )}
          {parentFound && !checking && (
            <div className="mb-4 rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm text-emerald-700">
              ✓ Parent photos found for {data.fatherMobile} — pre-filled. You can still upload new ones to replace.
            </div>
          )}
          <p className="text-sm text-muted-foreground mb-6">
            Student photo is required. Upload at least one parent photo (father or mother). You can use Upload or Camera, and images are compressed to below 1 MB.
          </p>
          <div className="flex flex-wrap gap-8 justify-center">
            <PhotoUploadBox
              label="Student Photo"
              photo={data.studentPhoto}
              onUpload={(p) => onChange({ studentPhoto: p })}
            />
            <PhotoUploadBox
              label="Father Photo"
              photo={data.fatherPhoto}
              onUpload={(p) => onChange({ fatherPhoto: p })}
              inherited={parentFound && !!data.fatherPhoto && !data.fatherPhoto.startsWith("data:")}
            />
            <PhotoUploadBox
              label="Mother Photo"
              photo={data.motherPhoto}
              onUpload={(p) => onChange({ motherPhoto: p })}
              inherited={parentFound && !!data.motherPhoto && !data.motherPhoto.startsWith("data:")}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
