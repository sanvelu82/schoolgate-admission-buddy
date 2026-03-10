export interface StudentFormData {
  // Step 1 - Student Info
  registrationNumber: string;
  studentFullName: string;
  gender: string;
  dateOfBirth: string;
  bloodGroup: string;
  aadhaarNumber: string;
  religion: string;
  community: string;
  motherTongue: string;
  nationality: string;

  // Step 2 - Admission Details
  classApplyingFor: string;
  section: string;
  mediumOfInstruction: string;
  admissionType: string;
  dateOfAdmission: string;
  batch: string;
  completionYear: string;

  // Step 3 - Previous School
  emisNumber: string;
  previousSchoolName: string;
  lastClassStudied: string;
  board: string;
  transferCertificateNumber: string;
  tcDate: string;
  reasonForLeaving: string;

  // Step 4 - Parent Details
  fatherName: string;
  fatherQualification: string;
  fatherOccupation: string;
  fatherMobile: string;
  motherName: string;
  motherQualification: string;
  motherOccupation: string;
  motherMobile: string;

  // Step 5 - Address
  doorNumber: string;
  street: string;
  areaLocality: string;
  cityVillage: string;
  district: string;
  state: string;
  pincode: string;

  // Step 6 - Photos
  studentPhoto: string | null;
  fatherPhoto: string | null;
  motherPhoto: string | null;

  // Step 7 - Transport
  transportRequired: string;
  vanNumber: string;
  pickupLocation: string;
  dropLocation: string;

  // Step 8 - Fees
  admissionFee: number;
  academicFee: number;
  vanFee: number;
  additionalFees: { name: string; amount: number }[];
  totalFee: number;

  // Step 9 - RTE
  rteApplied: string;
  rteApplicationNumber: string;
  rteStatus: string;
  rteAmount: number;
  finalFee: number;

  // Step 10 - Certificates
  birthCertificateNumber: string;
  communityCertificateNumber: string;
}

export const INITIAL_FORM_DATA: StudentFormData = {
  registrationNumber: "",
  studentFullName: "",
  gender: "",
  dateOfBirth: "",
  bloodGroup: "",
  aadhaarNumber: "",
  religion: "",
  community: "",
  motherTongue: "",
  nationality: "Indian",

  classApplyingFor: "",
  section: "",
  mediumOfInstruction: "",
  admissionType: "",
  dateOfAdmission: "",
  batch: "",
  completionYear: "",

  emisNumber: "",
  previousSchoolName: "",
  lastClassStudied: "",
  board: "",
  transferCertificateNumber: "",
  tcDate: "",
  reasonForLeaving: "",

  fatherName: "",
  fatherQualification: "",
  fatherOccupation: "",
  fatherMobile: "",
  motherName: "",
  motherQualification: "",
  motherOccupation: "",
  motherMobile: "",

  doorNumber: "",
  street: "",
  areaLocality: "",
  cityVillage: "",
  district: "",
  state: "Tamil Nadu",
  pincode: "",

  studentPhoto: null,
  fatherPhoto: null,
  motherPhoto: null,

  transportRequired: "No",
  vanNumber: "",
  pickupLocation: "",
  dropLocation: "",

  admissionFee: 0,
  academicFee: 0,
  vanFee: 0,
  additionalFees: [],
  totalFee: 0,

  rteApplied: "No",
  rteApplicationNumber: "",
  rteStatus: "",
  rteAmount: 0,
  finalFee: 0,

  birthCertificateNumber: "",
  communityCertificateNumber: "",
};

export const STEPS = [
  { id: 1, label: "Student Info", short: "Student" },
  { id: 2, label: "Admission Details", short: "Admission" },
  { id: 3, label: "Previous School", short: "Prev School" },
  { id: 4, label: "Parent Details", short: "Parents" },
  { id: 5, label: "Address", short: "Address" },
  { id: 6, label: "Photos", short: "Photos" },
  { id: 7, label: "Transport", short: "Transport" },
  { id: 8, label: "Fees", short: "Fees" },
  { id: 9, label: "RTE", short: "RTE" },
  { id: 10, label: "Certificate", short: "Certificate" },
  { id: 11, label: "Review", short: "Review" },
] as const;

export const CLASS_OPTIONS = ["LKG", "UKG", "I", "II", "III", "IV", "V"];

export const CLASS_CODES: Record<string, string> = {
  LKG: "01",
  UKG: "02",
  I: "03",
  II: "04",
  III: "05",
  IV: "06",
  V: "07",
};

// offset from LKG year
export const CLASS_OFFSET: Record<string, number> = {
  LKG: 0,
  UKG: 1,
  I: 2,
  II: 3,
  III: 4,
  IV: 5,
  V: 6,
};

export function calculateBatchAndCompletion(classApplying: string, admissionYear: number) {
  const offset = CLASS_OFFSET[classApplying];
  if (offset === undefined) return { batch: "", completionYear: "" };
  const lkgYear = admissionYear - offset;
  const completionYear = lkgYear + 6; // LKG to V = 7 years, completion at end of V
  return {
    batch: String(lkgYear).slice(-2),
    completionYear: String(completionYear),
  };
}

export function generateRegistrationNumber(batch: string, classCode: string, serial: number) {
  return `${batch}${classCode}${String(serial).padStart(3, "0")}`;
}

export function needsPreviousSchool(classApplying: string) {
  return ["II", "III", "IV", "V"].includes(classApplying);
}
