import json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(sys.argv[1]).resolve()
receipt=json.loads((root/'server-receipt.json').read_text())
exe=Path(sys.argv[2]).resolve()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=str(exe),args=['--no-sandbox','--disable-dev-shm-usage'])
    context=browser.new_context(java_script_enabled=False,viewport={'width':390,'height':844})
    page=context.new_page()
    page.goto((root/'report.html').as_uri())
    session=context.new_cdp_session(page)
    session.send('Accessibility.enable')
    root_id=session.send('DOM.getDocument')['root']['nodeId']
    results=[]
    for row in receipt['frames']:
        node_id=session.send('DOM.querySelector',{'nodeId':root_id,'selector':'#'+row['id']})['nodeId']
        backend_id=session.send('DOM.describeNode',{'nodeId':node_id})['node']['backendNodeId']
        nodes=session.send('Accessibility.getPartialAXTree',{'backendNodeId':backend_id,'fetchRelatives':False})['nodes']
        locator=page.locator('#'+row['id'])
        results.append({'id':row['id'],'title':locator.get_attribute('title'),'name':nodes[0].get('name',{}).get('value'),'role':nodes[0].get('role',{}).get('value'),'warned':row['warned']})
    print(json.dumps({'browser':browser.version,'results':results,'reads':{k:receipt[k] for k in ['getterReads','conversions','unusedGetterReads']},'markupIdentical':receipt['markupIdentical']},ensure_ascii=False,indent=2))
    browser.close()
