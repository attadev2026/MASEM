ALTER TABLE energy_loads
    ADD COLUMN IF NOT EXISTS device_id TEXT;

UPDATE energy_loads
SET device_id = CASE name
    WHEN 'Water pumps' THEN 'GW-NORTH-019'
    WHEN 'Cold storage' THEN 'NODE-7F2A'
    WHEN 'HVAC systems' THEN 'GW-DELTA-004'
    WHEN 'Lighting' THEN 'GW-SIGMA-008'
    WHEN 'EV charging' THEN 'NODE-3C11'
    ELSE device_id
END
WHERE name IN ('Water pumps', 'Cold storage', 'HVAC systems', 'Lighting', 'EV charging');

CREATE UNIQUE INDEX IF NOT EXISTS energy_loads_device_id_idx
    ON energy_loads (device_id)
    WHERE device_id IS NOT NULL;
