import test from 'node:test';
import assert from 'node:assert/strict';
import { extraFruits, fruitCatalog } from '../src/lib/fruitCatalog';

test('the paper catalogue stores every fruit while only three enter today batches', () => {
  assert.equal(fruitCatalog.length, 15);
  assert.equal(new Set(fruitCatalog.map(fruit => fruit.id)).size, fruitCatalog.length);
  assert.deepEqual(fruitCatalog.filter(fruit => fruit.active).map(fruit => fruit.id), ['blueberry', 'cherry', 'tomato']);
  assert.equal(extraFruits.length, 12);
  for (const fruit of fruitCatalog) {
    assert.ok(fruit.name.length > 0);
    assert.ok(fruit.spec.length > 0);
    assert.ok(fruit.referencePrice > 0);
    assert.ok(fruit.purchasePrice > 0);
    assert.ok(fruit.category.length > 0);
  }
});
