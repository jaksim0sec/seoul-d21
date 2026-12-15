"""Original fictional retail identity and package-print art; not replicas of existing brands."""
from PIL import Image,ImageDraw,ImageFont,ImageOps
import numpy as np, random, math
from pathlib import Path
P=Path(__file__).parent
F='/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
FR='/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
SER='/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc'
def txt(d,xy,s,n,c,b=True,anchor='mm',serif=False):
 d.text(xy,s,font=ImageFont.truetype(SER if serif else F if b else FR,n),fill=c,anchor=anchor)
BRANDS=[
 ('haru','하루24','HARU','익선북점',(77,45,111),(198,229,131),(249,246,251),'오늘도 가까이'),
 ('on','온마켓','ON MARKET','돈화문점',(18,49,91),(48,204,200),(249,252,254),'일상의 온도'),
 ('maru','마루픽','MARU PICK','삼일대로점',(31,76,64),(235,109,78),(251,242,221),'가볍게 들르는 곳'),
 ('moa','모아상점','MOA STORE','종로남점',(39,39,43),(249,198,56),(245,242,232),'매일 필요한 것'),
]
# old 19 variants are retained by SKU; add 48 new independent named flavor packs.
EXTRA=[
 ('chips','감자소풍','갈릭 버터','#e4bd54','#3d5d38','chip'),('chips','감자연구소','트러플 소금','#202c31','#f0d6a1','chip'),
 ('chips','칩앤칩','스위트칠리','#a73527','#fde3b1','chip'),('chips','포슬칩','사워크림','#e8e8d7','#37684b','chip'),
 ('chips','감자골','구운소금','#f0c868','#70472b','chip'),('chips','크런치웨이','매콤치즈','#21417b','#fbd15c','chip'),
 ('onion','링바삭','어니언','#cbd2a3','#27604a','ring'),('onion','옥수수랑','콘스낵','#f3d153','#953d29','corn'),
 ('onion','바삭고리','체다치즈','#e19837','#66393b','ring'),('onion','프레첼톡','솔티','#503b32','#f5d7a0','pretzel'),
 ('cracker','설레는샌드','우유크림','#f7e3c8','#b34431','sand'),('cracker','크림하우스','코코아','#44312e','#f7e3b7','sand'),
 ('cracker','소금정원','치즈크래커','#7599ae','#f9d56d','cheese'),('cracker','담백한끼','곡물크래커','#e0c9a1','#63453c','cheese'),
 ('choco','카카오온','밀크초콜릿','#613b2c','#f6d7a7','choc'),('choco','초코칸','크런치','#a73244','#ffdac4','choc'),
 ('choco','달콤조각','아몬드','#3a375e','#edca86','choc'),('choco','브라운쉘','카카오','#ded0b4','#572e22','choc'),
 ('cookie','오븐편지','버터쿠키','#8e3128','#f9d58c','cookie'),('cookie','하루굽기','밀크쿠키','#efe4d0','#5e514d','cookie'),
 ('cookie','파삭쿠키','초코칩','#356c73','#f6c66b','cookie'),('cookie','쿠키문','소금버터','#172a53','#edc994','cookie'),
 ('granola','곡물다움','아몬드오트','#dedac3','#476648','oat'),('granola','오트하모니','허니넛','#d9a246','#593721','oat'),
 ('granola','아침의숲','견과바','#3d6158','#f8dfae','oat'),('seaweed','섬김','들기름','#27483c','#e5c86e','seaweed'),
 ('seaweed','바다한장','구운소금','#193d62','#f4ebd0','seaweed'),('seaweed','검푸른김','바삭김','#314c49','#d2a966','seaweed'),
 ('bread','크림구름','우유크림','#eee3d2','#6c8fb5','bread'),('bread','우유빵집','버터크림','#eed390','#794837','bread'),
 ('bread','모닝포켓','슈크림','#faf1df','#bc7551','bread'),('candy','젤리산책','복숭아','#f4b0bb','#ae3153','peach'),
 ('candy','포도한송이','청포도','#cde19a','#366148','grape'),('candy','딸기정원','딸기','#f2a6a8','#8f2c3d','berry'),
 ('candy','쫀득데이','믹스베리','#7b489a','#f8d3df','berry'),('candy','말랑포켓','화이트피치','#f8deba','#a63f5b','peach'),
 ('ramenbag','매콤한밤','매운국물','#ad3426','#f9de96','spicy'),('ramenbag','국물한술','가쓰오맛','#f2e4bd','#315e64','soup'),
 ('ramenbag','불꽃면','얼큰한맛','#24262b','#e3502a','spicy'),('ramenbag','맑은오늘','멸치국물','#d0ddd8','#245b6b','soup'),
 ('ramencup','온기한컵','매콤국물','#ad3520','#ffe2a0','spicy'),('ramencup','한그릇면','담백국물','#e6d6b4','#476e77','soup'),
 ('ramencup','매운정거장','매콤한맛','#322b39','#ff9658','spicy'),('ramencup','국물여행','멸치국물','#4a7d8b','#f7e3bd','soup'),
 ('chips','버터바삭','허니버터','#efdf91','#6e532e','chip'),('onion','콘크런치','고소한맛','#ebc05e','#99553d','corn'),
 ('cracker','치즈틈새','체다크래커','#f3ae43','#3d6291','cheese'),('candy','과즙젤리','청포도맛','#739a60','#f1e8b7','grape'),
]
PHOTOS=['chip','ring','sand','choc','cookie','oat','seaweed','bread','spicy','soup','peach','grape','berry','corn','pretzel','cheese']
def load_photos(path):
 im=Image.open(path).convert('RGB');w,h=im.size;out={}
 for i,k in enumerate(PHOTOS):
  x0=i%4*w//4;y0=i//4*h//4;x1=(i%4+1)*w//4;y1=(i//4+1)*h//4
  cell=im.crop((x0,y0,x1,y1));a=np.asarray(cell).astype(np.float32);# white matte alpha from chroma and luminance; retain soft contact shadows
  alpha=np.clip((255-a.min(axis=2))/34,0,1);alpha=np.where(a.min(axis=2)>249,0,alpha)
  rgb=np.clip((a-255*(1-alpha[...,None]))/np.maximum(alpha[...,None],.02),0,255)
  rgba=np.dstack((rgb,alpha*255)).astype('uint8');pic=Image.fromarray(rgba,'RGBA');bbox=pic.getbbox()
  if bbox:pic=pic.crop(bbox)
  out[k]=pic
 return out
def pack_art(im,brand,sub,bg,fg,motif,photos,style_key):
 # High-level hierarchy varies by manufacturer. Actual generated food photographs are composited into print, not used as geometry.
 from PIL import ImageColor
 bg=ImageColor.getrgb(bg) if isinstance(bg,str) else bg;fg=ImageColor.getrgb(fg) if isinstance(fg,str) else fg
 d=ImageDraw.Draw(im);rng=random.Random(style_key);style=rng.randrange(6)
 d.rectangle((0,0,255,255),fill=bg)
 lum=lambda c:sum(x*y for x,y in zip(c,(.2126,.7152,.0722)))
 ink=fg if abs(lum(bg)-lum(fg))>70 else ((250,246,226) if lum(bg)<130 else (45,37,32))
 if style==0:
  d.polygon([(0,0),(256,0),(256,80),(0,128)],fill=fg);head=bg;ty=53
 elif style==1:
  d.rounded_rectangle((11,19,245,108),radius=18,fill=(253,244,218));head=(43,46,44);ty=58
 elif style==2:
  d.ellipse((-45,90,300,330),fill=fg);head=ink;ty=46
 elif style==3:
  d.rectangle((0,0,28,256),fill=fg);d.rectangle((31,15,248,104),outline=ink,width=2);head=ink;ty=56
 elif style==4:
  d.polygon([(0,177),(256,111),(256,256),(0,256)],fill=fg);head=ink;ty=58
 else:
  d.rectangle((0,0,255,27),fill=fg);d.line((19,105,237,105),fill=ink,width=2);head=ink;ty=61
 # Original, differentiated lettering; no real logos.
 d.rounded_rectangle((9,7,72,23),radius=7,fill=(248,240,217));txt(d,(40,15),['SO&CO','DALFOOD','TABLE','NURI','BADA','MISO'][style],8,(66,57,49))
 n=48 if len(brand)<=4 else 40 if len(brand)<=5 else 33
 txt(d,(128,ty),brand,n,head,serif=style in (1,5));txt(d,(128,ty+38),sub,16,head,False)
 pic=photos[motif].copy();pic.thumbnail((215,126),Image.Resampling.LANCZOS);im.paste(pic,(128-pic.width//2,166-pic.height//2),pic)
 d=ImageDraw.Draw(im);d.rectangle((0,234,255,255),fill=bg);txt(d,(13,244),'내용량  60 g',11,ink,False,anchor='lm');txt(d,(244,244),'SNACK',10,ink,False,anchor='rm')
 # narrow print seam at top/bottom; tiny non-scannable decorative bar pattern on reverse elsewhere
 d.line((0,2,255,2),fill=fg,width=2);d.line((0,253,255,253),fill=fg,width=2)
def brand_sign(im,b,kind):
 key,ko,en,branch,primary,accent,light,tag=b
 # Different information architecture, not a recolor of any actual chain.
 a=Image.new('RGB',(800,176),light);q=ImageDraw.Draw(a)
 if kind=='blade':
  a=Image.new('RGB',(512,512),primary);q=ImageDraw.Draw(a);q.rectangle((0,420,511,511),fill=accent)
  txt(q,(256,192),ko,108 if len(ko)<5 else 92,light);txt(q,(256,330),en,54,light);txt(q,(256,463),'24 HOURS',36,primary)
 elif kind=='main':
  if key=='haru':
   q.rounded_rectangle((18,20,170,155),radius=45,fill=primary);txt(q,(94,86),'하',95,light);q.ellipse((129,32,159,62),fill=accent);txt(q,(199,72),ko,110,primary,anchor='lm');txt(q,(204,148),'HARU  ·  EVERYDAY',27,primary,False,anchor='lm')
  elif key=='on':
   q.rectangle((0,0,800,175),fill=primary);q.polygon([(20,140),(89,24),(146,24),(76,140)],fill=accent);q.ellipse((54,68,143,157),outline=accent,width=12);txt(q,(174,73),'ON MARKET',91,light,anchor='lm');txt(q,(180,149),'온마켓  ·  24 HOURS',28,accent,anchor='lm')
  elif key=='maru':
   q.rectangle((0,0,800,176),fill=light);q.rectangle((0,0,150,176),fill=primary);q.polygon([(29,103),(75,44),(120,103),(120,144),(30,144)],fill=accent);q.rectangle((63,113,86,144),fill=light);txt(q,(181,76),ko,113,primary,anchor='lm',serif=True);txt(q,(185,151),'M A R U   P I C K',25,primary,False,anchor='lm')
  else:
   q.rectangle((0,0,800,176),fill=primary);q.rounded_rectangle((13,20,154,156),radius=15,fill=accent);q.rectangle((43,52,123,125),outline=primary,width=10);q.arc((58,32,110,84),180,360,fill=primary,width=10);txt(q,(184,75),ko,104,accent,anchor='lm');txt(q,(189,149),'MOA  STORE',29,light,anchor='lm')
 else:
  if key in ('on','moa'):q.rectangle((0,0,800,176),fill=primary);ink=light
  else:ink=primary
  if key=='maru':q.rectangle((0,139,800,175),fill=accent)
  if key=='haru':q.rounded_rectangle((14,18,760,158),radius=65,outline=accent,width=8)
  if key=='on':q.rectangle((0,0,800,22),fill=accent)
  if key=='moa':q.rectangle((595,0,799,175),fill=accent)
  txt(q,(38,60),branch,60,ink,anchor='lm');txt(q,(40,121),tag,29,ink,False,anchor='lm')
  if key=='moa':txt(q,(698,86),'24h',60,primary)
  else:txt(q,(747,65),'24h',45,ink,anchor='rm');txt(q,(747,120),'OPEN',22,ink,False,anchor='rm')
 im.paste(a.resize(im.size,Image.Resampling.LANCZOS))
def brand_graphic(im,b,kind):
 key,ko,en,branch,p,a,l,tag=b;d=ImageDraw.Draw(im);d.rectangle((0,0,255,255),fill=l)
 if kind in ('snack','daily','ramen','coolerhead'):
  d.rectangle((0,0,255,255),fill=p);d.rectangle((0,218,255,255),fill=a);txt(d,(128,52),en,24,l);txt(d,(128,140),{'snack':'과자 · 간식','daily':'생활용품','ramen':'라면 · 간편식','coolerhead':'음료 · 생수'}[kind],37,l);return
 if kind=='price':
  d.rectangle((0,0,255,42),fill=p);txt(d,(12,21),ko,23,l,anchor='lm');txt(d,(14,80),'행사 상품',22,p,anchor='lm');txt(d,(240,156),'1,500',62,(22,24,25),anchor='rm');d.rectangle((0,193,255,255),fill=a);txt(d,(12,222),'가격은 계산대 확인',17,p,False,anchor='lm');return
 if kind=='services':
  d.rectangle((0,0,255,60),fill=p);txt(d,(128,31),ko+' 서비스',24,l);txt(d,(128,101),'택배 · 교통카드',25,p);txt(d,(128,155),'봉투 · 영수증',25,p);txt(d,(128,214),'계산대에 문의',20,p,False);return
 if kind=='pos':
  d.rectangle((0,0,255,46),fill=p);txt(d,(10,22),en+' POS',19,l,anchor='lm')
  for y in range(65,169,26):d.rectangle((10,y,246,y+18),fill=(215,222,215))
  txt(d,(235,218),'0 원',40,p,anchor='rm');return
 d.rectangle((0,0,255,49),fill=p);txt(d,(128,24),ko+' 추천',24,l);d.ellipse((40,57,215,220),fill=a);txt(d,(128,130),'2+1' if kind!='event' else '1+1',84,p);txt(d,(128,235),'일부 상품 행사',17,p,False)
