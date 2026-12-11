// Installed before the kit builds its model list; the original kit stays intact.
const kitRidgeFrame = ridgeFrame, kitRoofKind = roofKind, kitPitchedRoof = pitchedRoof;
ridgeFrame = function(b, st) { return b.roofFrame && st.ridge !== 'short' ? b.roofFrame : kitRidgeFrame(b, st); };
roofKind = function(b, st) {
  const frame = ridgeFrame(b, st);
  if (b.footprintRoof && st.roof === 'gabled' && frame.W >= 2.5 && frame.W <= (st.maxSpan || 22)) return 'gabled';
  return kitRoofKind(b, st);
};
pitchedRoof = function(b, st, wall, rise, kind, col) {
  if (!b.footprintRoof || kind !== 'gabled') return kitPitchedRoof(b, st, wall, rise, kind, col);
  const geometry = footprintRoofGeometry(b.ring, ridgeFrame(b, st));
  if (b.roofGroup) col = pickOf(st.roofColour, b.roofGroup + 'r');
  b.roofCol = col;
  const actual = p => [p[0], p[1], wall + p[2] * rise];
  const planes = [...geometry.slopes.map(p => ({ p, wall: false })), ...geometry.fascias.map(p => ({ p, wall: true }))]
    .map(q => { const p = q.p.map(actual); return { ...q, p, n: vNewell(p), at: avg(p) }; });
  const wallColour = pickOf(st.wall, b.id);
  return () => {
    const roofColour = SEASON.snow ? snowy(col, .82) : col;
    return planes.filter(q => vis(q.n)).sort((a, b) => depthOf(a.at) - depthOf(b.at))
      .map(q => shape(q.p, tone(q.n, soft(q.wall ? wallColour : roofColour)), q.wall ? .6 : 0)).join('') +
      geometry.ridge.map(([a, b]) => edge(actual(a), actual(b), mix(roofColour, '#3a3742', .4), .16)).join('');
  };
};
