import json, subprocess, sys, time, urllib.request, urllib.error
from pathlib import Path
from playwright.sync_api import sync_playwright

server = subprocess.Popen(['node', 'server.mjs'], stdout=subprocess.PIPE, text=True)
base = 'http://127.0.0.1:' + server.stdout.readline().strip().split('=')[1]

def evaluate(page):
    return page.evaluate("""() => ({
        active: document.documentElement.matches(':active-view-transition'),
        animations: document.getAnimations().map(a => ({
            target: a.effect?.target?.tagName, pseudo: a.effect?.pseudoElement,
            name: a.animationName, state: a.playState
        })),
        heading: document.querySelector('h1').textContent,
        focus: document.activeElement.textContent.trim().slice(0,80),
        scripts: document.scripts.length,
        name: getComputedStyle(document.querySelector('.art')).viewTransitionName,
        root: getComputedStyle(document.documentElement).viewTransitionName,
    })""")

def run(browser, mode, viewport, target):
    context = browser.new_context(java_script_enabled=False, reduced_motion=mode,
                                  viewport=viewport)
    page = context.new_page()
    events = []
    cdp = context.new_cdp_session(page)
    cdp.send('Animation.enable')
    cdp.on('Animation.animationStarted', lambda event: events.append(event['animation']))
    urls = []
    page.on('request', lambda req: urls.append([req.resource_type, req.url.replace(base,'')]))
    page.goto(base)
    page.keyboard.press('Tab')
    assert page.locator(':focus').inner_text() == 'View mug'
    if target == '/plain':
        page.keyboard.press('Tab')
        assert page.locator(':focus').inner_text() == 'View without transition'
    label = f"{mode}-{viewport['width']}-{target[1:]}"
    if viewport['width'] == 390 and mode == 'no-preference' and target == '/mug':
        page.screenshot(path='mobile-before.png')
    page.keyboard.press('Enter')
    page.wait_for_url(base + target)
    # actual pseudo-element samples while animation is active
    samples = []
    start = time.monotonic()
    while time.monotonic() - start < .55:
        state = evaluate(page)
        if state['active'] and not any(s['active'] for s in samples) and viewport['width'] == 390 and mode == 'no-preference' and target == '/mug':
            page.screenshot(path='mobile-during.png', animations='allow')
        samples.append(state)
        page.wait_for_timeout(25)
    end = evaluate(page)
    assert end['heading'] == 'Stoneware mug' and end['scripts'] == 0
    assert not end['active']
    assert end['root'] == ('none' if mode == 'no-preference' and target == '/mug' else 'root')
    if mode == 'no-preference' and target == '/mug':
        assert any(s['active'] for s in samples) and any('stock-card' in a['name'] for a in events), (samples,events)
        assert not any('root' in a['name'] for a in events), events
    else:
        assert all(not s['animations'] for s in samples) and not events, (samples,events)
    if viewport['width'] == 390 and mode == 'no-preference' and target == '/mug':
        page.screenshot(path='mobile-after.png')
    forward_events = len(events)
    page.keyboard.press('Tab')
    assert page.locator(':focus').inner_text() == 'Back to inventory'
    # ordinary link activates with Enter and returns to page
    page.keyboard.press('Enter')
    page.wait_for_url(base + '/')
    page.wait_for_timeout(350)
    assert evaluate(page)['heading'] == 'Inventory'
    return_events = len(events) - forward_events
    page.go_back(wait_until='domcontentloaded')
    page.wait_for_timeout(350)
    assert evaluate(page)['heading'] == 'Stoneware mug'
    history_events = len(events) - forward_events - return_events
    counts = [forward_events, return_events, history_events]
    expected = [1, 1, 1] if mode == 'no-preference' and target == '/mug' else [0, 0, 0]
    assert counts == expected, (label, counts)
    assert all(kind != 'script' for kind,_ in urls)
    context.close()
    return dict(label=label, samples=samples, events=events, end=end, navigation_animation_counts=counts, requests=urls)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=sys.argv[1], args=['--no-sandbox'])
        data = [run(browser, mode, view, target) for view in [{'width':390,'height':844},{'width':1000,'height':780}]
                for mode,target in [('no-preference','/mug'), ('reduce','/mug'), ('no-preference','/plain')]]
        http = []
        for path in ['/', '/mug', '/plain', '/style.css', '/plain.css', '/missing']:
            try:
                response = urllib.request.urlopen(base + path)
            except urllib.error.HTTPError as err:
                response = err
            with response:
                body = response.read()
                assert response.status == (404 if path == '/missing' else 200)
                assert "script-src 'none'" in response.headers['Content-Security-Policy']
                if path in ['/', '/mug', '/plain']:
                    assert b'<script' not in body
                http.append(dict(path=path, status=response.status, bytes=len(body), csp=response.headers['Content-Security-Policy']))
        print(json.dumps({'browser':browser.version,'cases':data,'http':http},indent=2))
        browser.close()
finally:
    server.terminate()
    server.wait()
