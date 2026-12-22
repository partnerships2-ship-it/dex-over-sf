"""Building footprints with LiDAR heights, City of San Francisco (DataSF ynuv-fyni)."""
import json,urllib.request as u,urllib.parse as p,concurrent.futures as cf,time
base="https://data.sfgov.org/resource/ynuv-fyni.json?"
def get(o):
    q=p.urlencode({"$select":"sf16_bldgid,gnd_min_m,gnd_mediancm,hgt_median_m,hgt_maxcm,hgt_majoritycm,median_1st_m,shape","$where":"within_box(shape,37.835,-122.53,37.735,-122.35)","$order":"sf16_bldgid","$limit":5000,"$offset":o})
    for k in range(4):
        try: return json.load(u.urlopen(base+q,timeout=120))
        except Exception as e: err=e; time.sleep(2)
    raise err
out=[]
with cf.ThreadPoolExecutor(6) as ex:
    for r in ex.map(get,range(0,180000,5000)): out+=r
json.dump(out,open('b.json','w')); print('buildings',len(out)); print(max(float(b.get('hgt_median_m',0)) for b in out))
