export function createTelemetryStore(pool) {
  return {
    async saveReading({ siteSlug, deviceId, measuredAt, voltageV, currentA, powerKw, energyKwh, quality }) {
      const { rows } = await pool.query(
        `INSERT INTO energy_readings
           (load_id, measured_at, voltage_v, current_a, power_kw, energy_kwh, quality)
         SELECT load.id, $3, $4, $5, $6, $7, $8
         FROM energy_loads AS load
         JOIN sites AS site ON site.id = load.site_id
         WHERE load.device_id = $1 AND lower(replace(site.name, ' ', '-')) = $2
         RETURNING id, measured_at`,
        [deviceId, siteSlug, measuredAt, voltageV, currentA, powerKw, energyKwh, quality],
      );
      return rows[0] ?? null;
    },

    async latestReadings() {
      const { rows } = await pool.query(
        `SELECT load.device_id, load.name, reading.measured_at, reading.voltage_v,
                reading.current_a, reading.power_kw, reading.energy_kwh, reading.quality
         FROM energy_loads AS load
         LEFT JOIN LATERAL (
           SELECT measured_at, voltage_v, current_a, power_kw, energy_kwh, quality
           FROM energy_readings
           WHERE load_id = load.id
           ORDER BY measured_at DESC, id DESC
           LIMIT 1
         ) AS reading ON true
         WHERE load.device_id IS NOT NULL
         ORDER BY load.id`,
      );
      return rows.map((row) => ({
        deviceId: row.device_id,
        load: row.name,
        reading: row.measured_at ? {
          measuredAt: row.measured_at,
          voltageV: row.voltage_v === null ? null : Number(row.voltage_v),
          currentA: row.current_a === null ? null : Number(row.current_a),
          powerKw: row.power_kw === null ? null : Number(row.power_kw),
          energyKwh: row.energy_kwh === null ? null : Number(row.energy_kwh),
          quality: row.quality,
        } : null,
      }));
    },
  };
}
