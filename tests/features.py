# Tapping charted features and finding food, with invented chart data.
import re,json
src=open('tests/ui.py').read().replace('8123','8124');exec(src[:src.index("S='tests/shots/'")])
S='tests/shots/';asked=[];fail=[False]
N=lambda i,la,lo,t:{'type':'node','id':i,'lat':la,'lon':lo,'tags':t}
sq=lambda s,w,n,e:[{'lat':a,'lon':b} for a,b in((s,w),(s,e),(n,e),(n,w),(s,w))]
CH=[N(1,50.76,-1.36,{'seamark:type':'buoy_cardinal','seamark:name':'West <b>Knoll','seamark:buoy_cardinal:category':'west','seamark:buoy_cardinal:colour':'yellow;black;yellow','seamark:light:character':'Q','seamark:light:group':'9','seamark:light:colour':'white','seamark:light:period':'15'}),
 N(2,50.752,-1.38,{'man_made':'lighthouse','name':'Test Lighthouse','start_date':'1859','wikipedia':'en:Test Lighthouse','seamark:type':'light_major','seamark:light:1:character':'Oc','seamark:light:1:group':'2','seamark:light:1:colour':'white','seamark:light:1:period':'20','seamark:light:1:range':'17','seamark:light:1:height':'24','seamark:light:1:sector_start':'83','seamark:light:1:sector_end':'212','seamark:light:2:character':'Oc','seamark:light:2:group':'2','seamark:light:2:colour':'red','seamark:light:2:period':'20','seamark:light:2:range':'14','seamark:light:2:sector_start':'212','seamark:light:2:sector_end':'217'}),
 {'type':'way','id':3,'geometry':sq(50.755,-1.40,50.765,-1.34),'tags':{'seamark:type':'restricted_area','seamark:name':'Quiet Zone','seamark:restricted_area:restriction':'no_anchoring;speed_restricted'}},
 {'type':'way','id':4,'geometry':sq(50.7485,-1.352,50.7505,-1.348),'tags':{'leisure':'marina','name':'Test Marina','vhf':'80','capacity':'200','toilets':'yes','fuel:diesel':'yes'}}]
FO=[N(10,50.7520,-1.350,{'amenity':'pub','name':'The <i>Anchor','cuisine':'seafood','opening_hours':'Mo-Su 11:00-23:00','fhrs:id':'99','phone':'+44 1983 000000'}),N(11,50.7535,-1.349,{'shop':'supermarket','name':'Shop'}),N(12,50.7512,-1.351,{'amenity':'drinking_water'}),N(13,50.7515,-1.347,{'amenity':'cafe','name':'Tea Hut'})]
def hh(r):
    u=U.unquote(r.request.url)
    if 'overpass' in u:
        asked.append(u)
        if fail[0]: return r.fulfill(status=400,body='{}',content_type='application/json',headers=C)
        return r.fulfill(body=json.dumps({'elements':FO if '"amenity"~' in u else CH if 'out geom' in u else [dict(CH[3],center={'lat':50.7495,'lon':-1.35})]}),content_type='application/json',headers=C)
    if 'wikipedia' in u: return r.fulfill(body=json.dumps({'type':'standard','extract':'An invented lighthouse.'}),content_type='application/json',headers=C)
    h(r)
with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':780},device_scale_factor=2,has_touch=True,is_mobile=True,service_workers='block',timezone_id='Europe/London');c.route(re.compile(r'https://'),hh);g=c.new_page();err=[];g.on('pageerror',lambda e:err.append(str(e)))
    def view(la,lo,z): g.evaluate(f"localStorage.setItem('fl.view',JSON.stringify({{c:[{la},{lo}],z:{z}}}));localStorage.setItem('fl.seen','true')");g.reload();g.wait_for_timeout(1500)
    mid=lambda:g.evaluate("(()=>{const r=document.querySelector('#map').getBoundingClientRect();return [r.width/2,r.height/2]})()")
    def tap(dx=0,dy=0): x,y=mid();g.mouse.click(x+dx,y+dy);g.wait_for_timeout(600);return g.inner_text('#body')
    g.goto('http://localhost:8124/')
    view(50.76,-1.36,13);k=len(asked);t=tap(3,3);assert 'West <b>Knoll' in t and 'West cardinal buoy' in t and 'Pass to the west' in t and 'Nine quick white flashes' in t and 'Quiet Zone' in t,t;assert len(asked)==k,'a preloaded tap must not ask the server';g.screenshot(path=S+'f1.png')
    g.click('text=Quiet Zone');t=g.inner_text('#body');assert 'Restricted area' in t and 'No anchoring, speed restricted' in t,t
    view(50.752,-1.38,9);t=tap();assert 'Test Lighthouse' in t and 'bearings 83° to 212° true' in t and 'An invented lighthouse.' in t and '1859' in t,t;assert 'around:' in asked[-1];g.screenshot(path=S+'f2.png');g.click('#grab');g.wait_for_timeout(200)
    view(50.70,-1.20,13);t=tap();assert 'No charted feature' not in t and 'Chart position' in t,t
    view(50.7495,-1.35,16);g.screenshot(path=S+'f3.png');assert g.locator('.pin.eat').count()==4;t=tap();assert 'Test Marina' in t and '80' in t and 'Diesel and toilets' in t,t;g.screenshot(path=S+'f4.png')
    g.click('text=Food nearby');g.wait_for_timeout(500);t=g.inner_text('#body');assert t.index('Drinking water')<t.index('The <i>Anchor')<t.index('Tea Hut')<t.index('Shop\n'),t;g.screenshot(path=S+'f5.png')
    g.click('[data-g=shop]');assert 'Tea Hut' not in g.inner_text('#body');g.click('[data-g=eat]');g.click('text=The <i>Anchor');g.wait_for_timeout(500);t=g.inner_text('#body');assert 'Mon-Sun 11:00-23:00' in t and 'Food hygiene rating' in t,t;g.screenshot(path=S+'f6.png')
    # picking a route end by tapping a pin must use the pin, not open its details
    g.click('#close');g.click('[data-v=route]');g.click('[data-pick=to]');g.locator('.pin.place').first.click();g.wait_for_timeout(300);assert 'Plan a passage' in g.inner_text('#body')
    fail[0]=True;view(50.76,-1.36,13);t=tap();assert 'Could not look up' in t and 'Route to here' in t,t;g.click('text=Food nearby');g.wait_for_timeout(500);assert 'Try again' in g.inner_text('#body')
    fail[0]=False;g.click('text=Try again');g.wait_for_timeout(500);assert 'The <i>Anchor' in g.inner_text('#body')
    assert g.evaluate('document.documentElement.scrollWidth')==390;assert not err,err;print('features ok');b.close()
srv.kill()
