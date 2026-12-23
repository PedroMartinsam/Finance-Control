# Fluxos reais no Chromium contra o simulador + PostgreSQL. uso: ui.py
import sys,re,datetime,json
from playwright.sync_api import sync_playwright
B='http://localhost:8787/finance-control/'; OUT='/tmp/shots/'; import os; os.makedirs(OUT,exist_ok=True)
errs=[]
def page(ctx):
    p=ctx.new_page(); p.on('console',lambda m: errs.append(m.text) if m.type=='error' else None); p.on('pageerror',lambda e: errs.append('PAGEERROR '+str(e))); return p
def add(p,valor,cat=None,desc='',**k):
    p.keyboard.press('n'); d=p.locator('dialog[open]'); d.wait_for()
    if k.get('tipo'): d.get_by_role('radio',name=k['tipo'],exact=True).check()
    try: d.get_by_label('Valor em reais').fill(valor,timeout=4000)
    except Exception: p.screenshot(path=OUT+'fail.png'); print(errs, p.evaluate("document.querySelector('dialog')?.innerText")); raise
    if desc: d.get_by_label('Descrição').fill(desc)
    if cat: d.get_by_label('Categoria',exact=True).select_option(label=cat)
    if k.get('metodo'): d.get_by_label('Forma de pagamento').select_option(label=k['metodo'])
    if k.get('data'): d.locator('input[type=date]').first.fill(k['data']); 
    if k.get('pendente'): d.get_by_role('radio',name='Vou pagar').check(); d.get_by_label('Vencimento',exact=True).fill(k['pendente'])
    if k.get('parcelas'): d.get_by_label('Parcelas').fill(k['parcelas']); d.get_by_label('Parcelas').press('Tab')
    if k.get('repetir'): d.get_by_text('Mais opções').click(); d.get_by_label('Repetir').select_option(label=k['repetir'])
    if k.get('shot'): p.wait_for_timeout(300); p.screenshot(path=OUT+k['shot'])
    d.get_by_role('button',name='Salvar',exact=True).click(); d.wait_for(state='detached'); p.wait_for_timeout(350)
with sync_playwright() as pw:
    b=pw.chromium.launch(); ctx=b.new_context(viewport={'width':1360,'height':900},locale='pt-BR',timezone_id='America/Sao_Paulo'); p=page(ctx)
    email=f'u{datetime.datetime.now().timestamp()}@t.br'
    ctx.request.post('http://localhost:8787/auth/v1/signup',headers={'apikey':'x'},data={'email':email,'password':'senha-forte-1'})
    p.goto(B+'index.html'); p.wait_for_url('**/login.html'); p.get_by_label('E-mail').fill(email); p.get_by_label('Senha').fill('errada'); p.get_by_role('button',name='Entrar').click(); p.get_by_text('incorretos').wait_for(); p.screenshot(path=OUT+'login.png')
    p.get_by_label('Senha').fill('senha-forte-1'); p.get_by_role('button',name='Entrar').click(); p.get_by_role('button',name='Criar conta').click()
    d=p.locator('dialog[open]'); assert d.get_by_label('Quanto há nesta conta agora').count()==1; d.get_by_label('Começar em').fill(datetime.date.today().replace(day=1).isoformat()); d.get_by_label('Saldo no início do dia').fill('1.000,00'); p.screenshot(path=OUT+'conta.png'); d.get_by_role('button',name='Salvar conta').click(); d.wait_for(state='detached')
    t=datetime.date.today(); iso=lambda n:(t+datetime.timedelta(days=n)).isoformat()
    add(p,'8,50','Alimentação','Guaraná',metodo='Dinheiro',shot='form.png')
    p.get_by_text('Guaraná').first.wait_for()
    add(p,'5.000,00','Salário','Salário',tipo='Receita',data=t.replace(day=5).isoformat())
    add(p,'1.200','Moradia','Aluguel',pendente=iso(3)); add(p,'150','Contas fixas','Energia',pendente=iso(-20))
    p.goto(B+'index.html#/cartoes'); p.get_by_role('button',name='Cadastrar cartão').click(); d=p.locator('dialog[open]'); d.get_by_label('Nome').fill('Roxo'); d.get_by_label('Limite total').fill('5000'); d.get_by_label('Dia de fechamento').fill('10'); d.get_by_label('Dia de vencimento').fill('17'); d.get_by_role('button',name='Salvar').click(); d.wait_for(state='detached')
    add(p,'300','Compras','Tênis <img src=x onerror=alert(1)>',metodo='Cartão de crédito',parcelas='3',shot='form_cartao.png')
    add(p,'39,90','Assinaturas','Streaming',metodo='Cartão de crédito',repetir='Todo mês')
    add(p,'99,90','Contas fixas','Internet',repetir='Todo mês',data=iso(2),shot='form_rec.png')
    for n in ['painel','movimentacoes','contas','cartoes','planejamento','relatorios','ajustes']:
        p.goto(B+'index.html#/'+n); p.wait_for_timeout(900); p.screenshot(path=OUT+n+'.png',full_page=True)
    ctx.storage_state(path='/tmp/state.json')
    m=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,locale='pt-BR',timezone_id='America/Sao_Paulo',storage_state='/tmp/state.json',has_touch=True,is_mobile=True); q=page(m)
    for n in ['painel','movimentacoes','contas','cartoes','planejamento','relatorios','ajustes']:
        q.goto(B+'index.html#/'+n); q.wait_for_timeout(900); q.screenshot(path=OUT+'m_'+n+'.png',full_page=True)
        for w in (390,320):
            q.set_viewport_size({'width':w,'height':844}); o=q.evaluate("document.documentElement.scrollWidth-innerWidth"); 
            if o>0: print('OVERFLOW',n,w,o, q.evaluate("[...document.querySelectorAll('main *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,3).map(e=>e.className||e.tagName)"))
        q.set_viewport_size({'width':390,'height':844})
    q.locator('.fab').click(); q.wait_for_timeout(400); q.screenshot(path=OUT+'m_form.png')
    b.close()
print('erros de console:',errs)
