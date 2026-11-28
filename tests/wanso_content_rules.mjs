import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const context=vm.createContext({window:{},Intl});
for(const file of ['offers.js','catalog.js','images.js','store-data.js','reviews-data.js','native.js'])vm.runInContext(fs.readFileSync(path.join(root,'prototypes/wanso',file),'utf8'),context,{filename:file});
const {wansoNative:native,wansoOffers:offers}=context.window;
const criteria=native.criteria;
let checks=0;
function check(label,fn){fn();checks++;console.log('PASS '+label);}
function select(query){return native.selectedStores({query,surface:'content-audit-'+checks});}
function empty(query){assert.equal(select(query).length,0,query);}
function quantities(query,expected){assert.equal(criteria(query).quantity,expected,query);const stores=select(query);assert(stores.length>0,query);for(const store of stores)assert.equal(native.offerFor(store,'grab',query).quantity,expected);}
check('beef is never silently replaced by chicken pho in either language',()=>{
 for(const q of ['牛肉河粉，预算8万','Muốn ăn phở bò, ngân sách 80.000đ']){empty(q);assert(criteria(q).unsupported.some(v=>v.code==='protein-beef'));}
});
check('milk tea is never replaced by lemon tea',()=>{
 for(const q of ['想喝奶茶，预算8万','Muốn uống trà sữa, ngân sách 80.000đ']){empty(q);assert(criteria(q).unsupported.some(v=>v.code==='milk-tea'));}
});
check('black coffee does not use the condensed-milk bundle',()=>{
 for(const q of ['想喝美式咖啡，预算8万','Muốn uống cà phê đen, ngân sách 80.000đ'])empty(q);
});
check('dairy-free or sugar-free coffee cannot match known condensed milk',()=>{
 for(const q of ['想喝不含奶的咖啡，预算8万','无糖咖啡，预算8万','Cà phê không sữa, ngân sách 80.000đ','Cà phê không đường, ngân sách 80.000đ'])empty(q);
});
check('later normal sweetness can replace the sugar-free constraint',()=>{
 const q='咖啡无糖，预算8万。现在改成正常糖。';assert.equal(criteria(q).noSugar,false);assert(select(q).every(s=>s.key==='coffee'));assert(select(q).length);
});
check('unverified milk and peanut allergies block automatic recommendation',()=>{
 for(const q of ['牛奶过敏，咖啡，预算8万','花生过敏，想吃拌河粉，预算8万','Dị ứng sữa, muốn uống cà phê, ngân sách 80.000đ','Dị ứng lạc, muốn ăn phở trộn, ngân sách 80.000đ']){empty(q);assert(criteria(q).unverifiedAllergy.length);}
});
check('a confirmed later allergy correction replaces earlier allergy state',()=>{
 const q='我对牛奶过敏，想喝咖啡，预算8万。刚确认牛奶不过敏，咖啡正常加奶。';assert.equal(criteria(q).unverifiedAllergy.length,0);assert(select(q).length);
});
check('short Chinese chicken exclusion is a hard condition',()=>{const q='我不吃鸡，想吃河粉，预算8万';assert.equal(criteria(q).noChicken,true);empty(q);});
check('a multi-turn change to beef does not keep recommending earlier chicken',()=>{const q='想吃鸡肉河粉，预算8万。现在改成牛肉河粉。';empty(q);assert.equal(criteria(q).protein,'beef');});
check('a later switch to drinks clears irrelevant earlier protein demand',()=>{const q='想吃牛肉河粉，预算8万。改喝咖啡。';assert.equal(criteria(q).unsupported.length,0);assert(select(q).length);assert(select(q).every(s=>s.key==='coffee'));});
check('two people with one portion each means two portions',()=>{for(const q of ['2个人，每人1份鸡肉河粉，总预算16万','2 người, mỗi người 1 phần phở gà, tổng ngân sách 160.000đ','2人各1份鸡肉河粉，预算16万'])quantities(q,2);});
check('five people are neither one portion nor silently capped at four',()=>{for(const q of ['五个人吃鸡肉河粉，总预算40万','5 người ăn phở gà, tổng ngân sách 400.000đ','Năm người ăn phở gà, ngân sách 400.000đ'])quantities(q,5);});
check('bowl and cup counts are order quantities',()=>{quantities('鸡肉河粉2碗，预算16万',2);quantities('2 tô phở gà, ngân sách 160.000đ',2);});
check('a stated shared portion is not replaced by the number of diners',()=>{quantities('1碗鸡肉河粉给两人吃，预算8万',1);});
check('an explicit later party-size change recalculates portions',()=>{quantities('鸡肉河粉一份，预算16万。改成两个人。',2);});
check('99 portions are supported; out-of-range requests are rejected, not truncated',()=>{
 quantities('鸡肉河粉99份，预算1000万',99);const q='鸡肉河粉100份，预算1000万';assert.equal(criteria(q).quantity,100);assert.equal(criteria(q).invalidQuantity,true);empty(q);
});
check('coupon thresholds and reductions cannot replace the budget',()=>{
 for(const q of ['鸡肉河粉，预算8万。优惠券满10万减2万，我能用吗？','Phở gà, ngân sách 80.000đ. Mã giảm 20.000đ khi đủ 100.000đ.'])assert.equal(criteria(q).budget,80000,q);
});
check('quoted platform prices do not become a revised budget',()=>{assert.equal(criteria('预算8万，想吃鸡肉河粉。GrabFood价格90000đ，便宜10000đ吗？').budget,80000);});
check('explicit total budget can be changed in either language',()=>{
 assert.equal(criteria('鸡肉河粉，预算8万。预算提高到12万。').budget,120000);assert.equal(criteria('Phở gà, ngân sách 80.000đ. Đổi ngân sách thành 120.000đ.').budget,120000);
});
check('per-person budgets scale by the number of people',()=>{
 for(const q of ['两个人吃鸡肉河粉，每人预算6万','2 người ăn phở gà, mỗi người ngân sách 60.000đ','2个人吃鸡肉河粉，每人60k']){assert.equal(criteria(q).budget,120000,q);assert.equal(criteria(q).budgetPerPerson,true);}
});
check('standalone budgets and decimal currency separators retain their amount',()=>{for(const q of ['鸡肉河粉，60k','Phở gà, 60.000đ','Phở gà, 60,000đ'])assert.equal(criteria(q).budget,60000,q);});
check('a total budget is not multiplied by portions',()=>{const c=criteria('两个人每人1份鸡肉河粉，总预算12万');assert.equal(c.quantity,2);assert.equal(c.budget,120000);assert.equal(c.budgetPerPerson,false);});
check('default budget is explicit in the parsed contract',()=>{assert.equal(criteria('鸡肉河粉2份').budget,160000);assert.equal(criteria('鸡肉河粉2份').budgetExplicit,false);});
check('all displayed platform totals still come from the shared offer engine',()=>{
 const q='鸡肉河粉，2人每人1份，总预算16万';for(const s of select(q))for(const key of ['grab','shopee'])assert.equal(native.offerFor(s,key,q).total,offers.summary(s,key,2).total);
});
check('distance and delivery-time caps are enforced in Chinese and Vietnamese',()=>{
 for(const q of ['推荐1公里内、20分钟内送到的鸡肉河粉，预算8万','Gợi ý phở gà trong 1 km, giao trong 20 phút, ngân sách 80.000đ']){
  const c=criteria(q);assert.equal(c.maxDistance,1);assert.equal(c.maxEta,20);const stores=select(q);assert(stores.length);assert(stores.every(s=>s.distance<=1&&s.eta<=20));
 }
});
check('an impossible hard delivery cap produces no invented match',()=>{empty('鸡肉河粉，5分钟内送到，预算8万');});
check('a later priority overrides a previous price preference',()=>{assert.equal(criteria('先要最便宜。现在优先最近，不要求快。').priority,'distance');assert.equal(criteria('Ưu tiên rẻ nhất. Giờ ưu tiên giao nhanh.').priority,'speed');});
check('nearest and fastest use different primary sort keys',()=>{
 for(const [query,property] of [['推荐最近的鸡肉河粉，不要求快，预算8万','distance'],['推荐最快送到的鸡肉河粉，预算8万','eta']]){const stores=select(query);assert(stores.length);assert(stores.every((s,i)=>!i||s[property]>=stores[i-1][property]));}
});
check('prior photo exposure cannot reorder a new nearest search',()=>{
 const q='推荐最近的鸡肉河粉，预算8万';const first=select(q).map(s=>s.id);native.selectedStores({query:'鸡肉河粉，预算8万',surface:'unrelated-photo-use'});const again=native.selectedStores({query:q,surface:'another-nearest-pass'}).map(s=>s.id);assert.deepEqual(Array.from(again),Array.from(first));
});
check('explicit photo exclusion cannot bypass distance or delivery caps',()=>{
 const q='鸡肉河粉，1公里内、20分钟内送到，预算8万';const first=select(q);const excluded=first.map(s=>s.imageScene||s.image);const next=native.selectedStores({query:q,excludedScenes:excluded});assert(next.every(s=>s.distance<=1&&s.eta<=20&&!excluded.includes(s.imageScene||s.image)));
});
check('ordinary meal requests do not return coffee or tea snacks',()=>{
 for(const q of ['附近吃午饭的餐厅，预算8万','附近吃饭的店，预算8万','Tìm quán ăn trưa, ngân sách 80.000đ']){const rows=select(q);assert(rows.length);assert(rows.every(s=>!['coffee','tea'].includes(s.key)));}
});
check('explicit beverage requests still work even when they mention a restaurant',()=>{const rows=select('找喝咖啡的餐厅，预算8万');assert(rows.length);assert(rows.every(s=>s.key==='coffee'));});
check('hours only filter when open-now availability was explicitly requested',()=>{
 context.window.wansoHours={status:()=>({state:'closed'})};assert(select('鸡肉河粉，预算8万').length);empty('正在营业的鸡肉河粉，预算8万');delete context.window.wansoHours;
});
check('changing milk tea to named lime tea removes the unsupported subtype',()=>{
 const q='想喝奶茶，预算8万。那就青柠茶。';assert.equal(criteria(q).unsupported.length,0);assert(select(q).length);assert(select(q).every(s=>s.key==='tea'));
});
check('butter is not beef after Vietnamese accent normalization',()=>{
 const q='Muốn ăn bánh mì bơ, ngân sách 80.000đ';assert.notEqual(criteria(q).protein,'beef');assert(!criteria(q).unsupported.some(v=>v.code==='protein-beef'));
 const bundle='Muốn uống cà phê sữa và bánh mì bơ, ngân sách 80.000đ';assert.equal(criteria(bundle).unsupported.length,0);assert(select(bundle).length);assert(select(bundle).every(s=>s.key==='coffee'));
});
check('an explicit switch to chicken can revoke a previous vegetarian choice',()=>{
 const q='吃素，预算8万。换成鸡肉河粉。';assert.equal(criteria(q).vegetarian,false);assert(select(q).length);assert(select(q).every(s=>s.key==='pho'));
});
check('known unsupported dishes and cooking methods cannot become generic chicken meals',()=>{
 for(const dish of ['披萨','寿司','汉堡','炸鸡','炒饭','pizza','sushi','burger','gà rán','cơm rang']){const q='想吃'+dish+'，预算8万';empty(q);assert(criteria(q).unsupported.length,dish);}
});
check('a later supported meal clears an earlier unsupported cooking method',()=>{
 const q='想吃炸鸡，预算8万。改成鸡肉河粉。';assert.equal(criteria(q).unsupported.length,0);assert(select(q).length);assert(select(q).every(s=>s.key==='pho'));
});
check('an unrecognized concrete dish asks for clarification even after earlier known food',()=>{
 for(const q of ['想吃寿喜烧，预算8万','想吃鸡肉河粉，预算8万。现在想吃寿喜烧。','Muốn ăn bánh cuốn, ngân sách 80.000đ']){empty(q);assert(criteria(q).unsupported.some(v=>v.code==='unrecognized-dish'));}
});
check('a mildness-only followup does not invent an unknown dish',()=>{const q='想吃鸡肉河粉，预算8万。想吃清淡不辣的。';assert.equal(criteria(q).unsupported.length,0);assert(select(q).length);});
check('fractional and zero quantities are rejected without silently changing portions',()=>{
 for(const q of ['鸡肉河粉2.5份，预算16万','2,5 phần phở gà, ngân sách 160.000đ','2.5 người ăn phở gà','0个人吃鸡肉河粉']){const c=criteria(q);assert(c.invalidQuantity,q);assert.notEqual(c.quantity,5,q);empty(q);}
});
check('a supported followup clears an earlier unknown concrete dish',()=>{
 for(const q of ['想吃寿喜烧，预算8万。那就鸡肉河粉。','Muốn ăn bánh cuốn, ngân sách 80.000đ. Vậy phở gà.']){assert.equal(criteria(q).unsupported.length,0);const rows=select(q);assert(rows.length);assert(rows.every(s=>s.key==='pho'));}
});
check('rejecting old noodles then naming vegetarian meals is not an unknown dish',()=>{
 for(const q of ['想吃鸡肉河粉，预算8万。不想吃河粉了，改成素食，重新找5家，预算80000đ含配送。','Muốn ăn phở gà, ngân sách 80.000đ. Không muốn ăn phở nữa, đổi sang món chay, tìm lại 5 quán, ngân sách 80.000đ gồm giao hàng.']){assert.equal(criteria(q).unsupported.length,0);const rows=select(q);assert(rows.length);assert(rows.every(s=>s.vegetarian));}
});
console.log(`${checks} content-rule regression checks passed.`);
