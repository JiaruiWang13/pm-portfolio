"""Explore uses real dish photographs without relaxing food, price or identity rules."""
import json
import os
from playwright.sync_api import sync_playwright

BASE = os.getenv('PORTFOLIO_URL', 'http://127.0.0.1:8765/').rstrip('/') + '/'

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page(reduced_motion='reduce')
    page.goto(BASE + 'prototypes/wanso/#explore', wait_until='domcontentloaded')
    page.wait_for_selector('.ios-explore-store')
    result = page.evaluate('''() => {
      const cases = [
        ['morning', 'Phở gà hoặc bánh mì dưới 80.000đ', ['pho','banh']],
        ['noon', 'Cơm gà dưới 80.000đ', ['rice']],
        ['afternoon', 'Cà phê hoặc trà chiều dưới 80.000đ', ['coffee','tea']],
        ['night', 'Phở gà nước nóng dưới 80.000đ', ['pho']]
      ];
      const rows = [];
      for (const city of ['hanoi','hcm']) {
        wansoNative.setLocation({city, district:city==='hanoi'?'Hoàn Kiếm':'Quận 1'});
        for (const [bucket, query, categories] of cases) {
          const options = {limit:5, query, surface:'explore:'+bucket};
          const stores = wansoNative.selectedStores(options);
          const ids = stores.map(s=>s.id);
          rows.push({city,bucket,count:stores.length,
            photos:stores.every(s=>s.imageKind==='photo'&&s.image.endsWith('.webp')),
            scenes:new Set(stores.map(s=>s.imageScene||s.image)).size,
            food:stores.every(s=>categories.includes(s.key)),
            budget:stores.every(s=>Math.min(...Object.keys(s.platforms).map(k=>wansoNative.offerFor(s,k,query).total))<=80000),
            stable:JSON.stringify(ids)===JSON.stringify(wansoNative.selectedStores(options).map(s=>s.id)),
            identity:stores.every(s=>wansoControls.storeFor(s.id).image===s.image)
          });
        }
        for (const query of ['Phở gà dưới 1.000đ','Phở bò dưới 80.000đ']) {
          rows.push({city,query,empty:wansoNative.selectedStores({query,surface:'explore:unavailable'}).length===0});
        }
      }
      return rows;
    }''')
    browser.close()

for row in result:
    if 'empty' in row:
        assert row['empty'], row
    else:
        assert row['count'] == row['scenes'] == 5, row
        assert all(row[key] for key in ['photos','food','budget','stable','identity']), row
print(json.dumps({'passed':True,'cases':len(result),'checks':'2 cities × 4 meals; photographs, unique scenes, food and budget constraints, identity, no invalid fallback'},ensure_ascii=False))
