import test from "node:test";
import assert from "node:assert/strict";
import { readMolecule } from "../src/lib/skeleton.js";
import { createBody } from "../src/lib/softbody.js";
import { parse } from "./helpers.mjs";

async function bodyOf(smiles) {
  const mol = await parse(smiles);
  try {
    const { skeleton } = readMolecule(mol);
    return { skeleton, body: createBody(skeleton) };
  } finally {
    mol.delete();
  }
}

const BPA = "CC(C)(c1ccc(O)cc1)c1ccc(O)cc1";

function run(body, seconds, dt = 1 / 60) {
  let moving = true;
  for (let t = 0; t < seconds; t += dt) moving = body.step(dt);
  return moving;
}

const worstOffset = (body) => {
  let worst = 0;
  for (let i = 0; i < body.n; i += 1) worst = Math.max(worst, Math.hypot(body.pos[2 * i] - body.home[2 * i], body.pos[2 * i + 1] - body.home[2 * i + 1]));
  return worst;
};

test("scattered atoms spring back to their places and the loop stops", async () => {
  const { body } = await bodyOf(BPA);
  body.scatter();
  assert.ok(worstOffset(body) > 30, "starts scattered");
  const moving = run(body, 4);
  assert.ok(worstOffset(body) < 0.1, `settled within 0.1 px, got ${worstOffset(body)}`);
  assert.equal(moving, false, "reports rest");
});

test("dragging an atom stretches the molecule but never breaks it", async () => {
  const { skeleton, body } = await bodyOf(BPA);
  body.settle();
  const grab = 7; // an oxygen at one end
  body.grab(grab, body.home[2 * grab], body.home[2 * grab + 1]);
  body.pull(body.home[2 * grab] + 400, body.home[2 * grab + 1] - 300); // far beyond reach
  run(body, 1.5);
  const offset = Math.hypot(body.pos[2 * grab] - body.home[2 * grab], body.pos[2 * grab + 1] - body.home[2 * grab + 1]);
  assert.ok(offset <= body.reach + 1, `held within reach, got ${offset} of ${body.reach}`);
  for (const b of skeleton.bonds) {
    const rest = Math.hypot(body.home[2 * b.a] - body.home[2 * b.b], body.home[2 * b.a + 1] - body.home[2 * b.b + 1]);
    const now = Math.hypot(body.pos[2 * b.a] - body.pos[2 * b.b], body.pos[2 * b.a + 1] - body.pos[2 * b.b + 1]);
    assert.ok(now > rest * 0.5 && now < rest * 2.2, `bond ${b.i} is ${(now / rest).toFixed(2)} of its length`);
  }
  assert.ok(![...body.pos].some(Number.isNaN));

  body.release();
  run(body, 4);
  assert.ok(worstOffset(body) < 0.1, `back home, got ${worstOffset(body)}`);
});

test("a long run of rough handling stays finite", async () => {
  const { body } = await bodyOf("CC(=O)Oc1ccccc1C(=O)O");
  body.scatter(2, 3);
  for (let round = 0; round < 40; round += 1) {
    const i = round % body.n;
    body.grab(i, body.home[2 * i] + Math.cos(round) * 500, body.home[2 * i + 1] + Math.sin(round) * 500);
    run(body, 0.1, 1 / 30);
    body.poke(body.pos[0], body.pos[1], 900, -900);
  }
  body.release();
  run(body, 5);
  assert.ok(![...body.pos].some((v) => !Number.isFinite(v)));
  assert.ok(worstOffset(body) < 0.1);
});

test("halos ease to their targets and wait for their delay", async () => {
  const { body } = await bodyOf("CCO");
  body.settle();
  body.setHalos([{ side: 0, r: 40, o: 0.8, delay: 0.2 }, null, { side: 1, r: 25, o: 0.5, delay: 0 }]);
  body.step(0.1);
  assert.equal(body.halo.r[0], 0, "still waiting");
  assert.ok(body.halo.r[2 * 2 + 1] > 0, "the lowering halo has started");
  run(body, 2);
  assert.ok(Math.abs(body.halo.r[0] - 40) < 0.05);
  assert.ok(Math.abs(body.halo.o[2 * 2 + 1] - 0.5) < 0.01);
  assert.equal(body.halo.r[1], 0);
  body.setHalos(null);
  body.snapHalos();
  assert.equal(body.halo.r[0], 0);
});
