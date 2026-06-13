import { StudentFormData, needsPreviousSchool } from "@/lib/admissionTypes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Props {
  data: StudentFormData;
}

function ReviewSection({ title, items }: { title: string; items: { label: string; value: string }[] }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2">
          {items.map((item) => (
            <div key={item.label} className="flex justify-between py-1.5 border-b border-border last:border-0">
              <span className="text-sm text-muted-foreground">{item.label}</span>
              <span className="text-sm font-medium text-foreground text-right">{item.value || "—"}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export const Step11Review = ({ data }: Props) => (
  <div className="animate-fade-in space-y-4">
    <ReviewSection
      title="Student Information"
      items={[
        { label: "Admission No.", value: data.admissionNumber },
        { label: "Registration No.", value: data.registrationNumber },
        { label: "Full Name", value: data.studentFullName },
        { label: "Gender", value: data.gender },
        { label: "Date of Birth", value: data.dateOfBirth },
        { label: "Blood Group", value: data.bloodGroup },
        { label: "Aadhaar", value: data.aadhaarNumber },
        { label: "Religion", value: data.religion },
        { label: "Community", value: data.community },
        { label: "Mother Tongue", value: data.motherTongue },
        { label: "Nationality", value: data.nationality },
      ]}
    />

    <ReviewSection
      title="Admission Details"
      items={[
        { label: "Class", value: data.classApplyingFor },
        { label: "Section", value: data.section },
        { label: "Medium", value: data.mediumOfInstruction },
        { label: "Admission Type", value: data.admissionType },
        { label: "Date of Admission", value: data.dateOfAdmission },
        { label: "Batch", value: data.batch ? `20${data.batch}` : "" },
        { label: "Completion Year", value: data.completionYear },
      ]}
    />

    {needsPreviousSchool(data.classApplyingFor, data.admissionType) && (
      <ReviewSection
        title="Previous School"
        items={[
          { label: "EMIS Number", value: data.emisNumber },
          { label: "School Name", value: data.previousSchoolName },
          { label: "Last Class", value: data.lastClassStudied },
          { label: "Board", value: data.board },
          { label: "TC Number", value: data.transferCertificateNumber },
          { label: "TC Date", value: data.tcDate },
          { label: "Reason", value: data.reasonForLeaving },
        ]}
      />
    )}

    <ReviewSection
      title="Parent Details"
      items={[
        { label: "Primary Mobile", value: data.fatherMobile },
        { label: "Alternate Mobile", value: data.motherMobile },
        { label: "Common Email", value: data.fatherEmail || data.motherEmail },
        { label: "Father Name", value: data.fatherName },
        { label: "Father Qualification", value: data.fatherQualification },
        { label: "Father Occupation", value: data.fatherOccupation },
        { label: "Mother Name", value: data.motherName },
        { label: "Mother Qualification", value: data.motherQualification },
        { label: "Mother Occupation", value: data.motherOccupation },
      ]}
    />

    <ReviewSection
      title="Address"
      items={[
        { label: "Door No.", value: data.doorNumber },
        { label: "Street", value: data.street },
        { label: "Area", value: data.areaLocality },
        { label: "City/Village", value: data.cityVillage },
        { label: "District", value: data.district },
        { label: "State", value: data.state },
        { label: "Pincode", value: data.pincode },
      ]}
    />

    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Photos</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex gap-6">
          {[
            { label: "Student", photo: data.studentPhoto },
            { label: "Father", photo: data.fatherPhoto },
            { label: "Mother", photo: data.motherPhoto },
          ].map((p) => (
            <div key={p.label} className="text-center">
              <div className="w-20 h-24 rounded-md border border-border overflow-hidden bg-muted">
                {p.photo ? (
                  <img src={p.photo} alt={p.label} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-muted-foreground">No photo</div>
                )}
              </div>
              <span className="text-xs text-muted-foreground mt-1 block">{p.label}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>

    <ReviewSection
      title="Transport"
      items={[
        { label: "Required", value: data.transportRequired },
        ...(data.transportRequired === "Yes"
          ? [
              { label: "Van Number", value: data.vanNumber },
              { label: "Pickup", value: data.pickupLocation },
            ]
          : []),
      ]}
    />

    <ReviewSection
      title="Fee Summary"
      items={[
        { label: "Academic Fee", value: `₹${data.academicFee.toLocaleString("en-IN")}` },
        { label: "Van Fee", value: `₹${data.vanFee.toLocaleString("en-IN")}` },
        ...data.additionalFees.map((f) => ({ label: f.name || "Additional", value: `₹${f.amount.toLocaleString("en-IN")}` })),
        { label: "Total Fee", value: `₹${data.totalFee.toLocaleString("en-IN")}` },
        { label: "Scholarship", value: `₹${(data.scholarshipAmount || 0).toLocaleString("en-IN")}` },
        { label: "RTE Amount", value: `₹${data.rteAmount.toLocaleString("en-IN")}` },
        { label: "Final Fee", value: `₹${(data.finalFee || data.totalFee).toLocaleString("en-IN")}` },
      ]}
    />

    <ReviewSection
      title="Certificates"
      items={[
        { label: "Birth Certificate No.", value: data.birthCertificateNumber },
        { label: "Community Certificate No.", value: data.communityCertificateNumber },
      ]}
    />
  </div>
);
