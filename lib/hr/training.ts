import { addDays, addMonths } from "./dates";

export const TRAINING_COURSES = [
  { code: "ca_harassment_supervisor", name: "CA harassment prevention — supervisor (2 hours)", validMonths: 24 },
  { code: "ca_harassment_employee", name: "CA harassment prevention — non-supervisor (1 hour)", validMonths: 24 },
  { code: "workplace_violence", name: "CA workplace violence prevention (SB 553)", validMonths: 12 },
  { code: "safety_iipp", name: "Injury and illness prevention program (IIPP)", validMonths: null },
  { code: "other", name: "Other", validMonths: null },
] as const;

export type TrainingCourseCode = (typeof TRAINING_COURSES)[number]["code"];

export function trainingExpiry(courseCode: string, completedOn: string): string | null {
  const course = TRAINING_COURSES.find((item) => item.code === courseCode);
  return course?.validMonths ? addMonths(completedOn, course.validMonths) : null;
}

export type HarassmentTrainingStatus = {
  workerId: string;
  name: string;
  isSupervisor: boolean;
  requiredCourse: TrainingCourseCode;
  lastCompleted: string | null;
  dueDate: string;
  status: "current" | "due_soon" | "overdue";
};

/** SB 1343: within 6 months of hire (or of becoming a supervisor), then every 2 years. */
export function harassmentTrainingStatus(
  worker: { workerId: string; name: string; hireDate: string; isSupervisor: boolean },
  records: { courseCode: string; completedOn: string }[],
  asOf: string,
  dueSoonDays = 60,
): HarassmentTrainingStatus {
  const requiredCourse: TrainingCourseCode = worker.isSupervisor ? "ca_harassment_supervisor" : "ca_harassment_employee";
  const qualifying = records
    .filter((record) =>
      worker.isSupervisor
        ? record.courseCode === "ca_harassment_supervisor"
        : record.courseCode === "ca_harassment_employee" || record.courseCode === "ca_harassment_supervisor",
    )
    .map((record) => record.completedOn)
    .sort();
  const lastCompleted = qualifying.at(-1) ?? null;
  const dueDate = lastCompleted ? addMonths(lastCompleted, 24) : addMonths(worker.hireDate, 6);
  const status = dueDate < asOf ? "overdue" : dueDate <= addDays(asOf, dueSoonDays) ? "due_soon" : "current";
  return { ...worker, requiredCourse, lastCompleted, dueDate, status };
}
