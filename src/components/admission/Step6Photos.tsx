import { StudentFormData } from "@/lib/admissionTypes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Camera } from "lucide-react";
import { useRef } from "react";

interface Props {
  data: StudentFormData;
  onChange: (updates: Partial<StudentFormData>) => void;
}

function PhotoUploadBox({ label, photo, onUpload }: { label: string; photo: string | null; onUpload: (base64: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => onUpload(reader.result as string);
    reader.readAsDataURL(file);
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div
        onClick={() => inputRef.current?.click()}
        className="w-36 h-44 rounded-lg border-2 border-dashed border-input bg-muted flex items-center justify-center cursor-pointer hover:border-primary transition-colors overflow-hidden"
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
      <span className="text-sm font-medium text-foreground">{label}</span>
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
    </div>
  );
}

export const Step6Photos = ({ data, onChange }: Props) => (
  <div className="animate-fade-in space-y-6">
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Photo Upload</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground mb-6">Upload passport-size photos for identification cards.</p>
        <div className="flex flex-wrap gap-8 justify-center">
          <PhotoUploadBox label="Student Photo" photo={data.studentPhoto} onUpload={(p) => onChange({ studentPhoto: p })} />
          <PhotoUploadBox label="Father Photo" photo={data.fatherPhoto} onUpload={(p) => onChange({ fatherPhoto: p })} />
          <PhotoUploadBox label="Mother Photo" photo={data.motherPhoto} onUpload={(p) => onChange({ motherPhoto: p })} />
        </div>
      </CardContent>
    </Card>
  </div>
);
