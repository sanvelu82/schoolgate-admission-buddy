import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Step2Address = ({ data, updateData }: { data: any, updateData: (d: any) => void }) => {
  return (
    <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
      <div className="mb-6">
        <h2 className="text-xl font-bold text-foreground">Residential Address</h2>
        <p className="text-sm text-muted-foreground mt-1">Provide the structured address details for the staff profile.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <Label>Door / Flat No. <span className="text-red-500">*</span></Label>
          <Input 
            value={data.doorNumber || ""} 
            onChange={e => updateData({ doorNumber: e.target.value })} 
            placeholder="e.g. 14/B"
          />
        </div>

        <div className="space-y-2">
          <Label>Street Name <span className="text-red-500">*</span></Label>
          <Input 
            value={data.street || ""} 
            onChange={e => updateData({ street: e.target.value })} 
            placeholder="e.g. Main Road"
          />
        </div>

        <div className="space-y-2">
          <Label>Area / Locality</Label>
          <Input 
            value={data.areaLocality || ""} 
            onChange={e => updateData({ areaLocality: e.target.value })} 
            placeholder="e.g. Gandhi Nagar"
          />
        </div>

        <div className="space-y-2">
          <Label>City / Village <span className="text-red-500">*</span></Label>
          <Input 
            value={data.cityVillage || ""} 
            onChange={e => updateData({ cityVillage: e.target.value })} 
            placeholder="e.g. Dharmapuri"
          />
        </div>

        <div className="space-y-2">
          <Label>District</Label>
          <Input 
            value={data.district || "Dharmapuri"} 
            onChange={e => updateData({ district: e.target.value })} 
          />
        </div>

        <div className="space-y-2">
          <Label>State</Label>
          <Input 
            value={data.state || "Tamil Nadu"} 
            onChange={e => updateData({ state: e.target.value })} 
          />
        </div>

        <div className="space-y-2 md:col-span-2 max-w-sm">
          <Label>Pincode <span className="text-red-500">*</span></Label>
          <Input 
            value={data.pincode || ""} 
            onChange={e => updateData({ pincode: e.target.value.replace(/\\D/g, '') })} 
            maxLength={6}
            placeholder="e.g. 636705"
          />
        </div>
      </div>
    </div>
  );
};
