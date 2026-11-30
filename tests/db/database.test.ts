import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDb, createUser } from "./harness";

const DEMO_USER = "11111111-1111-4111-8111-111111111111";
const DEMO_ORG = "22222222-2222-4222-8222-222222222222";
const OTHER_USER = "33333333-3333-4333-8333-333333333333";
const TECH_USER = "44444444-4444-4444-8444-444444444444";

let db: PGlite;
let otherOrg: string;

beforeAll(async () => {
  db = await createTestDb({ seed: true });
  await createUser(db, OTHER_USER, "altra@esempio.test");
  await createUser(db, TECH_USER, "tecnico@esempio.test");
  otherOrg = await asUser(db, OTHER_USER, async () => {
    const r = await db.query<{ id: string }>(`select public.create_organization('Altra Ditta', 'altra-ditta') as id`);
    return r.rows[0].id;
  });
}, 120_000);

describe("seed + onboarding", () => {
  it("loads fictional seed data", async () => {
    const r = await db.query<{ n: number }>(`select count(*)::int as n from customers where organization_id = $1`, [DEMO_ORG]);
    expect(r.rows[0].n).toBe(42);
  });

  it("create_organization sets owner, settings, trial subscription and templates", async () => {
    const r = await db.query<{ role: string; status: string; plan: string; templates: number }>(
      `select m.role, s.status, s.plan,
              (select count(*)::int from communication_templates t where t.organization_id = $1) as templates
       from organization_members m join subscriptions s on s.organization_id = m.organization_id
       where m.organization_id = $1`,
      [otherOrg],
    );
    expect(r.rows[0]).toMatchObject({ role: "owner", status: "trialing", plan: "professional", templates: 4 });
  });
});

describe("tenant isolation (RLS)", () => {
  it("a user cannot read another organization's customers", async () => {
    const n = await asUser(db, OTHER_USER, async () => {
      const r = await db.query<{ n: number }>(`select count(*)::int as n from customers`);
      return r.rows[0].n;
    });
    expect(n).toBe(0);
  });

  it("a user sees their own organization's data", async () => {
    const n = await asUser(db, DEMO_USER, async () => {
      const r = await db.query<{ n: number }>(`select count(*)::int as n from customers`);
      return r.rows[0].n;
    });
    expect(n).toBe(42);
  });

  it("a user cannot insert rows into another organization", async () => {
    await expect(
      asUser(db, OTHER_USER, () =>
        db.query(`insert into customers (organization_id, last_name) values ($1, 'Intruso')`, [DEMO_ORG]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("a user cannot update another organization's rows (silently 0 rows)", async () => {
    const changed = await asUser(db, OTHER_USER, async () => {
      const r = await db.query(`update customers set notes = 'x' where organization_id = $1`, [DEMO_ORG]);
      return r.affectedRows;
    });
    expect(changed).toBe(0);
  });

  it("rejects cross-tenant references even for a legitimate member", async () => {
    const otherCustomer = await asUser(db, OTHER_USER, async () => {
      const r = await db.query<{ id: string }>(
        `insert into customers (organization_id, last_name) values ($1, 'Rossi') returning id`,
        [otherOrg],
      );
      return r.rows[0].id;
    });
    await expect(
      asUser(db, DEMO_USER, () =>
        db.query(`insert into systems (organization_id, customer_id, category) values ($1, $2, 'altro')`, [
          DEMO_ORG,
          otherCustomer,
        ]),
      ),
    ).rejects.toThrow(/CROSS_TENANT_REFERENCE/);
  });

  it("dashboard_stats refuses non-members", async () => {
    await expect(
      asUser(db, OTHER_USER, () => db.query(`select public.dashboard_stats($1)`, [DEMO_ORG])),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it("subscriptions cannot be modified by tenants", async () => {
    const changed = await asUser(db, DEMO_USER, async () => {
      const r = await db.query(`update subscriptions set plan = 'business', status = 'active'`);
      return r.affectedRows;
    });
    expect(changed).toBe(0);
  });

  it("audit logs are written automatically", async () => {
    const r = await db.query<{ n: number }>(
      `select count(*)::int as n from audit_logs where organization_id = $1 and table_name = 'customers'`,
      [otherOrg],
    );
    expect(r.rows[0].n).toBeGreaterThan(0);
  });
});

describe("technician role", () => {
  it("an invited technician only sees and updates their own appointments", async () => {
    const token = await asUser(db, DEMO_USER, async () => {
      const r = await db.query<{ token: string }>(
        `insert into organization_invitations (organization_id, email, role, invited_by)
         values ($1, 'tecnico@esempio.test', 'technician', $2) returning token`,
        [DEMO_ORG, DEMO_USER],
      );
      return r.rows[0].token;
    });
    await asUser(db, TECH_USER, () => db.query(`select public.accept_invitation($1)`, [token]));

    const visible = await asUser(db, TECH_USER, async () => {
      const r = await db.query<{ n: number }>(`select count(*)::int as n from appointments`);
      return r.rows[0].n;
    });
    expect(visible).toBe(0); // nothing assigned yet

    const templates = await asUser(db, TECH_USER, async () => {
      const r = await db.query<{ n: number }>(`select count(*)::int as n from communication_templates`);
      return r.rows[0].n;
    });
    expect(templates).toBe(0);

    await expect(
      asUser(db, TECH_USER, () => db.query(`insert into customers (organization_id, last_name) values ($1, 'X')`, [DEMO_ORG])),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("maintenance logic", () => {
  it("complete_maintenance closes the record and creates the next deadline from the interval", async () => {
    const rec = await db.query<{ id: string; system_id: string }>(
      `select m.id, m.system_id from maintenance_records m join systems s on s.id = m.system_id
       where m.organization_id = $1 and m.status = 'programmata' and s.maintenance_interval_months = 12 limit 1`,
      [DEMO_ORG],
    );
    const { id, system_id } = rec.rows[0];
    const nextId = await asUser(db, DEMO_USER, async () => {
      const r = await db.query<{ next: string }>(
        `select public.complete_maintenance($1, date '2026-11-15', 120, 'ok', null, true) as next`,
        [id],
      );
      return r.rows[0].next;
    });
    const next = await db.query<{ due_date: string; status: string }>(
      `select to_char(due_date, 'YYYY-MM-DD') as due_date, status from maintenance_records where id = $1`,
      [nextId],
    );
    expect(next.rows[0]).toEqual({ due_date: "2027-11-15", status: "programmata" });
    const sys = await db.query<{ last: string; next: string }>(
      `select to_char(last_maintenance_date, 'YYYY-MM-DD') as last, to_char(next_maintenance_date, 'YYYY-MM-DD') as next
       from systems where id = $1`,
      [system_id],
    );
    expect(sys.rows[0]).toEqual({ last: "2026-11-15", next: "2027-11-15" });

    await expect(
      asUser(db, DEMO_USER, () => db.query(`select public.complete_maintenance($1, date '2026-11-15')`, [id])),
    ).rejects.toThrow(/ALREADY_CLOSED/);
  });

  it("other organizations cannot complete someone else's maintenance", async () => {
    const rec = await db.query<{ id: string }>(
      `select id from maintenance_records where organization_id = $1 and status = 'programmata' limit 1`,
      [DEMO_ORG],
    );
    await expect(
      asUser(db, OTHER_USER, () => db.query(`select public.complete_maintenance($1, current_date)`, [rec.rows[0].id])),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it("maintenance_overview derives scaduta / in_scadenza from dates", async () => {
    const r = await db.query<{ effective_status: string; n: number }>(
      `select effective_status, count(*)::int as n from maintenance_overview where organization_id = $1 group by 1`,
      [DEMO_ORG],
    );
    const statuses = r.rows.map((x) => x.effective_status);
    expect(statuses).toContain("scaduta");
    expect(statuses).toContain("completata");
  });

  it("dashboard_stats computes metrics from records", async () => {
    const stats = await asUser(db, DEMO_USER, async () => {
      const r = await db.query<{ s: Record<string, number | null> }>(`select public.dashboard_stats($1) as s`, [DEMO_ORG]);
      return r.rows[0].s;
    });
    expect(stats.customers).toBe(42);
    expect(Number(stats.systems)).toBeGreaterThan(42);
    expect(Number(stats.overdue)).toBeGreaterThan(0);
    expect(Number(stats.estimated_revenue_12m)).toBeGreaterThan(0);
  });
});

describe("scheduling constraints", () => {
  it("prevents double-booking a technician", async () => {
    const r = await db.query<{ technician_id: string; starts_at: string; customer_id: string }>(
      `select technician_id, starts_at, customer_id from appointments where organization_id = $1 and technician_id is not null limit 1`,
      [DEMO_ORG],
    );
    const a = r.rows[0];
    await expect(
      asUser(db, DEMO_USER, () =>
        db.query(
          `insert into appointments (organization_id, customer_id, technician_id, starts_at, ends_at, status)
           values ($1, $2, $3, $4::timestamptz + interval '30 minutes', $4::timestamptz + interval '60 minutes', 'confermato')`,
          [DEMO_ORG, a.customer_id, a.technician_id, a.starts_at],
        ),
      ),
    ).rejects.toThrow(/appointments_no_technician_overlap/);
  });
});

describe("plan limits", () => {
  it("blocks writes once the trial has expired without a subscription", async () => {
    await db.query(`update subscriptions set trial_ends_at = now() - interval '1 day' where organization_id = $1`, [otherOrg]);
    const customer = await db.query<{ id: string }>(`select id from customers where organization_id = $1 limit 1`, [otherOrg]);
    await expect(
      asUser(db, OTHER_USER, () =>
        db.query(`insert into systems (organization_id, customer_id) values ($1, $2)`, [otherOrg, customer.rows[0].id]),
      ),
    ).rejects.toThrow(/SUBSCRIPTION_INACTIVE/);
  });

  it("enforces the starter user limit", async () => {
    await db.query(`update subscriptions set plan = 'starter', status = 'active' where organization_id = $1`, [otherOrg]);
    await expect(
      db.query(`insert into organization_members (organization_id, user_id, role) values ($1, $2, 'office')`, [
        otherOrg,
        TECH_USER,
      ]),
    ).rejects.toThrow(/PLAN_LIMIT_USERS/);
  });

  it("rate limiter allows N calls per window", async () => {
    const results: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await db.query<{ ok: boolean }>(`select public.check_rate_limit('test:key', 3, 60) as ok`);
      results.push(r.rows[0].ok);
    }
    expect(results).toEqual([true, true, true, false]);
  });
});
