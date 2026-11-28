"""Check contextual card claims against order facts, including ties and budgets."""
import json,os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
BASE=os.getenv('PORTFOLIO_URL','http://127.0.0.1:8765/').rstrip('/')+'/'
OUT=ROOT/'work/wanso-reply-content';OUT.mkdir(parents=True,exist_ok=True)
checks=[]


def expected_total(offer,quantity):
    """Independent integer ledger reconstruction from catalogue promotion rules."""
    subtotal=offer['price']*quantity;fee=offer['fee'];rules=offer.get('promotion') or {}
    rule=rules.get('merchant')
    merchant=min(subtotal,subtotal*rule['rateBps']//10000,rule['cap']) if rule and subtotal>=rule['minSpend'] else 0
    eligible=subtotal-merchant
    options=[min(eligible,min(eligible*c['rateBps']//10000,c['cap']) if c['type']=='rate' else c['amount']) for c in rules.get('coupons',[]) if eligible>=c['minSpend']]
    coupon=max(options,default=0);rule=rules.get('delivery')
    delivery=min(fee,fee if rule['amount'] is None else rule['amount']) if rule and eligible>=rule['minSpend'] else 0
    return {'price':subtotal,'merchantDiscount':merchant,'couponDiscount':coupon,'originalFee':fee,'deliveryDiscount':delivery,'total':eligible-coupon+fee-delivery}


def render(page,kind,store_id,request):
    page.evaluate('''({kind,id,request})=>{
      let holder=document.querySelector('#card-audit');
      if(!holder){holder=document.createElement('div');holder.id='card-audit';holder.style.cssText='position:fixed;z-index:9999;top:0;left:16px;width:258px;max-height:100vh;overflow:auto;background:#fff';document.body.append(holder);}
      window.__replyOpen=[];
      holder.replaceChildren(wansoReplyCards.render({kind,stores:[wansoControls.storeFor(id)],request,open:(...args)=>window.__replyOpen.push(args)}));
    }''',{'kind':kind,'id':store_id,'request':request})
    return page.locator('#card-audit .reply-card')


with sync_playwright() as p:
    browser=p.chromium.launch(headless=True)
    for lang in ['zh','vi']:
        context=browser.new_context(viewport={'width':320,'height':844},reduced_motion='reduce')
        page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(BASE+f'prototypes/wanso/?embed=1&device=1&lang={lang}#home',wait_until='networkidle')
        assert page.evaluate('typeof wansoNative.criteria')=='function','Expose the native criteria parser; cards must not parse budgets separately'
        tie=page.evaluate('''()=>{const s=wansoCatalog.find(s=>wansoOffers.summary(s,'grab').total===wansoOffers.summary(s,'shopee').total);return {id:s.id,total:wansoOffers.summary(s,'grab').total}}''')
        request='1份，预算80000đ' if lang=='zh' else '1 phần, ngân sách 80.000đ'
        for kind in ['compare','decision','ranking','platforms']:
            card=render(page,kind,tie['id'],request)
            expect(card.locator('.reply-platform')).to_have_count(2)
            expect(card.locator('.is-best')).to_have_count(0)
            assert card.locator('.reply-platform').evaluate_all('(a)=>a.every(e=>Number(e.dataset.total)==='+str(tie['total'])+')')
            assert card.locator('.reply-platform').evaluate_all('(a)=>new Set(a.map(e=>e.dataset.platform)).size')==2
            expect(card.locator('.reply-budget-note')).to_have_count(0)
            if kind=='compare':
                card.locator('.reply-primary').click()
                opened=page.evaluate('window.__replyOpen')
                assert opened[0][0]=='catalogStore' and 'platform' not in opened[0][1], 'A tied quote must not silently choose GrabFood on click'
            if kind=='decision':
                expect(card.locator('.reply-primary')).to_contain_text('查看订单' if lang=='zh' else 'Xem đơn')
                card.locator('.reply-primary').click()
                opened=page.evaluate('window.__replyOpen')
                assert opened==[['catalogOrder',{'id':tie['id'],'request':request}]],'Tied decision must open Order without preselecting a platform'
                card.locator('.reply-secondary').click()
                assert page.evaluate('window.__replyOpen[1]')==['catalogStore',{'id':tie['id'],'request':request,'section':'.native-store-menu'}]
            checks.append(lang+'-'+kind+'-tie-neutral')
        request=('两份，预算40000đ，少油少盐，清淡，辣椒另放。' if lang=='zh' else '2 phần, ngân sách 40.000đ, ít dầu ít muối, thanh đạm, ớt để riêng.')
        store=page.evaluate("()=>{const s=wansoControls.storeFor('demo-1');return {id:s.id,platforms:s.platforms}}")
        expected={key:expected_total(raw,2) for key,raw in store['platforms'].items()}
        over=min(row['total'] for row in expected.values())-40000
        assert over>0
        for kind in ['compare','decision','ranking','platforms']:
            card=render(page,kind,store['id'],request)
            expect(card.locator('.reply-budget-note')).to_have_count(1)
            expect(card.locator('.reply-budget-note')).to_have_attribute('data-over-budget',str(over))
            actual=card.locator('.reply-platform').evaluate_all('(a)=>Object.fromEntries(a.map(e=>[e.dataset.platform,Number(e.dataset.total)]))')
            assert all(total==expected[key]['total'] for key,total in actual.items()),(kind,actual,expected)
            if kind=='compare':
                card.locator('.reply-ledger-toggle').click()
                for key,amounts in expected.items():
                    column=0 if key=='grab' else 1
                    for field,value in amounts.items():
                        displayed=card.locator(f'tr[data-field="{field}"] td').nth(column).inner_text()
                        assert int(''.join(c for c in displayed if c.isdigit()))==value,(field,value,displayed)
            if kind=='decision':
                expect(card.locator('.reply-card-eyebrow')).to_contain_text('待调整' if lang=='zh' else 'cần điều chỉnh')
                text=card.locator('.reply-taste-note').inner_text()
                for note in (['少油','少盐','清淡','辣椒另放','待店家确认'] if lang=='zh' else ['Ít dầu','Ít muối','thanh đạm','Ớt để riêng','Cần quán xác nhận']):assert note in text,(note,text)
                assert 'Ít đá' not in text and '少冰' not in text
                card.screenshot(path=str(OUT/f'{lang}-decision-budget.png'))
            overflow=card.evaluate('''e=>[e,...e.querySelectorAll('*')].filter(n=>!n.matches('caption')&&getComputedStyle(n).display!=='none'&&n.clientWidth>0&&n.scrollWidth>n.clientWidth+1).map(n=>[n.className,n.scrollWidth,n.clientWidth])''')
            assert not overflow,(lang,kind,overflow)
            checks.append(lang+'-'+kind+'-budget-ledger')
        # Explicit selection overrides a cheaper quote in the card, budget notice and click payload.
        expected_one={key:expected_total(raw,1) for key,raw in store['platforms'].items()}
        chosen=max(expected_one,key=lambda key:expected_one[key]['total'])
        explicit=('1份，预算20000đ，用 ' if lang=='zh' else '1 phần, ngân sách 20.000đ, đặt qua ')+('GrabFood' if chosen=='grab' else 'ShopeeFood')
        card=render(page,'decision',store['id'],explicit)
        expect(card.locator('.reply-chosen-offer')).to_have_attribute('data-platform',chosen)
        expect(card.locator('.reply-chosen-offer')).to_have_attribute('data-total',str(expected_one[chosen]['total']))
        expect(card.locator('.reply-budget-note')).to_have_attribute('data-over-budget',str(expected_one[chosen]['total']-20000))
        card.locator('.reply-primary').click()
        assert page.evaluate('window.__replyOpen')==[['catalogOrder',{'id':store['id'],'request':explicit,'platform':chosen}]]
        checks.append(lang+'-explicit-platform-card-and-order')
        # Prompt actions capture a branch but add no budget, taste or dish restriction.
        suggestions=page.evaluate('''({request,id})=>Object.fromEntries(['discover','compare','decision','ranking','platforms'].map(kind=>[kind,wansoReplyCards.followups({kind,stores:[wansoControls.storeFor(id)],request,candidates:[wansoControls.storeFor(id)]}).map(s=>({key:s.key,id:s.storeId,before:wansoNative.criteria(request),after:wansoNative.criteria(request+'\\n'+s.prompt),beforeNotes:wansoReplyCards.tasteNotes(request),afterNotes:wansoReplyCards.tasteNotes(request+'\\n'+s.prompt)}))]))''',{'request':request,'id':store['id']})
        for kind,items in suggestions.items():
            assert len(items)<=3 and any(s['key']=='other-restaurants' for s in items),(kind,items)
            for s in items:
                assert s['after']['budget']==s['before']['budget'],(kind,s)
                if s['key']!='quantity':assert s['after']['quantity']==s['before']['quantity'],(kind,s)
                assert s['afterNotes']==s['beforeNotes'],(kind,s)
                if s.get('id'):assert s['id']==store['id']
        checks.append(lang+'-followups-preserve-constraints')
        assert not errors,errors
        context.close()
    browser.close()
(OUT/'result.json').write_text(json.dumps({'passed':checks},ensure_ascii=False,indent=2))
print(json.dumps({'passed':len(checks),'checks':checks},ensure_ascii=False,indent=2))
