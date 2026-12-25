import sys,os
from rows import *
s=sys.argv[1];S=Set(s);print(sum(k[:2]=='up' and k!='up:Death_A' and S.body(k) is not None and not os.path.exists(P+f'fix/{s}_{k[3:]}.npz') for k in S.t['ranges']))
