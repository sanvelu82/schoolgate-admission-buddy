import { StudentFormData } from "@/lib/admissionTypes";
import { lookupParentPhotos } from "@/lib/firestoreService";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Camera, CheckCircle2, Crop } from "lucide-react";
import { useRef, useEffect, useState } from "react";
import { CropModal } from "./CropModal";

interface Props {
  data: StudentFormData;
  onChange: (updates: Partial<StudentFormData>) => void;
}



function PhotoUploadBox({
  label,
  photo,
  onUpload,
  locked,
}: {
  label: string;
  photo: string | null;
  onUpload: (base64: string) => void;
  locked?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pendingDataUrl, setPendingDataUrl] = useState<string | null>(null);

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
          onClick={() => !locked && inputRef.current?.click()}
          className={`w-36 h-44 rounded-lg border-2 border-dashed flex items-center justify-center overflow-hidden transition-colors ${
            locked
              ? "border-emerald-400 bg-emerald-50 cursor-default"
              : "border-input bg-muted cursor-pointer hover:border-primary"
          }`}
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
          {locked && <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
          {photo && !locked && (
            <button
              onClick={() => inputRef.current?.click()}
              className="text-xs text-blue-500 hover:underline flex items-center gap-0.5"
            >
              <Crop className="h-3 w-3" /> Change
            </button>
          )}
        </div>
        {!locked && (
          <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
        )}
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
    </>
  );
}

export const Step6Photos = ({ data, onChange }: Props) => {
  const [parentFound, setParentFound] = useState(false);
  const [checking, setChecking] = useState(false);
  const checkedPhone = useRef<string>("");

  useEffect(() => {
    const phone = data.fatherMobile?.trim();
    if (!phone || phone === checkedPhone.current) return;
    checkedPhone.current = phone;
    if (phone.length < 10) return;

    setChecking(true);
    lookupParentPhotos(phone)
      .then(({ fatherPhotoUrl, motherPhotoUrl, found }) => {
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
      .catch(() => setParentFound(false))
      .finally(() => setChecking(false));
  }, [data.fatherMobile]);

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
            Upload passport-size photos. Click a photo to crop after uploading.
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
              locked={parentFound && !data.fatherPhoto?.startsWith("data:")}
            />
            <PhotoUploadBox
              label="Mother Photo"
              photo={data.motherPhoto}
              onUpload={(p) => onChange({ motherPhoto: p })}
              locked={parentFound && !data.motherPhoto?.startsWith("data:")}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
