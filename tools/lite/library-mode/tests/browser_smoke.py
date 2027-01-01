"""Isolated localhost WebGL browser regression; no real user session."""
from functools import partial
import hashlib
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect

from tempfile import TemporaryDirectory
import sys

REPO = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(REPO / 'tools/lite'))
from validate_pages import stage_pages

class QuietHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        module = self.path.rsplit("/", 1)[-1]
        if module in ("renderer.mjs", "scene-worker.mjs"):
            self.server.module_requests.append(module)
        super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *_):
        pass

def ready(page):
    expect(page.locator("#load-state")).to_be_hidden(timeout=30000)
    expect(page.locator("#level")).to_be_enabled()
    assert page.locator("#scene").evaluate("(el) => el.width > 0 && el.height > 0")
    assert page.locator("#scene").evaluate("(el) => {const gl=el.getContext('webgl');return !!gl && gl.getError() === gl.NO_ERROR;}")

def pause(page, section="view-settings"):
    if not page.locator("#pause-menu").is_visible():
        page.locator("#pause").click()
    expect(page.locator("#pause-menu")).to_be_visible()
    group = page.locator("#" + section)
    if not group.evaluate("el => el.open"):
        group.locator("summary").click()

def resume(page):
    page.locator("#resume").click()
    expect(page.locator("#pause-menu")).to_be_hidden()
    expect(page.locator("#pause")).to_be_visible()

def player_marker(page, marker):
    page.keyboard.press("m")
    expect(page.locator("#map")).to_be_visible()
    page.wait_for_function("() => document.querySelector('#map').getContext('2d').getImageData(0,0,1,1).data[3] === 255")
    coords = page.evaluate(marker)
    # Force the next open to repaint. Reading a stale map must fail this test.
    page.locator("#map").evaluate("c => c.getContext('2d').clearRect(0,0,c.width,c.height)")
    page.keyboard.press("Escape")
    expect(page.locator("#journal")).to_be_hidden()
    return coords

def retrieve(page, hops):
    page.locator("#open-journal").click()
    if page.locator("#walk").is_visible():
        page.locator("#walk").click()
    else:
        page.keyboard.press("Escape")
    expect(page.locator("#interaction-prompt")).to_have_text("Inspect paper", timeout=90000)
    page.locator("#scene").focus()
    page.keyboard.press("e")
    expect(page.locator("#retrieve")).to_be_enabled(timeout=5000)
    expect(page.locator("#book-preview")).to_be_visible()
    expect(page.locator("#book-design")).to_be_visible()
    assert page.locator("#book-preview").evaluate("""c => {const p=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<p.length;i+=4)if(p[i]===255)n++;return c.width===208 && c.height===288 && n>10000}""")
    page.keyboard.press("e")
    expect(page.locator("#hop-count")).to_have_text(str(hops))
    expect(page.locator("#trail li")).to_have_count(hops + 1)


# Measure completed frames, not just JavaScript submission time. This is a
# comparative diagnostic on the runner's software GPU, not an FPS requirement.
def report_smoothing(page):
    print("WebGL AA comparison", page.evaluate("""async () => {
        const {Renderer}=await import('./renderer.mjs');
        const {makeLayout}=await import('./levels.mjs');
        const {validateLevels}=await import('./content.mjs');
        const {PROFILES}=await import('./graphics.mjs');
        const level=validateLevels(await (await fetch('./levels.json')).json())[0];
        const layout=makeLayout(level),pixel=new Uint8Array(4),results=[];
        const {LibraryGame, buildCatalog}=await import('./engine.mjs');
        const catalog=buildCatalog(await (await fetch('./catalog.json')).json(),{verifyAll:false});
        const game=new LibraryGame(level,layout,catalog,catalog.challenges[0],31415);
        for(const mode of ['off','native','adaptive']){
            const antialias=mode!=='off';
            const canvas=document.createElement('canvas');
            const gl=canvas.getContext('webgl',{alpha:false,antialias});
            if(!gl)continue;
            const renderer=new Renderer(canvas);
            renderer.useEdgeFilter=mode==='adaptive';
            renderer.rect={width:480,height:270};
            for(const [name,profile] of Object.entries(PROFILES)){
                renderer.setProfile(profile);
                renderer.quality=1;
                renderer.upload(level,layout);
                const times=[];
                for(let i=0;i<7;i++){
                    game.age=i/60;
                    const start=performance.now();
                    renderer.render(game,'first',.12+i*.005,.08,1/60,true,8.5);
                    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
                    if(i>=2)times.push(performance.now()-start);
                }
                if(gl.getError()!==gl.NO_ERROR)throw Error('GL error during AA test');
                if(renderer.edgeFilter.failed)throw Error('Edge filter failed');
                results.push({name,mode,medianMs:Math.round(times.sort((a,b)=>a-b)[2])});
            }
            renderer.destroy();
        }
        return results;
    }"""), flush=True)

def run():
    temp = TemporaryDirectory()
    site = Path(temp.name) / "project"
    stage_pages(site)
    ROOT = site / "play" / "library-mode"
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(site.parent)))
    server.module_requests = []
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(args=[
                "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
                "--no-sandbox",
            ])
            url = f"http://127.0.0.1:{server.server_port}/project/play/library-mode/"
            with browser.new_context() as cold:
                menu=cold.new_page()
                assets=[]
                menu.on("request",lambda req:assets.append(req.url))
                menu.goto(url+"../#other-game-modes")
                expect(menu.locator("#open-library")).to_be_visible()
                assert not [u for u in assets if "/library-mode/" in u and not u.endswith(".css")],assets
                menu.add_init_script("""const context=HTMLCanvasElement.prototype.getContext;
                    HTMLCanvasElement.prototype.getContext=function(type,...args){
                      return /webgl/i.test(type)?null:context.call(this,type,...args);
                    }""")
                menu.locator("#open-library").press("Enter")
                expect(menu.locator("#retry")).to_be_visible(timeout=30000)
                menu.locator("#retry").focus()
                menu.keyboard.press("Tab")
                expect(menu.locator("#library-exit")).to_be_focused()
                menu.keyboard.press("Enter")
                expect(menu.locator("#modes")).to_be_visible()
            # Count renderer loads for the successful navigation separately.
            server.module_requests.clear()
            page = browser.new_page(viewport={"width": 1180, "height": 800})
            errors = []
            page.on("pageerror", lambda err: errors.append(str(err)))
            page.add_init_script("""Math.random = () => 0.271828;
                window.gameDraws=0;
                const draw=WebGLRenderingContext.prototype.drawArrays;
                WebGLRenderingContext.prototype.drawArrays=function(...args){
                    if(this.canvas.id==='scene')window.gameDraws++;
                    return draw.apply(this,args);
                };""")
            page.goto(url + "../#other-game-modes")
            page.locator("#open-library").click()
            page.wait_for_url(url)
            ready(page)
            assert page.locator("#scene").bounding_box() == {"x":0,"y":0,"width":1180,"height":800}
            for selector in ("#map", "#camera", "#journal", "#level", "#npc-name", "#npc-labels", "#crosshair"):
                expect(page.locator(selector)).to_be_hidden()
            expect(page.locator("#interaction-prompt")).to_have_text("Ask for a clue")
            page.locator("#interact").click()
            expect(page.locator("#npc-name")).to_contain_text("Mira")
            expect(page.locator("#npc-hint")).to_contain_text("stack")
            expect(page.locator("#hop-count")).to_have_text("0")
            page.locator("#close-dialog").click()
            page.keyboard.press("Escape")
            expect(page.locator("#pause-menu")).to_be_visible()
            draws = page.evaluate("window.gameDraws")
            assert draws > 0
            page.keyboard.down("w")
            page.wait_for_timeout(340)
            page.keyboard.up("w")
            assert page.evaluate("window.gameDraws") == draws, "Pause should stop drawing"
            pause(page)
            # Compare the game's actual attributes against the driver's supported ones.
            assert page.evaluate("""() => {
                const probe=document.createElement('canvas').getContext('webgl',{alpha:false,antialias:true});
                const game=document.getElementById('scene').getContext('webgl').getContextAttributes();
                return !game.preserveDrawingBuffer&&(!probe?.getContextAttributes().antialias||game.antialias);
            }""")
            report_smoothing(page)
            # Scrubbing switches to a fixed preview. A change to light alone
            # never advances the current game or reassigns a book.
            expect(page.locator("#time-mode")).to_have_value("cycle")
            title = page.locator("#next-title").text_content()
            page.locator("#hour").focus()
            page.keyboard.press("Home")
            expect(page.locator("#time-mode")).to_have_value("fixed")
            expect(page.locator("#clock")).to_have_text("00:00")
            page.keyboard.press("End")
            expect(page.locator("#clock")).to_have_text("23:59")
            page.locator("#time-mode").select_option("local")
            local_minute = page.evaluate("() => {let d=new Date();return d.getHours()*60+d.getMinutes()}")
            assert (int(page.locator("#hour").input_value())-local_minute)%1440 in (0, 1, 1439)
            page.locator("#hour").evaluate("""el => {
                el.value="510";el.dispatchEvent(new Event('input',{bubbles:true}));
            }""")
            expect(page.locator("#clock")).to_have_text("08:30")
            expect(page.locator("#next-title")).to_have_text(title)
            expect(page.locator("#hop-count")).to_have_text("0")
            # Exercise the actual glass, depth-tested beam and moving grains
            # on a separate framebuffer with a known view of the Paris nave.
            assert page.evaluate("""async () => {
                const {Renderer}=await import('./renderer.mjs');
                const {makeLayout}=await import('./levels.mjs');
                const {validateLevels}=await import('./content.mjs');
                const {PROFILES}=await import('./graphics.mjs');
                const level=validateLevels(await (await fetch('./levels.json')).json()).find(l=>l.key==='paris');
                const layout=makeLayout(level);
                const canvas=document.createElement('canvas');
                canvas.width=320;canvas.height=180;
                const renderer=new Renderer(canvas,PROFILES.balanced);
                renderer.rect={width:320,height:180};
                renderer.upload(level,layout);
                const {gl,daylight}=renderer;
                const game={level,layout,player:{pos:[2,0,10],speed:0,phase:0},
                    age:0,npcs:[],looseBooks:[],falling:[],history:[],trace:[],
                    assignments:{slots:new Map()},markers:()=>[],routeOn:false,selected:null,dust:false};
                renderer.render(game,'first',.19,.14,.016,false,8.5);
                function read(hour,dust,age,still=false){
                    gl.clearColor(0,0,0,1);
                    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
                    daylight.update(hour);
                    daylight.draw(renderer.mat,renderer.cam.eye,{dust,age,reduceMotion:still},180);
                    const pixels=new Uint8Array(320*180*4);
                    gl.readPixels(0,0,320,180,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                    if(gl.getError()!==gl.NO_ERROR||!gl.getParameter(gl.DEPTH_WRITEMASK)||
                       gl.getParameter(gl.BLEND_DST_RGB)!==gl.ONE_MINUS_SRC_ALPHA)throw Error('Light pass state');
                    return pixels.filter((_,i)=>i%4!==3);
                }
                const dawn=read(6,false,0),sun=read(8.5,false,0),lit=read(8.5,true,0);
                const later=read(8.5,true,4),still=read(8.5,true,4,true),moon=read(22,false,0);
                renderer.destroy();
                const sum=a=>a.reduce((n,x)=>n+x,0);
                return !sum(dawn)&&sum(sun)>0&&sum(moon)>0&&sum(lit)>sum(sun)
                    &&lit.some((v,i)=>v!==later[i])&&lit.every((v,i)=>v===still[i]);
            }"""), "Shaft lighting, time of day, illuminated dust and reduced motion"
            # Render the actual three rigs explicitly, including the near High
            # profile that a random starting viewpoint may otherwise miss.
            assert page.evaluate("""async () => {
                const {Renderer}=await import('./renderer.mjs');
                const {PROFILES}=await import('./graphics.mjs');
                const canvas=document.createElement('canvas');
                canvas.width=240;canvas.height=240;
                const renderer=new Renderer(canvas,PROFILES.high);
                const {gl,scholars}=renderer;
                gl.viewport(0,0,240,240);
                const matrix=new Float32Array([1,0,0,0,0,1,0,0,0,0,-1,0,0,-.96,0,1]);
                const pixels=new Uint8Array(240*240*4);
                let changed=0;
                for(const profile of [PROFILES.high,PROFILES.balanced,PROFILES.low]){
                    renderer.setProfile(profile);
                    if(scholars.cache.size) return false;
                    for(let role=0;role<3;role++){
                        const actor={pos:[0,0,0],yaw:Math.PI,speed:1.25,role};
                        let previous;
                        for(const phase of [0,1.3]){
                            gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
                            scholars.begin(matrix,[0,1,3],[0,0,0],1);
                            scholars.draw({...actor,phase},profile.detail,phase,false);
                            scholars.end();
                            gl.readPixels(0,0,240,240,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                            if(gl.getError()!==gl.NO_ERROR||pixels.filter((v,i)=>i%4===0&&v>30).length<2500)return false;
                            if(previous&&pixels.some((v,i)=>v!==previous[i]))changed++;
                            previous=pixels.slice();
                        }
                    }
                    if(scholars.cache.size!==3)return false;
                }
                renderer.destroy();
                return changed===9&&scholars.cache.size===0&&gl.getError()===gl.NO_ERROR;
            }"""), "All scholar meshes should render, animate, cache and release"
            # Read back only the airborne layer on a black framebuffer. This
            # distinguishes genuine light interaction from a working toggle.
            assert page.evaluate("""async () => {
                const {Renderer}=await import('./renderer.mjs');
                const canvas=document.createElement('canvas');
                canvas.width=256;canvas.height=256;
                const renderer=new Renderer(canvas),gl=renderer.gl;
                gl.viewport(0,0,256,256);
                gl.enable(gl.BLEND);
                gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
                const view=new Float32Array([.15,0,0,0, 0,.3,0,0, 0,0,.12,0, 0,-.92,0,1]);
                const game={level:{size:[26,26],height:9},npcs:[0,1,2].map(role=>({role,pos:[role,0,0]}))};
                function read(age,lantern,reduceMotion){
                    gl.clearColor(0,0,0,1);
                    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
                    game.age=age;game.reduceMotion=reduceMotion;
                    renderer.dust.draw(game,'high',view,[0,1.66,0],lantern,720);
                    const pixels=new Uint8Array(256*256*4);
                    gl.readPixels(0,0,256,256,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                    if(gl.getError()!==gl.NO_ERROR||!gl.getParameter(gl.DEPTH_WRITEMASK))throw Error('Dust state');
                    return pixels.filter((_,i)=>i%4===0);
                }
                const dim=read(0,false,false),lit=read(0,true,false),drift=read(4,true,false);
                const still=read(0,true,true),later=read(4,true,true);
                const sum=a=>a.reduce((n,x)=>n+x,0);
                renderer.destroy();
                return sum(dim)>0&&sum(lit)>sum(dim)*1.3&&lit.some((x,i)=>x!==drift[i])
                    &&still.every((x,i)=>x===later[i]);
            }"""), "Dust should respond to lantern light and respect reduced motion"
            assert page.locator("#level option").count() >= 7
            assert page.locator("#camera option").evaluate_all("(els) => els.map(el => el.value)") == ["first", "third"]
            page.locator("#camera").select_option("third")
            expect(page.locator("#camera")).to_have_value("third")
            page.locator("#camera").select_option("first")
            expect(page.locator("#camera")).to_have_value("first")
            page.keyboard.press("Escape")
            expect(page.locator("#pause-menu")).to_be_hidden()
            # WASD changes the map's player-marker position; mouse drag changes view.
            marker = """() => {let c=document.querySelector('#map'), d=c.getContext('2d').getImageData(0,0,c.width,c.height).data, x=0,y=0,n=0; for(let i=0;i<d.length;i+=4) if(d[i]===255&&d[i+1]===255&&d[i+2]===255&&d[i+3]===255){x+=(i/4)%c.width;y+=Math.floor(i/4/c.width);n++;} return [Math.round(x/Math.max(1,n)),Math.round(y/Math.max(1,n))];}"""
            page.wait_for_timeout(350)
            start = player_marker(page, marker)
            page.locator("#scene").focus()
            page.keyboard.down("w")
            page.wait_for_timeout(1300)
            page.keyboard.up("w")
            page.wait_for_timeout(450)
            assert player_marker(page, marker) != start, "WASD should move the player marker"
            pause(page)
            page.locator("#route-toggle").click()
            expect(page.locator("#route-toggle")).to_have_attribute("aria-pressed", "false")
            page.locator("#route-toggle").click()
            page.locator("#lantern-toggle").click()
            expect(page.locator("#lantern-toggle")).to_have_attribute("aria-pressed", "false")
            page.locator("#dust-toggle").click()
            expect(page.locator("#dust-toggle")).to_have_attribute("aria-pressed", "false")
            page.locator("#dust-toggle").click()
            expect(page.locator("#dust-toggle")).to_have_attribute("aria-pressed", "true")
            page.locator("#effects-toggle").click()
            expect(page.locator("#effects-toggle")).to_have_attribute("aria-pressed", "false")
            resume(page)
            retrieve(page, 0)
            # Changing graphics must not reset the current paper, hop count or trail.
            current = page.locator("#current-paper").inner_text()
            page.keyboard.press("Escape")
            pause(page)
            page.locator("#graphics").select_option("low")
            ready(page)
            page.wait_for_function("document.querySelector('#scene').width * document.querySelector('#scene').height <= 450000")
            expect(page.locator("#current-paper")).to_have_text(current)
            expect(page.locator("#trail li")).to_have_count(1)
            page.locator("#graphics").select_option("high")
            ready(page)
            expect(page.locator("#current-paper")).to_have_text(current)
            expect(page.locator("#hop-count")).to_have_text("0")
            resume(page)
            page.keyboard.press("j")
            expect(page.locator("#choices .choice").first).to_be_visible()
            if page.locator("#filter").is_visible():
                page.locator("#filter").fill("no-such-paper-QXZZ")
                expect(page.locator("#choices")).to_contain_text("No matching citations")
                page.locator("#filter").fill("")
            page.locator("#choices .choice").first.click()
            retrieve(page, 1)
            assert not errors, errors
            page.keyboard.press("Escape")
            pause(page)
            page.locator("#graphics").select_option("balanced")
            ready(page)
            expect(page.locator("#hop-count")).to_have_text("1")
            # Verify all declared levels can be selected and rendered; no download or navigation.
            labels = page.locator("#level option").all_text_contents()
            for index in range(len(labels)):
                pause(page,"journey-settings")
                page.locator("#level").select_option(str(index))
                ready(page)
                expect(page.locator("#level-name")).to_contain_text(labels[index].split(" · ")[0])
            assert not errors, errors
            assert "scene-worker.mjs" in server.module_requests, "Expected worker scene generation"
            assert server.module_requests.count("renderer.mjs") == 1, server.module_requests
            # The worker transfers the Float32Array; browsers without Worker
            # build the same upload buffer after yielding to the event loop.
            sizes=page.evaluate("""async()=>{
              const {createScene}=await import('./scene-loader.mjs');
              const {validateLevels}=await import('./content.mjs');
              const level=validateLevels(await (await fetch('./levels.json')).json())[0];
              const sizes=[];
              for(const detail of ['low','high']){
                const run=()=>createScene(level,detail,new AbortController().signal,true);
                const worker=(await run()).mesh,original=window.Worker;
                let local;
                try{window.Worker=undefined;local=(await run()).mesh}finally{window.Worker=original}
                if(worker.length!==local.length||worker.byteLength!==local.byteLength||
                    !worker.every((value,i)=>value===local[i]))throw Error('Different scene meshes');
                sizes.push({detail,vertices:worker.length/7,bytes:worker.byteLength});
              }
              return sizes;
            }""")
            print("Worker/fallback mesh comparison",sizes,flush=True)
            assert all(s["vertices"]>0 for s in sizes)
            # Same document and cache policy, two navigations. Record actual
            # resource timing separately for transfer bytes and request count.
            for phase in ("cold","warm"):
                if phase=="cold":
                    stats=browser.new_context()
                    sample=stats.new_page()
                sample.goto(url)
                ready(sample)
                print(phase, sample.evaluate("""()=>{const r=performance.getEntriesByType('resource');
                    return {resourceCount:r.length,transferBytes:r.reduce((n,e)=>n+e.transferSize,0)}}"""),flush=True)
            stats.close()
            page.close()
            # Touch-friendly responsive layout and reduced-motion default.
            mobile = browser.new_page(viewport={"width": 360, "height": 780},
                                      is_mobile=True, has_touch=True, reduced_motion="reduce", device_scale_factor=3)
            mobile.on("pageerror", lambda err: errors.append(str(err)))
            mobile.goto(url)
            ready(mobile)
            expect(mobile.locator("#stick")).to_be_hidden()
            expect(mobile.locator("#graphics")).to_be_hidden()
            mobile.locator("#pause").tap()
            pause(mobile)
            expect(mobile.locator("#time-mode")).to_have_value("fixed")
            expect(mobile.locator("#clock")).to_have_text("08:30")
            expect(mobile.locator("#effects-toggle")).to_have_attribute("aria-pressed", "false")
            mobile.wait_for_function("document.querySelector('#scene').width * document.querySelector('#scene').height <= 450000")
            mobile.locator("#graphics").select_option("low")
            ready(mobile)
            assert mobile.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth")
            mobile.locator("#camera").select_option("third")
            resume(mobile)
            start = player_marker(mobile, marker)
            touch = mobile.context.new_cdp_session(mobile)
            def swipe(event, points):
                touch.send("Input.dispatchTouchEvent", {"type":event,"touchPoints":points})
            swipe("touchStart", [{"x":90,"y":530}])
            swipe("touchMove", [{"x":90,"y":440}])
            expect(mobile.locator("#stick")).to_be_visible()
            mobile.wait_for_timeout(1200)
            swipe("touchEnd", [])
            expect(mobile.locator("#stick")).to_be_hidden()
            assert player_marker(mobile, marker) != start
            mobile.locator("#open-journal").tap()
            expect(mobile.locator("#journal")).to_be_visible()
            assert mobile.locator("#journal").evaluate("el => el.scrollWidth <= el.clientWidth")
            mobile.close()
            assert not errors, errors
            # A second, large pack and a new level are discovered from data only.
            # Synthetic records exist solely in the intercepted test response.
            fixture = browser.new_page(viewport={"width": 1000, "height": 700})
            fixture.on("pageerror", lambda err: errors.append(str(err)))
            manifest = json.loads((ROOT / "content-manifest.json").read_text())
            levels = json.loads((ROOT / manifest["levels"]["file"]).read_text())
            annex = dict(levels["levels"][0], key="test-annex", name="Test Research Annex")
            levels["levels"].append(annex)
            lev_bytes = json.dumps(levels, ensure_ascii=False).encode()
            manifest["levels"].update(bytes=len(lev_bytes), sha256=hashlib.sha256(lev_bytes).hexdigest())
            n = 1500
            graph = {"schema": 1, "source": "Fictional browser QA test", "papers": [[f"test:{i}", f"Test mathematical paper {i}", 2026, "Fictional QA"] for i in range(n)], "edges": [[i,i+1] for i in range(n-1)], "challenges": [["test-chain",0,n-1,"references",n-1]]}
            packed = json.dumps(graph).encode()
            manifest["catalogues"].append({"id":"qa-pack","name":"Fictional QA collection","file":"qa-pack.json","bytes":len(packed),"sha256":hashlib.sha256(packed).hexdigest()})
            requests = []
            fixture.route("**/content-manifest.json", lambda route: route.fulfill(body=json.dumps(manifest), content_type="application/json"))
            fixture.route("**/"+manifest["levels"]["file"], lambda route: route.fulfill(body=lev_bytes, content_type="application/json"))
            def test_pack(route):
                requests.append("qa-pack")
                route.fulfill(body=packed, content_type="application/json")
            fixture.route("**/qa-pack.json", test_pack)
            fixture.goto(url)
            ready(fixture)
            expect(fixture.locator("#level option")).to_have_count(len(levels["levels"]))
            expect(fixture.locator("#catalogue option")).to_have_count(len(manifest["catalogues"]))
            assert not requests, "Non-selected catalogue should not download"
            pause(fixture,"journey-settings")
            fixture.locator("#catalogue").select_option("qa-pack")
            ready(fixture)
            expect(fixture.locator("#catalog-info")).to_contain_text("Large collection")
            expect(fixture.locator("#next-title")).to_have_text("Test mathematical paper 0")
            assert requests == ["qa-pack"], requests
            pause(fixture,"journey-settings")
            fixture.locator("#level").select_option(str(len(levels["levels"])-1))
            ready(fixture)
            expect(fixture.locator("#level-name")).to_contain_text("Test Research Annex")
            retrieve(fixture, 0)
            fixture.locator("#choices .choice").first.click()
            retrieve(fixture, 1)
            assert not errors, errors
            browser.close()
        print("Library Mode desktop and touch browser smoke test passed")
    finally:
        server.shutdown()
        server.server_close()
        temp.cleanup()
        thread.join()

if __name__ == "__main__":
    run()
