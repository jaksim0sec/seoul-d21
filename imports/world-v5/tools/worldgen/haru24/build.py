from pathlib import Path
import numpy as np, math, json, random, struct, io, base64
from PIL import Image,ImageDraw,ImageFont,ImageColor
from v5_design import BRANDS, EXTRA, load_photos,pack_art,brand_sign,brand_graphic
P=Path(__file__).parent; R=random.Random(21)
N=256; G=16; A=N*G; atlas=Image.new('RGB',(A,A),'white'); names={}; rough={}; large={}; next_small=0; F='/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'; FR='/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
def font(n,b=True):return ImageFont.truetype(F if b else FR,n)
def tile(name,bg,draw=None,r=.65,noise=0):
 global next_small
 if isinstance(bg,str):bg=ImageColor.getrgb(bg)
 islarge=name in ('fascia','fascia.right','blade') or name.startswith('branch.') or name.startswith('brand-sign.')
 if islarge:
  k=len(large);i=(12+2*(k//8))*G+2*(k%8);assert k<16;large[name]=2
 else:i=next_small;next_small+=1;assert i<12*G
 names[name]=i;rough[name]=r;size=N*(2 if islarge else 1)
 a=np.zeros((size,size,3),np.float32)+np.array(bg); rng=np.random.default_rng(i+12)
 if noise: a+=rng.normal(0,noise,(size,size,1))
 im=Image.fromarray(np.uint8(np.clip(a,0,255))); d=ImageDraw.Draw(im)
 if draw:draw(d,im)
 atlas.paste(im,(i%G*N,i//G*N));return name
def txt(d,xy,s,n,fill,b=True,anchor='mm'):d.text(xy,s,font=font(n,b),fill=fill,anchor=anchor,stroke_width=0)
def line(d,xy,fill,w=1):d.line(xy,fill=fill,width=w)
# atlas textures (not borrowed from the reference images)
tile('wall',(233,229,220),r=.9,noise=1.5);tile('ceiling',(221,222,217),lambda d,i:[d.line((0,k,255,k),fill=(215,216,211)) for k in [0,255]],r=.9,noise=1.8)
tile('floor',(194,192,182),lambda d,i:(d.rectangle((0,0,255,255),outline=(151,151,145),width=2),d.line((2,2,253,2),fill=(221,220,211),width=2)),r=.49,noise=2.7)
tile('sidewalk',(156,158,154),lambda d,i:d.rectangle((0,0,255,255),outline=(114,119,116),width=3),r=.9,noise=5)
tile('road',(96,100,100),r=.95,noise=7);tile('steel',(202,207,205),r=.33,noise=1.5);tile('charcoal',(49,58,59),r=.42,noise=1.3);tile('white',(241,240,232),r=.6,noise=1);tile('black',(24,31,32),r=.55);tile('mint',(47,147,120),r=.55);tile('orange',(244,169,70),r=.58)
tile('wood',(171,132,90),lambda d,i:[line(d,(0,y,255,y+R.randrange(-3,4)),(159+R.randrange(-8,9),119,82),1) for y in range(0,256,4)],r=.65,noise=2)
tile('glass',(184,217,224),r=.08);tile('light',(253,249,230),r=.35);tile('rubber',(43,45,42),r=.92,noise=3)
def sign(d,i):
 d.rectangle((0,0,255,255),fill=(235,242,231));d.rectangle((0,0,255,23),fill=(42,145,111));d.rectangle((0,225,255,255),fill=(242,169,63));txt(d,(128,113),'하루24',55,(29,113,88));txt(d,(128,177),'우리 동네 편의점',17,(71,94,84),False)
tile('sign',(236,242,232),sign,r=.45)
def price(d,i):
 d.rectangle((0,0,255,255),fill=(242,241,230));d.rectangle((0,178,255,255),fill=(222,226,216));txt(d,(22,47),'하루24',23,(33,93,73),anchor='lm');txt(d,(236,119),'1,500',60,(23,29,29),anchor='rm');txt(d,(22,213),'상품 가격',19,(55,67,64),False,anchor='lm')
tile('price',(242,241,230),price,r=.8)
def promo(d,i):
 d.rectangle((0,0,255,255),fill=(237,245,231));d.rectangle((0,0,255,45),fill=(43,146,112));txt(d,(128,22),'하루24  여름 행사',20,'white');txt(d,(128,90),'시원한 하루',29,(32,107,81));txt(d,(128,155),'1+1',75,(227,106,47));txt(d,(128,224),'일부 음료 행사',19,(57,78,64),False)
tile('promo',(240,240,232),promo)
for nm,lab,bg in [('cold','음료 · 생수',(44,112,104)),('fresh','도시락 · 간편식',(58,111,116)),('stock','직원 전용',(82,93,93)),('ramen','라면 · 간편식',(54,122,100)),('snack','과자 · 간식',(54,122,100)),('daily','생활용품',(54,122,100))]:
 tile(nm,bg,lambda d,i,l=lab,bg=bg:(lambda a:(txt(ImageDraw.Draw(a),(128,28),l,31,'white'),i.paste(a.resize((256,256),Image.Resampling.BICUBIC),(0,0))))(Image.new('RGB',(256,56),bg)),r=.55)
def pos_screen(d,i):
 d.rectangle((0,0,255,255),fill=(213,226,220));d.rectangle((0,0,255,40),fill=(37,116,93));txt(d,(15,20),'하루24 POS',19,'white',anchor='lm');
 for y in range(54,170,25):d.rectangle((12,y,242,y+21),fill=(243,244,238));line(d,(174,y+10,224,y+10),(85,100,92),2)
 txt(d,(15,196),'합계',24,(43,67,56),anchor='lm');txt(d,(235,228),'0 원',34,(32,76,58),anchor='rm')
tile('pos',(222,235,226),pos_screen,r=.3)
def vents(d,i):
 for k in range(10,256,15):d.rounded_rectangle((8,k,247,k+7),radius=3,fill=(45,53,53))
tile('vent',(152,164,162),vents,r=.48)
# fictional products: separate package designs, all in food / ordinary household categories
spec=[('water','맑은샘','생수',(222,239,242),(38,111,173),'bottle',.066,.225),('tea','보리차','고소한 보리',(205,177,116),(104,66,36),'bottle',.065,.215),('juice','귤 한모금','제주 감귤',(248,163,48),(231,95,34),'bottle',.064,.20),('soda','라임소다','탄산음료',(152,203,104),(29,120,86),'can',.064,.13),('coffee','아침커피','카페라떼',(210,178,131),(89,59,43),'can',.061,.135),('milk','하얀목장','우유',(244,242,226),(43,117,169),'carton',.07,.145),('chips','바삭감자','소금맛',(249,210,75),(207,75,47),'bag',.15,.24),('onion','양파링','고소한 맛',(133,189,110),(39,110,65),'bag',.145,.235),('cracker','밀크샌드','비스킷',(242,218,173),(168,87,55),'box',.12,.18),('choco','초코한입','초콜릿',(145,93,73),(83,39,40),'box',.09,.15),('ramencup','온기라면','얼큰한맛',(221,75,55),(251,211,77),'cup',.105,.105),('ramenbag','국물라면','진한 국물',(241,137,48),(134,45,34),'bag',.145,.19),('rice','든든한끼','즉석밥',(238,230,202),(78,136,88),'cup',.13,.055),('tissue','포근티슈','휴대용',(219,215,233),(126,111,165),'box',.10,.17),('soap','깨끗한 하루','비누',(214,231,218),(57,143,122),'box',.10,.065),('meal','한끼도시락','간편식',(239,234,217),(52,112,95),'tray',.18,.052),('bread','부드러운빵','우유크림',(248,221,168),(181,106,56),'bag',.14,.14),('candy','과일한알','젤리',(227,154,183),(173,67,109),'bag',.10,.13)]
# Additional fictional products with distinct package silhouettes and graphic treatments.
spec += [('sports','파도','이온음료',(45,124,196),(241,246,231),'bottle',.067,.225),('tomato','토마토스프','간편식',(190,42,35),(244,220,137),'can',.076,.102),('granola','아침곡물','오트바',(218,183,105),(70,109,56),'box',.085,.145),('seaweed','바다김','구운김',(33,83,69),(211,175,80),'bag',.115,.17),('cookie','버터쿠키','고소한맛',(239,180,45),(61,80,142),'box',.108,.155),('spark','레몬스파클','탄산음료',(237,225,69),(43,89,168),'can',.064,.125)]
def label(d,im,s):
 key,brand,sub,bg,accent,shape,w,h=s
 rng=random.Random(key)
 palette={'water':((225,246,250),(29,129,185)), 'tea':((229,194,118),(89,48,19)), 'juice':((245,124,24),(26,104,54)), 'soda':((15,115,72),(198,231,76)), 'coffee':((48,32,28),(220,178,111)), 'milk':((249,247,236),(25,102,178)), 'chips':((245,195,25),(187,31,27)), 'onion':((35,145,78),(244,237,167)), 'cracker':((30,75,151),(250,222,137)), 'choco':((77,31,29),(224,145,76)), 'ramencup':((230,57,24),(255,225,100)), 'ramenbag':((179,25,25),(255,225,100)), 'rice':((242,233,208),(38,104,62)), 'tissue':((243,245,241),(91,128,184)), 'soap':((235,244,239),(30,135,114)), 'meal':((233,224,200),(46,99,62)), 'bread':((238,221,179),(153,64,29)), 'candy':((224,50,109),(255,194,35))}
 c,k=palette.get(key,(bg,accent));d.rectangle((0,0,255,255),fill=c)
 def t(x,y,st,n,col,b=True):txt(d,(x,y),st,n,col,b)
 if key in ('sports','spark','tomato','granola','seaweed','cookie'):
  if key=='sports':
   d.polygon([(0,215),(256,12),(256,89),(0,256)],fill=k);t(128,66,'WAVE',63,'white');t(128,132,brand,44,'white');t(128,222,sub,25,(35,66,130))
  elif key=='spark':
   d.ellipse((45,73,211,239),fill=(248,245,174),outline=k,width=5);t(128,48,'SPARK',49,k);t(128,142,'레몬',53,k);t(128,225,'탄산음료',20,k)
  elif key=='seaweed':
   d.rectangle((0,0,255,55),fill=(25,44,37));t(128,35,'바다에서 온',23,k);t(128,97,'바다김',65,k)
   for i in range(5):d.polygon([(48+i*10,153+i*7),(182+i*5,129+i*7),(207+i*3,190+i*7),(74+i*5,212+i*7)],fill=(37+i*4,53+i*4,42+i*3),outline=(114,132,79))
  elif key=='tomato':
   d.rectangle((0,0,255,68),fill=k);t(128,31,'한끼 스프',30,(118,34,25));t(128,100,'토마토',54,'white')
   for x,y,r in [(88,177,52),(168,185,44)]:d.ellipse((x-r,y-r,x+r,y+r),fill=(218,64,36),outline=(250,143,84),width=3);d.polygon([(x-13,y-r+3),(x+9,y-r-6),(x+25,y-r+15),(x,y-r+12)],fill=(52,105,56))
  else:
   d.rectangle((0,0,255,82),fill=k);t(128,41,brand,43,'white');t(128,114,'OAT' if key=='granola' else 'BUTTER',38,k)
   for i in range(8):
    x=rng.randint(45,212);y=rng.randint(156,207);d.rounded_rectangle((x-21,y-13,x+21,y+13),radius=6,fill=(208,143,70),outline=(156,97,43),width=2)
   t(128,240,sub,22,k)
 elif key=='water':
  d.polygon([(0,170),(52,90),(100,140),(157,68),(256,174),(256,256),(0,256)],fill=k);t(128,48,brand,54,(17,87,140));t(128,223,'깨끗한 물 500mL',22,'white')
 elif key in ('soda','milk','coffee','tea','juice'):
  d.polygon([(0,0),(256,0),(256,72),(0,124)],fill=k)
  if key=='coffee':t(128,44,'MORNING',31,(52,35,25));t(128,105,'COFFEE',48,k);d.ellipse((65,140,191,225),fill=(226,195,143));d.ellipse((77,149,179,207),fill=(90,47,26))
  elif key=='soda':t(128,89,'LIME',65,'white');t(128,153,'SODA',55,'white');d.arc((47,155,212,261),180,340,fill=k,width=14)
  elif key=='milk':t(128,41,'하얀목장',33,'white');t(128,117,'MILK',67,k);d.rectangle((0,185,255,255),fill=k)
  else:
   t(128,42,brand,45,'white')
   for j in range(6):
    x=rng.randint(42,209);y=rng.randint(136,195);r=rng.randint(19,42);d.ellipse((x-r,y-r,x+r,y+r),fill=(255,185,49) if key=='juice' else (150,92,35),outline=(255,224,137),width=3)
  t(128,238,sub,20,'white' if key!='tea' else (74,44,25))
 elif key in ('ramencup','ramenbag'):
  d.polygon([(0,0),(256,0),(256,70),(0,108)],fill=(44,23,20));t(128,46,brand,50,k);d.ellipse((30,91,226,231),fill=(235,222,195),outline=(76,32,20),width=6);d.ellipse((43,105,213,217),fill=(172,59,24))
  for j in range(15):
   x=rng.randint(65,175);y=rng.randint(125,185);d.arc((x-20,y-15,x+42,y+20),10,310,fill=(249,197,89),width=4)
  for j in range(10):
   x=rng.randint(66,187);y=rng.randint(124,195);d.rectangle((x,y,x+8,y+3),fill=(63,120,48))
  t(128,242,sub,18,'white')
 elif key in ('tissue','soap','rice','meal'):
  d.rectangle((0,0,255,70),fill=k);t(128,34,brand,37,'white');d.ellipse((42,87,214,216),outline=k,width=6);t(128,151,sub,34,k);t(128,238,'DAILY SELECT',19,k)
 else:
  d.polygon([(0,0),(256,0),(256,63),(0,118)],fill=k);t(128,47,brand,43,'white' if key not in ('onion','cracker','candy') else (37,52,39))
  for j in range(8):
   x=rng.randint(47,210);y=rng.randint(130,206);rx=rng.randint(17,36);ry=rng.randint(12,24)
   if key=='choco':d.rounded_rectangle((x-rx,y-ry,x+rx,y+ry),radius=4,fill=(128,67,45),outline=(216,143,91),width=2)
   else:
    d.ellipse((x-rx,y-ry,x+rx,y+ry),fill=(248,187,79),outline=(172,104,39),width=2);d.arc((x-rx+3,y-ry+3,x+rx-3,y+ry-3),180,340,fill=(255,231,151),width=3)
    if key=='onion':d.ellipse((x-rx//2,y-ry//2,x+rx//2,y+ry//2),fill=c)
  t(128,238,sub,20,'white' if key!='chips' else (73,44,24))
 if shape in ('bag','box','carton'):
  d.rectangle((0,249,255,255),fill=accent);d.rectangle((222,220,254,244),fill=(250,246,232))
  for j in range(10):
   if j%3!=1:line(d,(224+j*2,223,224+j*2,241),(35,35,29),1)
for s in spec:tile(s[0],s[3],lambda d,i,s=s:label(d,i,s),r=.34 if s[5] in ['bag','bottle','can'] else .65)
tile('cardboard',(168,130,85),lambda d,i:(d.rectangle((0,0,255,255),outline=(132,99,60),width=3),d.rectangle((115,0,140,255),fill=(190,154,104)),txt(d,(68,125),'공동 물류',23,(95,74,50))),r=.92,noise=4)
def fascia(d,im):
 a=Image.new('RGB',(720,176),(244,241,228));q=ImageDraw.Draw(a)
 q.rounded_rectangle((26,21,149,145),radius=25,fill=(20,91,75));q.arc((53,43,122,112),195,345,fill=(248,189,67),width=12);q.line((58,106,117,106),fill=(248,189,67),width=8)
 txt(q,(171,64),'하루',91,(18,83,69),anchor='lm');txt(q,(377,64),'24',99,(219,130,41),anchor='lm');txt(q,(178,144),'H A R U   M A R K E T',29,(59,91,79),anchor='lm')
 im.paste(a.resize(im.size,Image.Resampling.LANCZOS))
tile('fascia',(244,241,228),fascia,r=.48)
def fascia_right(d,im,branch='우리동네점'):
 a=Image.new('RGB',(720,176),(244,241,228));q=ImageDraw.Draw(a)
 q.line((28,39,28,143),fill=(153,167,149),width=3);txt(q,(66,57),branch,47,(18,83,69),anchor='lm');txt(q,(66,119),'24시간  ·  매일 가까이',30,(72,95,82),False,anchor='lm')
 q.rounded_rectangle((575,40,687,131),radius=12,outline=(18,83,69),width=4);txt(q,(631,75),'24h',34,(18,83,69));txt(q,(631,111),'OPEN',16,(18,83,69))
 im.paste(a.resize(im.size,Image.Resampling.LANCZOS))
tile('fascia.right',(244,241,228),fascia_right,r=.48);tile('fascia.base',(244,241,228),r=.48)

def blade(d,i):
 d.rectangle((0,0,511,511),fill=(245,242,232));d.rounded_rectangle((76,44,434,314),radius=48,fill=(20,91,75));txt(d,(256,174),'하루',116,'white');txt(d,(256,390),'24',164,(216,132,37));d.rectangle((0,474,511,511),fill=(20,91,75))
tile('blade',(245,242,232),blade,r=.44)
def event(d,i):
 d.rectangle((0,0,255,255),fill=(24,82,143));txt(d,(128,31),'여름 특가',35,'white');txt(d,(128,111),'2+1',91,(255,219,68));txt(d,(128,183),'시원한 음료',28,'white');txt(d,(128,230),'행사 상품 확인',15,(210,231,244),False)
tile('event',(24,82,143),event)
def notice(d,i):
 d.rectangle((0,0,255,255),fill=(246,245,237));d.rectangle((0,0,255,40),fill=(36,49,54));txt(d,(128,20),'매장 안내',26,'white')
 for j,st in enumerate(['24시간 영업','카드 · 현금 결제','택배 접수','문의는 계산대로']):txt(d,(15,69+j*43),st,22,(46,60,63),False,anchor='lm')
tile('notice',(246,245,237),notice)
def perforation(d,i):
 for y in range(5,255,9):
  for x in range(5,255,9):d.ellipse((x,y,x+1,y+2),fill=(118,125,121))
tile('peg',(204,209,205),perforation,r=.55,noise=1.4)
tile('stone',(163,161,154),lambda d,i:d.rectangle((0,0,255,255),outline=(111,115,110),width=2),r=.81,noise=4)
tile('clearlabel',(235,237,229),r=.26)
def coolerhead(d,i):
 d.rectangle((0,0,255,255),fill=(31,115,93));d.rectangle((0,180,255,255),fill=(27,96,79));
 txt(d,(128,78),'COLD DRINKS',28,'white');txt(d,(128,132),'음료 · 생수',42,'white');txt(d,(128,214),'차갑게 보관',18,(214,240,230),False)
tile('coolerhead',(31,115,93),coolerhead,r=.42)
def services(d,i):
 d.rectangle((0,0,255,255),fill=(239,239,230));d.rectangle((0,0,255,67),fill=(19,91,74));txt(d,(128,35),'하루 생활서비스',27,'white')
 for j,(title,sub) in enumerate([('택배 접수','운송장 확인'),('교통카드','충전 안내'),('봉투 · 영수증','계산대 문의')]):
  yy=83+j*55;d.rounded_rectangle((12,yy,244,yy+45),radius=4,outline=(180,191,177),width=2);txt(d,(22,yy+13),title,19,(25,74,58),anchor='lm');txt(d,(235,yy+31),sub,14,(77,88,76),False,anchor='rm')
tile('services',(239,239,230),services,r=.74)
def counterad(d,i):
 d.rectangle((0,0,255,255),fill=(248,245,235));d.rectangle((0,0,255,46),fill=(242,169,63));txt(d,(128,23),'TODAY PICK',19,(91,55,24));
 txt(d,(128,98),'2+1',77,(20,109,87));txt(d,(128,166),'시원한 음료',28,(52,84,70));txt(d,(128,224),'하루24 추천',17,(105,100,86),False)
tile('counterad',(248,245,235),counterad,r=.66)
# Distinct original products with independent art direction; same physical pack as family.
variants=[
 ('chips','감자결','허브솔트',(26,100,87),(240,218,151),'chip'),
 ('chips','포테이토팝','매콤바비큐',(165,43,36),(255,188,87),'chip'),
 ('chips','노을칩','버터구이',(238,183,74),(71,49,28),'chip'),
 ('onion','어니언톡','양파크림',(234,231,211),(57,119,82),'ring'),
 ('onion','곡물동그리','구운옥수수',(72,116,167),(255,205,104),'ring'),
 ('cracker','달빛샌드','바닐라',(36,57,120),(247,229,180),'cookie'),
 ('cracker','참깨바삭','통참깨',(232,217,181),(111,72,45),'cookie'),
 ('choco','카카오숲','진한카카오',(53,72,61),(235,193,130),'choc'),
 ('choco','스윗블록','크런치',(100,46,94),(249,200,145),'choc'),
 ('candy','복숭아젤리','말랑말랑',(242,173,175),(145,57,92),'fruit'),
 ('candy','청포도톡','상큼한맛',(198,221,135),(43,95,60),'fruit'),
 ('candy','베리팝','딸기맛',(45,72,139),(250,146,166),'fruit'),
 ('cookie','소담쿠키','버터풍미',(239,224,197),(111,74,45),'cookie'),
 ('cookie','오후과자','초코칩',(31,105,129),(252,204,130),'cookie'),
 ('granola','고소한아침','견과곡물',(199,153,111),(74,66,42),'cookie'),
 ('seaweed','소금바다','참기름맛',(21,57,77),(218,225,176),'seaweed'),
 ('bread','몽글빵','크림치즈',(232,218,190),(94,116,160),'cookie'),
 ('ramenbag','붉은국물','매운맛',(91,30,28),(249,207,108),'noodle'),
 ('ramenbag','멸치한그릇','맑은국물',(85,128,126),(251,229,160),'noodle'),
]
def snack_art(d,im,v):
 family,brand,sub,bg,fg,motif=v; rng=random.Random(brand)
 d.rectangle((0,0,255,255),fill=bg)
 style=rng.randrange(3)
 if style==0:d.polygon([(0,0),(255,0),(255,69),(0,113)],fill=fg);textcol=bg
 elif style==1:d.rounded_rectangle((13,14,243,100),radius=28,outline=fg,width=3);textcol=fg
 else:d.rectangle((0,0,255,100),fill=fg);textcol=bg
 n=47 if len(brand)<=4 else 37
 txt(d,(128,53),brand,n,textcol);txt(d,(128,94),sub,19,fg if style!=2 else bg,False)
 # product art, layered shaded volume with restrained highlights
 for j in range(7):
  x=rng.randrange(50,205);y=rng.randrange(138,207);rx=rng.randrange(23,39);ry=rng.randrange(13,24)
  if motif=='choc':
   d.rounded_rectangle((x-rx,y-ry,x+rx,y+ry),radius=6,fill=(94,52,37),outline=(169,111,74),width=3);line(d,(x,y-ry+4,x,y+ry-4),(64,33,23),3)
  elif motif=='seaweed':
   d.polygon([(x-rx,y-ry),(x+rx,y-ry-7),(x+rx-4,y+ry),(x-rx+4,y+ry+5)],fill=(29,60,42),outline=(82,108,62))
  elif motif=='fruit':
   d.ellipse((x-rx,y-ry,x+rx,y+ry),fill=(215,108,128) if '포도' not in brand else (120,176,77),outline=(249,210,188),width=3);d.ellipse((x-12,y-10,x-1,y-4),fill=(255,224,202))
  elif motif=='noodle':
   d.arc((x-rx,y-ry,x+rx,y+ry),20,340,fill=(250,198,105),width=5)
  else:
   d.ellipse((x-rx,y-ry,x+rx,y+ry),fill=(196,125,48),outline=(127,76,34),width=2);d.ellipse((x-rx+3,y-ry+2,x+rx-2,y+ry-4),fill=(242,187,86));d.arc((x-rx+4,y-ry+4,x+rx-5,y+ry-6),180,340,fill=(255,229,146),width=3)
   if motif=='ring':d.ellipse((x-rx*.45,y-ry*.45,x+rx*.45,y+ry*.45),fill=bg)
   if motif=='cookie':
    for k in range(6):
     xx=x+rng.randrange(-12,13);yy=y+rng.randrange(-7,8);d.ellipse((xx,yy,xx+3,yy+3),fill=(112,69,40))
 d.rectangle((0,235,255,255),fill=fg);txt(d,(12,245),'오리지널  ·  60g',12,bg,False,anchor='lm')
 d.rectangle((220,215,249,232),fill=(248,244,232));[line(d,(222+j*2,217,222+j*2,230),(43,40,32),1) for j in range(12) if j%3!=1]
variants+=EXTRA
variantmap={}
for j,v in enumerate(variants):
 key='sku.'+str(j);variantmap.setdefault(v[0],[]).append((key,v[1],v[2]));tile(key,v[3],lambda d,i,v=v:snack_art(d,i,v),r=rough[v[0]])
# V5 real food photo print, replacing primitive food illustrations.
photos=load_photos(P/'food-photo-sheet.png')
familyphoto={'chips':'chip','onion':'ring','cracker':'sand','choco':'choc','cookie':'cookie','granola':'oat','seaweed':'seaweed','bread':'bread','candy':'peach','ramenbag':'spicy','ramencup':'spicy'}
def overwrite(key,img):
 i=names[key];atlas.paste(img,(i%G*N,i//G*N))
for s in spec:
 if s[0] in familyphoto:
  im=Image.new('RGB',(256,256));pack_art(im,s[1],s[2],s[3],s[4],familyphoto[s[0]],photos,s[0]);overwrite(s[0],im)
for j,v in enumerate(variants):
 key='sku.'+str(j);family,brand,sub,bg,fg,motif=v
 if j<19:
  motif={'chip':'chip','ring':'ring','cookie':familyphoto.get(family,'cookie'),'choc':'choc','fruit':('grape' if '포도' in brand else 'berry' if '베리' in brand else 'peach'),'seaweed':'seaweed','noodle':'soup' if '멸치' in brand else 'spicy'}[motif]
 im=Image.new('RGB',(256,256));pack_art(im,brand,sub,bg,fg,motif,photos,key);overwrite(key,im)
# Reverse printing used on bag rear faces; labeled as fictional game packaging.
def backprint(d,i):
 d.rectangle((0,0,255,255),fill=(227,222,204));d.rectangle((16,17,239,238),fill=(250,246,225),outline=(88,84,71),width=2)
 txt(d,(28,33),'제품 정보',20,(44,43,39),anchor='lm')
 for y,t in [(60,'보관방법 · 직사광선 피함'),(78,'원재료 및 알레르기 정보'),(96,'개봉 후 가급적 빨리 섭취')]:txt(d,(27,y),t,12,(42,42,37),False,anchor='lm')
 d.rectangle((26,112,230,179),outline=(53,54,49),width=2);txt(d,(34,125),'영양정보',13,(42,42,37),anchor='lm')
 for y in [139,152,165]:line(d,(30,y,226,y),(122,120,107),1)
 for j in range(36):
  if j%3!=1:line(d,(35+j*3,190,35+j*3,216),(35,35,31),1+(j%2))
 txt(d,(185,202),'D21',12,(50,50,42))
tile('pack.back',(245,240,219),backprint,r=.42)
# brand-specific front faces, window band and interior signs.
for b in BRANDS:
 k=b[0]
 for kind in ('main','right','blade'):
  key={'main':'fascia','right':'fascia.right','blade':'blade'}[kind] if k=='haru' else 'brand-sign.'+k+'.'+kind
  if k=='haru':
   im=Image.new('RGB',(512,512));brand_sign(im,b,kind);overwrite(key,im)
  else:tile(key,b[4],lambda d,i,b=b,kind=kind:brand_sign(i,b,kind),r=.48)
 for name,col in [('base',b[4] if k in ('on','moa') else b[6]),('trim',b[4]),('accent',b[5])]:tile('brand.'+k+'.'+name,col,r=.47)
 for kind in ('promo','event','price','snack','daily','ramen','coolerhead','services','pos','counterad'):
  tile('brand.'+k+'.'+kind,b[6],lambda d,i,b=b,kind=kind:brand_graphic(i,b,kind),r=.66)
# Catalog is independent of instance identity.
catalog={s[0]:dict(sku=s[0],family=s[0],name=s[1],flavor=s[2],shape=s[5]) for s in spec}
for j,v in enumerate(variants):catalog['sku.'+str(j)]=dict(sku='sku.'+str(j),family=v[0],name=v[1],flavor=v[2],shape=next(s[5] for s in spec if s[0]==v[0]))
# vertex stream: position, normal, atlas uv, roughness, object id, opacity, emissive
V=[]; groups=[]; entities=[]; obstacles=[]; products=[]; doors=[]
def record(id,kind,center,size,parent='store',motion='static',**kw):
 e=dict(id=id,parentId=parent,kind=kind,motion=motion,local={'position':center,'rotation':[0,0,0,1]},cellId='haru24',surface={'id':'fixture','friction':.6,'restitution':.05},anchors=[],state={},size=size,**kw);entities.append(e);return e
def tri(a,b,c,mat,uvs=((0,0),(1,0),(1,1)),oid=0,alpha=1,emit=0,normals=None):
 a,b,c=map(np.array,(a,b,c));n=np.cross(b-a,c-a);n=n/max(np.linalg.norm(n),1e-8);idx=names[mat]; # inset atlas uv prevents bleed
 for j,(p,uv) in enumerate(zip((a,b,c),uvs)):
  u=(idx%G*N+4+uv[0]*(N*large.get(mat,1)-8))/A;v=(idx//G*N+4+(1-uv[1])*(N*large.get(mat,1)-8))/A;V.extend([*p,*(normals[j] if normals is not None else n),u,v,rough[mat],oid,alpha,emit])
def quad(a,b,c,d,mat,oid=0,alpha=1,emit=0,uv=((0,0),(1,0),(1,1),(0,1))):
 tri(a,b,c,mat,(uv[0],uv[1],uv[2]),oid,alpha,emit);tri(a,c,d,mat,(uv[0],uv[2],uv[3]),oid,alpha,emit)
def box(x,y,z,w,h,d,mat,front=None,oid=0,alpha=1,emit=0):
 X=x-w/2;Y=y-h/2;Z=z-d/2;Q=x+w/2;T=y+h/2;S=z+d/2
 # front +z, back -z, left, right, top, bottom
 for k,pts in enumerate([[(X,Y,S),(Q,Y,S),(Q,T,S),(X,T,S)],[(Q,Y,Z),(X,Y,Z),(X,T,Z),(Q,T,Z)],[(X,Y,Z),(X,Y,S),(X,T,S),(X,T,Z)],[(Q,Y,S),(Q,Y,Z),(Q,T,Z),(Q,T,S)],[(X,T,S),(Q,T,S),(Q,T,Z),(X,T,Z)],[(X,Y,Z),(Q,Y,Z),(Q,Y,S),(X,Y,S)]]):quad(*pts,front if front and k==0 else mat,oid,alpha,emit)
def fixture(id,kind,x,y,z,w,h,d):
 e=record(id,kind,[x,y,z],[w,h,d]);obstacles.append([x-w/2,z-d/2,x+w/2,z+d/2,id]);return e
# building: front at z=3.4; store depth from -4.3 to +3.4, width 7.2; rear 1.4m service bay
record('store','building',[0,0,0],[7.4,3.25,7.9],parent=None)
for ix in range(-6,6):
 for iz in range(-7,6):box(ix*.60+.3,-.045,iz*.60+.3,.60,.09,.60,'floor')
for ix in range(-9,9):
 for iz in range(6,11):box(ix*.60+.3,-.09,iz*.60+.3,.6,.09,.6,'sidewalk')
box(0,-.14,8.7,20,.18,4.3,'road');box(0,-.10,-.44,7.55,.14,8.02,'floor')
# walls, external cladding & base
for id,x,z,w,d in [('west',-3.72,-.45,.22,8.0),('east',3.72,-.45,.22,8.0),('rear',0,-4.45,7.6,.22)]:
 box(x,1.57,z,w,3.14,d,'wall');fixture('wall.'+id,'wall',x,1.57,z,w,3.14,d);box(x,.095,z,w+.02,.19,d+.02,'charcoal')
# ceiling grid + external parapet
box(0,3.11,-.46,7.6,.19,8.0,'ceiling');box(0,3.35,-.46,7.7,.28,8.05,'wall')
for x in [-2.4,-1.2,0,1.2,2.4]:box(x,3.005,-.45,.015,.016,7.8,'steel')
for z in [-3.6,-2.4,-1.2,0,1.2,2.4]:box(0,3.005,z,7.4,.016,.015,'steel')
for x in [-2.35,0,2.35]:
 for z in [-2.8,-.65,1.55]:
  if x==0 and z==-.65:continue
  box(x,2.99,z,.34,.055,1.20,'steel');box(x,2.956,z,.29,.012,1.15,'light',emit=.9)
box(0,2.97,-.7,.78,.085,.78,'white');box(0,2.918,-.7,.55,.02,.55,'vent')
# front glazing and sliding entrance (door IDs 1,2); front fascia
box(0,2.92,3.48,7.5,.70,.25,'white');box(0,2.92,3.616,7.35,.65,.018,'fascia.base',emit=.12);box(-1.97,2.92,3.628,3.15,.60,.006,'fascia',emit=.12);box(1.72,2.92,3.628,3.48,.60,.006,'fascia.right',emit=.12);box(0,2.56,3.55,7.55,.055,.33,'orange');box(0,3.30,3.48,7.55,.08,.32,'mint')
box(0,3.218,3.64,7.38,.09,.035,'mint');box(0,2.585,3.64,7.38,.045,.035,'mint')
box(3.43,2.73,3.68,.035,.055,.44,'charcoal');box(3.43,3.17,3.68,.035,.055,.44,'charcoal')
box(3.43,2.95,3.92,.09,.59,.47,'white')
# Double sided projecting sign at 90 degrees to fascia.
quad((3.48,2.67,4.15),(3.48,2.67,3.69),(3.48,3.23,3.69),(3.48,3.23,4.15),'blade')
quad((3.38,2.67,3.69),(3.38,2.67,4.15),(3.38,3.23,4.15),(3.38,3.23,3.69),'blade')
box(-2.89,.52,3.495,1.48,.18,.007,'mint');box(1.77,.52,3.495,3.68,.18,.007,'mint')
# entrance left of center x=-1.1, gap [-2.05,-.15]
for x,w in [(-2.89,1.62),(1.77,3.84)]:
 box(x,.14,3.48,w,.28,.17,'charcoal');box(x,2.43,3.48,w,.11,.14,'charcoal');box(x,1.32,3.48,w-.06,2.08,.024,'glass',alpha=.22);fixture('frontglass.'+str(x),'window',x,1.32,3.48,w,2.12,.12)
 for xx in [x-w/2,x+w/2]+([x,x+.96,x-.96] if w>2 else [x]):box(xx,1.33,3.48,.055,2.2,.11,'charcoal')
for oid,x,shift in [(1,-1.57,-.93),(2,-.63,.93)]:
 st=len(V)
 for xx in [x-.455,x+.455]:box(xx,1.17,3.48,.045,2.30,.09,'charcoal',oid=oid)
 for yy in [.055,2.29]:box(x,yy,3.48,.95,.06,.09,'charcoal',oid=oid)
 box(x,1.17,3.48,.88,2.20,.024,'glass',oid=oid,alpha=.20);box(x+(0.34 if oid==1 else -.34),1.12,3.54,.035,.33,.07,'steel',oid=oid)
 for k in range(st+2,len(V),12):V[k]-=.12
 doors.append(dict(oid=oid,id='entry.'+str(oid),center=[x,1.17,3.36],size=[.94,2.30,.12],slide=shift));record('entry.'+str(oid),'door',[x,1.17,3.36],[.94,2.30,.12],motion='kinematic',renderId=oid)
box(-1.10,2.43,3.48,2.0,.16,.21,'charcoal');box(-1.1,.003,2.92,1.8,.015,.78,'rubber')
box(2.67,1.48,3.461,.42,.58,.012,'promo');box(2.68,1.48,3.50,.42,.58,.012,'promo')
# stock room partition left, cooler bank right across rear
box(-2.73,1.51,-2.72,1.82,3.0,.13,'wall');fixture('stock.partition','wall',-2.73,1.51,-2.72,1.82,3,.13)
box(-.95,2.65,-2.72,1.74,.72,.13,'wall');box(-.27,1.5,-2.72,.16,3,.13,'wall');fixture('stock.jamb','wall',-.27,1.5,-2.72,.16,3,.13)
box(-.58,1.50,-2.72,.48,3,.13,'wall');fixture('stock.infill','wall',-.58,1.50,-2.72,.48,3,.13)
# hinge on left of stock door, x=-1.80 to -.82
box(-1.30,1.10,-2.72,.96,2.16,.064,'steel',oid=3);box(-1.30,1.62,-2.68,.54,.18,.015,'stock',oid=3);box(-.90,1.01,-2.66,.09,.045,.08,'charcoal',oid=3)
doors.append(dict(oid=3,id='stock.door',center=[-1.3,1.1,-2.72],size=[.96,2.16,.08],pivot=[-1.78,-2.72],angle=-1.45));record('stock.door','door',[-1.30,1.10,-2.72],[.96,2.16,.08],motion='kinematic',renderId=3)
# stock partition remaining side behind cooler
box(.95,1.50,-3.52,.12,3.0,1.62,'wall');fixture('stock.side','wall',.95,1.50,-3.52,.12,3,1.62)
for k,(xx,zz) in enumerate([(-3.35,-3.48),(-3.35,-3.02)]):
 count=2 if k==0 else 1
 for j in range(count):box(xx,.16+j*.32,zz,.43,.32,.39,'cardboard')
 fixture('stock.cartons.'+str(k),'storage',xx,.16*count,zz,.43,.32*count,.39)
# product geometry and item entities
S={s[0]:s for s in spec}
def lathe(x,y,z,profile,mat,oid,seg=16):
 for k in range(len(profile)-1):
  r0,y0,m=profile[k];r1,y1,_=profile[k+1];m=m or mat;dy=y1-y0;dr=r1-r0
  for i in range(seg):
   a=2*math.pi*i/seg-math.pi;b=2*math.pi*(i+1)/seg-math.pi
   pts=[(x+r0*math.sin(a),y+y0,z+r0*math.cos(a)),(x+r0*math.sin(b),y+y0,z+r0*math.cos(b)),(x+r1*math.sin(b),y+y1,z+r1*math.cos(b)),(x+r1*math.sin(a),y+y1,z+r1*math.cos(a))]
   uv=[(i/seg,0),((i+1)/seg,0),((i+1)/seg,1),(i/seg,1)]
   na=np.array([dy*math.sin(a),-dr,dy*math.cos(a)]);nb=np.array([dy*math.sin(b),-dr,dy*math.cos(b)]);na/=max(np.linalg.norm(na),1e-8);nb/=max(np.linalg.norm(nb),1e-8)
   if r0>0:tri(pts[0],pts[1],pts[2],m,[uv[0],uv[1],uv[2]],oid,normals=[na,nb,nb])
   if r1>0:tri(pts[0],pts[2],pts[3],m,[uv[0],uv[2],uv[3]],oid,normals=[na,nb,na])
def item(key,x,y,z,face=1,parent='store'):
 s=S[key];_,brand,sub,bg,accent,shape,w,h=s;oid=16+len(products); d=w*.72 if shape in ['box','carton','bag'] else w
 start=len(V)
 if shape in ['bottle','can','cup']:
  r=w/2
  if shape=='bottle':
   body='clearlabel' if key in ('water','sports') else 'orange' if key=='juice' else 'wood'
   cap='mint' if key=='tea' else 'white'
   pro=[(0,0,body),(r*.83,0,body),(r,.012,body),(r,h*.29,key),(r,h*.68,body),(r*.96,h*.76,body),(r*.60,h*.86,body),(r*.32,h*.88,cap),(r*.35,h*.98,cap),(0,h*.98,None)]
  elif shape=='can':pro=[(0,0,'steel'),(r*.87,0,'steel'),(r,.012,key),(r,h-.012,'steel'),(r*.88,h,'steel'),(0,h,None)]
  else:pro=[(r*.73,0,key),(r*.95,h*.88,'white'),(r,h*.90,'white'),(r,h,'white'),(0,h,None)]
  lathe(x,y,z,pro,key,oid)
 elif shape=='bag':
  # pillowed bag, sealed tapered ends; front texture over full surface, not a flat card
  xs=[-.5,-.47,-.36,-.18,0,.18,.36,.47,.5];ys=[0,.035,.08,.20,.38,.62,.80,.92,.965,1];front=[];back=[]
  for yy in ys:
   row=[];row2=[];bulge=math.sin(math.pi*yy)**.6
   for xx in xs:
    thick=d*(.035+.415*bulge*(1-(abs(xx)*2)**2))*(1+.07*math.sin(xx*39+yy*11+oid*.31));row.append((x+xx*w,y+yy*h,z+face*thick));row2.append((x+xx*w,y+yy*h,z-face*thick))
   front.append(row);back.append(row2)
  for j in range(len(ys)-1):
   for i in range(len(xs)-1):
    uv=((xs[i]+.5,ys[j]),(xs[i+1]+.5,ys[j]),(xs[i+1]+.5,ys[j+1]),(xs[i]+.5,ys[j+1]));quad(front[j][i],front[j][i+1],front[j+1][i+1],front[j+1][i],key,oid,uv=uv);quad(back[j][i+1],back[j][i],back[j+1][i],back[j+1][i+1],'pack.back',oid,uv=uv)
  for j in range(len(ys)-1):
   quad(back[j][0],front[j][0],front[j+1][0],back[j+1][0],key,oid);quad(front[j][-1],back[j][-1],back[j+1][-1],front[j+1][-1],key,oid)
  quad(back[0][0],back[0][-1],front[0][-1],front[0][0],key,oid);quad(front[-1][0],front[-1][-1],back[-1][-1],back[-1][0],key,oid)
 elif shape=='tray':
  d=.13;box(x,y+h*.35,z,w,h*.7,d,'charcoal',oid=oid);box(x,y+h*.85,z,w*.98,h*.25,d*.98,key,oid=oid); # label across top
 elif shape=='carton':
  box(x,y+h*.43,z,w,h*.86,d,key,oid=oid);quad((x-w/2,y+h*.86,z+d/2),(x+w/2,y+h*.86,z+d/2),(x+w/2,y+h,z),(x-w/2,y+h,z),'white',oid);quad((x+w/2,y+h*.86,z-d/2),(x-w/2,y+h*.86,z-d/2),(x-w/2,y+h,z),(x+w/2,y+h,z),'white',oid)
 else:box(x,y+h/2,z,w,h,d,key,oid=oid)
 # rotate geometry in x/z so package front faces aisle if required (boxes textured all sides)
 id=f'item.{oid}';products.append(dict(id=id,oid=oid,name=brand+' '+sub,sku=key,center=[x,y+h/2,z],size=[w,h,d],parentId=parent));record(id,'product',[x,y+h/2,z],[w,h,d],parent=parent,motion='dynamic',renderId=oid,sku=key)
# central gondola: long direction z; shelves on both sides of central spine; product fronts facing x by rotating positions & normals
# rotation of newly appended vertices around a point

def rotate_recent(start,x,z,a):
 co,si=math.cos(a),math.sin(a)
 for k in range(start,len(V),12):
  dx,dz=V[k]-x,V[k+2]-z;V[k]=x+co*dx+si*dz;V[k+2]=z-si*dx+co*dz;nx,nz=V[k+3],V[k+5];V[k+3]=co*nx+si*nz;V[k+5]=-si*nx+co*nz
# shelf module wall direction +z (can rotate as needed)
def shelf(id,x,z,w,depth,height,levels,keys,angle=0,face=1):
 start=len(V);box(x,.10,z,w,.20,depth,'charcoal');box(x,height/2,z-depth/2+.025,w,height,.045,'peg');
 for xx in [x-w/2+.035,x+w/2-.035]:box(xx,height/2,z-depth/2+.06,.045,height,.045,'steel')
 for j,yy in enumerate(levels):
  box(x,yy,z,w,.035,depth,'steel');box(x,yy+.005,z+depth/2+.009,w,.040,.025,'charcoal');
  for q in range(max(1,int(w/.22))):box(x-w/2+.12+q*.22,yy+.008,z+depth/2+.023,.11,.033,.009,'price')
 rotate_recent(start,x,z,angle)
 co,si=math.cos(angle),math.sin(angle);ww=abs(co)*w+abs(si)*depth;dd=abs(si)*w+abs(co)*depth
 fixture(id,'shelf',x,height/2,z,ww,height,dd)
 for j,yy in enumerate(levels):
  xx=x-w/2+.035;idx=0
  while xx<x+w/2-.09:
   key=keys[(j*3+idx//2)%len(keys)];s=S[key];iw=s[6];xx+=iw/2
   if xx+iw/2>x+w/2-.025:break
   if R.random()>.025:
    for row in range(2 if depth>.34 or id.startswith('low.') else 1):
     zz=z+depth/2-.065-row*(iw+.025);px=x+co*(xx-x)+si*(zz-z);pz=z-si*(xx-x)+co*(zz-z);st=len(V);item(key,px,yy+.020,pz,parent=id);rotate_recent(st,px,pz,angle)
   xx+=iw/2+.007;idx+=1
# one gondola with 3 linked bays, two sides. center x=-.05; shelves face +/-x
for j in range(3):
 z=-.9+j*.94
 shelf('gondola.e.'+str(j),.05+.22,z,.91,.44,1.48,[.20,.50,.80,1.10],['chips','onion','cracker','choco','candy'],math.pi/2)
 shelf('gondola.w.'+str(j),.05-.22,z,.91,.44,1.48,[.20,.50,.80,1.10],['ramencup','ramenbag','rice','bread','cracker'],-math.pi/2)
# endcap near front
shelf('endcap',.05,1.58,.88,.29,1.33,[.20,.52,.84,1.12],['bread','candy','choco'])
# west wall shelving along the aisle
for j in range(4):shelf('west.rack.'+str(j),-3.36,-1.86+j*.94,.91,.48,1.87,[.18,.49,.80,1.11,1.43],['ramenbag','rice','tissue','soap','cracker'],math.pi/2)
# east wall shelving (toward rear); open fresh counter in rear-right
for j in range(2):shelf('east.rack.'+str(j),3.36,.1+j*.94,.91,.45,1.84,[.19,.50,.81,1.12,1.43],['tissue','soap','bread','cracker','candy'],-math.pi/2)
# five cooler doors: bank across back right. upgraded as hero prop with canopy, end panels, interior rails and condenser details
for j in range(5):
 x=-.08+j*.70;z=-2.95;oid=4+j;id='cooler.'+str(j)
 fixture(id,'refrigerator',x,1.12,z,.70,2.24,.71)
 # cabinet shell and side insulation panels
 box(x,.11,z,.70,.22,.71,'charcoal');box(x,2.15,z,.70,.16,.71,'charcoal');box(x,1.08,z-.325,.70,2.02,.06,'white')
 box(x-.346,1.11,z,.028,2.00,.69,'white');box(x+.346,1.11,z,.028,2.00,.69,'white')
 # decorative canopy and lit header
 box(x,2.32,z+.01,.70,.18,.71,'charcoal');box(x,2.29,z+.343,.66,.28,.018,'coolerhead',emit=.22);box(x,2.22,z+.30,.62,.055,.05,'light',emit=.92)
 # condenser grille and kick plate
 box(x,.27,z+.31,.60,.22,.024,'vent');box(x,.06,z+.28,.64,.06,.06,'rubber')
 # shelf stack, rails and rear uprights
 for yy in [.38,.73,1.08,1.43,1.78]:
  box(x,yy,z,.60,.024,.54,'steel');box(x,yy+.003,z+.267,.60,.030,.015,'price');box(x,yy+.12,z+.285,.58,.010,.010,'light',emit=.45)
 for xx in [x-.28,x,x+.28]: box(xx,1.08,z-.02,.015,1.56,.52,'clearlabel',alpha=.16)
 # products (front two rows + reserve third row added later)
 keys=['water','tea','juice','soda','coffee','milk'] if j<3 else ['milk','juice','meal','bread','coffee']
 for k,yy in enumerate([.38,.73,1.08,1.43,1.78]):
  key=keys[(j+k)%len(keys)];iw=S[key][6]
  for a in range(int(.58/(iw+.016))):
   for depth in range(2):
    if R.random()>.07:item(key,x-.28+iw/2+a*(iw+.016),yy+.015,z+.19-depth*(iw+.035),parent=id)
 # door frame and glass leaf
 for xx in [x-.325,x+.325]:box(xx,1.18,z+.343,.038,1.84,.050,'charcoal',oid=oid)
 for yy in [.33,2.03]:box(x,yy,z+.343,.67,.040,.050,'charcoal',oid=oid)
 box(x,1.18,z+.343,.595,1.72,.010,'glass',oid=oid,alpha=.12);box(x+.27,1.18,z+.385,.026,.33,.055,'steel',oid=oid)
 box(x+.275,1.18,z+.397,.012,.26,.020,'rubber',oid=oid)
 doors.append(dict(oid=oid,id=id+'.door',center=[x,1.22,z+.343],size=[.68,1.83,.06],pivot=[x-.34,z+.343],angle=-1.47));record(id+'.door','door',[x,1.22,z+.343],[.68,1.83,.06],parent=id,motion='kinematic',renderId=oid)
# continuous top sign over full bank
box(1.32,2.44,-2.60,3.58,.26,.10,'mint');box(1.32,2.44,-2.535,3.40,.22,.014,'coolerhead',emit=.16)
# checkout counter near front right, customer side -z, work side +z. treated as hero asset with impulse rack and payment tools
fixture('checkout','counter',2.45,.56,2.28,2.08,1.12,.86)
box(2.45,.55,2.28,2.02,1.08,.80,'wood');box(2.45,.07,2.28,2.02,.14,.80,'charcoal');box(2.45,1.09,2.28,2.10,.06,.90,'white')
box(2.45,.66,1.90,1.98,.16,.026,'counterad');
# counter cabinet seams and toe-kick
for xx in [1.82,2.45,3.08]: box(xx,.56,1.89,.018,.92,.03,'steel')
# customer acrylic impulse rack + candy display
box(2.74,1.15,2.05,.62,.16,.22,'white');box(2.74,1.22,2.05,.58,.014,.20,'glass',alpha=.18)
for j in range(5): item('candy',2.54+j*.10,1.105,2.05,parent='checkout')
# POS stack faces cashier towards +z
box(2.66,1.13,2.39,.28,.14,.23,'charcoal');box(2.66,1.38,2.40,.40,.28,.07,'black');box(2.66,1.38,2.444,.36,.24,.012,'pos',emit=.20)
box(2.56,1.19,2.30,.10,.15,.04,'steel');box(2.56,1.27,2.30,.14,.016,.11,'white')
# scanner / payment / receipt printer
box(1.89,1.12,2.10,.20,.08,.24,'charcoal');box(1.89,1.16,2.10,.14,.014,.18,'black')
box(2.13,1.13,2.09,.18,.08,.18,'white');box(2.13,1.21,2.09,.14,.018,.13,'charcoal')
box(3.17,1.14,2.28,.27,.15,.29,'charcoal');box(3.17,1.225,2.28,.11,.020,.21,'white')
# cashier side storage and bag rack
box(3.03,.66,2.58,.44,.74,.16,'white');box(2.98,1.08,2.60,.28,.20,.06,'charcoal');box(2.22,1.30,2.56,.10,.22,.08,'charcoal');box(2.22,1.42,2.56,.14,.06,.14,'black')
# checkout service information cabinet
box(2.45,1.84,3.18,1.62,.92,.10,'white');box(2.45,1.84,3.125,1.50,.82,.015,'services')
for xx in [1.70,2.45,3.20]: box(xx,1.84,3.17,.03,.86,.10,'steel')
box(2.45,2.34,3.14,1.50,.09,.14,'charcoal')
# window-side hot food / microwave counter left of entrance
fixture('microwave.counter','counter',-2.75,.49,2.72,1.34,.98,.55);box(-2.75,.48,2.72,1.31,.96,.54,'wood');box(-2.75,.99,2.72,1.35,.055,.58,'white');box(-3.01,1.17,2.72,.47,.31,.36,'steel');box(-3.055,1.18,2.527,.31,.23,.015,'black');box(-2.85,1.19,2.526,.055,.18,.018,'charcoal');box(-2.40,1.16,2.72,.25,.29,.29,'white');box(-2.40,1.19,2.56,.13,.10,.016,'black')
# open-top freezer near right wall rear / enough clearance
fixture('freezer','freezer',3.19,.48,-1.35,.84,.96,1.35);box(3.19,.42,-1.35,.82,.84,1.35,'white');box(3.19,.85,-1.35,.84,.10,1.38,'charcoal');box(3.19,.93,-1.35,.76,.035,1.28,'glass',alpha=.28);box(3.19,.94,-1.35,.035,.04,1.30,'steel');box(3.19,.67,-1.35,.63,.29,1.18,'steel')
# signage, baskets, tactile details
box(-3.605,2.16,-.10,.035,.23,1.85,'daily');box(.05,1.51,1.44,.90,.16,.07,'snack');box(-2.65,2.44,3.37,.88,.12,.06,'mint');box(-.13,.26,2.38,.46,.48,.38,'charcoal');
for yy in [.09,.15,.21,.27,.33,.39]:box(-.13,yy,2.38,.47,.022,.40,'mint')
# Additional functional surfaces: rear wall notices, sidewall promos, counter accessories and staff shelves.
for j in range(2):
 box(-3.03+j*.69,2.43,-2.644,.62,.42,.018,'event' if j==0 else 'notice')
# wall mounted posters face into aisle
for z in [-1.65,-.65]:
 st=len(V);box(3.58,2.13,z,.50,.64,.025,'promo');rotate_recent(st,3.58,z,-math.pi/2)
# rear wall stock rack and carton boxes (shelves deliberately only in service bay)
for j in range(3):
 yy=.25+j*.53;box(-2.72,yy,-4.12,1.58,.04,.38,'steel')
 for k in range(3):box(-3.20+k*.48,yy+.17,-4.12,.43,.30,.31,'cardboard')
for xx in [-3.51,-1.93]:box(xx,.9,-4.12,.045,1.8,.38,'charcoal')
fixture('stock.rack','shelf',-2.72,.9,-4.12,1.58,1.8,.38)
# checkout point-of-sale countertop accessories
box(2.28,1.16,2.10,.18,.14,.18,'white');box(2.28,1.24,2.10,.16,.016,.15,'charcoal');box(2.98,1.18,2.48,.13,.21,.10,'promo')
# Rear display: fill the blank wall while preserving the service entrance.
shelf('rear.food',-2.71,-2.49,1.56,.30,1.96,[.22,.56,.90,1.24,1.58],['ramencup','ramenbag','rice','bread','cracker'])
box(-2.71,1.93,-2.31,1.55,.16,.033,'ramen')
for x in [-3.45,-1.97]:box(x,.97,-2.49,.035,1.85,.29,'steel')
for j in range(3):
 z=-.9+j*.94
 for x in [-.38,.48]:box(x,1.38,z,.025,.085,.90,'steel')
 for x in [-.40,.50]:box(x,.94,z-.20,.025,.115,.10,'event')
box(1.86,1.145,2.04,.12,.12,.14,'charcoal');box(1.86,1.210,2.04,.085,.015,.10,'pos',emit=.14)
box(2.92,1.13,2.42,.21,.09,.19,'charcoal');box(2.92,1.18,2.42,.16,.016,.11,'steel');box(2.92,1.19,2.39,.075,.014,.14,'white')
box(2.31,1.22,2.09,.07,.20,.06,'charcoal');box(2.31,1.32,2.09,.10,.055,.11,'black')
box(2.15,1.49,3.46,.34,.49,.014,'event');box(2.15,1.49,3.50,.34,.49,.014,'event');box(-2.84,1.52,3.50,.33,.44,.014,'notice')
for x in [-3.08,-2.45]:
 box(x,.48,2.442,.60,.83,.03,'wood');box(x+.22,.72,2.41,.025,.13,.04,'steel')
box(0,2.48,3.62,7.55,.055,.11,'charcoal');box(0,3.32,3.59,7.55,.09,.17,'charcoal')
for x in [-3.70,3.70]:
 for y in [.38,.96,1.54,2.12]:box(x,y,3.67,.21,.57,.035,'stone')
# Low second gondola, two bays, placed from measured aisle clearances.
for j,z in enumerate([-.72,.22]):
 shelf('low.e.'+str(j),-1.72+.17,z,.91,.34,1.30,[.20,.49,.78,1.07],['chips','cookie','granola','candy','onion'],math.pi/2)
 shelf('low.w.'+str(j),-1.72-.17,z,.91,.34,1.30,[.20,.49,.78,1.07],['ramenbag','ramencup','seaweed','tomato','tissue'],-math.pi/2)
shelf('low.end',-1.72,.83,.68,.29,1.22,[.20,.48,.76,1.04],['cookie','granola','candy','seaweed']);box(-1.72,1.35,.72,.68,.13,.04,'snack')
# Refrigerated reserve stock: third row in beverage bays; preserve earlier shelf-front item IDs.
for j in range(3):
 x=-.08+j*.70
 for k,yy in enumerate([.34,.69,1.04,1.39,1.74]):
  key=['water','tea','juice','soda','coffee','milk'][(j+k)%6];iw=S[key][6]
  for a in range(int(.58/(iw+.016))):
   if (a+k+j)%4: item(key,x-.28+iw/2+a*(iw+.016),yy+.015,-3.00,parent='cooler.'+str(j))
for j,k,key in [(3,0,'sports'),(4,1,'spark'),(3,3,'sports'),(4,4,'spark')]:
 x=-.08+j*.70;yy=[.34,.69,1.04,1.39,1.74][k];iw=S[key][6]
 for a in range(int(.58/(iw+.016))):item(key,x-.28+iw/2+a*(iw+.016),yy+.015,-3.04,parent='cooler.'+str(j))
# The front of the new low endcap supplies the small snack packages.
# facade trim, building number, outside curb
box(3.71,1.55,3.52,.21,3.1,.28,'wall');box(-3.71,1.55,3.52,.21,3.1,.28,'wall');box(0,.015,3.57,7.5,.07,.24,'steel')
# Preserve all original object IDs, shapes and slot transforms; vary contiguous facing families.
arr=np.asarray(V,dtype=np.float32).reshape(-1,12)
familycounts={}
for itemrec in products:
 family=itemrec['sku'];alts=variantmap.get(family)
 if not alts:continue
 oid=itemrec['oid'];rng=random.Random(itemrec['parentId']+family+str(oid//4))
 n=familycounts.get(family,0);familycounts[family]=n+1;pick=(n//(2 if len(alts)>6 else 3))%(len(alts)+1)
 if not pick:continue
 key,brand,sub=alts[pick-1];old=names[family];new=names[key]
 mask=(arr[:,9]==oid)&(np.floor(arr[:,6]*G)==old%G)&(np.floor(arr[:,7]*G)==old//G)
 arr[mask,6]+=(new%G-old%G)/G;arr[mask,7]+=(new//G-old//G)/G
 itemrec['sku']=key;itemrec['name']=brand+' '+sub
byproduct={item['id']:item for item in products}
for e in entities:
 if e['id'] in byproduct:e['sku']=byproduct[e['id']]['sku']
V=arr
# separate groups opaque / alpha using per-vertex alpha; alpha faces drawn after opaque
arr=np.asarray(V,dtype=np.float32).reshape(-1,12);tr=arr.reshape(-1,3,12);opaque=tr[:,0,10]>=.999;out=np.concatenate([tr[opaque],tr[~opaque]],axis=0).reshape(-1,12);out.tofile(P/'mesh.bin');atlas.save(P/'atlas.png',optimize=True)
# populate contact anchors and spatial state
for e in entities:
 if e['kind']=='door':
  e['anchors']=[{'id':e['id']+'.handle','entityId':e['id'],'localPosition':[e['size'][0]*.35,0,.065],'localNormal':[0,0,1],'purpose':'handle'}];e['state']={'open':False}
 elif e['kind']=='product':e['state']={'available':True,'sku':e['sku']}
meta={'version':1,'frame':'RH Y-up metres XYZW','stride':12,'opaqueVertices':int(opaque.sum()*3),'vertexCount':len(out),'entities':entities,'products':products,'doors':doors,'obstacles':obstacles,'cameras':{'outside':{'pos':[-1.15,1.68,9.15],'target':[0,1.4,.2]},'entry':{'pos':[-1.45,1.65,2.70],'target':[.48,1.28,-2.5]},'aisle':{'pos':[-.88,1.64,-.85],'target':[-.75,1.13,1.95]},'cooler':{'pos':[1.64,1.62,.1],'target':[1.3,1.20,-2.8]},'checkout':{'pos':[1.5,1.65,.85],'target':[2.35,1.18,2.40]},'leftaisle':{'pos':[-2.62,1.64,1.75],'target':[-2.32,1.15,-2.4]},'stock':{'pos':[-.65,1.63,-3.65],'target':[-2.68,1.03,-4.05]},'cooler_hero':{'pos':[4.55,1.85,-.45],'target':[1.30,1.25,-2.82]},'cooler_front':{'pos':[1.32,1.50,-.15],'target':[1.32,1.16,-2.86]},'cooler_side':{'pos':[3.55,1.58,-2.25],'target':[1.70,1.12,-2.95]},'cooler_detail':{'pos':[1.48,1.26,-1.63],'target':[1.98,1.18,-2.60]},'checkout_hero':{'pos':[4.40,1.78,4.85],'target':[2.52,1.18,2.42]},'checkout_front':{'pos':[2.45,1.48,1.10],'target':[2.45,1.10,2.34]},'checkout_side':{'pos':[3.86,1.54,2.35],'target':[2.58,1.08,2.28]},'checkout_detail':{'pos':[2.36,1.42,1.76],'target':[2.70,1.28,2.36]}},'textures':names,'largeTextures':large,'catalog':catalog,'brands':BRANDS}
(P/'store.json').write_text(json.dumps(meta,ensure_ascii=False,separators=(',',':')))
print('vertices',len(out),'triangles',len(out)//3,'products',len(products),'entities',len(entities),'textures',len(names))
