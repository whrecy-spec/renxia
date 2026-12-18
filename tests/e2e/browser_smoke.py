"""离线和站点全链路验证；仅使用新建的临时浏览器配置与合成数据。

在根目录 npm run build 后，执行 python tests/e2e/browser_smoke.py。
默认使用本机已安装的 Edge，可传 --browser chromium 切换为 Playwright 自带的 Chromium。
本程序不会启动局域网同步，也不会上传截图或作品。
"""
from pathlib import Path
import argparse
import json
import sys
import tempfile
from playwright.sync_api import sync_playwright
from release_smoke import record, saved as saved_pack, wait_saved, KEY

if not __debug__:
    raise RuntimeError("请不要在 -O 模式下运行验收")
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
parser=argparse.ArgumentParser()
parser.add_argument('--browser', choices=['msedge','chromium','chrome','firefox'], default='msedge')
args=parser.parse_args()
ROOT=Path(__file__).resolve().parents[2]
offline=(ROOT/'dist-local/index.html').resolve()
assert offline.exists() and offline.is_relative_to(ROOT)
qa=ROOT/'.qa'
assert qa.resolve()==qa
qa.mkdir(exist_ok=True)
out=Path(tempfile.mkdtemp(prefix='smoke-', dir=qa))
print('Local evidence:',out,flush=True)
server_url=''
with sync_playwright() as pw:
    browser=pw.firefox.launch(headless=True) if args.browser=='firefox' else pw.chromium.launch(channel=args.browser, headless=True, args=['--disable-background-networking','--disable-component-update','--disable-sync','--no-default-browser-check'])
    context=browser.new_context(viewport=dict(width=1440,height=960),accept_downloads=True,locale='zh-CN',service_workers='block',reduced_motion='reduce')
    context.set_default_timeout(7000)
    blocked=[]; errors=[]
    def allow(route):
        url=route.request.url
        if url.startswith(('file:', 'blob:', 'data:')) or (server_url and url.startswith(server_url)):
            route.continue_()
        else:
            blocked.append(url.split(':')[0]);route.abort()
    context.route('**/*', allow)
    def attach(page):
        page.on('pageerror',lambda e:errors.append(str(e)[:250]))
        page.on('dialog',lambda d:d.accept())
    context.on('page',attach)
    page=context.new_page()
    def shot(name,where=None):
        (where or page).screenshot(path=out/(name+'.png'),animations='disabled')
    def button(name,where=None):
        return (where or page).get_by_role('button',name=name,exact=True)
    page.goto(offline.as_uri())
    page.get_by_text('暂未上线', exact=True).wait_for()

    def grab(name):
        shot(name)
        print('ok:',name,flush=True)
    def state():
        page.keyboard.press('Control+s')
        wait_saved(page)
        return saved_pack(page)
    def click(name):
        button(name).click()
    def link(name):
        page.get_by_role('link',name=name).click()
    def click_edge(label):
        hit=page.locator('path.map-hit').filter(has=page.locator("title",has_text=label))
        assert hit.count()==1, (label,hit.count())
        x,y=hit.evaluate("""el => {
          const pt = el.getPointAtLength(el.getTotalLength()/2).matrixTransform(el.getScreenCTM())
          return [pt.x,pt.y]
        }""")
        page.mouse.click(x,y)
        page.get_by_role('dialog',name='编辑连线').wait_for()
    def drag(source,target):
        a,b=source.bounding_box(),target.bounding_box()
        assert a and b
        page.mouse.move(a['x']+a['width']/2,a['y']+a['height']/2)
        page.mouse.down()
        page.mouse.move(b['x']+b['width']/2,b['y']+b['height']/2,steps=13)
        page.mouse.up()
    def title(name):
        return button('编辑事件「'+name+'」')
    def setText(text):
        page.locator('.detail textarea').first.fill(text)
        page.locator('.detail').get_by_role('button',name='关闭',exact=True).click()
    def snapCSV():
        return page.evaluate("""Array.from(document.querySelectorAll('[data-map-event]'), el => [el.dataset.mapEvent,el.style.left,el.style.top])""")
    def revert():
        page.locator('header.topbar button',has_text='撤销').first.click()
    try:
        context.set_offline(True)
        grab('home')
        page.set_viewport_size(dict(width=392,height=850))
        grab('home-mobile')
        page.set_viewport_size(dict(width=1440,height=960))
        link('自己创作')
        button('写第一幕').wait_for()
        assert record(page)['raw'] is None
        grab('editor')
        click('写第一幕')
        page.get_by_label('给作品取名').fill('航标测试')
        page.get_by_label('开场标题').fill('北岸灯塔')
        page.get_by_label('第一幕正文').fill('风声掠过甲板。')
        page.get_by_label('第一个选项').fill('升起灯火')
        click('写入并打开画布')
        title('北岸灯塔').wait_for()
        grab('canvas')
        page.get_by_text('＋ 续写此选项').click()
        page.get_by_label('后续标题').fill('晨光')
        click('创建并编辑')
        setText('船靠上了栈桥。')
        click('添加后续 北岸灯塔')
        page.get_by_label('连接方式').select_option('new')
        page.get_by_label('新选项文字').fill('留下等风')
        page.get_by_label('后续标题').fill('夜潮')
        click('创建并编辑')
        setText('潮声随夜色渐近。')
        click('全览')
        page.locator('.map-hit').first.wait_for(state='attached')
        assert page.locator('.map-hit').count()==2
        before=state()
        assert len(before['events'])==3
        a,b,c=before['events']
        assert [ch['effects'][0]['eventId'] for ch in a['choices']]==[b['id'],c['id']]
        grab('two-branches')
        click_edge('升起灯火')
        page.get_by_label('修改目标',exact=True).select_option(c['id'])
        click('保存去向')
        assert state()['events'][0]['choices'][0]['effects'][0]['eventId']==c['id']
        revert()
        assert state()==before
        click('重做')
        assert state()['events'][0]['choices'][0]['effects'][0]['eventId']==c['id']
        revert()
        click_edge('留下等风')
        click('解除连线')
        assert state()['events'][0]['choices'][1]['effects']==[]
        click('巡检 1')
        assert '无入口' in page.locator('.graph-inspector').inner_text()
        click('关闭巡检与脉络')
        click('全览')
        grab('detached')
        drag(button('拖线连接 北岸灯塔'),title('夜潮'))
        page.get_by_role('dialog',name='续写剧情').wait_for()
        page.get_by_label('连接方式').select_option(label='仅接在「留下等风」之后')
        click('确认连接')
        assert state()==before
        click('查看脉络 北岸灯塔')
        assert '下游 · 2' in page.locator('.graph-inspector').inner_text()
        assert page.locator('.is-downstream').count()==2
        grab('trace')
        click('关闭巡检与脉络')
        click('全览')
        click('框选')
        first=title('晨光').bounding_box()
        last=title('夜潮').bounding_box()
        assert first and last
        page.mouse.move(first['x']-8,first['y']-10)
        page.mouse.down();page.mouse.move(last['x']+last['width']+12,last['y']+last['height']+42,steps=7);page.mouse.up()
        assert page.locator('.map-event.is-selected').count()==2
        positions=snapCSV()
        page.mouse.move(first['x']+30,first['y']+30);page.mouse.down()
        page.mouse.move(first['x']+120,first['y']+70,steps=8);page.mouse.up()
        moved=snapCSV()
        assert moved[0]==positions[0] and moved[1]!=positions[1] and moved[2]!=positions[2]
        click('退出框选')
        click('撤回排版')
        assert snapCSV()==positions
        click('重做排版')
        assert snapCSV()==moved
        moved_pack=state()
        moved_layout=moved_pack['editorCanvasV1']
        assert moved_layout
        click('自动排列')
        assert snapCSV()==positions and before==state()
        page.locator('.map-mini').click()
        click('全览')
        grab('layout')

        def finale(scene,name,text):
            click('添加后续 '+scene)
            click('写结局')
            page.get_by_label('结局标题',exact=True).fill(name)
            page.get_by_label('结局正文',exact=True).fill(text)
            click('连到结局')
            click('全览')
            button('编辑结局「'+name+'」').wait_for()
        finale('晨光','新岸','终于到岸了。')
        finale('夜潮','等候','潮湿的风。')
        click('编辑结局「等候」')
        page.get_by_label('结局正文',exact=True).fill('他等到一场雨。')
        click('保存结局')
        assert state()['endings'][1]['text']=='他等到一场雨。'
        revert()
        assert state()['endings'][1]['text']=='潮湿的风。'
        click('重做')
        assert state()['endings'][1]['text']=='他等到一场雨。'
        grab('finales')
        import base64, io, wave
        def labeled(label):
            return page.get_by_label(label,exact=True)
        def export(name,filename):
            with page.expect_download(timeout=10000) as req:
                click(name)
                if name=='导出玩家版':
                    page.get_by_role('dialog',name='生成玩家版').wait_for()
                    if filename.endswith('.json'):
                        page.get_by_role('checkbox',name='包含 1 首配乐').uncheck()
                        click('下载 JSON 作品')
                    else:
                        click('下载 HTML 玩家版')
            req.value.save_as(out/filename)
            assert not req.value.failure()
            return (out/filename).read_text('utf-8-sig')
        pic64=page.evaluate("""() => {
            const e=document.createElement('canvas');
            e.width=220;e.height=320;
            const g=e.getContext('2d');g.fillStyle='#16625f';
            g.beginPath();g.arc(110,90,55,0,Math.PI*2);g.fill();
            g.fillRect(30,150,160,170);
            return e.toDataURL('image/png').split(',')[1];
        }""")
        pic=dict(name='mark.png',mimeType='image/png',buffer=base64.b64decode(pic64))
        buf=io.BytesIO()
        with wave.open(buf,'wb') as audio:
            audio.setparams((1,2,8000,4000,'NONE','not compressed'))
            audio.writeframes(b'\x00'*8000)
        wav=dict(name='silence.wav',mimeType='audio/wav',buffer=buf.getvalue())
        click('人物档案')
        click('写下第一位人物')
        labeled('人物姓名').fill('风铃')
        labeled('人物身份').fill('守灯人')
        labeled('出场方式').select_option('fade')
        labeled('出场停留时间').select_option('6500')
        entry=page.get_by_role('checkbox',name='首次结识时播放动效')
        entry.uncheck()
        assert state()['characters'][0]['entrance']==False
        entry.check()
        click('预览出场')
        assert page.locator('.first-meeting[open] .meeting-print').inner_text()=='风'
        click('关闭出场预览')
        labeled('选择立绘文件').set_input_files(pic)
        button('更换立绘').wait_for()
        click('预览出场')
        page.locator('.first-meeting[open] .meeting-art').wait_for()
        grab('portrait')
        click('关闭出场预览')
        page.get_by_text('作者备注与固定编号',exact=True).click()
        labeled('人物作者备注').fill('PRIVATE-QA-SENTINEL')
        click('世界设定')
        click('封面与配乐')
        labeled('封面题记').fill('静听晨晓与暮色')
        labeled('阅读配色').select_option('dusk')
        labeled('选择封面文件').set_input_files(pic)
        page.get_by_text('更换封面',exact=True).wait_for()
        labeled('选择配乐文件').set_input_files(wav)
        page.wait_for_function("() => Array.from(document.querySelectorAll('input')).some(el=>el.value==='silence')")
        grab('appearance')
        click('剧情线')
        title('北岸灯塔').click()
        page.locator('.detail summary',has_text='故事归属与出场人物').click()
        page.locator('.detail').get_by_role('checkbox',name='风铃').check()
        page.locator('.detail').get_by_role('button',name='关闭',exact=True).click()
        full=state()
        assert full['characters'][0]['entranceStyle']=='fade'
        assert full['characters'][0]['portrait'].startswith('data:image')
        assert full['presentation']['tracks'][0]['data'].startswith('data:audio/')
        assert full['presentation']['cover'].startswith('data:image')
        backup=export('导出备份','work.json')
        assert json.loads(backup)==full and 'PRIVATE-QA-SENTINEL' in backup
        portable=export('导出玩家版','voyage.html')
        assert len(portable)>150000 and 'PRIVATE-QA-SENTINEL' not in portable
        assert 'Meta Platforms, Inc.' in portable and 'Permission is hereby granted' in portable
        assert '静听晨晓与暮色' in portable and 'data:audio/' in portable
        public=export('导出玩家版','public.json')
        assert 'PRIVATE-QA-SENTINEL' not in public and 'data:audio/' not in public
        assert json.loads(public)['events'][0]['choices']==full['events'][0]['choices']
        assert full==state()
        print('ok: backup, portable, authoring-only omission, audio exclusion', flush=True)
        def play(p,option,text,encounter=True,finale=True):
            button('开始新生',p).click()
            button(option,p).click()
            if encounter:
                modal=p.locator('.first-meeting[open]')
                modal.locator('img.meeting-art').wait_for()
                assert modal.get_attribute('data-style')=='fade'
                assert '6500ms' in modal.get_attribute('style')
                button('跳过出场，继续剧情',p).click()
            else:
                assert not p.locator('.first-meeting[open]').count()
            p.get_by_text(text,exact=True).wait_for()
            button('继续 →',p).click()
            if finale:
                p.get_by_text('终于到岸了。' if option=='升起灯火' else '他等到一场雨。',exact=True).first.wait_for()
                button('再来一生',p).wait_for()
            print('ok: played',option,flush=True)
        with page.expect_popup() as launched:
            link('打开播放器')
        live=launched.value
        live.get_by_text('静听晨晓与暮色',exact=True).wait_for()
        play(live,'升起灯火','船靠上了栈桥。')
        live.close()
        standalone=context.new_page()
        standalone.goto((out/'voyage.html').as_uri())
        standalone.get_by_text('静听晨晓与暮色',exact=True).wait_for()
        assert standalone.locator('.cover-art').get_attribute('src')==full['presentation']['cover']
        assert standalone.locator('nav.player-nav').count()==0
        shot('cover',standalone)
        button('背景音乐',standalone).click()
        assert 'silence' in standalone.get_by_role('dialog',name='背景音乐设置').inner_text()
        button('收起背景音乐设置',standalone).click()
        play(standalone,'留下等风','潮声随夜色渐近。')
        shot('voyage',standalone)
        standalone.close()
        assert full==state()
        click('人物档案')
        entry.uncheck()
        click('移除立绘')
        click('世界设定')
        click('封面与配乐')
        click('使用默认山水')
        silent=export('导出玩家版','no-effects.html')
        lite=context.new_page()
        lite.goto((out/'no-effects.html').as_uri())
        play(lite,'升起灯火','船靠上了栈桥。',False)
        lite.close()
        print('ok: no portrait, effect disabled',flush=True)
        saved=state()
        link('返回首页')
        page.get_by_text('暂未上线',exact=True).wait_for()
        legacy={**before,'packId':'qa_legacy','title':'旧版作品'}
        def as_file(data):
            return dict(name='legacy.json',mimeType='application/json',buffer=json.dumps(data,ensure_ascii=False).encode())
        link('导入游玩')
        labeled('选择作品文件').set_input_files(as_file({'schemaVersion':1,'attrs':[]}))
        page.get_by_role('alert').wait_for()
        labeled('选择作品文件').set_input_files(out/'public.json')
        button('开始新生').wait_for()
        assert not button('背景音乐').count()
        button('切换作品').click()
        labeled('选择作品文件').set_input_files(as_file(legacy))
        button('开始新生').wait_for()
        assert not button('背景音乐').count()
        play(page,'留下等风','潮声随夜色渐近。',False,False)
        assert saved==saved_pack(page)
        link('首页')
        link('自己创作')
        button('导入内容包').wait_for()
        assert state()==saved
        def upload_editor(data):
            with page.expect_file_chooser() as dialog:
                click('导入内容包')
            dialog.value.set_files(as_file(data))
            page.locator('.work-title', has_text=data['title']).wait_for()
            assert state()==data
        upload_editor(legacy)
        revert()
        assert state()==saved
        upload_editor(legacy)
        upload_editor(moved_pack)
        click('剧情线')
        assert state()['editorCanvasV1']==moved_layout
        assert snapCSV()==moved
        upload_editor(legacy)
        upload_editor(full)
        link('返回首页')
        page.get_by_text('暂未上线',exact=True).wait_for()
        assert json.loads(record(page)['previous'])==legacy
        page.evaluate("""key => new Promise((resolve, reject) => {
          const r = indexedDB.open('renxia-author-storage-v1', 1)
          r.onerror = () => reject(r.error)
          r.onsuccess = () => {
            const db = r.result, tx = db.transaction('records','readwrite'), store = tx.objectStore('records')
            const real = key + ':file:' + location.host + location.pathname
            const item = store.get(real)
            item.onsuccess = () => store.put({...item.result, raw:'synthetic-corrupted'}, real)
            tx.oncomplete = () => { db.close(); resolve() }
            tx.onabort = () => { db.close(); reject(tx.error) }
          }
        })""", KEY)
        link('自己创作')
        button('恢复上一版备份').wait_for()
        assert '自动保存已暂停' in page.locator('header.topbar').inner_text()
        grab('recovery')
        raw=export('下载原始数据','broken.txt')
        assert raw=='synthetic-corrupted'
        assert record(page)['raw']==raw
        click('恢复上一版备份')
        button('恢复上一版备份').wait_for(state='detached')
        assert state()==legacy
        page.reload()
        button('导入内容包').wait_for()
        assert state()==legacy
        print('ok: old v1, player isolation, import undo, backup recovery',flush=True)
        # 单独验证多入口站点，不借用开发服务器、真实账户或本机浏览器。
        import functools
        import http.server
        import threading
        class Handler(http.server.SimpleHTTPRequestHandler):
            def log_message(self, *args):
                pass
        www=(ROOT/'dist').resolve()
        assert www.is_relative_to(ROOT) and (www/'index.html').is_file()
        assert not any(p.is_symlink() or not p.resolve().is_relative_to(www) for p in www.rglob('*'))
        handler=functools.partial(Handler,directory=str(www))
        with http.server.ThreadingHTTPServer(('127.0.0.1',0), handler) as server:
            worker=threading.Thread(target=server.serve_forever,daemon=True)
            worker.start()
            try:
                server_url='http://127.0.0.1:'+str(server.server_port)+'/'
                context.set_offline(False)
                page.goto(server_url+'index.html')
                link('自己创作')
                button('写第一幕').wait_for()
                assert page.url==server_url+'editor.html'
                upload_editor(full)
                webHtml=export('导出玩家版','from-web.html')
                assert 'PRIVATE-QA-SENTINEL' not in webHtml
                with page.expect_popup() as launched:
                    link('打开播放器')
                web=launched.value
                web.wait_for_url(server_url+'player.html#preview')
                play(web,'留下等风','潮声随夜色渐近。')
                web.close()
                link('返回首页')
                link('导入游玩')
                labeled('选择作品文件').set_input_files(out/'public.json')
                play(page,'升起灯火','船靠上了栈桥。')
                assert saved_pack(page)==full
                print('ok: web home, editor, preview, share, public JSON and isolation',flush=True)
                context.set_offline(True)
                page.goto((out/'from-web.html').as_uri())
                play(page,'留下等风','潮声随夜色渐近。')
            finally:
                server.shutdown()
                worker.join(timeout=2)
                server_url=''

        assert not errors and not blocked, (errors,blocked)
        print('Browser checks passed',flush=True)
    except Exception as exc:
        if not page.is_closed(): shot('error')
        print('Errors:',errors,'Blocked:',blocked,flush=True)
        print('Page text:',page.locator('body').inner_text()[:640],flush=True)
        raise
    finally:
        context.close()
        browser.close()
