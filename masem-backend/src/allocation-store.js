const SITE_NAME = "North Campus";
const POLICY_VERSION = "priority-v1";

export function createAllocationStore(pool) {
  return {
    async createRun({ operatorId, capacityKw, enabledLoadNames }) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const siteResult = await client.query(
          "SELECT id, name FROM sites WHERE name = $1 FOR SHARE",
          [SITE_NAME],
        );
        if (siteResult.rowCount !== 1) throw new Error(`Allocation site not found: ${SITE_NAME}.`);
        const site = siteResult.rows[0];
        const loadsResult = await client.query(
          `SELECT id, name, priority, requested_kw, minimum_kw
           FROM energy_loads
           WHERE site_id = $1
           ORDER BY CASE priority WHEN 'critical' THEN 1 WHEN 'standard' THEN 2 ELSE 3 END, id
           FOR SHARE`,
          [site.id],
        );
        const loads = loadsResult.rows;
        const knownNames = new Set(loads.map((load) => load.name));
        if (enabledLoadNames.some((name) => !knownNames.has(name))) {
          await client.query("ROLLBACK");
          return null;
        }

        const enabledNames = new Set(enabledLoadNames);
        const allocations = new Map(loads.map((load) => [String(load.id), 0]));
        let remainingKw = capacityKw;
        const enabledLoads = loads.filter((load) => enabledNames.has(load.name));

        for (const load of enabledLoads) {
          const requestedKw = Number(load.requested_kw);
          const minimumKw = Number(load.minimum_kw);
          const minimum = Math.min(minimumKw, requestedKw, remainingKw);
          allocations.set(String(load.id), minimum);
          remainingKw -= minimum;
        }
        for (const load of enabledLoads) {
          const requestedKw = Number(load.requested_kw);
          const additional = Math.min(requestedKw - allocations.get(String(load.id)), remainingKw);
          allocations.set(String(load.id), allocations.get(String(load.id)) + additional);
          remainingKw -= additional;
        }

        const requestedKw = enabledLoads.reduce((total, load) => total + Number(load.requested_kw), 0);
        const allocatedKw = [...allocations.values()].reduce((total, value) => total + value, 0);
        const runResult = await client.query(
          `INSERT INTO allocation_runs
             (site_id, operator_id, capacity_kw, requested_kw, allocated_kw, curtailed_kw, policy_version)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id, created_at`,
          [site.id, operatorId, capacityKw, requestedKw, allocatedKw, Math.max(0, requestedKw - allocatedKw), POLICY_VERSION],
        );
        const run = runResult.rows[0];

        for (const load of loads) {
          const loadId = String(load.id);
          const isEnabled = enabledNames.has(load.name);
          const allocated = allocations.get(loadId);
          const requested = isEnabled ? Number(load.requested_kw) : 0;
          const outcome = !isEnabled ? "disabled" : allocated >= requested ? "supplied" : "balanced";
          await client.query(
            `INSERT INTO allocation_items (run_id, load_id, requested_kw, allocated_kw, outcome)
             VALUES ($1, $2, $3, $4, $5)`,
            [run.id, load.id, requested, allocated, outcome],
          );
        }
        await client.query(
          `INSERT INTO decision_audit (run_id, event_type, detail)
           VALUES ($1, 'allocation_run', $2)`,
          [run.id, `Priority allocation evaluated by operator ${operatorId}; ${allocatedKw.toFixed(3)} kW allocated.`],
        );
        await client.query("COMMIT");
        return {
          id: String(run.id),
          createdAt: run.created_at,
          site: site.name,
          capacityKw,
          requestedKw,
          allocatedKw,
          curtailedKw: Math.max(0, requestedKw - allocatedKw),
          policyVersion: POLICY_VERSION,
          items: loads.map((load) => ({
            load: load.name,
            priority: load.priority,
            requestedKw: enabledNames.has(load.name) ? Number(load.requested_kw) : 0,
            allocatedKw: allocations.get(String(load.id)),
            outcome: !enabledNames.has(load.name)
              ? "disabled"
              : allocations.get(String(load.id)) >= Number(load.requested_kw)
                ? "supplied"
                : "balanced",
          })),
        };
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },

    async listRuns(operatorId, limit = 20) {
      const { rows } = await pool.query(
        `SELECT id, capacity_kw, requested_kw, allocated_kw, curtailed_kw, policy_version, created_at
         FROM allocation_runs
         WHERE operator_id = $1
         ORDER BY created_at DESC, id DESC
         LIMIT $2`,
        [operatorId, limit],
      );
      return rows.map((run) => ({
        id: String(run.id),
        capacityKw: Number(run.capacity_kw),
        requestedKw: Number(run.requested_kw),
        allocatedKw: Number(run.allocated_kw),
        curtailedKw: Number(run.curtailed_kw),
        policyVersion: run.policy_version,
        createdAt: run.created_at,
      }));
    },
  };
}
