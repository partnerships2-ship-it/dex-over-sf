"""Detailed 3D building parts, Overture Maps / OpenStreetMap."""
import pyarrow.fs as fs,pyarrow.dataset as ds,pyarrow.compute as pc,json,shapely,collections
s=fs.S3FileSystem(anonymous=True,region='us-west-2'); rel=sorted(f.path for f in s.get_file_info(fs.FileSelector('overturemaps-us-west-2/release/')))[-1]+'/theme=buildings/'
box=(pc.field('bbox','xmin')>-122.53)&(pc.field('bbox','xmax')<-122.35)&(pc.field('bbox','ymin')>37.735)&(pc.field('bbox','ymax')<37.88)
d=ds.dataset(rel+'type=building_part/',filesystem=s,format='parquet'); print(d.schema.names)
cols=[c for c in ('building_id','height','min_height','num_floors','roof_shape','roof_height','roof_color','facade_color','facade_material','roof_material','level','is_underground','geometry') if c in d.schema.names]
t=d.to_table(columns=cols,filter=box); print('parts',t.num_rows); L=t.to_pylist()
for k in ('height','min_height','roof_shape','roof_height','facade_color','facade_material','roof_color'): print(k,sum(1 for r in L if r.get(k) is not None),collections.Counter(str(r.get(k)) for r in L if r.get(k) is not None).most_common(8))
d2=ds.dataset(rel+'type=building/',filesystem=s,format='parquet')
t2=d2.to_table(columns=['id','height','names','roof_shape','roof_height','facade_color','facade_material','roof_color','has_parts','geometry','sources'],filter=box); M=t2.to_pylist(); print('buildings',len(M))
for k in ('height','roof_shape','facade_color','facade_material','roof_color'): print(k,sum(1 for r in M if r.get(k) is not None),collections.Counter(str(r.get(k)) for r in M if r.get(k) is not None).most_common(8))
g=lambda r:json.loads(shapely.to_geojson(shapely.from_wkb(r['geometry'])))
json.dump([{**{k:v for k,v in r.items() if k!='geometry'},'g':g(r)} for r in L],open('parts.json','w'))
json.dump([{**{k:v for k,v in r.items() if k not in('geometry','sources','names')},'n':(r['names'] or {}).get('primary'),'g':g(r)} for r in M if r['has_parts'] or r['roof_shape'] or r['facade_color'] or r['facade_material']],open('obld.json','w'))
h=collections.Counter(r['building_id'] for r in L); nm={r['id']:((r['names'] or {}).get('primary'),r['height']) for r in M}; print([(n,)+nm.get(k,('?',0)) for k,n in h.most_common(40)])
