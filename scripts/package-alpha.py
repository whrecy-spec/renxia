"""只按人工复核的清单生成本地 Alpha 压缩包。不会发布、推送或打包 Git 历史。"""
import argparse
import hashlib
import io
import json
import re
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = 'scripts/alpha-files.txt'
PUBLIC_NAME = 'renxia'
PICTURES = {'docs/renxia-canvas.png', 'docs/renxia-combat.png', 'docs/renxia-home.png', 'docs/renxia-player.png'}
COMBAT_ART = {f'src/player/combatArt/{n}.webp' for n in ('arena','male','female')}
TOP = {'.gitattributes', '.gitignore', 'README.md', 'THIRD_PARTY_NOTICES.txt', 'LICENSE',
       'index.html', 'player.html', 'editor.html', 'package.json', 'package-lock.json',
       'tsconfig.json', 'vite.config.ts'}
OTHER = {'src/assets/mountains.svg', MANIFEST, 'docs/offline.txt', 'dist-local/index.html', 'server/schema.sql'} | PICTURES | COMBAT_ART


def check(ok, message):
    if not ok:
        raise ValueError(message)


def content(name):
    path = ROOT / name
    check(path.resolve() == path and path.is_relative_to(ROOT) and path.is_file()
          and '..' not in path.parts and path.stat().st_nlink == 1, name)
    check(name in TOP or name in OTHER or re.fullmatch(
        r'(?:src|tests|scripts|docs|server)/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_.-]+\.(?:ts|tsx|mjs|mts|css|py|md)', name),
        '未允许的路径：' + name)
    raw = path.read_bytes()
    if name in COMBAT_ART:
        check(raw[:4] == b'RIFF' and raw[8:12] == b'WEBP',name)
        return raw
    if name in PICTURES:
        check(raw.startswith(b'\x89PNG\r\n\x1a\n'), name)
        return raw
    text = raw.decode('utf-8')
    check(not re.search(r'(?i)(?:(?<![a-z0-9])(?:[a-z]:[\\/](?!/))|'
                        r'BEGIN [A-Z ]*PRIVATE KEY|ghp_[a-z0-9]{25,}|sk-[a-z0-9]{26,})', text),
          '请人工复核：' + name)
    return raw


def archive(folder, files):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w') as dst:
        for name, raw in sorted(files.items()):
            info = zipfile.ZipInfo(folder + '/' + name, (2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            dst.writestr(info, raw, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(buffer) as src:
        check(src.testzip() is None and len(src.namelist()) == len(files), folder)
        for name, raw in files.items():
            check(src.read(folder + '/' + name) == raw, name)
    return buffer.getvalue()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--preview', action='store_true', help='署名待确认时仅生成本机预览')
    args = parser.parse_args()
    names = content(MANIFEST).decode('utf-8').splitlines()
    check(len(set(names)) == len(names) and 'dist-local/index.html' not in names, '请核对清单')
    check(('LICENSE' in names) == (ROOT / 'LICENSE').is_file(), '许可证状态与清单不一致')
    check(args.preview or 'LICENSE' in names, '未确认署名时，只可使用 --preview')
    src = {name: content(name) for name in names}
    version = json.loads(src['package.json'])['version']
    check(re.fullmatch(r'\d+\.\d+\.\d+-alpha\.\d+', version), '仅处理 Alpha 候选')
    check(not any(x.endswith(('.local.json', '.env')) or '.self-host/' in x for x in names), '不可发布本机配置')
    check('export const featured: Featured | null = null' in src['src/app/featured.ts'].decode(), '需先复核首页故事')
    index = content('dist-local/index.html')
    check(b'Meta Platforms, Inc.' in index and b'SYNTHETIC-AUTHOR-ONLY' not in index and
          b'PRIVATE-QA-SENTINEL' not in index, '离线入口需复核')
    offline = {'index.html': index, 'README.txt': src['docs/offline.txt'],
               'THIRD_PARTY_NOTICES.txt': src['THIRD_PARTY_NOTICES.txt']}
    if 'LICENSE' in src:
        check(src['LICENSE'].splitlines()[2] in index, '请重新构建以嵌入许可证')
        offline['LICENSE'] = src['LICENSE']
    out = ROOT / 'artifacts'
    check(out.resolve() == out, '产物目录不是本地目录')
    out.mkdir(exist_ok=True)
    tag = PUBLIC_NAME + '-v' + version + ('-preview' if args.preview else '')
    results = {tag + '-source.zip': archive(PUBLIC_NAME, src),
               tag + '-offline.zip': archive(PUBLIC_NAME + '-offline', offline)}
    sums = ''.join(hashlib.sha256(raw).hexdigest() + '  ' + name + '\n' for name, raw in results.items())
    results[tag + '-SHA256SUMS.txt'] = sums.encode('ascii')
    for name, raw in results.items():
        path = out / name
        check(path.resolve() == path and (not path.exists() or path.read_bytes() == raw),
              '已有不同产物，请先另存或递增预览号：' + name)
    for name, raw in results.items():
        path = out / name
        if not path.exists():
            with path.open('xb') as handle:
                handle.write(raw)
        check(path.read_bytes() == raw, name)
    print('Verified: source', len(src), 'files; offline', len(offline), 'files')
    print(sums)


if __name__ == '__main__':
    main()
