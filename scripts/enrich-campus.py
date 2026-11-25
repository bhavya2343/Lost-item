"""Transform factual public map records; never execute downloaded application code."""
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

source = 'https://github.com/NameisDrac/LpuNavigation/blob/main/site/data/places.js'
facts_path = Path('src/lpu-location-facts.json')
facts = json.loads(facts_path.read_text(encoding='utf-8'))
existing = {p['id']: p for p in facts}
text = Path('artifacts/lpu-extra-directory-source.txt').read_text(encoding='utf-8')
records = []
for match in re.finditer(r'\{\s*id:\s*([\"\'])(.*?)\1,\s*name:\s*([\"\'])(.*?)\3,\s*category:\s*([\"\'])(.*?)\5,\s*lat:\s*([0-9.]+),\s*lng:\s*([0-9.]+)\s*\}', text):
    records.append(dict(id=match[2], name=match[4], group=match[6], lat=float(match[7]), lng=float(match[8])))
block_section = text.split('const USER_BLOCK_COORDINATES = {')[1].split('\n};')[0]
for match in re.finditer(r'"(block-[0-9]+)":\s*\{\s*name:\s*"([^"]+)",\s*lat:\s*([0-9.]+),\s*lng:\s*([0-9.]+)', block_section):
    records.append(dict(id=match[1], name=match[2], group='Academic block', lat=float(match[3]), lng=float(match[4])))
aliases = {'boys-hostel-bh1': 'boys-hostel-1', 'lpu-cricket-ground': 'cricket-ground', 'unimall': 'uni-mall'}
categories = {'Academic block': 'academic', 'Hostel': 'hostel', 'Gate / parking': 'admin', 'Sports / ground': 'sports', 'Cafe / restaurant': 'food', 'Student facility': 'admin', 'Shop / service': 'admin', 'Medical': 'help', 'Other': 'admin'}
added = []
for record in records:
    key = aliases.get(record['id'], record['id'])
    if key in existing:
        if record['group'] == 'Sports / ground' and record['lng'] > 75.709 and existing[key]['lng'] < 75.709:
            key += '-east'
            record['name'] += ' (eastern listing)'
            record['locationNote'] = 'Community sources give different locations for this facility. This is the eastern listing; confirm on campus.'
            if key in existing:
                continue
        else:
            continue  # Retain earlier coordinates instead of silently moving pins.
    if '— Block' in record['name'] and record['id'].startswith('school-'):
        continue  # Avoid listing the same supplied coordinate under two ids.
    if 'area reference' in record['name']:
        continue
    block = re.search(r'^block-([0-9]+[a-z]?)$', key, re.I)
    record.update(id=key, block=block[1].upper() if block else '', category=categories.get(record['group'], 'admin'), aliases=[record['name'], key.replace('-', ' ')], priority=2, source=source)
    record['reportedUse'] = record['name'].split('—', 1)[1].strip() if '—' in record['name'] else ''
    if block:
        record['name'] = 'Block ' + record['block']
        record['aliases'].extend([record['block'], 'b' + record['block']])
    facts.append(record)
    existing[key] = record
    added.append(key)
facts_path.write_text(json.dumps(facts, ensure_ascii=True, separators=(',', ':')), encoding='utf-8')

geography_path = Path('src/lpu-geography.json')
geo = json.loads(geography_path.read_text(encoding='utf-8'))
root = ET.parse('artifacts/lpu-osm-wide.xml').getroot()
node_coords = {n.get('id'): [float(n.get('lon')), float(n.get('lat'))] for n in root.findall('node')}
building_ids = {b['id'] for b in geo['buildings']}
green_ids = {g['id'] for g in geo['green']}
road_ids = {r['id'] for r in geo['roads']}
# Broader context east of the existing OSM outline, covering reported sports grounds.
# This is map coverage, not a newly invented university boundary.
for way in root.findall('way'):
    tags = {t.get('k'): t.get('v') for t in way.findall('tag')}
    ids = [n.get('ref') for n in way.findall('nd')]
    coords = [node_coords[i] for i in ids if i in node_coords]
    if not coords or not any(75.7090 <= x <= 75.712 and 31.2548 <= y <= 31.259 for x, y in coords):
        continue
    key = way.get('id')
    if tags.get('building') and key not in building_ids and len(coords) > 3:
        geo['buildings'].append(dict(id=key, coordinates=coords, name=tags.get('name'), levels=tags.get('building:levels'), context=True))
        building_ids.add(key)
    if tags.get('highway') and key not in road_ids:
        geo['roads'].append(dict(id=key, coordinates=coords, nodeIds=[i for i in ids if i in node_coords], type=tags['highway'], name=tags.get('name'), foot=tags.get('foot'), access=tags.get('access')))
        for i in ids:
            if i in node_coords:
                x, y = node_coords[i]
                geo['nodes'][i] = dict(lat=y, lng=x)
        road_ids.add(key)
    leisure = tags.get('leisure') or tags.get('landuse')
    if leisure in ['pitch', 'sports_centre', 'park', 'grass', 'garden'] and key not in green_ids and len(coords) > 3:
        geo['green'].append(dict(id=key, coordinates=coords, type=leisure, name=tags.get('name'), context=True))
        green_ids.add(key)
geo['meta']['viewBounds'] = [[31.2457534, 75.6973474], [31.2607949, 75.7120]]
geo['meta']['coverageNote'] = 'OSM university outline is partial. View extends east to include community-reported sports facilities.'
geography_path.write_text(json.dumps(geo, ensure_ascii=True, separators=(',', ':')), encoding='utf-8')
print(json.dumps(dict(addedPlaces=added, facts=len(facts), buildings=len(geo['buildings']), roads=len(geo['roads']))))
