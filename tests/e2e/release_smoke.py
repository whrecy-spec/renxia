"""从实际离线包或 dist-local 启动，验证长篇、配额失败、跨会话恢复和窄屏游玩。
仅用合成数据、一次性浏览器上下文。不会访问本机浏览器档案或远端服务。
"""
import argparse
import base64
import io
import json
import random
import struct
import tempfile
import wave
import zipfile
import zlib
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
KEY = 'shanhai-editor-project-v1'
SENTINEL = 'SYNTHETIC-AUTHOR-ONLY'
SCENES = 800


def data_url(mime, raw):
    return 'data:' + mime + ';base64,' + base64.b64encode(raw).decode('ascii')


def png(seed):
    # 合成独立的 PNG 噪声小样，不依赖图像库或外部素材。
    def chunk(name, data):
        return struct.pack('>I', len(data)) + name + data + struct.pack('>I', zlib.crc32(name + data))
    rng = random.Random(seed)
    pixels = b''.join(b'\0' + rng.randbytes(144 * 3) for _ in range(198))
    raw = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>2I5B', 144, 198, 8, 2, 0, 0, 0))
           + chunk(b'IDAT', zlib.compress(pixels)) + chunk(b'IEND', b''))
    return data_url('image/png', raw)


def pack(portraits):
    audio = io.BytesIO()
    with wave.open(audio, 'wb') as out:
        out.setparams((1, 2, 16000, 0, 'NONE', 'not compressed'))
        out.writeframes(b'\0' * (640 * 1024))
    events = []
    for i in range(SCENES):
        scene = dict(id=f'e{i}', title=f'节点 {i}', text=f'第 {i} 段。' + '山色入帘，潮声渐近。' * 18,
                     tags=[], kind='chain', weight=0, note=SENTINEL)
        if i < SCENES - 1:
            scene['choices'] = [dict(id='c1', text='沿途查看', effects=[dict(op='triggerEvent', eventId=f'e{i+1}')])]
        else:
            scene.update(ending=dict(endingId='done'), text='抵达终点。')
        events.append(scene)
    events[0].update(kind='chapter', minAge=16, once=True, priority=100)
    events[0]['choices'].append(dict(id='c2', text='直达终点',
                                     effects=[dict(op='triggerEvent', eventId=f'e{SCENES-1}')]))
    events.append(dict(id='disabled', title=SENTINEL, text=SENTINEL, weight=0, tags=[], kind='chain', enabled=False))
    return dict(schemaVersion=1, title=f'合成测试 {portraits}', packId=f'fixture_{portraits}',
                startAge=16, maxAge=18, events=events,
                attrs=[dict(id='life', name='体力', min=0, max=100, init=50)],
                endings=[dict(id='done', title='归航', text='旅程结束。', priority=1, requires=dict(any=[]))],
                characters=[dict(id=f'c{i}', name=f'人物 {i}', subtitle='', bio='', note=SENTINEL, memories=[],
                                 portrait=png(i)) for i in range(portraits)],
                presentation=dict(cover=png(200), tracks=[dict(name='静音样本', data=data_url('audio/wav', audio.getvalue()))]))


def run(pw, browser_name, home, out):
    if browser_name == 'firefox':
        browser = pw.firefox.launch(headless=True)
    else:
        browser = pw.chromium.launch(channel=browser_name, headless=True, args=[
            '--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-default-browser-check'])
    errors, blocked = [], []

    def fresh(width=1440, height=960):
        context = browser.new_context(viewport=dict(width=width, height=height), offline=True, accept_downloads=True,
                                      service_workers='block', locale='zh-CN', reduced_motion='reduce', has_touch=width < 600)
        context.set_default_timeout(20000)

        def allow(route):
            if route.request.url.startswith(('file:', 'data:', 'blob:')):
                route.continue_()
            else:
                blocked.append(route.request.url.split(':')[0])
                route.abort()
        context.route('**/*', allow)
        page = context.new_page()
        page.on('pageerror', lambda err: errors.append(str(err)[:200]))
        page.on('dialog', lambda dialog: dialog.accept())
        page.goto(home.as_uri())
        assert page.evaluate('k => localStorage.getItem(k)', KEY) is None
        return page

    def click(page, name):
        page.get_by_role('button', name=name, exact=True).click()

    def editor():
        page = fresh()
        page.get_by_role('link', name='自己创作').click()
        page.get_by_role('button', name='写第一幕').wait_for()
        return page

    def load(page, path, title):
        with page.expect_file_chooser() as choose:
            click(page, '导入内容包')
        choose.value.set_files(path)
        page.locator('.work-title', has_text=title).wait_for(state='attached')
        page.keyboard.press('Control+s')

    def export(page, path, action):
        with page.expect_download() as dl:
            click(page, action)
            if action == '导出玩家版':
                click(page, '下载 HTML 玩家版' if path.suffix == '.html' else '下载 JSON 作品')
        dl.value.save_as(path)
        assert not dl.value.failure()
        return path.read_text(encoding='utf-8-sig')

    try:
        sample, over = pack(5), pack(53)
        for name, obj in [('sample', sample), ('over', over)]:
            path = out / (name + '.json')
            path.write_text(json.dumps(obj, ensure_ascii=False), encoding='utf-8')
            print(name, 'bytes:', path.stat().st_size, flush=True)
        page = editor()
        load(page, out / 'sample.json', sample['title'])
        assert page.evaluate('k => JSON.parse(localStorage.getItem(k))', KEY) == sample
        page.reload()
        page.locator('.work-title', has_text=sample['title']).wait_for(state='attached')
        click(page, '剧情线')
        page.locator('[data-map-event="e799"]').wait_for(state='attached')
        assert page.locator('[data-map-event]').count() >= SCENES
        click(page, '事件库')
        assert json.loads(export(page, out / 'backup.json', '导出备份')) == sample
        html = export(page, out / 'story.html', '导出玩家版')
        assert SENTINEL not in html and 'Meta Platforms, Inc.' in html and 'data:audio/wav;' in html
        public = export(page, out / 'public.json', '导出玩家版')
        assert SENTINEL not in public and len(json.loads(public)['events']) == SCENES
        print('ok: 800 connected events, graph, reload, backup and both player files', flush=True)
        page.context.close()

        page = editor()
        page.keyboard.press('Control+s')
        load(page, out / 'backup.json', sample['title'])
        assert page.evaluate('k => JSON.parse(localStorage.getItem(k))', KEY) == sample
        before = page.evaluate('k => [localStorage.getItem(k), localStorage.getItem(k+":prev")]', KEY)
        assert all(before)
        load(page, out / 'over.json', over['title'])
        page.get_by_role('alert').filter(has_text='空间不足').wait_for()
        assert before == page.evaluate('k => [localStorage.getItem(k), localStorage.getItem(k+":prev")]', KEY)
        large = export(page, out / 'rescue.json', '另存当前备份')
        assert json.loads(large) == over
        assert SENTINEL not in export(page, out / 'oversize.html', '导出玩家版')
        load(page, out / 'backup.json', sample['title'])
        page.get_by_role('alert').filter(has_text='空间不足').wait_for(state='detached')
        assert page.evaluate('k => JSON.parse(localStorage.getItem(k))', KEY) == sample
        page.context.close()
        page = editor()
        load(page, out / 'rescue.json', over['title'])
        page.get_by_role('alert').filter(has_text='空间不足').wait_for()
        assert json.loads(export(page, out / 'roundtrip.json', '导出备份')) == over
        page.context.close()
        print('ok: native quota exceeded, both stored versions intact; oversized JSON read back in a fresh context', flush=True)

        for width, height, filename in [(390, 844, 'story.html'), (360, 800, 'oversize.html')]:
            page = fresh(width, height)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            page.goto((out / filename).as_uri())
            click(page, '开始新生')
            click(page, '直达终点')
            page.get_by_text('抵达终点。', exact=True).wait_for()
            click(page, '继续 →')
            page.get_by_role('button', name='再来一生').wait_for()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            page.context.close()
            print('ok: touch viewport', width, height, 'offline story completed', flush=True)
        assert not errors and not blocked, (errors, blocked)
    finally:
        browser.close()


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('请勿用 -O 跳过断言')
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', choices=['msedge', 'chrome', 'chromium', 'firefox'], default='msedge')
    parser.add_argument('--offline-zip', type=Path)
    args = parser.parse_args()
    qa = ROOT / '.qa'
    assert qa.resolve() == qa
    qa.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='release-', dir=qa) as tmp, sync_playwright() as pw:
        out = Path(tmp)
        home = ROOT / 'dist-local' / 'index.html'
        if args.offline_zip:
            with zipfile.ZipFile(args.offline_zip) as archive:
                [index] = [item for item in archive.namelist() if item.endswith('/index.html')]
                home = out / 'index.html'
                home.write_bytes(archive.read(index))
        assert home.is_file() and home.resolve().is_relative_to(ROOT)
        run(pw, args.browser, home, out)
