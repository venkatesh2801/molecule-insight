// A jelly model of a molecule for the plate. Atoms are points joined by springs: bonds, a weaker spring across every
// pair of bonds that share an atom (which keeps the angles), braces across rings, and a faint tether to the place the
// drawing started from. Drag an atom and the rest follows; let go and it wobbles back. The halos of an explanation
// are eased here too, so one loop moves everything on the plate. No DOM in here: the tests run it in Node.

const SUBSTEP = 1 / 240; // seconds; the stiffest spring below stays well inside the stable range of this step
const K_BOND = 420;
const K_ANGLE = 190;
const K_BRACE = 110;
const K_HOME = 64;
const DAMP = 3.6; // drag on every atom, 1/s
const DAMP_ALONG = 7; // extra damping of a bond stretching or squeezing, 1/s
const REACH = 2; // how far from its home a dragged atom may go, in bond lengths
const SETTLE_AFTER = 1; // seconds of being left alone before the tether tightens, so a tangle always unravels
const SETTLE_OVER = 1; // seconds over which it tightens
const FOLLOW = 38; // how quickly a dragged atom catches up with the pointer, 1/s
const HALO_RATE = 9; // how quickly halos grow to their size, 1/s

// Deterministic pseudo-random numbers, so the entrance looks the same every time and the tests are repeatable.
function lcg(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createBody(sk) {
  const n = sk.n;
  const home = new Float64Array(2 * n);
  sk.atoms.forEach((a, i) => {
    home[2 * i] = a.home.x;
    home[2 * i + 1] = a.home.y;
  });
  const pos = Float64Array.from(home);
  const vel = new Float64Array(2 * n);

  const distanceAtHome = (i, k) => Math.hypot(home[2 * i] - home[2 * k], home[2 * i + 1] - home[2 * k + 1]);
  const bonded = new Set(sk.bonds.map((b) => (b.a < b.b ? `${b.a}-${b.b}` : `${b.b}-${b.a}`)));
  const springs = [];
  const add = (i, k, stiffness, damping) => springs.push({ i, k, stiffness, damping, rest: distanceAtHome(i, k) });
  sk.bonds.forEach((b) => add(b.a, b.b, K_BOND, DAMP_ALONG));
  const seen = new Set();
  sk.atoms.forEach((atom) => {
    const around = atom.neighbours;
    for (let p = 0; p < around.length; p += 1) {
      for (let q = p + 1; q < around.length; q += 1) {
        const i = Math.min(around[p], around[q]);
        const k = Math.max(around[p], around[q]);
        const key = `${i}-${k}`;
        if (bonded.has(key) || seen.has(key)) continue;
        seen.add(key);
        add(i, k, K_ANGLE, DAMP_ALONG * 0.5);
      }
    }
  });
  sk.rings.forEach((ring) => {
    if (ring.length < 6) return;
    for (let p = 0; p < ring.length; p += 1) {
      const i = Math.min(ring[p], ring[(p + 3) % ring.length]);
      const k = Math.max(ring[p], ring[(p + 3) % ring.length]);
      const key = `${i}-${k}`;
      if (seen.has(key) || bonded.has(key)) continue;
      seen.add(key);
      add(i, k, K_BRACE, DAMP_ALONG * 0.4);
    }
  });

  // Halos: one growing circle per atom and side, eased towards a target.
  const halo = {
    r: new Float64Array(2 * n),
    o: new Float64Array(2 * n),
    tr: new Float64Array(2 * n),
    to: new Float64Array(2 * n),
    wait: new Float64Array(n)
  };

  const body = {
    n,
    pos,
    vel,
    home,
    halo,
    time: 0,
    speed: 1, // below 1 while the atoms assemble, so the entrance can be followed by eye
    quiet: 0, // seconds since anyone touched it
    grabbed: -1,
    aim: { x: 0, y: 0 },
    reach: REACH * sk.bondLength,

    // Start the atoms scattered around their places, so they spring together.
    scatter(amount = 1.15, seed = 7) {
      const random = lcg(seed);
      for (let i = 0; i < n; i += 1) {
        const angle = random() * Math.PI * 2;
        const radius = amount * sk.bondLength * (0.55 + random() * 0.9);
        pos[2 * i] = home[2 * i] + Math.cos(angle) * radius;
        pos[2 * i + 1] = home[2 * i + 1] + Math.sin(angle) * radius;
        vel[2 * i] = 0;
        vel[2 * i + 1] = 0;
      }
      body.quiet = 0;
      body.speed = 0.45;
    },

    // Back to rest at once.
    settle() {
      pos.set(home);
      vel.fill(0);
      body.grabbed = -1;
      body.quiet = SETTLE_AFTER + SETTLE_OVER;
      body.speed = 1;
    },

    grab(i, x, y) {
      body.grabbed = i;
      body.aim.x = x;
      body.aim.y = y;
      body.quiet = 0;
      body.speed = 1;
    },

    pull(x, y) {
      body.aim.x = x;
      body.aim.y = y;
      body.quiet = 0;
    },

    release() {
      body.grabbed = -1;
      body.quiet = 0;
    },

    // A passing pointer nudges the atoms it brushes, in proportion to how fast it moves.
    poke(x, y, vx, vy) {
      const radius = sk.bondLength * 0.9;
      for (let i = 0; i < n; i += 1) {
        if (i === body.grabbed) continue;
        const d = Math.hypot(pos[2 * i] - x, pos[2 * i + 1] - y);
        if (d > radius) continue;
        const weight = (1 - d / radius) ** 2 * 0.1;
        vel[2 * i] += vx * weight;
        vel[2 * i + 1] += vy * weight;
        body.quiet = 0;
      }
    },

    // Sets where each halo should be. `targets[i]` is null, or { side: 0 | 1, r, o, delay } (0 raises, 1 lowers).
    setHalos(targets) {
      for (let i = 0; i < n; i += 1) {
        const t = targets ? targets[i] : null;
        for (let side = 0; side < 2; side += 1) {
          const mine = t && t.side === side;
          halo.tr[2 * i + side] = mine ? t.r : 0;
          halo.to[2 * i + side] = mine ? t.o : 0;
        }
        halo.wait[i] = t ? t.delay ?? 0 : 0;
      }
    },

    // Jump the halos to their targets (reduced motion, or a molecule that was just swapped).
    snapHalos() {
      halo.r.set(halo.tr);
      halo.o.set(halo.to);
      halo.wait.fill(0);
    },

    // Advance by `dt` seconds. Returns true while anything is still moving.
    step(dt) {
      if (body.speed < 1) body.speed = Math.min(1, body.speed + dt * 0.7);
      const sim = dt * body.speed;
      const steps = Math.max(1, Math.min(10, Math.ceil(sim / SUBSTEP)));
      const h = sim / steps;
      if (body.grabbed < 0) body.quiet += dt;
      // Left alone for a moment, the tether to home tightens (and the damping with it) until nothing is tangled.
      const tighten = Math.min(1, Math.max(0, (body.quiet - SETTLE_AFTER) / SETTLE_OVER));
      const pull = K_HOME * (1 + 36 * tighten * tighten);
      const drag = DAMP * (1 + 2 * tighten);
      for (let s = 0; s < steps; s += 1) physics(h, pull, drag);
      body.time += dt;
      return easeHalos(dt) || busy();
    }
  };

  const ax = new Float64Array(2 * n);

  function physics(h, tether, damp) {
    const grabbed = body.grabbed;
    ax.fill(0);
    for (const sp of springs) {
      const { i, k, stiffness, damping, rest } = sp;
      const dx = pos[2 * k] - pos[2 * i];
      const dy = pos[2 * k + 1] - pos[2 * i + 1];
      const d = Math.hypot(dx, dy) || 1e-6;
      const ux = dx / d;
      const uy = dy / d;
      const along = (vel[2 * k] - vel[2 * i]) * ux + (vel[2 * k + 1] - vel[2 * i + 1]) * uy;
      const force = stiffness * (d - rest) + damping * along;
      ax[2 * i] += force * ux;
      ax[2 * i + 1] += force * uy;
      ax[2 * k] -= force * ux;
      ax[2 * k + 1] -= force * uy;
    }
    const decay = Math.exp(-damp * h);
    for (let i = 0; i < n; i += 1) {
      if (i === grabbed) continue;
      ax[2 * i] -= tether * (pos[2 * i] - home[2 * i]);
      ax[2 * i + 1] -= tether * (pos[2 * i + 1] - home[2 * i + 1]);
      vel[2 * i] = (vel[2 * i] + ax[2 * i] * h) * decay;
      vel[2 * i + 1] = (vel[2 * i + 1] + ax[2 * i + 1] * h) * decay;
      pos[2 * i] += vel[2 * i] * h;
      pos[2 * i + 1] += vel[2 * i + 1] * h;
    }
    if (grabbed >= 0) {
      // The grabbed atom follows the pointer, but never farther than `reach` from where it belongs.
      let tx = body.aim.x - home[2 * grabbed];
      let ty = body.aim.y - home[2 * grabbed + 1];
      const far = Math.hypot(tx, ty);
      if (far > body.reach) {
        tx *= body.reach / far;
        ty *= body.reach / far;
      }
      const gx = home[2 * grabbed] + tx;
      const gy = home[2 * grabbed + 1] + ty;
      const mix = 1 - Math.exp(-FOLLOW * h);
      const nx = pos[2 * grabbed] + (gx - pos[2 * grabbed]) * mix;
      const ny = pos[2 * grabbed + 1] + (gy - pos[2 * grabbed + 1]) * mix;
      vel[2 * grabbed] = (nx - pos[2 * grabbed]) / h;
      vel[2 * grabbed + 1] = (ny - pos[2 * grabbed + 1]) / h;
      pos[2 * grabbed] = nx;
      pos[2 * grabbed + 1] = ny;
    }
  }

  function easeHalos(dt) {
    let moving = false;
    const mix = 1 - Math.exp(-HALO_RATE * dt);
    for (let i = 0; i < n; i += 1) {
      if (halo.wait[i] > 0) {
        halo.wait[i] -= dt;
        moving = true;
        continue;
      }
      for (let side = 0; side < 2; side += 1) {
        const k = 2 * i + side;
        const dr = halo.tr[k] - halo.r[k];
        const dop = halo.to[k] - halo.o[k];
        if (Math.abs(dr) > 0.02 || Math.abs(dop) > 0.002) {
          halo.r[k] += dr * mix;
          halo.o[k] += dop * mix;
          moving = true;
        } else {
          halo.r[k] = halo.tr[k];
          halo.o[k] = halo.to[k];
        }
      }
    }
    return moving;
  }

  function busy() {
    if (body.grabbed >= 0) return true;
    for (let i = 0; i < 2 * n; i += 1) {
      if (Math.abs(vel[i]) > 0.35 || Math.abs(pos[i] - home[i]) > 0.06) return true;
    }
    return false;
  }

  return body;
}
