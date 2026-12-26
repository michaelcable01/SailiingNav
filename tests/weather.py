# Wind on the chart: whole-country cover, few requests, and honest behaviour when the free quota runs out.
import re,json
src=open('tests/ui.py').read().replace('8123','8126');exec(src[:src.index("S='tests/shots/'")])
S='tests/shots/';calls=[];refuse=['']
def hh(r):
    u=r.request.url
    if 'open-meteo' in u:
        q=U.parse_qs(U.urlparse(u).query);calls.append(('marine' in u,[float(x) for x in q['latitude'][0].split(',')]))
        if refuse[0]: return r.fulfill(status=429,body=json.dumps({'error':True,'reason':refuse[0]}),content_type='application/json',headers=C)
    h(r)
# count barbs painted inside a lat band by asking the canvas for ink around each grid spot
INK="""(()=>{const c=document.querySelector('.leaflet-arrows-pane canvas'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;const rows=[];for(let y=0;y<c.height;y+=20){let n=0;for(let yy=y;yy<Math.min(c.height,y+20);yy++)for(let x=0;x<c.width;x++)if(d[(yy*c.width+x)*4+3]>200)n++;rows.push(n)}return rows})()"""
with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':780},is_mobile=True,has_touch=True,service_workers='block',timezone_id='Europe/London');c.route(re.compile('https://'),hh);g=c.new_page();err=[];g.on('pageerror',lambda e:err.append(str(e)));g.goto('http://localhost:8126/')
    def view(la,lo,z): g.wait_for_timeout(900);calls.clear();g.evaluate(f"localStorage.setItem('fl.view',JSON.stringify({{c:[{la},{lo}],z:{z}}}));localStorage.setItem('fl.seen','true')");g.reload();g.wait_for_timeout(1500)
    def drag(dx,dy):
        g.mouse.move(195,400);g.mouse.down();g.mouse.move(195+dx/2,400+dy/2,steps=4);g.mouse.move(195+dx,400+dy,steps=4);g.wait_for_timeout(200);g.mouse.up();g.wait_for_timeout(1000)
    view(54.5,-3,5);w=calls[0][1];assert len(calls)==1 and not calls[0][0] and min(w)<49.5 and max(w)>61,calls;ink=g.evaluate(INK);half=len(ink)//2;assert sum(ink[:half])>200 and sum(ink[half:])>200;print('country view:',len(w),'points')
    drag(0,30);drag(0,-30);assert len(calls)==1,'small moves must not fetch again'
    view(54,8,3);w=[l for m,l in calls if not m];assert len(calls)==1 and min(w[0])==32 and max(w[0])==72 and len(w[0])>=120,[(m,len(l)) for m,l in calls];assert sum(g.evaluate(INK))>400;g.screenshot(path=S+'w0.png');print('Europe view:',len(w[0]),'points')
    drag(60,60);drag(-90,-40);assert len(calls)==1,'moving around Europe must not fetch again'
    view(54.5,-3,5)
    g.click('#bLayers');g.check('#l-tide');g.wait_for_timeout(1000);assert any(m for m,_ in calls),'tide must load when shown';g.uncheck('#l-tide');g.click('#close')
    # a downloaded area, then the quota runs out: wind only inside that area, and no more calls
    view(50.7,-1.4,11);g.click('[data-v=log]');g.click('[data-dl]');g.wait_for_timeout(500);g.click('[data-start]');g.fill('#askI','Home');g.press('#askI','Enter');g.wait_for_selector('text=ready to use offline',timeout=40000)
    refuse[0]='Daily API request limit exceeded. Please try again tomorrow.';view(50.7,-1.4,7);t=g.inner_text('#notice');assert 'only your downloaded forecast, Home' in t and 'Daily' in t,t;assert sum(g.evaluate(INK))<800,'stored wind must not spread over the country';g.screenshot(path=S+'w1.png')
    k=len(calls);drag(0,250);drag(0,250);assert len(calls)==k,(k,len(calls));assert 'Daily' in g.inner_text('#notice');assert not err,err;print('weather ok');b.close()
srv.kill()
