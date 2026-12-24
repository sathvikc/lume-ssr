"""Audit a built site and its real Lume Docs loopback preview (Python 3)."""
import argparse
from html.parser import HTMLParser
from pathlib import Path
import socket
import subprocess
import time
from urllib.parse import unquote, urljoin, urlsplit
from urllib.request import urlopen, Request
from urllib.error import HTTPError
import os

class Document(HTMLParser):
    def __init__(self, file):
        super().__init__(convert_charrefs=True)
        self.ids, self.links, self.scripts = set(), [], []
        self.feed(file.read_text())
    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if 'id' in values:
            assert values['id'] not in self.ids, f"Duplicate id: {values['id']}"
            self.ids.add(values['id'])
        for key in ('href', 'src'):
            if key in values:
                self.links.append(values[key])
        if tag == 'script':
            self.scripts.append(values.get('src'))

def audit(base, cli):
    root = Path('dist-docs').resolve()
    files = [p for p in root.rglob('*') if p.is_file() and not p.name.startswith('.')]
    docs = {}
    def route(file):
        rel = file.relative_to(root).as_posix()
        return base + (rel[:-len('index.html')] if rel.endswith('/index.html')
                       or rel == 'index.html' else rel)
    for f in files:
        if f.suffix == '.html':
            docs[route(f)] = Document(f)
    assert len(docs) == 17, list(docs)
    assert base + '_search/' in docs
    for url, doc in docs.items():
        if url != base + '_search/':
            assert not doc.scripts, f"Unexpected script on {url}"
    targets = {route(f): f for f in files}
    local, fragments = 0, 0
    for url, doc in docs.items():
        for link in doc.links:
            resolved = urlsplit(urljoin('http://localhost' + url, link))
            if resolved.netloc != 'localhost' or resolved.scheme != 'http':
                continue
            path = unquote(resolved.path)
            assert path.startswith(base), (url, link, path)
            assert path in targets, (url, link, path)
            local += 1
            if resolved.fragment:
                assert path in docs and unquote(resolved.fragment) in docs[path].ids, (url, link)
                fragments += 1
    # Exercise the actual CLI, not a replacement file server.
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    origin = f'http://127.0.0.1:{port}'
    env = dict(os.environ, LUME_DOCS_BASE=base)
    proc = subprocess.Popen([cli, 'preview', str(port)], env=env,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        for _ in range(100):
            try:
                with urlopen(origin + base, timeout=.3):
                    break
            except OSError:
                if proc.poll() is not None:
                    raise RuntimeError(proc.stdout.read())
                time.sleep(.1)
        else:
            raise RuntimeError('Preview did not start')
        for url, file in targets.items():
            with urlopen(origin + url, timeout=5) as response:
                assert response.status == 200 and response.read() == file.read_bytes(), url
            with urlopen(Request(origin + url, method='HEAD'), timeout=5) as response:
                assert response.status == 200 and response.read() == b'', url
        try:
            urlopen(origin + base + 'not-found/')
            raise AssertionError('Missing page returned success')
        except HTTPError as err:
            assert err.code == 404
    finally:
        proc.terminate()
        proc.wait(timeout=10)
    print(f'{base}: {len(docs)} HTML files; {local} local links/assets; '
          f'{fragments} fragments; {len(targets)} GET and HEAD byte checks; 404 verified')

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('base')
    parser.add_argument('cli')
    args = parser.parse_args()
    audit(args.base, args.cli)
