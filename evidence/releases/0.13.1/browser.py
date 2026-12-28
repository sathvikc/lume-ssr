from pathlib import Path
from playwright.sync_api import sync_playwright
import json,sys,hashlib
root=Path(sys.argv[1]).resolve()
binary=Path(sys.argv[2]).resolve()
data=json.loads((root/'server.json').read_text())
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=str(binary),args=['--no-sandbox','--disable-dev-shm-usage'])
    context=browser.new_context(java_script_enabled=False,viewport={'width':390,'height':844})
    page=context.new_page()
    page.goto((root/'report.html').as_uri())
    session=context.new_cdp_session(page)
    session.send('Accessibility.enable')
    node_id=session.send('DOM.getDocument')['root']['nodeId']
    observations=[]
    for row in data['rows']:
        if row['tag']=='html':continue
        selector='#'+row['id']
        locator=page.locator(selector)
        dom_id=session.send('DOM.querySelector',{'nodeId':node_id,'selector':selector})['nodeId']
        backend=session.send('DOM.describeNode',{'nodeId':dom_id})['node']['backendNodeId']
        tree=session.send('Accessibility.getPartialAXTree',{'backendNodeId':backend,'fetchRelatives':False})['nodes'][0]
        observations.append({'id':row['id'],'attributes':{a:locator.get_attribute(a) for a in ['alt','href','tabindex','onclick','title']},'tabIndex':locator.evaluate('(element) => element.tabIndex'),'role':tree.get('role',{}).get('value'),'name':tree.get('name',{}).get('value'),'ignored':tree['ignored']})
    order=[]
    for _ in range(9):
        page.keyboard.press('Tab')
        order.append(page.locator(':focus').get_attribute('id'))
    print(json.dumps({'browser':browser.version,'javascript':False,'htmlSha256':hashlib.sha256((root/'report.html').read_bytes()).hexdigest(),'focusOrderFirstNine':order,'observations':observations},indent=2))
    browser.close()
