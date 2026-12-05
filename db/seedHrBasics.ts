import type { PoolClient } from "pg";

const DAY = 86_400_000;
const shift = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const isoToday = () => new Date().toISOString().slice(0, 10);

const ONBOARDING_ITEMS: [string, "hr" | "manager" | "employee" | "it", number][] = [
  ["Send offer letter and collect signature", "hr", -14],
  ["Run background check (with FCRA disclosure and authorization)", "hr", -10],
  ["Order laptop, accounts and badge", "it", -5],
  ["Report new hire to state (EDD DE 34) within 20 days", "hr", 20],
  ["Complete Form I-9 Section 1", "employee", 0],
  ["Examine documents and complete Form I-9 Section 2", "hr", 3],
  ["Complete federal W-4 and state withholding form", "employee", 0],
  ["Provide required notices (Wage Theft Prevention Act, sick leave, workers' comp, DFEH/CRD pamphlets)", "hr", 0],
  ["Set up direct deposit", "employee", 3],
  ["Acknowledge employee handbook", "employee", 7],
  ["Assign harassment prevention training", "hr", 7],
  ["Benefits enrollment window explained", "hr", 7],
  ["First-week plan and 30/60/90-day goals", "manager", 5],
  ["30-day check-in", "manager", 30],
  ["90-day check-in", "manager", 90],
];

const OFFBOARDING_ITEMS: [string, "hr" | "manager" | "employee" | "it", number][] = [
  ["Document separation reason and approvals", "hr", -3],
  ["Calculate final pay including accrued, unused vacation", "hr", -1],
  ["Deliver final paycheck by the state deadline", "hr", 0],
  ["Provide EDD DE 2320 (For Your Benefit) and DE 2350 (UI notice)", "hr", 0],
  ["Provide written notice of change in employment status", "hr", 0],
  ["Collect laptop, badge and company property", "manager", 0],
  ["Disable system access", "it", 0],
  ["Send COBRA / Cal-COBRA notice (via administrator)", "hr", 14],
  ["Conduct exit interview", "hr", 0],
  ["Update payroll and HRIS termination date", "hr", 1],
];

const HANDBOOK = `Welcome to the team. This handbook summarizes the policies that apply to your employment.

At-will employment: Either you or the company may end employment at any time, with or without cause or notice.

Equal opportunity: We do not discriminate on the basis of any protected characteristic under federal, state or local law.

Hours and pay: Non-exempt employees record all time worked, receive overtime as required by law, and take meal and rest breaks.

Time off: Paid sick leave accrues as required by state law. Vacation accrues per the PTO policy.

Concerns: Report concerns to your manager, HR, or Torrey Tools. Retaliation is prohibited.`;

const HARASSMENT = `We prohibit harassment, discrimination and retaliation. Report concerns to your manager, HR, or the Torrey Tools help desk. You may also contact the California Civil Rights Department or the EEOC. Every report is investigated promptly and impartially, and confidentiality is maintained to the extent possible.`;

export async function seedHrBasics(client: PoolClient, organizationId: string): Promise<void> {
  const workers = await client.query<{ id: string; name: string; hire_date: string; termination_date: string | null; is_manager: boolean; state: string | null }>(
    `select w.id, coalesce(w.preferred_name, w.first_name) || ' ' || w.last_name as name,
            ep.hire_date::text, ep.termination_date::text,
            exists (select 1 from job_assignments r where r.manager_worker_id = w.id and r.effective_to is null) as is_manager,
            coalesce(ja.work_state, l.state) as state
     from workers w
     join employment_periods ep on ep.worker_id = w.id
     left join job_assignments ja on ja.worker_id = w.id and ja.effective_to is null
     left join locations l on l.id = ja.location_id
     where w.organization_id = $1 and ja.worker_type = 'employee'
     order by ep.hire_date`,
    [organizationId],
  );
  const active = workers.rows.filter((row) => !row.termination_date);
  const asOf = isoToday();

  const documents: [string, string, string, string | null, string | null, boolean][] = [
    ["Employee handbook", "Handbook", "Core employment policies.", null, HANDBOOK, true],
    ["Anti-harassment, discrimination and retaliation policy", "Policy", "Required written policy (Cal. Code Regs. tit. 2, §11023).", null, HARASSMENT, true],
    ["Paid time off and sick leave policy", "Policy", "Accrual, carryover and request process.", null, "Vacation accrues each pay period. California paid sick leave: at least 40 hours or 5 days per year.", false],
    ["Form I-9", "Form", "Employment eligibility verification.", "https://www.uscis.gov/i-9", null, false],
    ["Form W-4", "Form", "Federal income tax withholding.", "https://www.irs.gov/forms-pubs/about-form-w-4", null, false],
    ["California DE 4", "Form", "State income tax withholding.", "https://edd.ca.gov/siteassets/files/pdf_pub_ctr/de4.pdf", null, false],
    ["Offer letter template", "Template", "At-will offer letter with pay, FLSA status and contingencies.", null, "Dear [Name],\n\nWe are pleased to offer you the position of [Title] at a [salary/hourly rate] of [amount], classified as [exempt/non-exempt]. Employment is at will. This offer is contingent on [background check] and verification of employment eligibility.", false],
    ["Written warning template", "Template", "Corrective action documentation.", null, "Date:\nEmployee:\nIssue:\nPrior discussions:\nExpectations:\nConsequences if not corrected:\nEmployee comments:", false],
    ["Workplace violence prevention plan", "Compliance", "SB 553 written plan (Labor Code §6401.9).", null, null, true],
  ];
  const ackDocIds: string[] = [];
  for (const [title, category, description, url, body, ack] of documents) {
    const result = await client.query<{ id: string }>(
      `insert into hr_documents (organization_id, title, category, description, owner, url, body, requires_acknowledgement, created_by)
       values ($1, $2, $3, $4, 'People team', $5, $6, $7, 'seed') returning id`,
      [organizationId, title, category, description, url, body, ack],
    );
    if (ack) ackDocIds.push(result.rows[0].id);
  }
  for (const [docIndex, documentId] of ackDocIds.entries()) {
    for (const [index, worker] of active.entries()) {
      if ((index + docIndex) % 5 === 0) continue;
      await client.query(
        `insert into document_acknowledgements (organization_id, document_id, worker_id, acknowledged_at)
         values ($1, $2, $3, greatest($4::date, current_date - 300))`,
        [organizationId, documentId, worker.id, shift(worker.hire_date, 5)],
      );
    }
  }

  const templateIds: Record<string, string> = {};
  for (const [kind, name, items] of [
    ["onboarding", "Standard onboarding (California)", ONBOARDING_ITEMS],
    ["offboarding", "Standard offboarding (California)", OFFBOARDING_ITEMS],
  ] as const) {
    const template = await client.query<{ id: string }>(
      "insert into checklist_templates (organization_id, kind, name) values ($1, $2, $3) returning id",
      [organizationId, kind, name],
    );
    templateIds[kind] = template.rows[0].id;
    for (const [position, [label, owner, offset]] of items.entries()) {
      await client.query(
        `insert into checklist_template_items (template_id, label, owner_role, due_offset_days, position)
         values ($1, $2, $3, $4, $5)`,
        [template.rows[0].id, label, owner, offset, position],
      );
    }
  }

  async function startChecklist(kind: "onboarding" | "offboarding", workerId: string, anchor: string, separation: string | null, completeBefore: string) {
    const items = kind === "onboarding" ? ONBOARDING_ITEMS : OFFBOARDING_ITEMS;
    const checklist = await client.query<{ id: string }>(
      `insert into worker_checklists (organization_id, worker_id, template_id, kind, name, anchor_date, separation_type, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, 'seed') returning id`,
      [organizationId, workerId, templateIds[kind], kind, kind === "onboarding" ? "Standard onboarding (California)" : "Standard offboarding (California)", anchor, separation],
    );
    for (const [position, [label, owner, offset]] of items.entries()) {
      const due = shift(anchor, offset);
      await client.query(
        `insert into checklist_tasks (organization_id, checklist_id, label, owner_role, due_date, position, completed_at, completed_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [organizationId, checklist.rows[0].id, label, owner, due, position, due < completeBefore ? due : null, due < completeBefore ? "seed" : null],
      );
    }
  }
  const newest = active.slice(-2);
  await startChecklist("onboarding", newest[0].id, newest[0].hire_date, null, shift(asOf, -40));
  await startChecklist("onboarding", newest[1].id, shift(asOf, 7), null, shift(asOf, -30));
  const departing = active.find((row) => !row.is_manager && row.hire_date < shift(asOf, -400));
  if (departing) await startChecklist("offboarding", departing.id, shift(asOf, 10), "voluntary_with_notice", asOf);

  for (const [index, worker] of active.entries()) {
    if (worker.state !== "CA" && worker.state !== null) continue;
    if (index % 6 === 0) continue;
    const completedOn = index % 4 === 0 ? shift(asOf, -700) : shift(asOf, -((index * 37) % 500) - 20);
    const code = worker.is_manager ? "ca_harassment_supervisor" : "ca_harassment_employee";
    await client.query(
      `insert into training_records (organization_id, worker_id, course_code, course_name, completed_on, expires_on, provider)
       values ($1, $2, $3, $4, $5, ($5::date + interval '24 months')::date, 'CRD online training')`,
      [organizationId, worker.id, code, worker.is_manager ? "CA harassment prevention — supervisor (2 hours)" : "CA harassment prevention — non-supervisor (1 hour)", completedOn],
    );
  }

  const leaveWorker = active[Math.floor(active.length / 3)];
  await client.query(
    `insert into leaves_of_absence (organization_id, worker_id, leave_type, is_protected, start_date, expected_return_date, status, notes)
     values ($1, $2, 'fmla', true, $3, $4, 'approved', 'Intermittent medical certification received; designation notice sent.')`,
    [organizationId, leaveWorker.id, shift(asOf, -21), shift(asOf, 35)],
  );
  const parentalWorker = active[Math.floor(active.length / 2)];
  await client.query(
    `insert into leaves_of_absence (organization_id, worker_id, leave_type, is_protected, start_date, expected_return_date, actual_return_date, status, notes)
     values ($1, $2, 'parental', true, $3, $4, $4, 'closed', 'CFRA baby bonding leave.')`,
    [organizationId, parentalWorker.id, shift(asOf, -200), shift(asOf, -116)],
  );

  const year = asOf.slice(0, 4);
  const cases: [string, string, string, string, string, string[]][] = [
    ["complaint", active[5].id, "Employee reported inappropriate comments by a coworker during team meetings.", "investigating", "high", ["Intake interview completed with reporting employee.", "Witness interviews scheduled for next week."]],
    ["pip", active[12].id, "Missed client deadlines on three accounts in the last quarter.", "open", "medium", ["60-day PIP drafted with weekly check-ins."]],
    ["accommodation", active[20].id, "Request for modified schedule following medical restriction.", "closed", "medium", ["Interactive process meeting held.", "Status changed to closed: Approved 4-day schedule for 8 weeks."]],
  ];
  for (const [index, [type, subject, summary, status, priority, notes]] of cases.entries()) {
    const created = await client.query<{ id: string }>(
      `insert into er_cases (organization_id, case_number, case_type, subject_worker_id, reported_by, summary, status, priority, opened_on, closed_on, outcome, assigned_to, created_by)
       values ($1, $2, $3, $4, 'Employee', $5, $6, $7, $8, $9, $10, 'Torrey Tools Consultant', 'seed') returning id`,
      [organizationId, `ER-${year}-${String(index + 1).padStart(3, "0")}`, type, subject, summary, status, priority, shift(asOf, -30 + index * 5),
       status === "closed" ? shift(asOf, -5) : null, status === "closed" ? "Approved 4-day schedule for 8 weeks." : null],
    );
    for (const [noteIndex, body] of notes.entries()) {
      await client.query(
        "insert into er_case_notes (case_id, author, body, created_at) values ($1, 'Torrey Tools Consultant', $2, now() - make_interval(days => $3))",
        [created.rows[0].id, body, 20 - index * 5 - noteIndex],
      );
    }
  }

  const admin = await client.query<{ id: string; display_name: string }>(
    "select id, display_name from portal_users where organization_id = $1 and role = 'client_admin' order by email limit 1",
    [organizationId],
  );
  const consultant = await client.query<{ id: string }>(
    "select id from portal_users where organization_id = $1 and role = 'consultant' limit 1",
    [organizationId],
  );
  if (admin.rows[0] && consultant.rows[0]) {
    const threads: [string, string, string, string, [boolean, string][]][] = [
      ["Can we require employees to use PTO during the holiday shutdown?", "policy", "waiting_on_client", "normal", [
        [false, "We plan to close Dec 24 – Jan 1. Can we require people to use vacation for those days?"],
        [true, "Yes, with reasonable notice (we recommend 90+ days in writing). Exempt employees with no PTO balance must still be paid their full salary for any partial week worked. Do you want a template notice?"],
      ]],
      ["Final pay for an employee resigning without notice", "payroll", "resolved", "urgent", [
        [false, "An employee quit today without notice. When is the final check due?"],
        [true, "In California, within 72 hours of the resignation. Include all accrued, unused vacation. If you mail it, the employee must request that in writing."],
      ]],
    ];
    for (const [subject, category, status, priority, messages] of threads) {
      const request = await client.query<{ id: string }>(
        `insert into help_requests (organization_id, subject, category, priority, status, requested_by, resolved_at)
         values ($1, $2, $3, $4, $5, $6, $7) returning id`,
        [organizationId, subject, category, priority, status, admin.rows[0].id, status === "resolved" ? new Date() : null],
      );
      for (const [fromConsultant, body] of messages) {
        await client.query(
          `insert into help_request_messages (request_id, author_user_id, author_name, from_consultant, body)
           values ($1, $2, $3, $4, $5)`,
          [request.rows[0].id, fromConsultant ? consultant.rows[0].id : admin.rows[0].id,
           fromConsultant ? "Torrey Tools Consultant" : admin.rows[0].display_name, fromConsultant, body],
        );
      }
    }
  }
}
