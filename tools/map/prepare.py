#!/usr/bin/env python3
"""Pocket City authoring pipeline -> village-only, spatially chunked runtime data.

  python3 tools/map/prepare.py [--fetch]

Requires Shapely. Ordinary builds use committed public/map assets; no live map API is needed.
The unmodified Pocket City scripts own projection, footprints, roads, pavements and green space.
This adapter selects Laceby and its bypass connections, simplifies detail and partitions the scene.
"""
import argparse
import copy
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys

from shapely.geometry import Point, Polygon, LineString, box
from shapely.ops import unary_union, nearest_points, linemerge
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / 'pocket-city/work'
SCRIPTS = ROOT / 'vendor/pocket-city/scripts'
OUT = ROOT / 'public/map'
LAT, LON, SIZE, CELL = 53.5442, -0.1735, 2400, 180
# Main village fabric and its connected northern playing-field edge. The three
# detached parcels formerly included here sit outside Laceby's continuous settlement.
RESIDENTIAL = {30750761, 1360418024, 431440825, 1424086920}
CHURCH, SCHOOL, LIBRARY = 'w670995796', 'w404269374', 'w404269380'
LEGION, BMW_BUILDINGS = 'w1188508588', ('w1362621660', 'w1362682698')
ROOKERY, ROOKERY_ACCESS = 1362618498, 734744047
RED_HOUSES = ('w1362625443', 'w1362625444')
FARM_BLOCK = (1341604658, 1341604659, 1341604660, 1423891327, 1423891328, 1423891329,
              1362922958, 1362922959, 1362922960, 1362922961, 1362922962, 1362922963,
              1362922964, 1567763502)
WEST_REMOVALS = (159340432, 1360208227, 1362629682, 1422844114, 1362633134, 1362633135, 1362633136,
                 1362633137, 1362633138, 1362633139, 1422844116, 1422844117, 1422844122,
                 1422844121, 1422844112, 697221859, 697221860, 159340437, 851502194,
                 851502199, 851502184)
# The two large blocks and their adjoining houses west of Cooper Lane. Remove
# buildings only: the lane itself remains part of the village road network.
COOPER_REMOVALS = {f'w{id_}' for id_ in range(1332423492, 1332423502)}


def write(file, value):
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n')


def run(script, *args):
    subprocess.run([sys.executable, '-I', str(SCRIPTS / script), *map(str, args)], check=True, cwd=ROOT)


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('--fetch', action='store_true')
    opts = args.parse_args()
    WORK.mkdir(parents=True, exist_ok=True)
    if opts.fetch or not (WORK / 'osm.json').exists():
        run('fetch_osm.py', '--lat', LAT, '--lon', LON, '--size', SIZE, '--out', WORK / 'osm.json')
    osm = json.loads((WORK / 'osm.json').read_text())
    ways = {e['id']: e for e in osm['elements'] if e['type'] == 'way'}
    # The western junction is the edge of this atlas. Omit the A46 continuing
    # west and the A18 south arm; replace the paired northwest approach with
    # one short, simplified connection following the same mapped road.
    omitted_roads = {22381724, 74371346, 309318888, 74371350, 309314578, 309318896,
                     153482335, 309318891, 309318892, 309318893, 309318894, 309318895,
                     309318898, 309318902, 309318903, 309318904, 759512872, 809048583,
                     851502197, 851502200, 159340435, 159340436, 696220334, 756216062,
                     851502188, 765277165, 774903165, 809048585,
                     83290045, 1290946578, 586063896, 586063897}
    osm = copy.deepcopy(osm)
    osm['elements'] = [e for e in osm['elements'] if not (e['type'] == 'way' and e['id'] in omitted_roads)]
    approach = next(e for e in osm['elements'] if e['type'] == 'way' and e['id'] == 120880884)
    approach['geometry'] = [{'lat': lat, 'lon': lon} for lat, lon in
                            [(53.5357274, -0.1805839), (53.53596, -0.18104), (53.53635, -0.18165)]]
    approach['tags'] = {'highway': 'trunk', 'ref': 'A18', 'name': 'Barton Street', 'width': '7'}
    caistor_road = next(e for e in osm['elements'] if e['type'] == 'way' and e['id'] == 309314582)
    caistor_road['geometry'].append({'lat': 53.535806, 'lon': -0.180739})
    ways = {e['id']: e for e in osm['elements'] if e['type'] == 'way'}
    write(WORK / 'osm-village.json', osm)
    run('plot.py', '--osm', WORK / 'osm-village.json', '--lat', LAT, '--lon', LON, '--size', SIZE,
        '--rotate', 'north', '--slide', 0, '--keep', "Margaret;Stanford;Community Library", '--out', WORK / 'village-plot.json')
    run('prep.py', '--osm', WORK / 'osm-village.json', '--plot', WORK / 'village-plot.json',
        '--drive', 'left', '--out', WORK / 'village-scene.json')
    scene = json.loads((WORK / 'village-scene.json').read_text())
    meta = scene['meta']
    kx, ky = 111320 * math.cos(math.radians(meta['lat'])), 110574

    def xy(lat, lon):
        return ((lon - meta['lon']) * kx, (lat - meta['lat']) * ky)

    def geom(e):
        pts = [xy(g['lat'], g['lon']) for g in e.get('geometry', [])]
        return Polygon(pts).buffer(0) if len(pts) >= 4 else Polygon()

    def rings(g):
        result = []
        for p in ([g] if g.geom_type == 'Polygon' else getattr(g, 'geoms', [])):
            if p.geom_type != 'Polygon' or p.area < .1:
                continue
            p = p.simplify(.3, preserve_topology=True)
            result.append([[[round(x, 2), round(y, 2)] for x, y in list(r.coords)[:-1]]
                           for r in [p.exterior, *p.interiors]])
        return result

    def roof_frame(p):
        rectangle = p.minimum_rotated_rectangle
        coords = list(rectangle.exterior.coords)[:-1]
        a, b = max(zip(coords, coords[1:] + coords[:1]), key=lambda edge: Point(edge[0]).distance(Point(edge[1])))
        length = Point(a).distance(Point(b))
        axis = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
        if axis[0] < 0 or abs(axis[0]) < 1e-8 and axis[1] < 0:
            axis = [-v for v in axis]
        return {'c': [round(v, 4) for v in rectangle.centroid.coords[0]], 'ax': [round(v, 9) for v in axis],
                'L': round(length, 4), 'W': round(rectangle.area / length, 4), 'fill': round(p.area / rectangle.area, 6)}

    selected = [geom(ways[id_]) for id_ in RESIDENTIAL if id_ in ways]
    for id_ in (404269378, 404269377):  # school campus and recreation ground, including all sports facilities
        selected.append(geom(ways[id_]))
    # Preserve the northern allotments and gardens as part of the settlement's edge.
    if 563030958 in ways:
        selected.append(geom(ways[563030958]))
    village = unary_union(selected).buffer(28).buffer(-8).simplify(2)
    # Keep the village stretch of Main Road (A18), without following it north into Aylesby.
    main_road = [LineString([xy(g['lat'], g['lon']) for g in e['geometry']])
                 for e in ways.values() if e.get('tags', {}).get('ref') == 'A18' and len(e.get('geometry', [])) > 1]
    if main_road:
        junction = Point(*xy(53.5355, -0.18025))
        approach = min(main_road, key=lambda line: line.distance(Point(*xy(53.5365, -0.1810))))
        connection = approach.intersection(junction.buffer(190)).buffer(9)
        village = unary_union([village, connection]).buffer(5).buffer(-5)
    bypass = [LineString([xy(g['lat'], g['lon']) for g in e['geometry']])
              for e in ways.values() if e.get('tags', {}).get('ref') == 'A46' and len(e.get('geometry', [])) > 1]
    # The residential outline crosses the bypass in places: keep only its village side.
    def north_of_bypass(p):
        ys = []
        for line in bypass:
            coords = list(line.coords)
            for (ax, ay), (bx, by) in zip(coords, coords[1:]):
                if min(ax, bx) <= p.x <= max(ax, bx) and abs(bx - ax) > .01:
                    ys.append(ay + (by - ay) * (p.x - ax) / (bx - ax))
        return not ys or p.y > max(ys)
    parts = [village] if village.geom_type == 'Polygon' else list(village.geoms)
    village = unary_union([p for p in parts if p.area > 150 and north_of_bypass(p.representative_point())])
    # Carry the complete Grimsby Road/A46 street corridor from the western
    # A18 junction, through Laceby and east to the BMW dealership.
    # Clip to Laceby's western A18 junction and the eastern BMW junction; the
    # raw extract continues along the A46 to Cottagers Plot, outside this view.
    corridor_clip = box(*xy(53.533, -0.1818), *xy(53.550, -0.1584))
    corridor = []
    for e in ways.values():
        t = e.get('tags', {})
        if (t.get('ref') == 'A46' or t.get('name') in ('Grimsby Road', 'Caistor Road') or t.get('highway') == 'trunk_link') and len(e.get('geometry', [])) > 1:
            line = LineString([xy(g['lat'], g['lon']) for g in e['geometry']]).intersection(corridor_clip)
            if t.get('highway') == 'trunk_link':
                line = line.intersection(Point(*xy(53.5355, -0.18025)).buffer(110))
            corridor.append(line)
    corridor = [line for line in corridor if not line.is_empty and line.length > 1]
    if corridor:
        village = unary_union([village, unary_union(corridor).buffer(24)])
    # The stream-side service road and Rookery House are mapped OSM features;
    # extend the village outline just enough to include their entrance and footprint.
    rookery_line = LineString([xy(g['lat'], g['lon']) for g in ways[ROOKERY_ACCESS]['geometry']])
    rookery_footprint = geom(ways[ROOKERY])
    village = unary_union([village, rookery_line.buffer(9), rookery_footprint.buffer(10)])
    # Both connected BMW showroom footprints belong to the same highlighted site.
    bmw_site = unary_union([geom(ways[int(id_[1:])]) for id_ in BMW_BUILDINGS]).convex_hull.buffer(12)
    red_houses_site = unary_union([geom(ways[int(id_[1:])]) for id_ in RED_HOUSES]).convex_hull.buffer(12)
    village = unary_union([village, bmw_site, red_houses_site])
    # Do not carry the small farm cluster into the render buffer at the edge.
    farm_zone = unary_union([geom(ways[id_]) for id_ in FARM_BLOCK if id_ in ways]).buffer(24)
    west_parts = [geom(ways[id_]) for id_ in WEST_REMOVALS if id_ in ways]
    # Remove the entire small pocket beside the junction, including its
    # cottages and outbuildings, while retaining the main Caistor Road frontage.
    western_properties = [e for e in ways.values() if e.get('tags', {}).get('building') and
                          geom(e).area > 0 and geom(e).centroid.x < xy(53.5373, -0.17885)[0] and
                          geom(e).centroid.y < xy(53.5373, -0.17885)[1]]
    west_parts.extend(geom(e) for e in western_properties)
    west_zone = unary_union(west_parts).buffer(7)
    if 697221859 in ways:
        west_zone = unary_union([west_zone, geom(ways[697221859]).buffer(30)])
    village = village.difference(farm_zone).difference(west_zone)
    # Remove any small detached remnant left by the source residential outline.
    # The mapped village plus the connected A46/Caistor Road corridor is the sole
    # continuous component needed for the scene.
    parts = [village] if village.geom_type == 'Polygon' else list(village.geoms)
    village = unary_union([p for p in parts if p.area > 8000])
    # Clip all ground south of the southern A46 carriageway. A narrow road mask
    # retains the two mapped carriageways and the western junction itself.
    a46 = [LineString([xy(g['lat'], g['lon']) for g in e['geometry']]).intersection(corridor_clip)
           for e in ways.values() if e.get('tags', {}).get('ref') == 'A46' and len(e.get('geometry', [])) > 1]
    a46 = [line for line in a46 if not line.is_empty and line.length > 1]
    a46_union = unary_union(a46)
    xmin, ymin, xmax, ymax = corridor_clip.bounds
    profile = []
    for x in [xmin + i * 5 for i in range(math.ceil((xmax - xmin) / 5) + 1)]:
        vertical = LineString([(x, ymin - 200), (x, ymax + 200)])
        hit = a46_union.intersection(vertical)
        ys = []
        def add_y(g):
            if g.geom_type == 'Point': ys.append(g.y)
            elif hasattr(g, 'geoms'):
                for q in g.geoms: add_y(q)
            elif g.geom_type in ('LineString', 'LinearRing'):
                ys.extend(c[1] for c in g.coords)
        add_y(hit)
        if ys:
            profile.append((x, min(ys) - 4))
    if len(profile) >= 2:
        south_limit = Polygon(profile + [(profile[-1][0], ymin - 500), (profile[0][0], ymin - 500)])
    else:
        south_limit = Polygon()
    road_mask = a46_union.buffer(4)
    junction_coords = [xy(g['lat'], g['lon']) for id_ in (309318889, 309318890)
                       for g in ways[id_]['geometry']]
    junction_island = Polygon(junction_coords).buffer(0).buffer(-4)
    junction_surface = LineString(junction_coords).buffer(9)
    caistor = unary_union([LineString([xy(g['lat'], g['lon']) for g in e['geometry']])
                          for e in ways.values() if e.get('tags', {}).get('name') == 'Caistor Road']).buffer(6)
    northwest_approach = LineString([xy(g['lat'], g['lon']) for g in ways[120880884]['geometry']]).buffer(6)
    crop = box(*corridor_clip.bounds)
    village = village.intersection(crop).difference(south_limit).difference(farm_zone)
    village = unary_union([village, junction_surface, junction_island, caistor.intersection(crop), northwest_approach])
    support = village.buffer(65).intersection(crop).difference(south_limit).difference(farm_zone).difference(west_zone)
    support = unary_union([support, road_mask.intersection(crop), junction_surface, caistor.intersection(crop), northwest_approach])
    object_support = support.difference(south_limit).difference(farm_zone)
    building_support = village.buffer(4).difference(south_limit).difference(farm_zone).difference(west_zone)

    buildings = []
    for b in scene['buildings']:
        t = ways.get(int(b['id'][1:].split('.')[0]), {}).get('tags', {})
        # OSM incorrectly tags the two open sports courts as buildings.
        if b['id'] in COOPER_REMOVALS or t.get('leisure') == 'pitch' or not building_support.covers(Point(b['obb']['c'])):
            continue
        p = Polygon(b['ring']).simplify(.55, preserve_topology=True)
        if p.area < 5:
            continue
        b['ring'] = rings(p)[0][0]
        if (t.get('building') in ('house', 'residential', 'detached', 'semidetached_house', 'terrace', 'bungalow', 'apartments', 'yes')
                and not any(t.get(k) for k in ('amenity', 'shop', 'office', 'industrial', 'tourism')) and (p.area < 450 or t.get('building') == 'apartments')):
            b['footprintRoof'] = True
            b['obb'] = roof_frame(Polygon(b['ring']))
        if b['id'] not in (CHURCH, SCHOOL, LIBRARY):
            b.pop('n', None)
            b.pop('famous', None)
        buildings.append(b)
    # Attached houses share the same ridge frame where their combined footprint
    # forms a simple row. Their measured wall footprints remain separate.
    houses = [b for b in buildings if b.get('footprintRoof') and 40 <= Polygon(b['ring']).area < 450]
    polygons = [Polygon(b['ring']) for b in houses]
    tree = STRtree(polygons)
    parents = list(range(len(houses)))
    def root(i):
        while parents[i] != i:
            parents[i] = parents[parents[i]]
            i = parents[i]
        return i
    for i, p in enumerate(polygons):
        for j in tree.query(p):
            j = int(j)
            if j <= i or (houses[i]['type'] == 'bungalow') != (houses[j]['type'] == 'bungalow'):
                continue
            if p.boundary.intersection(polygons[j].boundary).length >= 1.5:
                parents[root(j)] = root(i)
    groups = {}
    for i in range(len(houses)):
        groups.setdefault(root(i), []).append(i)
    for indices in groups.values():
        if len(indices) < 2:
            continue
        joined = unary_union([polygons[i] for i in indices])
        frame = roof_frame(joined)
        if frame['fill'] < .86 or frame['W'] > 18:
            continue
        group_id = min(houses[i]['id'] for i in indices)
        for i in indices:
            houses[i]['roofFrame'], houses[i]['roofGroup'] = frame, group_id
    scene['buildings'] = buildings
    for id_, kind in ((404269378, 'school grounds'), (1362637383, 'churchyard'), (404269379, 'cemetery')):
        if id_ in ways:
            scene['lawns'].extend({'kind': kind, 'r': r} for r in rings(geom(ways[id_])))

    # Keep mapped trees and thin illustrative woodland infill to one tree per 9m cell.
    occupied, trees = set(), []
    for tree in scene['trees']:
        p = Point(tree[:2])
        cell = (int(tree[0] // 9), int(tree[1] // 9))
        if object_support.covers(p) and cell not in occupied:
            occupied.add(cell)
            trees.append(tree)
    scene['trees'] = trees
    # A sparse, deterministic garden canopy fills unmapped domestic planting. Positions/species are illustrative.
    building_union = unary_union([Polygon(b['ring']) for b in buildings])
    road_union = unary_union([Polygon(r[0], r[1:]).buffer(0) for r in scene['roads']])
    for b in buildings:
        seed = int(b['id'][1:].split('.')[0])
        if seed % 3 or b['type'] in ('school', 'church', 'service', 'garage', 'garages') or Polygon(b['ring']).area > 240:
            continue
        o = b['obb']; ax = o['ax']; nx = [-ax[1], ax[0]]
        for sign in (1, -1):
            p = Point(o['c'][0] + nx[0] * sign * (o['W'] / 2 + 4), o['c'][1] + nx[1] * sign * (o['W'] / 2 + 4))
            cell = (int(p.x // 9), int(p.y // 9))
            if cell in occupied or not object_support.buffer(-5).covers(p) or building_union.distance(p) < 2.5 or road_union.distance(p) < 2.5:
                continue
            occupied.add(cell)
            trees.append([round(p.x, 2), round(p.y, 2), -2, str(5 + seed % 3), 'Illustrative garden tree'])
            break

    extras = []
    for e in ways.values():
        t = e.get('tags', {})
        if t.get('leisure') not in ('pitch', 'playground') or e['id'] in (1362650042, 1362650043):
            continue
        p = geom(e)
        if p.is_empty or not village.covers(p.centroid):
            continue
        extras.append({'id': f"w{e['id']}", 'kind': t.get('sport', t.get('leisure')), 'ring': rings(p)[0][0]})
    courts = unary_union([geom(ways[id_]) for id_ in (1362650042, 1362650043)]).minimum_rotated_rectangle
    frame = roof_frame(courts)
    # The two courts run north-south, with their shared apron spanning east-west.
    north_axis = frame['ax'] if abs(frame['ax'][1]) > abs(frame['ax'][0]) else [-frame['ax'][1], frame['ax'][0]]
    if north_axis[1] < 0:
        north_axis = [-v for v in north_axis]
    east_axis = [north_axis[1], -north_axis[0]]
    width, length = (frame['W'], frame['L']) if abs(frame['ax'][1]) > abs(frame['ax'][0]) else (frame['L'], frame['W'])
    court_ring = [[round(frame['c'][0] + east_axis[0] * s + north_axis[0] * t, 2),
                   round(frame['c'][1] + east_axis[1] * s + north_axis[1] * t, 2)]
                  for s, t in [(-width/2, -length/2), (width/2, -length/2), (width/2, length/2), (-width/2, length/2)]]
    extras.append({'id': 'butt-lane-tennis', 'kind': 'tennis-pair', 'ring': court_ring})
    # Retain the 90 m north-south length, with the requested 50 m east-west width.
    field = geom(ways[404269377])
    field_center = field.centroid
    football_ring = [[169.2, 356.2], [219.2, 356.2], [219.2, 446.2], [169.2, 446.2]]
    assert field.buffer(-5).covers(Polygon(football_ring)), 'Football pitch must fit the recreation ground.'
    extras.append({'id': 'illustrative-football', 'kind': 'soccer', 'ring': football_ring})
    scene['extras'] = extras
    # Mapped nine-space forecourt beside the village-centre junction. Street furniture is illustrative.
    square = geom(ways[1566952126])
    trees[:] = [t for t in trees if not square.covers(Point(t[:2]))]
    extras.append({'id': 'village-square', 'kind': 'square', 'ring': rings(square)[0][0]})
    for i, line in enumerate(scene['centerlines']):
        line['id'] = f'road-{i}'
    scene['markings'] = [{'id': f'crossing-{i}', 'p': p} for i, p in enumerate(scene['markings'])]
    scene['pois'] = [{**p, 'id': f'poi-{i}'} for i, p in enumerate(scene['pois']) if not square.covers(Point(p['x'], p['y']))]

    # Authoring preview (with the same kit) uses the corrected, full village scene.
    for name in ('roads', 'walk', 'paths', 'water'):
        scene[name] = [rs for group in scene[name] for rs in rings(Polygon(group[0], group[1:]).buffer(0).intersection(support))]
    scene['lawns'] = [{**l, 'r': r} for l in scene['lawns']
                      for r in rings(Polygon(l['r'][0], l['r'][1:]).buffer(0).intersection(object_support))]
    # The junction remains a complete roundabout at the trimmed village edge.
    scene['lawns'].extend({'kind': 'roundabout island', 'r': r} for r in rings(junction_island))
    # Centerlines can extend well beyond a tile in the raw extract. Keep only
    # their part inside the scene support before chunking so roads cannot leak past it.
    clipped_lines = []
    for line in scene['centerlines']:
        clipped = LineString(line['p']).intersection(support)
        pieces = [clipped] if clipped.geom_type == 'LineString' else list(getattr(clipped, 'geoms', []))
        for piece in pieces:
            if piece.geom_type == 'LineString' and piece.length > 1:
                clipped_lines.append({**line, 'p': [[round(x, 2), round(y, 2)] for x, y in piece.coords]})
    scene['centerlines'] = clipped_lines
    scene['markings'] = [p for p in scene['markings'] if len(p['p']) > 1 and LineString(p['p']).intersects(support)]
    scene['pois'] = [p for p in scene['pois'] if object_support.covers(Point(p['x'], p['y']))]
    # Short illustrative links from mapped house footprints to a nearby local
    # road surface. Mapped OSM driveways already appear in the road layer and win
    # whenever one reaches the house; synthetic links are kept under 25 m.
    local_roads = unary_union([Polygon(r[0], r[1:]).buffer(0) for r in scene['roads']])
    local_roads = local_roads.difference(a46_union.buffer(22))
    stream_water_parts = [Polygon(r[0], r[1:]).buffer(0) for r in scene['water']]
    stream_water_parts += [LineString([xy(g['lat'], g['lon']) for g in e['geometry']]).buffer(2)
                           for e in ways.values() if e.get('tags', {}).get('waterway')
                           and len(e.get('geometry', [])) > 1]
    stream_water = unary_union(stream_water_parts) if stream_water_parts else Polygon()
    mapped_driveways = [LineString([xy(g['lat'], g['lon']) for g in e['geometry']])
                        for e in ways.values() if e.get('tags', {}).get('highway') == 'service'
                        and e.get('tags', {}).get('service') in ('driveway', None)
                        and len(e.get('geometry', [])) > 1]
    residential_houses = []
    for b in buildings:
        t = ways.get(int(b['id'][1:].split('.')[0]), {}).get('tags', {})
        kind = t.get('building', b.get('type', ''))
        if kind not in ('house', 'residential', 'detached', 'semidetached_house', 'terrace', 'bungalow', 'yes'):
            continue
        if any(t.get(k) for k in ('amenity', 'shop', 'office', 'industrial', 'tourism')) or Polygon(b['ring']).area > 360:
            continue
        residential_houses.append((b, Polygon(b['ring'])))
    other_buildings = unary_union([p for b, p in residential_houses])
    mapped_house_count = 0
    added_driveways = 0
    for b, house in residential_houses:
        if any(line.distance(house) <= 4.5 for line in mapped_driveways):
            mapped_house_count += 1
            continue
        if local_roads.is_empty:
            continue
        house_point, road_point = nearest_points(house, local_roads)
        distance = house_point.distance(road_point)
        if distance < 3 or distance > (45 if b['id'] in RED_HOUSES else 25):
            continue
        drive = LineString([house_point.coords[0], road_point.coords[0]])
        lane = drive.buffer(1.4, cap_style=2, join_style=2)
        other = other_buildings.difference(house)
        if lane.intersection(other).area > .5 or lane.intersects(stream_water.buffer(1)):
            continue
        mapped_tree_block = any(drive.distance(Point(t[:2])) < 2.6 and (t[4] if len(t) > 4 else '') != 'Illustrative garden tree' for t in trees)
        if mapped_tree_block:
            continue
        trees[:] = [t for t in trees if not ((t[4] if len(t) > 4 else '') == 'Illustrative garden tree' and drive.distance(Point(t[:2])) < 2.6)]
        for rs in rings(lane):
            scene['roads'].append(rs)
        added_driveways += 1
    scene['driveway_counts'] = {'mapped': mapped_house_count, 'illustrative': added_driveways}
    scene['routes'], scene['furniture'], scene['boats'] = [], [], []
    # The standalone skill expects raw crossing point arrays; chunk records retain IDs for deduplication.
    write(WORK / 'village.json', {**scene, 'markings': [m['p'] for m in scene['markings']]})

    def bcenter(id_):
        return next(b['obb']['c'] for b in buildings if b['id'] == id_)
    def at(lat, lon):
        return [round(v, 2) for v in xy(lat, lon)]
    bmw_centres = [b['obb']['c'] for b in buildings if b['id'] in BMW_BUILDINGS]
    landmarks = [
        {'id': 'church', 'name': 'St Margaret’s Church', 'short': 'The church', 'at': bcenter(CHURCH), 'zoom': 5.4, 'height': 21},
        {'id': 'fields', 'name': 'Butt Lane playing fields', 'short': 'Playing fields', 'at': [round(field_center.x, 2), round(field_center.y, 2)], 'zoom': 3.6, 'height': 0},
        {'id': 'school', 'name': 'Stanford school', 'short': 'School & library', 'at': bcenter(SCHOOL), 'zoom': 5.4, 'height': 6},
        {'id': 'library', 'name': 'Stanford Centre & library', 'short': 'Library', 'at': bcenter(LIBRARY), 'zoom': 5.4, 'height': 4},
        {'id': 'square', 'name': 'The village square', 'short': 'Village square', 'at': [round(square.centroid.x, 2), round(square.centroid.y, 2)], 'zoom': 5.4, 'height': 0},
        {'id': 'mulberries', 'name': 'The Mulberries', 'short': 'The Mulberries', 'group': 'estate', 'at': at(53.5481464, -0.1676787), 'zoom': 4.2, 'height': 0},
        {'id': 'bishops', 'name': 'Bishops Grange', 'short': 'Bishops Grange', 'group': 'estate', 'at': [round(geom(ways[1424086920]).centroid.x, 2), round(geom(ways[1424086920]).centroid.y, 2)], 'zoom': 4.2, 'height': 0},
        {'id': 'fieldhead', 'name': 'Levesbi Park', 'short': 'Levesbi Park', 'group': 'estate', 'at': at(53.539618, -0.176711), 'zoom': 4.2, 'height': 0},
        {'id': 'allotments', 'name': 'Laceby Allotments', 'short': 'Laceby Allotments', 'group': 'green', 'at': [round(geom(ways[563030958]).centroid.x, 2), round(geom(ways[563030958]).centroid.y, 2)], 'zoom': 3.8, 'height': 0},
        {'id': 'legion', 'name': 'The Royal British Legion', 'short': 'British Legion', 'at': bcenter(LEGION), 'zoom': 5.1, 'height': 5},
        {'id': 'bmw', 'name': 'Marshall BMW Grimsby', 'short': 'BMW garage', 'at': [round(sum(c[i] for c in bmw_centres) / len(bmw_centres), 2) for i in (0, 1)], 'zoom': 4.8, 'height': 6},
        {'id': 'rookery', 'name': 'Rookery House', 'short': 'Rookery House', 'at': bcenter('w1362618498'), 'zoom': 4.8, 'height': 6},
        {'id': 'cemetery', 'name': 'Laceby Cemetery', 'short': 'Laceby Cemetery', 'group': 'green', 'at': [round(v, 2) for v in geom(ways[404269379]).centroid.coords[0]], 'zoom': 3.8, 'height': 0},
    ]
    for landmark in landmarks:
        landmark['zoom'] = min(4.8, landmark['zoom'])
    names = {'church': ('St Margaret’s Church', 'The Church'), 'fields': ('Butt Lane Playing Fields', 'Playing Fields'),
             'school': ('Stanford School', 'School & Library'), 'library': ('Stanford Centre & Library', 'Library'),
             'square': ('The Village Square', 'Village Square'), 'bmw': ('Marshall BMW Grimsby', 'BMW Garage')}
    for landmark in landmarks:
        if landmark['id'] in names:
            landmark['name'], landmark['short'] = names[landmark['id']]
        if landmark['id'] == 'church':
            landmark['height'] = 10
    estate_zone = box(*xy(53.5380, -.1779), *xy(53.5395, -.1757))
    estate_houses = [b for b in buildings if b.get('footprintRoof') and estate_zone.covers(Point(b['obb']['c']))]
    if estate_houses:
        next(l for l in landmarks if l['id'] == 'fieldhead')['at'] = [round(sum(b['obb']['c'][i] for b in estate_houses) / len(estate_houses), 2) for i in (0, 1)]

    refs = []
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob('*.json'):
        old.unlink()
    x0, y0, x1, y1 = support.bounds
    for iy in range(math.floor(y0 / CELL), math.ceil(y1 / CELL)):
        for ix in range(math.floor(x0 / CELL), math.ceil(x1 / CELL)):
            cell = box(ix * CELL, iy * CELL, (ix + 1) * CELL, (iy + 1) * CELL)
            if not support.intersects(cell):
                continue
            chunk = {'buildings': [b for b in buildings if cell.covers(Point(b['obb']['c']))],
                     'trees': [t for t in trees if cell.covers(Point(t[:2]))]}
            for name in ('roads', 'walk', 'paths', 'water'):
                chunk[name] = [r for rs in scene[name] for r in rings(Polygon(rs[0], rs[1:]).intersection(cell))]
            chunk['lawns'] = [{**l, 'r': r} for l in scene['lawns']
                              for r in rings(Polygon(l['r'][0], l['r'][1:]).intersection(cell))]
            for name in ('centerlines', 'markings'):
                chunk[name] = [p for p in scene[name] if len(p['p']) > 1 and LineString(p['p']).intersects(cell)]
            chunk['extras'] = [e for e in extras if Polygon(e['ring']).intersects(cell)]
            chunk['pois'] = [p for p in scene['pois'] if cell.covers(Point(p['x'], p['y']))]
            key = f'{ix}_{iy}'
            write(OUT / f'{key}.json', chunk)
            refs.append({'key': key, 'file': f'{key}.json', 'bounds': list(cell.bounds)})
    # Traffic centerlines omit residential streets, so take names and alignment
    # directly from the mapped highways. Join split ways before spacing labels.
    named_roads = {}
    for e in ways.values():
        t = e.get('tags', {})
        name = t.get('name', '').replace('Mullberry', 'Mulberry')
        if not name or t.get('highway') not in ('trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street'):
            continue
        path = LineString([xy(g['lat'], g['lon']) for g in e['geometry']]).intersection(village)
        if not path.is_empty:
            named_roads.setdefault(name, []).append(path)
    streets = []
    for name, paths in sorted(named_roads.items()):
        joined = unary_union(paths)
        if joined.geom_type == 'MultiLineString':
            joined = linemerge(joined)
        pieces = [joined] if joined.geom_type == 'LineString' else list(getattr(joined, 'geoms', []))
        anchors = []
        for path in sorted(pieces, key=lambda p: p.length, reverse=True):
            if path.geom_type != 'LineString' or path.length < 45:
                continue
            count = max(1, round(path.length / 140))
            for i in range(count):
                distance = path.length * (i + .5) / count
                pt = path.interpolate(distance)
                # Parallel carriageways and junction splits share their labels.
                if any(pt.distance(other) < 65 for other in anchors):
                    continue
                before, after = (path.interpolate(max(0, distance - 16)), path.interpolate(min(path.length, distance + 16)))
                dx, dy = after.x - before.x, after.y - before.y
                length = math.hypot(dx, dy)
                if length < 1:
                    continue
                anchors.append(pt)
                streets.append({'name': name, 'at': [round(pt.x, 2), round(pt.y, 2)],
                                'along': [round(dx / length, 6), round(dy / length, 6)]})
    manifest = {'version': '', 'meta': meta, 'corners': scene['corners'], 'species': scene['species'],
                'boundary': rings(village), 'bounds': [round(v, 2) for v in village.bounds],
                'chunks': refs, 'landmarks': landmarks,
                'streets': streets,
                'counts': {'buildings': len(buildings), 'trees': len(trees), 'chunks': len(refs),
                           'driveways': added_driveways, 'mappedDriveways': mapped_house_count}}
    digest = hashlib.sha256(json.dumps(manifest, sort_keys=True).encode())
    for ref in refs:
        digest.update((OUT / ref['file']).read_bytes())
    manifest['version'] = digest.hexdigest()[:12]
    write(OUT / 'manifest.json', manifest)
    public = ROOT / 'tools/public-assets.json'
    assets = json.loads(public.read_text())
    assets['files'] = sorted([f for f in assets['files'] if not f.startswith('public/map/')] +
                             [str(p.relative_to(ROOT)) for p in OUT.glob('*.json')])
    public.write_text(json.dumps(assets, indent=2) + '\n')
    write(WORK / 'report.json', {'includedA46Ways': sum(1 for e in ways.values() if e.get('tags', {}).get('ref') == 'A46'), **manifest['counts'],
                                'bounds': manifest['bounds'], 'landmarks': landmarks,
                                'roofAudit': {'buildings': len(buildings), 'footprintRoofs': sum(bool(b.get('footprintRoof')) for b in buildings),
                                              'sharedRidgeHomes': sum(bool(b.get('roofGroup')) for b in buildings)}})
    print('Village ready:', manifest['counts'], 'A46 included in mapped roads')


if __name__ == '__main__':
    main()
