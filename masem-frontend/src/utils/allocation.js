export function allocatePower(loads, capacityKw) {
  const allocations = Object.fromEntries(loads.map((load) => [load.id, 0]));
  let remainingKw = capacityKw;
  const enabledLoads = loads.filter((load) => load.enabled).sort((a, b) => a.priority - b.priority);

  for (const load of enabledLoads) {
    const minimum = Math.min(load.minimumKw, load.demandKw, remainingKw);
    allocations[load.id] = minimum;
    remainingKw -= minimum;
  }

  for (const load of enabledLoads) {
    const additional = Math.min(load.demandKw - allocations[load.id], remainingKw);
    allocations[load.id] += additional;
    remainingKw -= additional;
  }

  return allocations;
}

export function constrainAllocation(loads, requestedAllocations, capacityKw) {
  const allocations = Object.fromEntries(loads.map((load) => [load.id, 0]));
  let remainingKw = capacityKw;

  for (const load of loads.filter((item) => item.enabled).sort((a, b) => a.priority - b.priority)) {
    const requestedKw = requestedAllocations[load.id] || 0;
    allocations[load.id] = Math.min(requestedKw, remainingKw);
    remainingKw -= allocations[load.id];
  }

  return allocations;
}
