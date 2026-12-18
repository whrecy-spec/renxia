"""Exercise authoring, asset portability and actual fight branching, using disposable Edge storage.
Usage: python -X utf8 tests/e2e/combat_smoke.py [--editor local-built-editor.html] [--screenshot PATH]
By default serves only the local Vite dist directory on an ephemeral loopback port.
No personal work, browser profile, remote requests, or live accounts are used.
"""
import argparse
import base64
import functools
import http.server
import json
import re
import subprocess
import socket
import time
from contextlib import contextmanager
import tempfile
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from release_smoke import png

ROOT = Path(__file__).resolve().parents[2]
N = '松风剑诀'
GUARD, FINISH = '横江护势', '收锋定局'
NPC = 'qa_actor'
T = '山门试剑'


def move(id_, name, base, fx='slash'):
    return dict(id=id_, name=name, base=base, attr='power', scale=0, cd=0, vfx=fx)


def spec():
    endings = [dict(id=k,title=t,text=t+'。',priority=1,requires={'any':[]}) for k,t in [('win','胜局生效'),('lose','败局生效')]]
    def battle(name, gender='male', arts=None):
        return dict(interactive=True, gender=gender, name=name, attrs={'body':0,'inner':0,'power':0},
                    martialArts=arts or [],win=[{'op':'endGame','endingId':'win'}],lose=[{'op':'endGame','endingId':'lose'}])
    return dict(schemaVersion=1, packId='synthetic_combat_smoke', title=T, startAge=18, maxAge=20,
                attrs=[dict(id=k,name=n,min=0,max=100,init=30) for k,n in [('body','体质'),('inner','内力'),('power','武力')]],
                rules=dict(combat=['body','inner','power'],decayAttr=''),
                martialArts=[dict(id='agile',name='踏雪轻功',kind='movement',moves=[{**move('d','轻身步',0,'step'),'status':dict(kind='evade',value=100,duration=1,trigger='cast')}]),dict(id='enemy',name='对手专用',kind='external',moves=[move('e','极限反击',999)])],
                origins=[dict(id='origin',name='练武人',weight=1,desc='携带一门武学。',effects=[dict(op='learnMartialArt',martialArtId=k) for k in ('agile',)])],
                startConfig=dict(originChoices=1,talentCount=0,rerolls=0,showTalentEffects=False),
                characters=[dict(id=NPC,name='青衣客',subtitle='',bio='',memories=[],portrait=png(41))],endings=endings,
                events=[dict(id='test',kind='chapter',title='场中相逢',text='竹影落在石阶上。',minAge=18,once=True,priority=100,
                             tags=[],weight=0,note='QA-NOTE-NOT-FOR-PLAYER',battle=battle('原场主'),
                             choices=[dict(id='shared',text='借招',effects=[]),
                                      dict(id='hard',text='决胜负',effects=[],battle=battle('山中剑客',arts=['enemy'])),
                                      dict(id='female',text='见女侠',effects=[],battle=battle('山中女侠','female')),
                                      dict(id='new',text='练新场',effects=[])])])


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_): pass


@contextmanager
def workspace_server(dev):
    if not dev:
        with http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(ROOT/'dist'))) as server:
            threading.Thread(target=server.serve_forever,daemon=True).start()
            try: yield server.server_port
            finally: server.shutdown()
        return
    # Same dev server and editor path as the owner’s launcher, but not their live port/profile.
    with socket.socket() as s:
        s.bind(('127.0.0.1',0)); port=s.getsockname()[1]
    process=subprocess.Popen(['node',str(ROOT/'node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port',str(port),'--strictPort'],
                             cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            if process.poll() is not None: raise RuntimeError('Isolated workbench failed to start')
            try:
                with socket.create_connection(('127.0.0.1',port),0.5): break
            except OSError: time.sleep(0.15)
        else: raise RuntimeError('Isolated workbench timed out')
        yield port
    finally:
        process.terminate()
        try: process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill();process.wait(timeout=5)


def main():
    args=argparse.ArgumentParser()
    args.add_argument('--dev',action='store_true',help='Use the personal workbench’s dev startup on a disposable port.')
    args.add_argument('--editor',type=Path,help='Local editor.html or standalone workbench index.html')
    args.add_argument('--screenshot',type=Path,help='Optional path for desktop image; a -mobile sibling captures the female portrait at 393px')
    options=args.parse_args()
    dist=ROOT/'dist'
    if not options.editor and not options.dev: assert (dist/'editor.html').is_file(), 'Build the site first.'
    with workspace_server(options.dev) as port, tempfile.TemporaryDirectory(prefix='renxia-combat-') as tmp, sync_playwright() as pw:
        origin='http://127.0.0.1:'+str(port)+'/'
        url=options.editor.resolve().as_uri() if options.editor else origin+'editor.html'
        out=Path(tmp); original=spec()
        sample=out/'sample.json'; sample.write_text(json.dumps(original,ensure_ascii=False),encoding='utf8')
        scenery=out/'custom.png';scenery.write_bytes(base64.b64decode(png(9).split(',')[1]))
        errors,external=[],[]
        browser=pw.chromium.launch(channel='msedge',headless=True,args=['--disable-background-networking','--disable-component-update','--disable-sync','--no-default-browser-check'])
        def fresh(width=1440, offline=False):
            ctx=browser.new_context(viewport=dict(width=width,height=900),has_touch=width<500,accept_downloads=True,
                                    offline=offline,service_workers='block',reduced_motion='reduce',locale='zh-CN')
            ctx.set_default_timeout(12000)
            def allow(route):
                u=route.request.url
                if '/api/sync' in u or '/.cloudbase-private/' in u: return route.abort()
                if u.startswith(('file:','blob:','data:')) or (not offline and u.startswith(origin)): return route.continue_()
                external.append(u.split('?')[0]);return route.abort()
            ctx.route('**/*',allow)
            p=ctx.new_page()
            p.on('pageerror',lambda e:errors.append(str(e)))
            p.on('dialog',lambda d:d.accept())
            return p
        def button(p,name): return p.get_by_role('button',name=name,exact=True)
        def click(p,name): button(p,name).click()
        def load(p,source):
            with p.expect_file_chooser() as chooser: click(p,'导入内容包')
            chooser.value.set_files(source)
            p.locator('.work-title',has_text=T).wait_for()
        def export(p,path,action=None):
            with p.expect_download() as dl:
                click(p,'导出玩家版' if action else '导出备份')
                if action: click(p,action)
            dl.value.save_as(path)
            assert not dl.value.failure()
        try:
            p=fresh(); p.goto(url)
            if p.get_by_role('link',name='自己创作').count(): p.get_by_role('link',name='自己创作').click()
            load(p,sample)
            click(p,'世界设定');click(p,'武学')
            click(p,'+ 添加武学')
            card=p.locator('article.martial-card').last
            card.get_by_label('武学名称').fill(N)
            card.get_by_label('武学类别').select_option('internal')
            def add(name,base,cd,fx,status=''):
                click(card,'+ 添加招式')
                card.get_by_label('招式名称').fill(name)
                card.get_by_label('基础伤害').fill(str(base))
                card.get_by_label('属性倍率').fill('0')
                card.get_by_label('冷却回合').fill(str(cd))
                card.get_by_label('演出预设').select_option(fx)
                card.get_by_label('招式效果').select_option(status)
                if status:
                    card.get_by_label('效果幅度（%）').fill('100')
                    card.get_by_label('持续回合').fill('2')
                    card.get_by_label('触发条件').select_option('cast')
                click(card,'试看演出')
            add(GUARD,0,2,'ward','guard');add(FINISH,999,0,'impact')
            # Set the new martial art as a starting skill through the author UI.
            click(p,'开局');click(p,'出身库')
            p.locator('select[aria-label="添加效果"]:visible').first.select_option('learnMartialArt')
            p.locator('select.martial-art-select:visible').last.select_option(label=N)
            click(p,'事件库')
            p.get_by_role('row',name='编辑事件「场中相逢」').click()
            p.locator('summary').filter(has_text='事件默认战斗').click()
            event_art=p.locator('details').filter(has=p.locator('summary',has_text='事件默认战斗')).first
            event_art.get_by_label('对手姓名').fill('渡口练招客')
            event_art.get_by_label('引用已导入的人物立绘').select_option(NPC)
            expect(event_art.locator('.battle-stage-actor')).to_have_attribute('src',original['characters'][0]['portrait'])
            initial=event_art.locator('.battle-stage-back').get_attribute('src')
            event_art.get_by_label('导入战斗场景').set_input_files(scenery)
            expect(event_art.locator('.battle-stage-back')).not_to_have_attribute('src',initial)
            expect(event_art.locator('.battle-stage-back')).to_have_attribute('src',re.compile('data:image/webp'))
            custom=event_art.locator('.battle-stage-back').get_attribute('src')
            event_art.get_by_label('导入本场专属立绘').set_input_files(scenery)
            expect(event_art.locator('.battle-stage-actor')).to_have_attribute('src',re.compile('data:image/webp'))
            click(event_art,'移除专属立绘')
            expect(event_art.locator('.battle-stage-actor')).to_have_attribute('src',original['characters'][0]['portrait'])
            # New choice encounter is created through the authoring control; all earlier branches are untouched.
            new=p.locator('.choice-path').last;click(new,'+ 添加战斗')
            new.get_by_label('对手姓名').fill('新建演武客')
            new.get_by_label('默认敌人形象').select_option('female')
            p.keyboard.press('Control+s')
            export(p,out/'backup.json')
            export(p,out/'public.json','下载 JSON 作品');export(p,out/'play.html','下载 HTML 玩家版')
            backup=json.loads((out/'backup.json').read_text('utf8'));public=json.loads((out/'public.json').read_text('utf8'))
            assert backup['martialArts'][-1]['kind']=='internal'
            for obj in [backup,public]:
                ev=obj['events'][0]
                assert ev['battle']['characterId']==NPC and not ev['battle'].get('portrait') and ev['battle']['background']==custom
                assert ev['choices'][-1]['battle']['interactive'] is True and ev['choices'][-1]['battle']['gender']=='female'
                assert obj['martialArts'][-1]['moves'][0]['status']['value']==100
                assert [m['name'] for m in obj['martialArts'][-1]['moves']]==[GUARD,FINISH]
            assert 'note' not in public['events'][0] and backup['events'][0]['note']=='QA-NOTE-NOT-FOR-PLAYER'
            # An author can play the same encounter in the event editor before handing out the HTML.
            click(p,'定点试演');click(p,'从这里开始试演')
            trial=p.locator('section[aria-label="临时人生试演"]')
            trial.get_by_role('button',name=re.compile('^决胜负')).click()
            live=trial.locator('.rx-combat')
            live.locator('.rx-arts button').filter(has_text='基础').click()
            live.locator('.rx-forms button').filter(has_text='平击').click()
            click(live,'收招，继续剧情')
            expect(trial.get_by_role('heading',name='结局 · 败局生效')).to_be_visible()
            p.context.close()
            p=fresh(); p.goto(url)
            if p.get_by_role('link',name='自己创作').count(): p.get_by_role('link',name='自己创作').click()
            load(p,out/'backup.json');export(p,out/'roundtrip.json')
            assert json.loads((out/'roundtrip.json').read_text('utf8'))==backup
            p.context.close()
            print('PASS created martial art and origin teaching, directed author playtest, edited moves, uploaded scene, referenced existing portrait, priority override, new choice battle, full backup and standalone export',flush=True)
            defaults={}
            for name,outcome,width in [('借招','guard-win',1440),('决胜负','win',1440),('决胜负','lose',393),('见女侠','female',393),('练新场','new',1440)]:
                q=fresh(width,True);q.goto((out/'play.html').as_uri())
                click(q,'开始新生');q.locator('.origin-card',has_text='练武人').click();click(q,'入江湖 →')
                q.get_by_role('button',name=re.compile('^'+name)).click()
                arena=q.locator('.rx-combat')
                arena.wait_for()
                art=arena.locator('.rx-arts button').filter(has_text=N); art.click()
                source=arena.locator('.rx-figure img').get_attribute('src')
                assert q.evaluate('document.documentElement.scrollWidth<=innerWidth'), f'mobile overflow: {width}'
                q.wait_for_function("""() => ['.rx-figure img','.rx-backdrop'].every(sel=>{
                    const img=document.querySelector(sel);return !!img && img.complete && img.naturalWidth>0;
                })""")
                if name=='借招':
                    assert source==original['characters'][0]['portrait']
                    expect(arena.locator('.rx-backdrop')).to_have_attribute('src',custom)
                else:
                    assert source.startswith('data:image/') and source!=original['characters'][0]['portrait']
                    defaults.setdefault(name,source)
                def act(n): arena.locator('.rx-forms button').filter(has_text=n).click()
                if outcome=='guard-win':
                    act(GUARD)
                    expect(arena.locator('.rx-readout')).to_contain_text('造成 0 点伤害')
                    expect(arena.locator('.rx-forms button').filter(has_text=GUARD)).to_contain_text('冷却 2 回合')
                    expect(arena.locator('.rx-forms button').filter(has_text=GUARD)).to_be_disabled()
                    arena.locator('.rx-arts button').filter(has_text='踏雪轻功').click()
                    act('轻身步')
                    expect(arena.locator('.rx-readout')).to_contain_text('落空 · 对手闪避')
                    art.click()
                    expect(arena.locator('.rx-forms button').filter(has_text=GUARD)).to_contain_text('冷却 1 回合')
                    arena.locator('.rx-arts button').filter(has_text='基础').click()
                    act('平击')
                    art.click()
                    expect(arena.locator('.rx-forms button').filter(has_text=GUARD)).to_be_enabled()
                    act(FINISH)
                elif outcome=='lose':
                    arena.locator('.rx-arts button').filter(has_text='基础').click()
                    act('平击')
                elif outcome=='win':
                    if options.screenshot:
                        arena.screenshot(path=str(options.screenshot),animations='disabled')
                    act(FINISH)
                else:
                    if outcome=='female' and options.screenshot:
                        mobile = options.screenshot.with_name(options.screenshot.stem+'-mobile'+options.screenshot.suffix)
                        arena.screenshot(path=str(mobile),animations='disabled')
                    q.context.close();continue
                click(arena,'收招，继续剧情')
                expect(q.locator('#ending-heading')).to_have_text('败局生效' if outcome=='lose' else '胜局生效')
                q.context.close()
            assert defaults['决胜负']!=defaults['见女侠'] and defaults['见女侠']==defaults['练新场']
            # A plain event with no choices must still offer an encounter. Give this authored
            # fight a post-win pointer to a chain event, rather than a terminal outcome.
            import copy
            event_only=copy.deepcopy(public)
            first=event_only['events'][0]; first.pop('choices',None)
            first['battle']['win']=[{'op':'triggerEvent','eventId':'after'}]
            event_only['events'].append(dict(id='after',kind='chain',title='穿过山门',text='松风沿石阶而上。',
                weight=0,tags=[],ending={'endingId':'win'}))
            source=out/'event-only.json'; source.write_text(json.dumps(event_only,ensure_ascii=False),encoding='utf8')
            edit=fresh(); edit.goto(url)
            if edit.get_by_role('link',name='自己创作').count():edit.get_by_role('link',name='自己创作').click()
            load(edit,source);export(edit,out/'event-only.html','下载 HTML 玩家版');edit.context.close()
            q=fresh(393,True);q.goto((out/'event-only.html').as_uri());click(q,'开始新生')
            q.locator('.origin-card',has_text='练武人').click();click(q,'入江湖 →')
            q.get_by_role('button',name=re.compile('^应战')).click()
            q.locator('.rx-arts button').filter(has_text=N).click()
            q.locator('.rx-forms button').filter(has_text=FINISH).click()
            click(q,'收招，继续剧情')
            expect(q.locator('.event-tag')).to_have_text('穿过山门')
            click(q,'继续 →');expect(q.locator('#ending-heading')).to_have_text('胜局生效');q.context.close()
            print('PASS no-choice event fight through authored subsequent event and ending',flush=True)
            assert not errors and not external,(errors,external)
            print('PASS actual move selection, 100% mitigation + evasion, 2-turn CD and unlock, winning/losing SAME choice via different actions, gender fallback, custom scene/reference and offline 393px player',flush=True)
        except Exception:
            print('Browser errors:', errors, 'external:', external, flush=True)
            if 'q' in locals() and not q.is_closed():
                print('Offline player:',q.title(),q.locator('body').inner_text()[:500],flush=True)
            raise
        finally:
            browser.close()

if __name__=='__main__':
    if not __debug__: raise RuntimeError('Do not skip assertions with -O.')
    main()
