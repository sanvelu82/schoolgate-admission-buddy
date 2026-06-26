import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Camera } from "lucide-react";

export const Step1Personal = ({ data, updateData }: { data: any, updateData: (d: any) => void }) => {
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => updateData({ photo: reader.result as string });
    reader.readAsDataURL(file);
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
          <div className="flex items-center gap-4 mt-2">
            <div className="h-20 w-20 rounded-full border-2 border-dashed border-slate-300 flex items-center justify-center bg-slate-50 overflow-hidden relative group cursor-pointer hover:border-indigo-400 transition-colors">
              {data.photo ? (
                <img src={data.photo} alt="Preview" className="h-full w-full object-cover" />
              ) : (
                <Camera className="h-6 w-6 text-slate-400 group-hover:text-indigo-500" />
              )}
              <input 
                type="file" 
                accept="image/*" 
                onChange={handlePhotoUpload}
                className="absolute inset-0 opacity-0 cursor-pointer"
              />
            </div>
            <div className="text-sm text-slate-500">
              <p className="font-medium text-slate-700">Click to upload photo</p>
              <p>Square image recommended. Used for ID cards.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
