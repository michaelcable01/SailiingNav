import json,re,struct,math,time,subprocess,urllib.parse as U
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8123','-d','.'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
now=int(time.time()//86400*86400)
def tiff(q):
    la=re.search(r'Lat\(([-\d.]+),([-\d.]+)',q);lo=re.search(r'Long\(([-\d.]+),([-\d.]+)',q);f=re.search(r'scaleFactor=([\d.]+)',q);f=float(f[1]) if f else 1
    s,n,w,e=float(la[1]),float(la[2]),float(lo[1]),float(lo[2]);d=1/960/f;W=max(2,round((e-w)/d));H=max(2,round((n-s)/d));z=bytearray()
    for y in range(H):
        a=n-(y+.5)*d
        for x in range(W):
            o=w+(x+.5)*d
            isl=((o+1.30)/.27)**2+((a-50.67)/.09)**2; main=a-(50.79+.03*math.sin(o*20))
            v=40 if isl<1 or main>0 else -max(.5,min(30,(min(math.sqrt(isl)-1,99)*60 if isl<2 else 25),-main*600)); z+=struct.pack('>f',v)
    T=[(256,3,W),(257,3,H),(258,3,32),(259,3,1),(273,4,400),(277,3,1),(278,4,H),(279,4,len(z)),(339,3,3)]
    ifd=struct.pack('>H',len(T)+1)
    for t,ty,v in T: ifd+=struct.pack('>HHI',t,ty,1)+(struct.pack('>HH',v,0) if ty==3 else struct.pack('>I',v))
    ifd+=struct.pack('>HHII',34264,12,16,200)+struct.pack('>I',0)
    gt=struct.pack('>16d',(e-w)/W,0,0,w,0,-(n-s)/H,0,n,*[0]*8);b=b'MM\0*'+struct.pack('>I',8)+ifd;return b.ljust(200,b'\0')+gt.ljust(200,b'\0')+bytes(z)
def om(u):
    q=U.parse_qs(U.urlparse(u).query);la=q['latitude'][0].split(',');hrs=q.get('forecast_hours');T=[int(time.time()//3600*3600)+3600*i for i in range(int(hrs[0]))] if hrs else [now+3600*i for i in range(int(q['forecast_days'][0])*24)];out=[]
    for i,_ in enumerate(la):
        h={'time':T}
        for v in q['hourly'][0].split(','):
            ph=[2*math.pi*k/12.42 for k in range(len(T))]
            f={'wind_speed_10m':lambda k:12+5*math.sin(k/15),'wind_direction_10m':lambda k:(230+k)%360,'wind_gusts_10m':lambda k:17+6*math.sin(k/15),'ocean_current_velocity':lambda k:abs(2*math.sin(ph[k])),'ocean_current_direction':lambda k:75 if math.sin(ph[k])>0 else 255,'sea_level_height_msl':lambda k:1.6*math.cos(ph[k]),'weather_code':lambda k:3,'pressure_msl':lambda k:1015,'visibility':lambda k:20000}.get(v,lambda k:.8)
            h[v]=[f(k) if not('marine' in u and i==0 and len(la)>1) else None for k in range(len(T))]
        out.append({'latitude':1,'longitude':1,'hourly':h})
    return json.dumps(out if len(la)>1 else out[0])
C={'access-control-allow-origin':'*'}
import base64;PX=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
def h(r):
    u=r.request.url
    if 'open-meteo' in u: r.fulfill(body=om(u),content_type='application/json',headers=C)
    elif 'emodnet' in u: r.fulfill(body=tiff(U.unquote(u)),content_type='image/tiff',headers=C)
    elif 'overpass' in u: r.fulfill(body=json.dumps({'elements':[{'lat':50.7615,'lon':-1.2966,'tags':{'leisure':'marina','name':'<b>Test</b> Marina','contact:vhf':'80','website':'javascript:alert(1)'}}]}),content_type='application/json',headers=C)
    elif 'nominatim' in u: r.fulfill(body=json.dumps([{'display_name':'Lymington, Hampshire','lat':'50.75','lon':'-1.53'}]),content_type='application/json',headers=C)
    else: r.fulfill(body=PX,content_type='image/png',headers=C)
S='tests/shots/'
with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':780},device_scale_factor=2,has_touch=True,is_mobile=True,geolocation={'latitude':50.742,'longitude':-1.5,'accuracy':8},permissions=['geolocation'],service_workers='block',timezone_id='Europe/London')
    c.route(re.compile(r'https://'),h);g=c.new_page();err=[];g.on('pageerror',lambda e:err.append(str(e)));g.on('console',lambda m:m.type=='error' and err.append(m.text))
    g.goto('http://localhost:8123/');g.wait_for_timeout(1500);g.screenshot(path=S+'1.png');g.click('text=I understand');g.click('#close');g.wait_for_timeout(1200);g.screenshot(path=S+'2.png')
    g.fill('#q','50.735, -1.45');g.press('#q','Enter');g.wait_for_timeout(700);g.screenshot(path=S+'3.png');g.click('text=Start here')
    g.click('#close');g.fill('#q','50.60, -1.10');g.press('#q','Enter');g.wait_for_timeout(500);g.click('text=Route to here');g.click('[data-go]')
    try: g.wait_for_selector('text=Start passage',timeout=40000)
    except Exception: print('ROUTE FAIL',g.inner_text('#body'))
    g.wait_for_timeout(1200);g.screenshot(path=S+'4.png');print(g.inner_text('#body')[:900])
    g.evaluate("()=>{const p=document.querySelector('#pv');p.value=400;p.oninput({target:p})}");print(g.inner_text('#pvt'))
    g.click('text=Best time to leave');g.wait_for_timeout(400);g.screenshot(path=S+'5.png');g.click('[data-back]')
    g.click('[data-a=save]');g.fill('#askI','Test <i>run');g.press('#askI','Enter');g.wait_for_timeout(200)
    g.click('text=Start passage');g.wait_for_timeout(1500);c.set_geolocation({'latitude':50.741,'longitude':-1.49,'accuracy':8});g.wait_for_timeout(1500);g.screenshot(path=S+'6.png');print(g.inner_text('#nav'));g.click('#ns')
    g.click('[data-v=weather]');g.wait_for_timeout(900);g.screenshot(path=S+'7.png')
    g.click('[data-v=anchor]');g.click('text=Drop anchor here');g.wait_for_timeout(600);g.screenshot(path=S+'8.png')
    for i in range(4): c.set_geolocation({'latitude':50.7424+i*1e-5,'longitude':-1.49,'accuracy':8});g.wait_for_timeout(900)
    print('alarm shown:',g.is_visible('#alarm'),g.inner_text('#alarm p'));g.click('#alarm button');g.click('[data-up]')
    g.click('[data-v=log]');g.wait_for_timeout(300);g.screenshot(path=S+'9.png');print(g.inner_text('#body')[:300])
    g.set_input_files('#file',files=[{'name':'a.gpx','mimeType':'application/gpx+xml','buffer':b'<gpx xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="50.7" lon="-1.6"><name>Rock</name></wpt><rte><name>R2</name><rtept lat="50.74" lon="-1.5"/><rtept lat="50.75" lon="-1.4"/></rte></gpx>'}]);g.wait_for_timeout(400);print(g.inner_text('#notice'))
    g.click('text=R2');g.wait_for_timeout(1500);print('opened:',g.inner_text('#body h2'));g.click('#bLayers');g.check('#nt');g.check('#l-tide');g.wait_for_timeout(900);g.screenshot(path=S+'10.png');g.click('[data-v=settings]');g.wait_for_timeout(200);g.screenshot(path=S+'11.png')
    print('overflow',g.evaluate('document.documentElement.scrollWidth'));print('ERRORS',err);b.close()
srv.kill()
