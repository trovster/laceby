// A closed pitched roof clipped to the measured footprint. Heights are fractions
// of the rise above the wall; the Pocket City adapter supplies colours and metres.
const roofArea = ring => ring.reduce((s, a, i) => { const b = ring[(i + 1) % ring.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
const roofInside = (p, ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
};

export function footprintRoofGeometry(footprint, frame) {
  const ring = roofArea(footprint) < 0 ? [...footprint].reverse() : footprint;
  const length = Math.hypot(...frame.ax), ax = frame.ax.map(v => v / length), normal = [-ax[1], ax[0]], half = frame.W / 2;
  const across = p => (p[0] - frame.c[0]) * normal[0] + (p[1] - frame.c[1]) * normal[1];
  const along = p => (p[0] - frame.c[0]) * ax[0] + (p[1] - frame.c[1]) * ax[1];
  const top = p => [p[0], p[1], Math.max(0, Math.min(1, 1 - Math.abs(across(p)) / half))];
  const clip = sign => {
    const out = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], da = sign * across(a), db = sign * across(b);
      if (da >= -1e-8) out.push(a);
      if ((da > 1e-8 && db < -1e-8) || (da < -1e-8 && db > 1e-8)) {
        const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return out;
  };
  const fascias = [], crossings = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], da = across(a), db = across(b), edge = [a];
    if (Math.abs(da) < 1e-7) crossings.push(a);
    if (da * db < -1e-12) {
      const t = da / (da - db), p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      edge.push(p); crossings.push(p);
    }
    edge.push(b);
    for (let j = 0; j < edge.length - 1; j++) {
      const p = edge[j], q = edge[j + 1], P = top(p), Q = top(q);
      if (P[2] + Q[2] > 1e-8) fascias.push([[...p, 0], [...q, 0], Q, P]);
    }
  }
  crossings.sort((a, b) => along(a) - along(b));
  const unique = crossings.filter((p, i) => !i || Math.hypot(p[0] - crossings[i - 1][0], p[1] - crossings[i - 1][1]) > 1e-6), ridge = [];
  for (let i = 0; i < unique.length - 1; i++) {
    const a = unique[i], b = unique[i + 1];
    if (roofInside([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ring)) ridge.push([[...a, 1], [...b, 1]]);
  }
  // A ridge can cut a U-shaped footprint into several separate pieces. Trace
  // those pieces independently instead of linking them across the empty notch.
  const components = sign => {
    const edges = [], key = p => p.map(v => Math.round(v * 1e6)).join(',');
    const add = (a, b) => { if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-7) edges.push({ a, b, used: false }); };
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], da = sign * across(a), db = sign * across(b);
      if (Math.abs(da) < 1e-8 && Math.abs(db) < 1e-8) continue;
      if (da >= -1e-8 && db >= -1e-8) add(a, b);
      else if (da * db < 0) {
        const t = da / (da - db), p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        if (da > 0) add(a, p); else add(p, b);
      }
    }
    for (let i = 0; i < unique.length - 1; i++) {
      const a = unique[i], b = unique[i + 1], mid = [(a[0] + b[0]) / 2 + normal[0] * sign * 1e-5, (a[1] + b[1]) / 2 + normal[1] * sign * 1e-5];
      if (roofInside(mid, ring)) { if (sign > 0) add(a, b); else add(b, a); }
    }
    const outgoing = new Map();
    for (const edge of edges) { const k = key(edge.a); if (!outgoing.has(k)) outgoing.set(k, []); outgoing.get(k).push(edge); }
    const pieces = [];
    for (const first of edges) {
      if (first.used) continue;
      const polygon = []; let edge = first, closed = false;
      for (let guard = 0; guard <= edges.length; guard++) {
        edge.used = true; polygon.push(edge.a);
        if (key(edge.b) === key(first.a)) { closed = true; break; }
        const next = (outgoing.get(key(edge.b)) || []).filter(e => !e.used);
        if (!next.length) break;
        const dx = edge.b[0] - edge.a[0], dy = edge.b[1] - edge.a[1];
        next.sort((a, b) => Math.atan2(dx * (b.b[1] - b.a[1]) - dy * (b.b[0] - b.a[0]), dx * (b.b[0] - b.a[0]) + dy * (b.b[1] - b.a[1])) -
          Math.atan2(dx * (a.b[1] - a.a[1]) - dy * (a.b[0] - a.a[0]), dx * (a.b[0] - a.a[0]) + dy * (a.b[1] - a.a[1])));
        edge = next[0];
      }
      if (!closed) return [clip(sign)];
      if (polygon.length >= 3 && Math.abs(roofArea(polygon)) > 1e-7) pieces.push(polygon);
    }
    const expected = Math.abs(roofArea(clip(sign))), covered = pieces.reduce((sum, p) => sum + Math.abs(roofArea(p)), 0);
    return pieces.length && Math.abs(expected - covered) < 1e-5 ? pieces : [clip(sign)];
  };
  const slopes = [1, -1].flatMap(sign => unique.length > 2 ? components(sign) : [clip(sign)])
    .filter(r => r.length >= 3 && Math.abs(roofArea(r)) > 1e-7).map(r => r.map(top));
  return { slopes, fascias, ridge };
}
