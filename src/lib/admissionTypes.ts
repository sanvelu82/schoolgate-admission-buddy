export interface StudentFormData {
  // Step 1 - Student Info
  admissionNumber: string;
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
  fatherEmail: string;
  motherName: string;
  motherQualification: string;
  motherOccupation: string;
  motherMobile: string;
  motherEmail: string;
  parentIdNumber: string;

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
  stopId: string;
  vanNumber: string;
  pickupLocation: string;
  dropLocation: string;

  // Step 8 - Fees
  admissionFee: number;
  academicFee: number;
  vanFee: number;
  additionalFees: { name: string; amount: number }[];
  scholarshipAmount: number;
  totalFee: number;

  // Step 9 - RTE
  rteApplied: string;
  rteApplicationNumber: string;
  rteStatus: string;
  rteAmount: number;
  finalFee: number;
  // Set on the Fees page (Edit Student Fee): unpaid fee from earlier years,
  // collected as part of the academic fee.
  oldBalance?: number;
  oldBalanceNote?: string;
  // Academic year the fee above belongs to ("2027-28"); missing = the year
  // before the first promotion. Bills of other years don't count (see academicYearLogic).
  academicYear?: string;
  // Fee figures of each finished year, written when the student is promoted.
  yearHistory?: unknown[];
  lastPromotionBatchId?: string;

  // Step 10 - Certificates
  birthCertificateNumber: string;
  communityCertificateNumber: string;
}

export const INITIAL_FORM_DATA: StudentFormData = {
  admissionNumber: "",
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
  mediumOfInstruction: "English",
  admissionType: "",
  dateOfAdmission: new Date().toISOString().split("T")[0],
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
  fatherEmail: "",
  motherName: "",
  motherQualification: "",
  motherOccupation: "",
  motherMobile: "",
  motherEmail: "",
  parentIdNumber: "",

  doorNumber: "",
  street: "",
  areaLocality: "",
  cityVillage: "",
  district: "Dharmapuri",
  state: "Tamil Nadu",
  pincode: "",

  studentPhoto: null,
  fatherPhoto: null,
  motherPhoto: null,

  transportRequired: "No",
  stopId: "",
  vanNumber: "",
  pickupLocation: "",
  dropLocation: "",

  admissionFee: 0,
  academicFee: 0,
  vanFee: 0,
  additionalFees: [],
  scholarshipAmount: 0,
  totalFee: 0,

  rteApplied: "No",
  rteApplicationNumber: "",
  rteStatus: "",
  rteAmount: 0,
  finalFee: 0,
  oldBalance: 0,
  oldBalanceNote: "",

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
  { id: 12, label: "Print & ID Cards", short: "Print" },
] as const;

export const CLASS_OPTIONS = ["LKG", "UKG", "I", "II", "III", "IV", "V"];

export const ADMISSION_TYPE_OPTIONS = ["Direct", "Transfer"] as const;

export const PREVIOUS_SCHOOL_EMPTY_FIELDS: Pick<
  StudentFormData,
  | "emisNumber"
  | "previousSchoolName"
  | "lastClassStudied"
  | "board"
  | "transferCertificateNumber"
  | "tcDate"
  | "reasonForLeaving"
> = {
  emisNumber: "",
  previousSchoolName: "",
  lastClassStudied: "",
  board: "",
  transferCertificateNumber: "",
  tcDate: "",
  reasonForLeaving: "",
};

const ADMISSION_TYPE_CHOICE_CLASSES = ["UKG", "I"];
const TRANSFER_ONLY_CLASSES = ["II", "III", "IV", "V"];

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
  const completionYear = lkgYear + 7; // LKG→UKG→I→II→III→IV→V + pass out = 7 years
  return {
    batch: String(lkgYear).slice(-2),
    completionYear: String(completionYear),
  };
}


export function classRequiresAdmissionTypeChoice(classApplying: string) {
  return ADMISSION_TYPE_CHOICE_CLASSES.includes(classApplying);
}

export function getAdmissionTypeOptions(classApplying: string) {
  if (TRANSFER_ONLY_CLASSES.includes(classApplying)) return ["Transfer"];
  if (classApplying === "LKG") return ["Direct"];
  if (classRequiresAdmissionTypeChoice(classApplying)) return [...ADMISSION_TYPE_OPTIONS];
  return [...ADMISSION_TYPE_OPTIONS];
}

export function getDefaultAdmissionType(classApplying: string) {
  if (TRANSFER_ONLY_CLASSES.includes(classApplying)) return "Transfer";
  if (classApplying === "LKG") return "Direct";
  return "";
}


export function needsPreviousSchool(classApplying: string, admissionType = "") {
  if (TRANSFER_ONLY_CLASSES.includes(classApplying)) return true;
  if (classRequiresAdmissionTypeChoice(classApplying)) return admissionType === "Transfer";
  return false;
}
