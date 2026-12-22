import math
LAT0,LON0=37.808,-122.44
MX,MZ=88060.0,110993.0
def xz(lon,lat): return (lon-LON0)*MX, -(lat-LAT0)*MZ
def ll(x,z): return LON0+x/MX, LAT0-z/MZ
# world region in metres, x east, z south
X0,X1,Z0,Z1=-8192,8192,-7168,8192
