# Downloading a detailed 12 or 48 hour forecast, then using it with no signal.
import re,json
src=open('tests/ui.py').read().replace('8123','8127');exec(src[:src.index("S='tests/shots/'")])
S='tests/shots/';calls=[];down=[False]
def hh(r):
    u=r.request.url
    if down[0]: return r.abort()
    if 'open-meteo' in u: calls.append(U.parse_qs(U.urlparse(u).query))
    h(r)
with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':780},device_scale_factor=2,is_mobile=True,has_touch=True,service_workers='block',timezone_id='Europe/London');c.route(re.compile('https://'),hh);g=c.new_page();err=[];g.on('pageerror',lambda e:err.append(str(e)));g.goto('http://localhost:8127/')
    def view(la,lo,z): g.evaluate(f"localStorage.setItem('fl.view',JSON.stringify({{c:[{la},{lo}],z:{z}}}));localStorage.setItem('fl.seen','true')");g.reload();g.wait_for_timeout(1300)
    def get(hrs,name): g.click('[data-v=log]');g.click('[data-cn]');g.wait_for_timeout(400);g.click(f'[data-hr="{hrs}"]');calls.clear();g.screenshot(path=S+'c1.png');g.click('[data-start]');g.fill('#askI',name);g.press('#askI','Enter');g.wait_for_selector(f'text={name} is stored until',timeout=20000);g.wait_for_timeout(300)
    view(50.7,-1.4,6);g.click('[data-v=log]');g.click('[data-cn]');g.wait_for_timeout(300);assert 'too big' in g.inner_text('#cz') and g.is_disabled('[data-start]')
    view(50.7,-1.4,10);get(12,'Short <i>trip');w=[q for q in calls if 'forecast_hours' in q];pts=sum(len(q['latitude'][0].split(',')) for q in w if 'wind_speed_10m' in q['hourly'][0]);assert all(q['forecast_hours']==['13'] for q in w) and 100<pts<=300,pts;print('points',pts);assert 'Short <i>trip' in g.inner_text('#body') and '12 hours' in g.inner_text('#body');g.screenshot(path=S+'c2.png')
    g.locator('[data-ck]').first.click();g.wait_for_timeout(1500);assert 'Showing your downloaded forecast' in g.inner_text('#notice'),g.inner_text('#notice');g.screenshot(path=S+'c3.png')
    # beyond its 12 hours the chart must go back to the live forecast while there is a signal
    calls.clear();g.evaluate("()=>{const t=document.querySelector('#ts');t.value=30;t.oninput()}");g.wait_for_timeout(1200);assert calls,'should fetch live'
    ctr=g.evaluate("JSON.parse(localStorage.getItem('fl.view')).c")
    c.set_offline(True);down[0]=True;g.evaluate("()=>{const t=document.querySelector('#ts');t.value=0;t.oninput()}")
    g.click('[data-v=weather]');g.wait_for_timeout(500);g.fill('#q',f'{ctr[0]:.3f},{ctr[1]:.3f}',force=True);g.press('#q','Enter');g.wait_for_timeout(500);t=g.inner_text('#body');assert re.search(r'\d+ [NESW]+\nWind',t),t
    g.click('[data-a=wx]');g.wait_for_timeout(600);t=g.inner_text('#body');assert 'Offline copy from' in t and '1015' in t and 'Cloudy' in t,t;assert len(g.query_selector_all('#body table tr:not(.day)'))>=13;g.screenshot(path=S+'c4.png')
    c.set_offline(False);down[0]=False;get(48,'Long')
    # stored through a restart, updated, then ended, then deleted
    g.reload();g.wait_for_timeout(1200);g.click('[data-v=log]');assert 'Long' in g.inner_text('#body') and '48 hours' in g.inner_text('#body')
    g.locator('[data-cu]').first.click();g.wait_for_selector('#notice >> text=is stored until');n=g.locator('[data-cd]').count();assert n==2,n
    g.evaluate("""()=>new Promise(r=>{const o=indexedDB.open('fairlead');o.onsuccess=()=>{const s=o.result.transaction('packs','readwrite').objectStore('packs');s.getAll().onsuccess=e=>{const k=e.target.result[0];k.wx.t0-=864e5;s.put(k).onsuccess=()=>{o.result.close();r()}}}})""");g.reload();g.wait_for_timeout(1200);g.click('[data-v=log]');assert 'Ended' in g.inner_text('#body');g.locator('[data-ck]').first.click();g.wait_for_timeout(200);assert 'Update it' in g.inner_text('#notice')
    g.click('[data-v=log]');g.locator('[data-cd]').first.click();g.locator('[data-cd]').first.click();g.wait_for_timeout(400);assert g.locator('[data-cd]').count()==1
    assert not err,err;print('cast ok');b.close()
srv.kill()
