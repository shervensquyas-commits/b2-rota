# Refaz as telas dos guias (public/media/guias) a partir do app de verdade, com dados inventados.
# Uso: suba o vite em localhost:4311 e rode: python3 scripts/guias.py  (usa scripts/guias_seed.py)
import json,os,sys,time,hashlib;from io import BytesIO
sys.path.insert(0,os.path.dirname(__file__))
import guias_seed as seed
from PIL import Image
from playwright.sync_api import sync_playwright
OUT='public/media/guias';os.makedirs(OUT,exist_ok=True);[os.remove(OUT+'/'+f) for f in os.listdir(OUT)]
W,H=360,640;G=[]
LISTA={'rows':[dict(customer=c,street=r,number=n,complement='',district=b,city='Três Lagoas',cep='',tracking=f'TX{i}00{i}',packages=1) for i,(c,r,n,b) in enumerate([('Ana Modelo','Rua Paranaíba','120','Centro'),('Bruno Exemplo','Rua Elmano Soares','455','Centro'),('Carla Teste','Rua Bom Jesus da Lapa','88','Lapa'),('Davi Amostra','Avenida Rosário Congro','910','Vila Nova')])]}
def papel():
    from PIL import ImageDraw,ImageFont
    im=Image.new('RGB',(900,1200),'#fbfaf5');d=ImageDraw.Draw(im);F=lambda n:ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',n)
    d.text((50,50),'LISTA DE ENTREGAS',font=F(46),fill='#222')
    for i,r in enumerate(LISTA['rows']*2):d.text((50,160+i*125),f"{i+1}. {r['customer']}",font=F(34),fill='#222');d.text((50,205+i*125),f"{r['street']}, {r['number']}",font=F(28),fill='#555');d.line((50,258+i*125,850,258+i*125),fill='#bbb',width=3)
    return im
with sync_playwright() as p:
    b,pg=seed.abre(p);pg.set_viewport_size({'width':W,'height':H});pg.add_style_tag(content='.bot-pop{display:none!important}*{caret-color:transparent!important}')
    J=lambda r,o:r.fulfill(status=200,content_type='application/json',body=json.dumps(o))
    pg.route('**/api/manifest',lambda r:J(r,LISTA));pg.route('**/api/agir',lambda r:J(r,{'pedidos':[{'acao':'entregue','paradas':[1]},{'acao':'naodeu','paradas':[2],'motivo':'Outro','depois':'amanha'},{'acao':'gasto','categoria':'combustivel','valor':50}]}))
    pg.evaluate("()=>{navigator.geolocation.getCurrentPosition=a=>a({coords:{latitude:-20.7862,longitude:-51.7036,accuracy:7},timestamp:Date.now()});window.webkitSpeechRecognition=window.SpeechRecognition=class{start(){window.__r=this}diz(t,f){const m=[{transcript:t}];m.isFinal=f;this.onresult({results:[m]});if(f)this.onend()}stop(){}abort(){}}}")
    sh=pg.locator('.sheet').last
    def vai(h,w=1500):pg.evaluate("h=>{document.querySelectorAll('.toast').forEach(x=>x.style.display='none');location.hash=h}",h);pg.wait_for_timeout(w)
    def foto(g,t,alvo=None,w=500):
        pg.wait_for_timeout(w);x=None
        if alvo is not None:
            alvo.evaluate("e=>{const r=e.getBoundingClientRect();if(r.top<70||r.bottom>innerHeight-90)e.scrollIntoView({block:'center'})}");pg.wait_for_timeout(300);q=alvo.bounding_box(timeout=4000);x=(q['x']+q['width']/2,q['y']+q['height']/2);assert 0<x[0]<W and 0<x[1]<H,(t,x)
        im=Image.open(BytesIO(pg.screenshot())).convert('RGB').resize((540,960),Image.LANCZOS);n=f"{g['id']}-{len(g['passos'])+1}.webp";im.save(f'{OUT}/{n}',quality=72,method=6)
        g['passos'].append({'img':n,'t':t,**({'x':round(x[0]/W*100,1),'y':round(x[1]/H*100,1)} if x else {})})
    def guia(id,t,d):g=dict(id=id,t=t,d=d,passos=[]);G.append(g);return g
    B=lambda n,l=pg:l.get_by_role('button',name=n,exact=True)
    vai('rotas',2500);g=guia('rota','Fazer a melhor rota','E sair para entregar');a=pg.get_by_role('button',name='Refazer',exact=True).or_(B('Otimizar')).first;foto(g,'Em Rotas, toque em “Otimizar”. Se já tem ordem, o botão se chama “Refazer”.',a);a.click();pg.wait_for_timeout(3500);pg.evaluate("document.querySelectorAll('.toast').forEach(x=>x.style.display='none')");a=B('Continuar rota').or_(B('Iniciar rota')).first;foto(g,'As paradas ficam numeradas no mapa. Toque em “Iniciar rota”. Se já saiu, é “Continuar rota”.',a);a.click();pg.wait_for_timeout(2500)
    foto(g,'“Me leva até lá” mostra o caminho com voz. Se preferir, use o Waze.',pg.get_by_text('Me leva até lá').first)
    g=guia('entrega','Na porta do cliente','Entregue ou não deu');a=B('Entregue').first;foto(g,'Entregou? Toque em “Entregue”.',a);a.click();pg.wait_for_timeout(700);a=B('Marcar como entregue',sh);foto(g,'Foto e quem recebeu são opcionais. Confirme em “Marcar como entregue”.',a);a.click();pg.get_by_text('Desfazer').last.wait_for();foto(g,'Marcou errado? Toque em “Desfazer”.',pg.get_by_text('Desfazer').last,0)
    pg.wait_for_timeout(5500);a=B('Não deu').first;foto(g,'Não tinha ninguém? Toque em “Não deu”.',a);a.click();pg.wait_for_timeout(700);foto(g,'Escolha o motivo e se tenta outro dia ou devolve à base.',sh.get_by_text('Cliente ausente').first);pg.keyboard.press('Escape')
    g=guia('falar','Falar com o B2-Bot','Ele faz por você');vai('rotas',2000);a=B('Falar').first;foto(g,'Toque em “Falar”. Ele também aparece na tela da entrega.',a);a.click();pg.wait_for_timeout(500);F='entreguei essa, a próxima deixa para amanhã e coloquei 50 de gasolina';pg.evaluate("t=>window.__r.diz(t,false)",F);foto(g,'Fale do seu jeito. Pode pedir várias coisas de uma vez.');pg.evaluate("t=>window.__r.diz(t,true)",F);pg.wait_for_timeout(1500);a=B('Sim, tudo',sh);foto(g,'Ele mostra o que entendeu. Está certo? Toque em “Sim, tudo” ou fale “sim”.',a);a.click();pg.wait_for_timeout(1800);foto(g,'Feito. Se errou, toque em “Desfazer” ou diga “não, era o 30”.',B('Desfazer').last,0)
    g=guia('pagamento','Conferir o pagamento','Veio certo ou faltou?');vai('financeiro');a=pg.locator('.fin-c.pg');a.evaluate("e=>e.scrollIntoView({block:'center'})");foto(g,'Em Financeiro, toque no cartão do pagamento.',a);a.click();pg.wait_for_timeout(700);import re
    v=float(pg.locator('.cfp-v b').inner_text().replace('\xa0',' ').replace('R$ ','').replace('.','').replace(',','.'));sh.get_by_label('Quanto caiu na conta?').fill(f'{v-133:.2f}'.replace('.',','));pg.wait_for_timeout(300);a=B('Conferir',sh);foto(g,'Escreva quanto caiu na conta e toque em “Conferir”.',a);a.click();pg.wait_for_timeout(1500);pg.evaluate("document.querySelectorAll('.toast').forEach(x=>x.style.display='none')");foto(g,'O app diz quanto faltou e procura o motivo. Toque para mandar o resumo a quem paga.',sh.get_by_role('button',name='Mandar resumo'))
    g=guia('lista','Pôr a lista do dia','Da foto à rota pronta');vai('inicio');a=B('Ler lista');foto(g,'No Início, toque em “Ler lista”.',a);a.click();pg.wait_for_timeout(900);foto(g,'Tire a foto da lista, ou escolha a foto ou o PDF que chegou no WhatsApp.',pg.get_by_text('Tirar foto').first)
    f=BytesIO();papel().save(f,'JPEG');pg.locator('input[type=file]').last.set_input_files({'name':'lista.jpg','mimeType':'image/jpeg','buffer':f.getvalue()});pg.wait_for_timeout(1200)
    l=pg.get_by_role('button').filter(has_text='Ler').last
    foto(g,'Toque para ler. O app mostra cada passo.',l);l.click();pg.wait_for_timeout(3500);i=pg.get_by_role('button').filter(has_text='mportar').last;foto(g,'Confira os endereços, principalmente o número da casa. Depois importe.',i);g['passos'].append({'img':'rota-2.webp','t':'Pronto: tudo no mapa, na melhor ordem. É só sair.'});G.insert(0,G.pop())
    b.close()
h=hashlib.sha1(b''.join(open(f'{OUT}/{f}','rb').read() for f in sorted(os.listdir(OUT)))).hexdigest()[:8]
json.dump({'v':h,'guias':G},open('src/lib/guias.json','w'),ensure_ascii=False,indent=1);print(sum(len(g['passos']) for g in G),'telas')
