from PIL import Image,ImageDraw,ImageFilter
D='/home/claude/b2-rota/public/icons/';import os,glob
for f in glob.glob(D+'*.png'):os.remove(f)
def redondo(im,r):
    m=Image.new('L',(im.width*4,)*2,0);ImageDraw.Draw(m).rounded_rectangle((0,0,m.width-1,m.width-1),int(m.width*r),fill=255);im=im.convert('RGBA');im.putalpha(m.resize(im.size,Image.LANCZOS));return im
for f in 'base natal anonovo aniversario carnaval junina halloween pascoa coracao coroa'.split():
    a=Image.open(f'/tmp/ico/{f}.png').convert('RGB');W=a.width
    for n in(192,512):a.resize((n,n),Image.LANCZOS).save(f'{D}{f}-m{n}.png',optimize=True)
    c=int(W*.075) # nos outros lugares o desenho pode ser maior
    b=a.crop((c,c,W-c,W-c));b.resize((180,180),Image.LANCZOS).save(f'{D}{f}-apple.png',optimize=True)
    for n in(192,512):redondo(b.resize((n,n),Image.LANCZOS),.225).save(f'{D}{f}-{n}.png',optimize=True)
    c=int(W*.15);redondo(a.crop((c,int(c*.9),W-c,W-int(c*1.1))).resize((64,64),Image.LANCZOS),.22).save(f'{D}{f}-64.png',optimize=True)
# selo branco da barra de notificacoes: so o contorno do pino
s=Image.new('L',(384,384),0);d=ImageDraw.Draw(s);d.ellipse((92,36,292,236),fill=255);d.polygon([(103,180),(281,180),(192,350)],fill=255);d.ellipse((148,92,236,180),fill=0);s=s.resize((96,96),Image.LANCZOS);o=Image.new('RGBA',(96,96),(255,255,255,0));o.putalpha(s);o.save(D+'selo.png',optimize=True)
