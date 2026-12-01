import { test } from "node:test";
import assert from "node:assert/strict";
import { allergensIn } from "./allergens.js";

test("flags obvious and hidden nuts", () => {
  for (const s of ["cashews", "toasted almonds", "basil pesto", "satay sauce", "pine nuts", "peanut butter"]) {
    assert.deepEqual(allergensIn(s, ["nuts"]), ["nuts"], s);
  }
});

test("does not flag nut look-alikes", () => {
  for (const s of ["nutmeg", "butternut squash", "coconut milk", "tofu", "chickpeas"]) {
    assert.deepEqual(allergensIn(s, ["nuts"]), [], s);
  }
});

test("only checks the household's allergies", () => {
  assert.deepEqual(allergensIn("tofu", ["nuts"]), []);
  assert.deepEqual(allergensIn("tofu", ["nuts", "soy"]), ["soy"]);
});
