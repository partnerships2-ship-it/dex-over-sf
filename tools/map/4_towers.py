"""Newer skyscrapers missing from the LiDAR survey, Overture Maps / OpenStreetMap."""
import pyarrow.fs as fs,pyarrow.parquet as pq,json,time
s=fs.S3FileSystem(anonymous=True,region='us-west-2')
rels=sorted(f.path for f in s.get_file_info(fs.FileSelector('overturemaps-us-west-2/release/')))
import pyarrow.dataset as ds,pyarrow.compute as pc
d=ds.dataset(rels[-1]+'/theme=buildings/type=building/',filesystem=s,format='parquet')
f=(pc.field('bbox','xmin')>-122.53)&(pc.field('bbox','xmax')<-122.35)&(pc.field('bbox','ymin')>37.735)&(pc.field('bbox','ymax')<37.88)&(pc.field('height')>45)
t0=time.time();t=d.to_table(columns=['height','names','geometry'],filter=f);print(t.num_rows,time.time()-t0)
import shapely
out=[]
for r in t.to_pylist():
    g=shapely.from_wkb(r['geometry']); out.append({'h':r['height'],'n':(r['names'] or {}).get('primary'),'g':json.loads(shapely.to_geojson(g))})
json.dump(out,open('tall.json','w'))
print(sorted([(round(o['h']),o['n']) for o in out if o['h']>150],key=lambda a:-a[0]))
