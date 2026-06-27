import { useRef, useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Camera, Upload, Crop, CheckCircle2 } from "lucide-react";
import { CropModal } from "@/components/admission/CropModal";

export const Step1Personal = ({ data, updateData }: { data: any, updateData: (d: any) => void }) => {
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [pendingDataUrl, setPendingDataUrl] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");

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
    e.target.value = "";
  };

  return (
    <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
      <div className="mb-6">
        <h2 className="text-xl font-bold text-foreground">Personal Information</h2>
        <p className="text-sm text-muted-foreground mt-1">Basic details for the staff member.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <Label>Full Name <span className="text-red-500">*</span></Label>
          <Input 
            value={data.name} 
            onChange={e => updateData({ name: e.target.value })} 
            placeholder="e.g. John Doe"
          />
        </div>

        <div className="space-y-2">
          <Label>Phone Number <span className="text-red-500">*</span></Label>
          <Input 
            value={data.phone} 
            onChange={e => updateData({ phone: e.target.value.replace(/\\D/g, '') })} 
            maxLength={10}
            placeholder="10 digit mobile number"
          />
        </div>

        <div className="space-y-2">
          <Label>Email Address <span className="text-muted-foreground font-normal">(Optional)</span></Label>
          <Input 
            type="email"
            value={data.email} 
            onChange={e => updateData({ email: e.target.value })} 
            placeholder="john@example.com"
          />
        </div>

        <div className="space-y-2">
          <Label>Profile Photo</Label>
          <div className="flex flex-col items-center gap-3 mt-2">
            <div
              onClick={() => uploadInputRef.current?.click()}
              className="w-36 h-44 rounded-lg border-2 border-dashed border-input bg-muted cursor-pointer hover:border-primary flex items-center justify-center overflow-hidden transition-colors"
            >
              {data.photo ? (
                <img src={data.photo} alt="Preview" className="w-full h-full object-cover" />
              ) : (
                <div className="flex flex-col items-center gap-2 text-muted-foreground">
                  <Camera className="h-8 w-8" />
                  <span className="text-xs text-center">Click to upload</span>
                </div>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-medium text-foreground">Staff Photo</span>
              {data.photo && (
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
            {cameraError && <p className="text-xs text-red-500">{cameraError}</p>}

            <input ref={uploadInputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
            <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} />
          </div>
        </div>
      </div>

      {/* Crop Modal */}
      {pendingDataUrl && (
        <CropModal
          imageSrc={pendingDataUrl}
          aspect={3 / 4}
          onCropDone={(cropped) => {
            updateData({ photo: cropped });
            setPendingDataUrl(null);
          }}
          onClose={() => setPendingDataUrl(null)}
        />
      )}

      {/* Camera Overlay */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-4 max-w-sm w-full space-y-4">
            <p className="text-sm font-semibold text-slate-700">Capture Staff Photo</p>
            <div className="bg-black rounded-lg overflow-hidden">
              <video ref={videoRef} autoPlay playsInline muted className="w-full" />
            </div>
            {cameraError && <p className="text-xs text-red-500">{cameraError}</p>}
            <div className="flex gap-2 justify-end">
              <Button variant="outline" size="sm" onClick={closeCamera}>Cancel</Button>
              <Button size="sm" onClick={captureFromCamera}>
                <Camera className="h-3.5 w-3.5 mr-1" /> Capture
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
