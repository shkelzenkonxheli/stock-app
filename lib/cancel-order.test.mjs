import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const compiledModule = { exports: {} };
new Function("exports", ts.transpileModule(
  readFileSync(new URL("./cancel-order.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText)(compiledModule.exports);
const { cancelOrderAndRestoreStock: cancel } = compiledModule.exports;

function fixture(order, levels = [{ warehouseId: 2, quantity: 5 }]) {
  const variants = new Map([1, 2].map(id => [id, { stock: 5, stockLevels: structuredClone(levels) }]));
  const movements = [];
  const tx = {
    order: {
      updateMany: async () => {
        if (order.status === "CANCELED") return { count: 0 };
        order.status = "CANCELED";
        return { count: 1 };
      },
      findUniqueOrThrow: async () => order,
    },
    warehouse: { findFirst: async () => ({ id: 1 }) },
    variant: {
      findUniqueOrThrow: async ({ where }) => variants.get(where.id),
      update: async ({ where, data }) => {
        variants.get(where.id).stock += data.stock?.increment ?? 0;
      },
    },
    stockLevel: {
      create: async ({ data }) => variants.get(data.variantId).stockLevels.push({ warehouseId: data.warehouseId, quantity: data.quantity }),
      upsert: async ({ where, create, update }) => {
        const { variantId, warehouseId } = where.variantId_warehouseId;
        const entries = variants.get(variantId).stockLevels;
        const match = entries.find(level => level.warehouseId === warehouseId);
        if (match) match.quantity += update.quantity.increment;
        else entries.push({ warehouseId, quantity: create.quantity });
      },
    },
    stockMovement: { create: async ({ data }) => movements.push(data) },
  };
  return { tx, variants, movements };
}

test("returns every item to the original warehouse, once only", async () => {
  const order = { status: "DONE", warehouseId: 2, items: [{ variantId: 1, quantity: 3 }, { variantId: 2, quantity: 2 }] };
  const f = fixture(order);
  await cancel(f.tx, 10);
  await cancel(f.tx, 10);
  assert.equal(order.status, "CANCELED");
  assert.equal(f.variants.get(1).stock, 8);
  assert.equal(f.variants.get(2).stock, 7);
  assert.deepEqual(f.variants.get(1).stockLevels, [{ warehouseId: 2, quantity: 8 }]);
  assert.equal(f.movements.length, 2);
  assert.ok(f.movements.every(m => m.warehouseId === 2));
});

test("legacy single-item orders return to default warehouse and preserve remaining stock", async () => {
  const f = fixture({ status: "DONE", warehouseId: null, variantId: 1, quantity: 2, items: [] }, []);
  await cancel(f.tx, 10);
  assert.deepEqual(f.variants.get(1).stockLevels, [{ warehouseId: 1, quantity: 7 }]);
  assert.equal(f.variants.get(1).stock, 7);
});

test("returns into an empty warehouse without changing another warehouse", async () => {
  const f = fixture({ status: "DONE", warehouseId: 3, items: [{ variantId: 1, quantity: 2 }] });
  await cancel(f.tx, 10);
  assert.deepEqual(f.variants.get(1).stockLevels, [{ warehouseId: 2, quantity: 5 }, { warehouseId: 3, quantity: 2 }]);
});

test("already canceled orders do not return stock or create movements", async () => {
  const f = fixture({ status: "CANCELED", warehouseId: 2, items: [{ variantId: 1, quantity: 3 }] });
  await cancel(f.tx, 10);
  assert.equal(f.variants.get(1).stock, 5);
  assert.equal(f.movements.length, 0);
});
