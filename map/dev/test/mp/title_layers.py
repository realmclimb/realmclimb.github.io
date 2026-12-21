"""沿用 title_perf 的 30 人視窗、暖機、取樣。從 846fdff 拆分各層。"""
from title_perf import approved, old, labels, measure, sync_playwright, which, json

static = '.mpName .rcTitle .glint{display:none}'
no_filter = ':is(#heroTag,.mpName) .rcTitleInk{filter:none}'
outline = ':is(#heroTag,.mpName) .rcTitleInk{filter:drop-shadow(0 0 1px #000) drop-shadow(0 0 1px #000)}'
cases = {
    'plain': (static+no_filter,0), 'edge':(static+outline,0), 'halo':(static,0),
    'band':(no_filter,30), 'approved':('',30),
    'edge_band':(outline,30), 'old':('',30)
}

def label_page(page, case):
    style, active = cases[case]
    page.set_content('<style>body{background:#65727b}.mpName{position:relative;display:inline-block;'
                     'text-align:center;width:220px;margin-top:60px;color:white}'+
                     (old if case=='old' else approved)+style+'</style>'+''.join(labels(case=='old')))
    page.wait_for_timeout(750)
    assert page.evaluate("document.querySelectorAll('.mpName').length===30")
    if case!='old':
        shadows={'plain':0,'edge':2,'halo':3,'band':0,'edge_band':2,'approved':3}[case]
        assert page.evaluate("""()=>Array.from(document.querySelectorAll('.rcTitleInk'),
            el=>getComputedStyle(el).filter.split('drop-shadow').length-1)""")==[shadows]*30
    assert page.evaluate("document.getAnimations().filter(a=>a.animationName==='rcTtFlow').length")==active

if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=which('chromium'),args=['--enable-unsafe-swiftshader'])
        page=browser.new_page(viewport=dict(width=1200,height=800))
        cdp=page.context.new_cdp_session(page)
        cdp.send('Performance.enable')
        for case in [*cases,*reversed(cases)]:
            label_page(page,case)
            print(json.dumps(dict(case=case,**measure(page,cdp))),flush=True)
        browser.close()
