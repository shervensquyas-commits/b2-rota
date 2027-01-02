import json,datetime,random
random.seed(3);T=datetime.date.today();iso=lambda d:d.isoformat();ST='local'
RUAS=['Rua João Dantas Filgueiras','Rua Paranaíba','Av. Filinto Müller','Rua Zuleide Perez Tabox','Rua Elmano Soares','Rua Bom Jesus da Lapa','Rua David Alexandria','Av. Rosário Congro','Rua Duque de Caxias','Rua Yamaguti Kankit'];BA=['Centro','Colinos','Santa Luzia','Vila Nova','Jardim Alvorada','Lapa']
NOM=['Marina Teste','Carlos Exemplo','Júlia Amostra','Pedro Fictício','Lúcia Demo','Rafael Modelo','Sônia Prova','Tiago Ensaio']
def dados():
    R=[dict(id='settings:local',kind='settings',onboarded=True,fuelPrice=6.29,fuelRegion='MS',maintPerKm=.25,payDefault=3,speedKmh=28,stopMin=4,detour=1.3,tripCapacity=80,endAtBase=True,base=dict(lat=-20.7862,lng=-51.7036,label='Rua Munir Thomé, 500 · Centro'),goals=dict(profitDay=140,profitWeek=800,profitMonth=3200,delDay=60,delWeek=330,delMonth=1300,spendWeek=200,spendMonth=800),hoursPerDay=8,daysPerWeek=6,minPerHour=12,splitMode='entregas',fuelAuto=False,payCycle='semanal',payWeekday=3,payMonthDay=5)]
    R+=[dict(id='v1',kind='vehicle',model='Ford Ka 1.0 2015',kmPerL=13.2,plate='ABC1D23',year='2015',fuel='flex',odometer=98450,nextServiceKm=100000,nextServiceNote='Troca de óleo',color='#e9e9ee',body='hatch'),dict(id='s1',kind='supplier',name='Shopee',pay=3,color='#ee4d2d'),dict(id='s2',kind='supplier',name='TikTok Shop',pay=3.5,color='#161823')]
    n=0
    for back in range(0,42):
        d=T-datetime.timedelta(days=back)
        if d.weekday()==6 and back:continue
        q=24 if back==0 else random.randint(38,72)
        for k in range(q):
            n+=1;feito=back>0 or k<9;fal=(k==4) if back==0 else random.random()<.03
            r=dict(id=f'd{n}',kind='delivery',date=iso(d),status='falhou' if feito and fal else 'entregue' if feito else 'pendente',customer=NOM[n%8],phone='67900000000' if n%3 else '',street=RUAS[(k*3+back)%10],number=str(100+(k*137)%1900),complement='Casa 2' if k%7==0 else '',district=BA[k%6],city='Três Lagoas',cep='79600-000',lat=-20.7862+.020*__import__('math').sin(k*.55)*(1-k/60)+k*.0005,lng=-51.7036+.022*__import__('math').cos(k*.55)+k*.0003,product='Pacote' if k%2 else 'Caixa pequena',tracking=f'BR0000{n:05d}',supplierId='s1' if k%3 else 's2',packages=2 if k==11 else 1,notes='Portão azul, campainha não funciona' if k==9 else '',seq=k,trip=1,geo='num' if k!=14 else 'rua',legMin=3+k%4,etaMin=6*(k+1),planStopMin=4)
            if feito:
                r['doneAt']=f'{iso(d)}T{11+k//11:02d}:{(k*5)%60:02d}:00.000Z';r['doneBy']='Ana' if k%3 else 'Bia'
                if r['status']=='falhou':r['failReason']='Ninguém em casa';r['returnState']='devolver'
                else:r['receiver']='Próprio cliente'
            R.append(r)
        R.append(dict(id=f'sh{back}',kind='shift',date=iso(d),by='Ana',kmStart=98000-back*45,startAt=f'{iso(d)}T10:40:00.000Z',**({} if back==0 else dict(kmEnd=98042-back*45,endAt=f'{iso(d)}T17:10:00.000Z'))))
        if back%4==1:R.append(dict(id=f'e{back}',kind='expense',date=iso(d),cat='combustivel',amount=90+back,liters=14.6,note='Posto Teste',by='Ana'))
        if back%11==3:R.append(dict(id=f'em{back}',kind='expense',date=iso(d),cat='alimentacao',amount=28,note='Almoço',by='Bia'))
    R+=[dict(id='b1',kind='bill',name='Seguro do carro',amount=189.9,due=iso(T+datetime.timedelta(days=4)),monthly=True),dict(id='b2',kind='bill',name='Internet do celular',amount=49.9,due=iso(T-datetime.timedelta(days=1)),monthly=True)]
    R+=[dict(id='dm1',kind='damage',type='arranhao',note='Porta direita',cost=180,status='aberto',date=iso(T-datetime.timedelta(days=9)),p=[.8,.6,.2],n=[1,0,0])]
    R+=[dict(id='p1',kind='plan',date=iso(T+datetime.timedelta(days=1)),count=55,startTime='07:30',notes=''),dict(id='rs1',kind='routestop',date=iso(T),type='abastecer',afterId='d13',durMin=10,note='')]
    # turno de ontem para trás conta; pendentes atrasadas
    for k in range(3):R.append(dict(id=f'atr{k}',kind='delivery',date=iso(T-datetime.timedelta(days=1)),status='pendente',customer=NOM[k],phone='',street=RUAS[k],number=str(40+k*9),complement='',district=BA[k],city='Três Lagoas',cep='',lat=-20.79-k*.003,lng=-51.71+k*.004,product='Pacote',tracking='',supplierId='s1',packages=1,notes='',geo='num'))
    return R
def mapa():
    fs=[]
    for i in range(-40,41):
        big=i%6==0
        for ln in([[-51.7036+i*.0017,-20.86],[-51.7036+i*.0017+.004,-20.71]],[[-51.78,-20.7862+i*.0015],[-51.62,-20.7862+i*.0015-.004]]):fs.append(dict(type='Feature',properties=dict(b=1 if big else 0),geometry=dict(type='LineString',coordinates=ln)))
    parque=dict(type='Feature',properties={},geometry=dict(type='Polygon',coordinates=[[[-51.712,-20.781],[-51.704,-20.7805],[-51.7035,-20.7755],[-51.7115,-20.776],[-51.712,-20.781]]]))
    return json.dumps(dict(version=8,glyphs='http://x/{fontstack}/{range}.pbf',sources=dict(r=dict(type='geojson',data=dict(type='FeatureCollection',features=fs)),p=dict(type='geojson',data=parque)),layers=[dict(id='bg',type='background',paint={'background-color':'#eeebf4'}),dict(id='p',type='fill',source='p',paint={'fill-color':'#cfe8c4'}),dict(id='c',type='line',source='r',paint={'line-color':'#d9d3e6','line-width':['case',['==',['get','b'],1],9,5]}),dict(id='r',type='line',source='r',paint={'line-color':'#ffffff','line-width':['case',['==',['get','b'],1],7,3.6]})]))
def abre(p,**k):
    b=p.chromium.launch(env={**__import__('os').environ,'LANGUAGE':'pt_BR','LANG':'pt_BR.UTF-8'},executable_path='/usr/bin/google-chrome',args=['--lang=pt-BR','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    cx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=1.5,is_mobile=True,has_touch=True,service_workers='block',locale='pt-BR',geolocation=dict(latitude=-20.7862,longitude=-51.7036,accuracy=8),permissions=['geolocation'],**k);pg=cx.new_page()
    def rt(r):
        u=r.request.url
        if 'localhost' in u and '/api/' not in u:return r.continue_()
        if 'openfreemap' in u and 'style' in u:return r.fulfill(status=200,content_type='application/json',body=mapa())
        return r.abort()
    pg.add_init_script("localStorage.setItem('b2-festas','0');window.__semModo||localStorage.getItem('b2-modo')||localStorage.setItem('b2-modo','completo');localStorage.setItem('b2-noel',new Date().toISOString().slice(0,10));localStorage.setItem('b2-news','2027-01-02-duvidas');localStorage.setItem('b2-perms-ok','1');localStorage.setItem('b2-install-later','9999999999999');localStorage.setItem('b2-first-steps','1')");pg.route('**/*',rt);pg.on('pageerror',lambda e:print('ERR',str(e)[:200]))
    pg.goto('http://localhost:4311/');pg.wait_for_function('window.__b2',timeout=60000)
    pg.evaluate("""async R=>{const B=window.__b2;localStorage.setItem('b2-news-seen','x');await B.setSession({mode:'local',teamId:'local',userId:'local',name:'Ana',email:''});const at=new Date().toISOString();await B.db.meta.put({key:'welcome:Ana',value:1});await B.save(R[0]);const u=(await B.db.recs.toArray())[0];await B.db.recs.bulkPut(R.slice(1).map(r=>({...u&&{team_id:u.team_id,created_by:u.created_by},updated_at:at,...r})))}""",dados())
    return b,pg
