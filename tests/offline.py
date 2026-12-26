import os,re,json,time,sys,subprocess;os.environ['PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS']='1'
src=open('tests/ui.py').read().replace('8123','8125');exec(src[:src.index("S='tests/shots/'")])
S='tests/shots/';down=[False]
def hh(r):
    u=r.request.url
    if down[0]: return r.abort()
    if 'overpass' in u and '"amenity"~' in U.unquote(u): return r.fulfill(body=json.dumps({'elements':[{'type':'node','id':90,'lat':50.7565,'lon':-1.401,'tags':{'amenity':'pub','name':'Offline Arms'}}]}),content_type='application/json',headers=C)
    if 'overpass' in u and 'out geom;' in U.unquote(u) and 'coastline' not in U.unquote(u): return r.fulfill(body=json.dumps({'elements':[{'type':'node','id':2,'lat':50.755,'lon':-1.40,'tags':{'seamark:type':'buoy_lateral','seamark:name':'No 1','seamark:buoy_lateral:category':'port','seamark:light:character':'Fl','seamark:light:colour':'red','seamark:light:period':'5'}}]}),content_type='application/json',headers=C)
    if 'overpass' in u and 'coastline' in U.unquote(u):
        N=lambda i,la,lo,**t:{'type':'node','id':i,'lat':la,'lon':lo,'tags':{k.replace('__',':'):v for k,v in t.items()}}
        return r.fulfill(body=json.dumps({'elements':[{'type':'way','id':1,'tags':{'natural':'coastline'},'geometry':[{'lat':50.79+.03*__import__('math').sin((-1.8+i*.005)*20),'lon':-1.8+i*.005} for i in range(200)]},N(2,50.755,-1.40,seamark__type='buoy_lateral',seamark__name='No 1',**{'seamark:buoy_lateral:category':'port','seamark:buoy_lateral:colour':'red','seamark:light:character':'Fl','seamark:light:colour':'red','seamark:light:period':'5'}),N(3,50.765,-1.33,**{'seamark:type':'buoy_cardinal','seamark:buoy_cardinal:category':'west','seamark:name':'West Knoll'}),N(4,50.75,-1.45,**{'seamark:type':'wreck'}),N(5,50.80,-1.3,place='town',name='Testport')]}),content_type='application/json',headers=C)
    h(r)
with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':780},device_scale_factor=2,has_touch=True,is_mobile=True,timezone_id='Europe/London');c.route(re.compile(r'https://'),hh);g=c.new_page();err=[];g.on('pageerror',lambda e:err.append(str(e)))
    g.goto('http://localhost:8125/');g.click('text=I understand');g.wait_for_function("navigator.serviceWorker.controller!==null");g.click('[data-v=log]');g.click('[data-dl]');g.wait_for_timeout(700);print(g.inner_text('#dz'));g.screenshot(path=S+'d1.png')
    g.click('[data-start]');g.fill('#askI','Solent');g.press('#askI','Enter');g.wait_for_selector('text=ready to use offline',timeout=60000);g.wait_for_timeout(300);g.screenshot(path=S+'d2.png');print(g.inner_text('#body')[:260].replace('\n',' | '))
    down[0]=True;srv.kill();srv.wait();c.set_offline(True);g.evaluate("caches.delete('fairlead-data')");g.reload();g.wait_for_timeout(2000);print('offline badge',g.is_visible('#off'));g.screenshot(path=S+'d3.png')
    g.evaluate("localStorage.setItem('fl.view',JSON.stringify({c:[50.755,-1.38],z:13}))");g.reload();g.wait_for_timeout(1500);g.screenshot(path=S+'d4.png')
    g.fill('#q','50.755,-1.40');g.press('#q','Enter');g.wait_for_timeout(500);t=g.inner_text('#body');assert 'No 1' in t and 'Port-hand buoy' in t and 'One red flash' in t,t
    g.click('text=Food nearby');g.wait_for_timeout(400);assert 'Offline Arms' in g.inner_text('#body');g.click('#close')
    def go(q,t): g.fill('#q',q);g.press('#q','Enter');g.wait_for_timeout(500);g.click('text='+t)
    go('50.78,-1.455','Start here');g.click('#close');go('50.768,-1.41','Route to here');g.click('[data-go]')
    try: g.wait_for_selector('text=Start passage',timeout=30000)
    except Exception: pass
    g.wait_for_timeout(700);print(g.inner_text('#body')[:330].replace('\n',' | '));g.screenshot(path=S+'d5.png')
    g.click('[data-v=weather]');g.wait_for_timeout(700);print(g.inner_text('#body')[:120].replace('\n',' | '));g.click('#close');g.fill('#q','testp');g.press('#q','Enter');g.wait_for_timeout(300);print(g.inner_text('#body').replace('\n',' | '))
    print('ERR',err);b.close()
