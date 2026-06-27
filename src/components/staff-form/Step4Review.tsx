import { Label } from "@/components/ui/label";

const ROLE_LABELS: Record<string, string> = {
  principal: "Principal",
  teacher: "Teacher",
  driver: "Driver",
  support: "Support Staff",
  transport_admin: "Transport Admin",
};

export const Step4Review = ({ data }: { data: any }) => {
  const addressLines = [
    data.doorNumber,
    data.street,
    data.areaLocality,
    data.cityVillage,
    data.district,
    data.state,
    data.pincode ? `PIN: ${data.pincode}` : ""
  ].filter(Boolean).join(", ");

  return (
    <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
      <div className="mb-6">
        <h2 className="text-xl font-bold text-foreground">Review & Submit</h2>
        <p className="text-sm text-muted-foreground mt-1">Please verify the details below before saving.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="space-y-6">
          <div>
            <h3 className="font-semibold border-b pb-2 mb-3 text-slate-800">Personal Information</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between border-b border-slate-50 pb-1">
                <span className="text-slate-500">Name:</span>
                <span className="font-medium text-slate-900">{data.name || "—"}</span>
              </div>
              <div className="flex justify-between border-b border-slate-50 pb-1">
                <span className="text-slate-500">Phone:</span>
                <span className="font-medium text-slate-900">{data.phone || "—"}</span>
              </div>
              <div className="flex justify-between border-b border-slate-50 pb-1">
                <span className="text-slate-500">Email:</span>
                <span className="font-medium text-slate-900">{data.email || "—"}</span>
              </div>
            </div>
          </div>

          <div>
            <h3 className="font-semibold border-b pb-2 mb-3 text-slate-800">Address</h3>
            <p className="text-sm text-slate-700 leading-relaxed bg-slate-50 p-3 rounded-md">
              {addressLines || <span className="italic text-slate-400">No address provided</span>}
            </p>
          </div>
        </div>

        <div className="space-y-6">
          <div>
            <h3 className="font-semibold border-b pb-2 mb-3 text-slate-800">Role & Assignment</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between border-b border-slate-50 pb-1">
                <span className="text-slate-500">Job Role:</span>
                <span className="font-medium text-slate-900">{ROLE_LABELS[data.role] || "—"}</span>
              </div>
              <div className="flex justify-between border-b border-slate-50 pb-1">
                <span className="text-slate-500">Status:</span>
                <span className={`font-medium ${data.isActive ? 'text-emerald-600' : 'text-slate-500'}`}>
                  {data.isActive ? "Active" : "Inactive"}
                </span>
              </div>

              {data.role === "teacher" && (
                <>
                  <div className="flex justify-between border-b border-slate-50 pb-1">
                    <span className="text-slate-500">Subject:</span>
                    <span className="font-medium text-slate-900">{data.subject || "—"}</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-50 pb-1">
                    <span className="text-slate-500">Classes:</span>
                    <span className="font-medium text-slate-900">
                      {data.classes?.length ? data.classes.join(", ") : "—"}
                    </span>
                  </div>
                  {data.needsTransport && (
                    <div className="flex justify-between border-b border-slate-50 pb-1">
                      <span className="text-slate-500">Transport:</span>
                      <span className="font-medium text-slate-900">
                        Yes (Bus {data.assignedBusNumber || "Unassigned"})
                      </span>
                    </div>
                  )}
                </>
              )}

              {data.role === "driver" && (
                <div className="flex justify-between border-b border-slate-50 pb-1">
                  <span className="text-slate-500">Assigned Bus:</span>
                  <span className="font-medium text-slate-900">{data.assignedBusNumber || "None"}</span>
                </div>
              )}
            </div>
          </div>

          <div className="bg-indigo-50 p-4 rounded-xl text-sm text-indigo-900 border border-indigo-100">
            <strong>Next Steps:</strong>
            <p className="mt-1 text-indigo-700">
              Upon clicking "Confirm", a unique Staff ID will be generated automatically. 
              The initial login password will be set to the <strong>last 6 digits</strong> of their phone number.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
