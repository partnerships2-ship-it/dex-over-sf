"""Street network, Overture Maps / OpenStreetMap."""
import pyarrow.fs as fs,pyarrow.dataset as ds,pyarrow.compute as pc,json,shapely,collections
s=fs.S3FileSystem(anonymous=True,region='us-west-2')
d=ds.dataset(sorted(f.path for f in s.get_file_info(fs.FileSelector('overturemaps-us-west-2/release/')))[-1]+'/theme=transportation/type=segment/',filesystem=s,format='parquet')
f=(pc.field('bbox','xmin')>-122.535)&(pc.field('bbox','xmax')<-122.345)&(pc.field('bbox','ymin')>37.735)&(pc.field('bbox','ymax')<37.88)&(pc.field('subtype')=='road')
t=d.to_table(columns=['class','names','geometry','road_flags','level_rules'],filter=f).to_pylist(); print(len(t),collections.Counter(r['class'] for r in t).most_common(20))
o=[]
for r in t:
    if r['class'] not in('motorway','trunk','primary','secondary','tertiary','residential','unclassified','living_street'): continue
    fl=[v for q in (r['road_flags'] or []) for v in (q['values'] or [])]
    if any(v in fl for v in('is_bridge','is_tunnel','is_link')): continue
    if any((q['value'] or 0)!=0 for q in (r['level_rules'] or [])): continue
    g=shapely.from_wkb(r['geometry'])
    if g.geom_type=='LineString': o.append([r['class'],list(g.coords)])
json.dump(o,open('roads.json','w')); print('kept',len(o))
