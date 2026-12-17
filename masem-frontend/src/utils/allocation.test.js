import assert from "node:assert/strict";
import test from "node:test";
import { allocatePower, constrainAllocation } from "./allocation.js";

const loads = [
  { id: "water", priority: 1, demandKw: 0.82, minimumKw: 0.82, enabled: true },
  { id: "cold", priority: 1, demandKw: 0.68, minimumKw: 0.68, enabled: true },
  { id: "hvac", priority: 2, demandKw: 1.48, minimumKw: 0.85, enabled: true },
  { id: "lighting", priority: 3, demandKw: 0.91, minimumKw: 0.45, enabled: true },
  { id: "ev", priority: 4, demandKw: 1.36, minimumKw: 0, enabled: true },
];

function assertClose(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${actual} to be close to ${expected}`);
}

test("protects critical loads and balances lower-priority demand within capacity", () => {
  const allocation = allocatePower(loads, 4.2);
  const total = Object.values(allocation).reduce((sum, power) => sum + power, 0);

  assert.ok(total <= 4.2);
  assert.equal(allocation.water, 0.82);
  assert.equal(allocation.cold, 0.68);
  assert.ok(allocation.ev < 1.36);
  assert.ok(allocation.ev > 0);
});

test("prioritizes critical minimums when capacity is scarce", () => {
  const allocation = allocatePower(loads, 1);

  assert.ok(Object.values(allocation).reduce((sum, power) => sum + power, 0) <= 1);
  assert.equal(allocation.water, 0.82);
  assertClose(allocation.cold, 0.18);
  assert.equal(allocation.hvac, 0);
});

test("does not allocate power to disabled loads", () => {
  const scenario = loads.map((load) => load.id === "ev" ? { ...load, enabled: false } : load);
  const allocation = allocatePower(scenario, 7.5);

  assert.equal(allocation.ev, 0);
  assert.equal(allocation.hvac, 1.48);
  assert.equal(allocation.lighting, 0.91);
});

test("constrains manual allocations to enabled loads and site capacity", () => {
  const requested = Object.fromEntries(loads.map((load) => [load.id, load.demandKw]));
  const scenario = loads.map((load) => load.id === "water" ? { ...load, enabled: false } : load);
  const allocation = constrainAllocation(scenario, requested, 2);

  assert.ok(Object.values(allocation).reduce((sum, power) => sum + power, 0) <= 2);
  assert.equal(allocation.water, 0);
  assert.equal(allocation.cold, 0.68);
  assertClose(allocation.hvac, 1.32);
  assert.equal(allocation.ev, 0);
});
