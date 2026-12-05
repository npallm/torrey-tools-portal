import type { CurrentUser } from "@/lib/auth/session-core";
import { isAdmin } from "@/lib/auth/permissions";
import { demoOrganizationId, withFeatureDatabase } from "./common";
import { loadDirectory } from "./people";

export const DOCUMENT_CATEGORIES = ["Policy", "Handbook", "Form", "Template", "Compliance"] as const;

type DocumentRow = {
  id: string;
  title: string;
  category: string;
  description: string | null;
  owner: string | null;
  url: string | null;
  has_body: boolean;
  requires_acknowledgement: boolean;
  worker_id: string | null;
  updated_at: Date;
  ack_count: string;
  acknowledged_by_me: boolean;
};

export async function getDocumentLibrary(viewer: CurrentUser) {
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const admin = isAdmin(viewer);
    const [documents, people] = await Promise.all([
      pool.query<DocumentRow>(
        `select d.id, d.title, d.category, d.description, d.owner, d.url, d.body is not null as has_body,
                d.requires_acknowledgement, d.worker_id, d.updated_at,
                (select count(*) from document_acknowledgements a where a.document_id = d.id) as ack_count,
                exists (select 1 from document_acknowledgements a where a.document_id = d.id and a.worker_id = $2) as acknowledged_by_me
         from hr_documents d
         where d.organization_id = $1 and d.archived_at is null
           and ($3 or d.worker_id is null or d.worker_id = $2)
           and ($3 or d.category <> 'Template')
         order by d.category, d.title`,
        [organizationId, viewer.workerId, admin],
      ),
      loadDirectory(pool, organizationId),
    ]);
    const employees = people.filter((person) => person.workerType === "employee").length;
    const rows = documents.rows.map((row) => ({
      id: row.id,
      title: row.title,
      category: row.category,
      description: row.description,
      owner: row.owner,
      url: row.url,
      hasBody: row.has_body,
      requiresAcknowledgement: row.requires_acknowledgement,
      updatedAt: row.updated_at.toISOString().slice(0, 10),
      acknowledgedByMe: row.acknowledged_by_me,
      ackCount: Number(row.ack_count),
      audience: row.worker_id ? 1 : employees,
    }));
    return {
      documents: rows,
      pendingForMe: rows.filter((row) => row.requiresAcknowledgement && !row.acknowledgedByMe && !!viewer.workerId),
      admin,
    };
  });
}

export async function getDocument(documentId: string, viewer: CurrentUser) {
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const admin = isAdmin(viewer);
    const result = await pool.query<{ id: string; title: string; category: string; description: string | null; owner: string | null; url: string | null; body: string | null; requires_acknowledgement: boolean; worker_id: string | null; updated_at: Date; acknowledged_at: Date | null }>(
      `select d.id, d.title, d.category, d.description, d.owner, d.url, d.body, d.requires_acknowledgement,
              d.worker_id, d.updated_at, a.acknowledged_at
       from hr_documents d
       left join document_acknowledgements a on a.document_id = d.id and a.worker_id = $3
       where d.id = $1 and d.organization_id = $2 and d.archived_at is null`,
      [documentId, organizationId, viewer.workerId],
    );
    const document = result.rows[0];
    if (!document) return null;
    if (!admin && ((document.worker_id && document.worker_id !== viewer.workerId) || document.category === "Template")) return null;
    let outstanding: { id: string; name: string; department: string | null }[] = [];
    let acknowledged: { name: string; acknowledgedAt: string }[] = [];
    if (admin && document.requires_acknowledgement) {
      const [people, acks] = await Promise.all([
        loadDirectory(pool, organizationId),
        pool.query<{ worker_id: string; name: string; acknowledged_at: Date }>(
          `select a.worker_id, coalesce(w.preferred_name, w.first_name) || ' ' || w.last_name as name, a.acknowledged_at
           from document_acknowledgements a join workers w on w.id = a.worker_id
           where a.document_id = $1 order by a.acknowledged_at desc`,
          [documentId],
        ),
      ]);
      const done = new Set(acks.rows.map((row) => row.worker_id));
      outstanding = people
        .filter((person) => person.workerType === "employee" && !done.has(person.id) && (!document.worker_id || document.worker_id === person.id))
        .map((person) => ({ id: person.id, name: person.name, department: person.department }));
      acknowledged = acks.rows.map((row) => ({ name: row.name, acknowledgedAt: row.acknowledged_at.toISOString().slice(0, 10) }));
    }
    return { document, outstanding, acknowledged, admin, canAcknowledge: !!viewer.workerId };
  });
}

export async function saveDocument(input: { title: string; category: string; description: string; owner: string; url: string; body: string; requiresAcknowledgement: boolean; createdBy: string }) {
  const title = input.title.trim();
  if (!title) throw new Error("Enter a document title.");
  if (!DOCUMENT_CATEGORIES.includes(input.category as (typeof DOCUMENT_CATEGORIES)[number])) throw new Error("Choose a category.");
  const url = input.url.trim();
  if (url && !/^https:\/\//i.test(url)) throw new Error("Links must start with https://");
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    const result = await pool.query<{ id: string }>(
      `insert into hr_documents (organization_id, title, category, description, owner, url, body, requires_acknowledgement, created_by)
       values ($1, $2, $3, nullif($4, ''), nullif($5, ''), nullif($6, ''), nullif($7, ''), $8, $9) returning id`,
      [organizationId, title, input.category, input.description.trim(), input.owner.trim(), url, input.body.trim(), input.requiresAcknowledgement, input.createdBy],
    );
    return result.rows[0].id;
  });
}

export async function archiveDocument(documentId: string) {
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    await pool.query("update hr_documents set archived_at = now() where id = $1 and organization_id = $2", [documentId, organizationId]);
  });
}

export async function acknowledgeDocument(documentId: string, viewer: CurrentUser) {
  if (!viewer.workerId) throw new Error("Only employees can acknowledge documents.");
  return withFeatureDatabase(async (pool) => {
    const organizationId = await demoOrganizationId(pool);
    await pool.query(
      `insert into document_acknowledgements (organization_id, document_id, worker_id)
       select $1, d.id, $3 from hr_documents d
       where d.id = $2 and d.organization_id = $1 and d.requires_acknowledgement and d.archived_at is null
         and (d.worker_id is null or d.worker_id = $3)
       on conflict (document_id, worker_id) do nothing`,
      [organizationId, documentId, viewer.workerId],
    );
  });
}
