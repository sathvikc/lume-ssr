from pathlib import Path
from playwright.sync_api import sync_playwright
import json, subprocess, sys, urllib.request, urllib.error, hashlib
root=Path(__file__).resolve().parent
exe=Path(sys.argv[1]).resolve()
server=subprocess.Popen(['node','server.mjs'],cwd=root,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
port=int(server.stdout.readline().strip().split('=')[1])
origin=f'http://127.0.0.1:{port}'
ids=['compare-a','compare-b','delivery-a','delivery-b','account-a','account-b']
def state(page):
    return {key:page.locator('#'+key).get_attribute('open') is not None for key in ids}
def focus(page):
    return page.locator(':focus').get_attribute('id')
def ax(page,context,key):
    session=context.new_cdp_session(page)
    session.send('Accessibility.enable')
    dom=session.send('DOM.getDocument')['root']['nodeId']
    node=session.send('DOM.querySelector',{'nodeId':dom,'selector':'#'+key})['nodeId']
    backend=session.send('DOM.describeNode',{'nodeId':node})['node']['backendNodeId']
    row=session.send('Accessibility.getPartialAXTree',{'backendNodeId':backend,'fetchRelatives':False})['nodes'][0]
    props={p['name']:p['value'].get('value') for p in row.get('properties',[])}
    session.detach()
    return {'name':row.get('name',{}).get('value'),'role':row.get('role',{}).get('value'),'expanded':props.get('expanded'),'ignored':row['ignored']}
results={}
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=str(exe),args=['--no-sandbox','--disable-dev-shm-usage'])
        context=browser.new_context(java_script_enabled=False,viewport={'width':390,'height':844},device_scale_factor=1)
        page=context.new_page()
        response=page.goto(origin)
        assert response.status==200 and "script-src 'none'" in response.headers['content-security-policy']
        assert page.locator('script').count()==0
        all_ids=[el.get_attribute('id') for el in page.locator('[id]').all()]
        assert len(all_ids)==len(set(all_ids))
        results['navigation']={'uniqueIds':len(all_ids),'links':[]}
        for path,label in [('/plans/basic','Basic plan'),('/plans/team','Team plan'),('/help/pickup','Pickup hours'),('/help/shipping','Shipping help')]:
            with urllib.request.urlopen(origin+path,timeout=5) as linked:
                assert linked.status==200 and ('<h1>'+label+'</h1>') in linked.read().decode()
                results['navigation']['links'].append({'path':path,'status':linked.status,'heading':label})
        try:
            urllib.request.urlopen(origin+'/not-found',timeout=5)
            raise AssertionError('Unknown route unexpectedly succeeded')
        except urllib.error.HTTPError as missing:
            assert missing.code==404
            results['navigation']['missing']=missing.code
        initial=state(page)
        assert initial==dict(zip(ids,[False,False,True,False,True,False]))
        results['initial']={'open':initial,'ax':{key:ax(page,context,key+'-summary') for key in ids}}
        page.screenshot(path=str(root/'mobile-initial.png'),full_page=True)
        page.keyboard.press('Tab');assert focus(page)=='compare-a-summary'
        page.keyboard.press('Space');assert state(page)['compare-a']
        page.keyboard.press('Tab');assert focus(page)=='compare-a-link'
        page.keyboard.press('Tab');assert focus(page)=='compare-b-summary'
        page.keyboard.press('Enter');assert state(page)['compare-a'] and state(page)['compare-b']
        results['independent']={'open':state(page),'focus':focus(page),'ax':{key:ax(page,context,key+'-summary') for key in ids[:2]}}
        page.keyboard.press('Tab');assert focus(page)=='compare-b-link'
        page.keyboard.press('Tab');assert focus(page)=='delivery-a-summary'
        page.keyboard.press('Space');assert not state(page)['delivery-a'] and not state(page)['delivery-b']
        page.keyboard.press('Tab');assert focus(page)=='delivery-b-summary'
        page.keyboard.press('Enter');assert state(page)['delivery-b'] and not state(page)['delivery-a'] and state(page)['account-a']
        results['exclusive']={'open':state(page),'focus':focus(page),'ax':{key:ax(page,context,key+'-summary') for key in ids[2:]}}
        page.screenshot(path=str(root/'mobile-interaction.png'),full_page=True)
        desktop=browser.new_context(java_script_enabled=False,viewport={'width':800,'height':900},device_scale_factor=1)
        desk=desktop.new_page();desk.goto(origin);desk.screenshot(path=str(root/'desktop-initial.png'),full_page=True)
        page.goto(origin+'/collision')
        collisionInitial=state(page)
        assert collisionInitial['delivery-a'] and not collisionInitial['account-a']
        page.locator('#account-b-summary').click()
        collisionAfter=state(page)
        assert collisionAfter['account-b'] and not collisionAfter['delivery-a']
        results['collision']={'initial':collisionInitial,'after':collisionAfter,'focus':focus(page)}
        page.goto(origin+'/stream?key=keyboard',wait_until='commit')
        page.locator('#delivery-b-summary').wait_for(state='visible')
        assert page.locator('#late-status').count()==0
        initialStream=state(page);assert initialStream==initial
        page.locator('#delivery-b-summary').click()
        before=state(page);beforeFocus=focus(page);assert before['delivery-b'] and not before['delivery-a']
        with urllib.request.urlopen(origin+'/release?key=keyboard',timeout=5) as released:
            assert released.status==204
        page.locator('#late-status').wait_for(state='visible')
        after=state(page);afterFocus=focus(page)
        assert before==after and beforeFocus==afterFocus
        assert page.locator('script').count()==0
        results['stream']={'before':before,'after':after,'focusBefore':beforeFocus,'focusAfter':afterFocus,'lateText':page.locator('#late-status').inner_text(),'scriptCount':0}
        page.screenshot(path=str(root/'mobile-stream.png'),full_page=True)
        screenshots={f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(root.glob('*.png'))}
        print(json.dumps({'browser':browser.version,'javascript':False,'results':results,'screenshots':screenshots},indent=2))
        browser.close()
finally:
    server.terminate()
    try: server.wait(timeout=5)
    except subprocess.TimeoutExpired: server.kill()
