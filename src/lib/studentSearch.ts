// Live student search on the Fees page: filters the student list the page has
// already loaded, so typing costs no database reads.

export interface SearchableStudent {
  studentFullName?: string;
  registrationNumber?: string;
  admissionNumber?: string;
}

/**
 * Students whose name, reg no or admission no contains the search text.
 * Best matches first: exact reg/admission no, then names starting with the
 * text, then the rest (each group A→Z).
 */
export function matchStudents<T extends SearchableStudent>(students: T[], search: string, max = 20): T[] {
  const q = search.trim().toLowerCase();
  if (!q) return [];
  const rank = (s: T): number => {
    const name = (s.studentFullName ?? "").toLowerCase();
    const reg = (s.registrationNumber ?? "").toLowerCase();
    const adm = (s.admissionNumber ?? "").toLowerCase();
    if (reg === q || adm === q) return 0;
    if (name.startsWith(q) || name.split(/\s+/).some((w) => w.startsWith(q))) return 1;
    if (name.includes(q) || reg.includes(q) || adm.includes(q)) return 2;
    return -1;
  };
  return students
    .map((s) => ({ s, r: rank(s) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || (a.s.studentFullName ?? "").localeCompare(b.s.studentFullName ?? ""))
    .slice(0, max)
    .map((x) => x.s);
}
