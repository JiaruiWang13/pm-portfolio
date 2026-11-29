'use strict';

window.wansoNative = (() => {
  const t = value => window.wansoI18n?.text(value) ?? value;
  let query = t('Muốn ăn phở gà thanh đạm, tổng tiền cả giao hàng không quá 80.000đ, gợi ý 5 quán.');
  let demoConversation=true;
  const menuTranslations = {
    'Phở gà đùi': ['Chicken thigh pho', '鸡腿汤河粉', '鶏もも肉のフォー', '닭다리살 쌀국수'],
    'Phở trộn gà đùi': ['Mixed pho with chicken thigh', '鸡腿拌河粉', '鶏もも肉の和えフォー', '닭다리살 비빔 쌀국수'],
    'Phở gà đùi nước': ['Chicken thigh pho soup', '鸡腿汤河粉', '鶏もも肉のスープフォー', '닭다리살 국물 쌀국수']
  };
  let archive;
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = t(text);
    return node;
  };
  const button = (text, className, action, label) => {
    const node = element('button', className, text);
    node.type = 'button';
    if (label) node.setAttribute('aria-label', t(label));
    node.addEventListener('click', action);
    return node;
  };
  const money = value => new Intl.NumberFormat(window.wansoI18n?.locale||'vi-VN').format(value) + 'đ';
  const translations = [null,0,null,1,2,3];
  const asset = photo => '../../assets/wanso/native/' + photo;

  async function load(signal) {
    const response = await fetch('archive.json?v=native-scroll', {signal});
    if (!response.ok) throw Error('menu archive');
    archive = await response.json();
  }

  function appendMenu(container, key, language = 0) {
    const store = archive[key];
    const menu = element('section', 'ios-menu');
    menu.dataset.storeMenu = key;
    menu.setAttribute('aria-label', t('Thực đơn'));
    menu.append(element('h2', '', 'Thực đơn'));
    for (const category of store.menu) {
      const group = element('section', 'ios-menu-group');
      const list = element('ul');
      for (const [name, price, description] of category.items) {
        const item = element('li');
        const info = element('span');
        const translated = menuTranslations[name]?.[translations[language]];
        info.append(element('strong', '', translated || name));
        if (translated || description) info.append(element('small', '', translated ? name : description));
        item.append(info, element('b', '', money(price)));
        list.append(item);
      }
      group.append(element('h3', '', category.title), list);
      menu.append(group);
    }
    container.append(menu);
    if(container.classList.contains('phone-scroll')) window.wansoStore.appendReviews(container,key);
    return menu;
  }

  let location = {city:'hanoi',label:'Hà Nội · Hoàn Kiếm',district:'Hoàn Kiếm'};
  let featuredOffset = 0;
  const featuredRails = new Set();
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cityCatalogs=new Map();
  const catalogForLocation=()=>{
    if(window.wansoCatalogByCity?.[location.city])return window.wansoCatalogByCity[location.city];
    if(!cityCatalogs.has(location.city))cityCatalogs.set(location.city,window.wansoCatalog.filter(store=>store.city===location.city));
    return cityCatalogs.get(location.city);
  };
  const selectionCache=new Map();
  const imageLastSeen=new Map();
  const photoScene=store=>store.imageScene||store.image;
  let selectionSequence=0;
  function variedStores(candidates,{limit=5,key,preferredIds=[],excludedScenes=[],preserveOrder=false}={}) {
    const excluded=new Set(excludedScenes);
    const cacheKey=location.city+':'+location.district+':'+key+':'+preserveOrder+':'+[...excluded].sort().join('|');
    if(key&&selectionCache.has(cacheKey))return selectionCache.get(cacheKey);
    const selected=[],images=new Set(),brands=new Set();
    const add=store=>{
      if(selected.length>=limit||images.has(photoScene(store))||excluded.has(photoScene(store)))return false;
      selected.push(store);images.add(photoScene(store));brands.add(store.name.split(' · ')[0]);return true;
    };
    // A price/quantity follow-up keeps its eligible restaurant identities; opening a
    // different page prefers pictures not shown elsewhere in this browser visit.
    const preferred=new Set(preferredIds);
    if(preserveOrder) {
      // Hard constraints and the requested business order have already been
      // applied. Skip repeated scenes without re-ranking by image freshness.
      for(const store of candidates) {add(store);if(selected.length>=limit)break;}
    } else for(const store of candidates)if(preferred.has(store.id))add(store);
    selection: for(const photo of [true,false])for(const unseen of [true,false])for(const distinctBrand of [true,false]) {
      if(preserveOrder||selected.length>=limit)break selection;
      const pool=unseen?candidates:[...candidates].sort((a,b)=>(imageLastSeen.get(photoScene(a))||0)-(imageLastSeen.get(photoScene(b))||0));
      for(const store of pool) {
        if((store.imageKind==='photo')!==photo||(!imageLastSeen.has(photoScene(store)))!==unseen)continue;
        if(distinctBrand&&brands.has(store.name.split(' · ')[0]))continue;
        add(store);
        if(selected.length>=limit)break;
      }
      if(selected.length>=limit)break;
    }
    const sequence=++selectionSequence;
    for(const store of selected)imageLastSeen.set(photoScene(store),sequence);
    if(key)selectionCache.set(cacheKey,selected);
    return selected;
  }
  let activeRequest=query;
  const normalizeQuery = text => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase();
  function criteria(input) {
    const text=normalizeQuery(input);
    const clauses=text.split(/(?<!\d),|,(?!\d)|[，。！？!?;；\n]|\.(?!\d)/);
    const labels=(code,labelZh,labelVi)=>({code,labelZh,labelVi});
    const unsupported=[],unverifiedAllergy=[];
    const words={一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10,mot:1,hai:2,ba:3,bon:4,nam:5,sau:6,bay:7,tam:8,chin:9,muoi:10};
    const integer=value=>{
      if(/^\d+(?:[.,]\d+)?$/.test(value))return Number(value.replace(',','.'));
      if(value.includes('十')) {const [tens,ones]=value.split('十');return (words[tens]||1)*10+(words[ones]||0);}
      if(value.includes('muoi')) {const [tens,ones]=value.split('muoi').map(s=>s.trim());return (words[tens]||1)*10+(words[ones]||0);}
      return words[value];
    };
    const numeral='(?:\\d+|[一二两三四五六七八九十]+|\\b(?:mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)(?:\\s+muoi)?(?:\\s+(?:mot|hai|ba|bon|nam|sau|bay|tam|chin))?)';
    const counts=[...text.matchAll(new RegExp('(?<![\\d.,])('+numeral+'(?:[.,]\\d+)?)\\s*(个人|人|位|份|碗|杯|nguoi\\b|phan\\b|suat\\b|to\\b|bat\\b|ly\\b|coc\\b)','g'))].map(match=>({value:integer(match[1]),unit:match[2],index:match.index,end:match.index+match[0].length,prefix:text.slice(Math.max(0,match.index-22),match.index)})).filter(item=>Number.isFinite(item.value));
    const people=counts.filter(item=>/^(个人|人|位|nguoi)$/.test(item.unit)).at(-1);
    const portion=counts.filter(item=>!/^(个人|人|位|nguoi)$/.test(item.unit)).at(-1);
    const each=portion&&/(?:每人|每位|各|各自|每个人|人均|moi nguoi|moi ban|moi vi)\s*$/.test(portion.prefix);
    const peopleChanged=people&&/改成|改为|换成|变成|doi thanh|doi sang|thay bang/.test(people.prefix);
    const quantity=each?(people?.value??1)*portion.value:portion?peopleChanged&&people.index>portion.index?people.value:portion.value:people?.value??1;
    const invalidQuantity=!Number.isInteger(quantity)||quantity<1||quantity>99;
    if(invalidQuantity)unsupported.push(labels('quantity','当前份数需在 1–99 份之间','Số phần cần trong khoảng 1–99'));

    // Only budget statements or a standalone amount update the spending limit.
    // Coupon thresholds, savings and quoted platform totals are not budgets.
    let budgetValue,budgetPerPerson=false,budgetExplicit=false;
    const amountPattern=/(\d{1,3}(?:[.,]\d{3})+)(?:\s*(?:vnd|d\b|dong\b))?|(\d+(?:[.,]\d+)?)\s*(万|千|k\b|nghin\b|ngan\b|trieu\b)|([一二两三四五六七八九十]+)万|(\d{4,8})\s*(?:vnd|d\b|dong\b)?/g;
    const amountValue=match=>match[1]?Number(match[1].replace(/[.,]/g,'')):match[2]?Number(match[2].replace(',','.'))*(match[3]==='万'?10000:match[3]==='trieu'?1000000:1000):match[4]?integer(match[4])*10000:Number(match[5]);
    for(const clause of clauses)for(const match of clause.matchAll(amountPattern)) {
      const before=clause.slice(0,match.index),after=clause.slice(match.index+match[0].length);
      const markers=[...before.matchAll(/预算|上限|不超过|不要超过|不能超过|不高于|最多(?:花|付)?|控制在|每人|人均|budget|ngan sach|moi nguoi|khong qua|toi da|duoi/g)];
      const marker=markers.at(-1);
      const intervening=marker?before.slice(marker.index+marker[0].length):before;
      const promotion=/优惠|券|满|减|折扣|节省|省下|便宜|uu dai|ma giam|giam gia|tiet kiem|gia mon|tong tien/.test(intervening);
      const suffixBudget=/^\s*(?:的)?(?:预算|上限|budget|ngan sach)/.test(after);
      const standalone=/^\s*$/.test(before)&&/^\s*(?:以内|以下|内|含配送(?:费)?|包括配送(?:费)?|c[aả] phi (?:ship|giao)|gom (?:phi )?(?:ship|giao hang)|da gom (?:phi )?giao hang)?\s*$/.test(after);
      if((marker&&!promotion)||suffixBudget||standalone) {
        budgetValue=amountValue(match);budgetExplicit=true;
        budgetPerPerson=/每人|人均|每位|moi nguoi|per person|\/\s*(?:人|nguoi)/.test(clause);
      }
    }
    const budget=budgetExplicit?budgetValue*(budgetPerPerson?(people?.value??quantity):1):80000*quantity;
    const negativeBefore=(value,index)=>/(?:不吃|不要|不喝|不想吃|不想喝|不选|不能吃|不含|不加|避免|去掉|别吃|khong|bo qua)(?: muon)?(?: an| uong| chon| dung| co| them)?\s*$/.test(value.slice(Math.max(0,index-28),index));
    const latest=(positive,negative)=>{
      const yes=[...text.matchAll(positive)].at(-1),no=[...text.matchAll(negative)].at(-1);
      return !!yes&&yes.index+yes[0].length>(no?no.index+no[0].length:-1);
    };
    const vegetarian=latest(/素食|吃素|vegetarian|vegan|\b(?:an |mon )?chay\b/gi,/不吃素|不要素食|荤素都行|改成鸡肉|换成鸡肉|换鸡肉|khong (?:an |chon )?chay|doi sang (?:thit )?ga/gi);
    const proteinRules=[
      ['chicken',/鸡肉|鸡腿|鸡胸|鸡饭|烤鸡|烧鸡|鸡(?!蛋)|chicken|\bga\b/g,'鸡肉','thịt gà'],
      ['beef',/牛肉|牛腩|牛排|beef|\b(?:thit|pho|bun|com|lau|bit tet)\s+bo\b|\bbo\s+(?:kho|xao|nuong|luc lac|nhung)\b/g,'牛肉','thịt bò'],
      ['pork',/猪肉|排骨|五花肉|pork|\b(?:heo|lon)\b/g,'猪肉','thịt heo'],
      ['lamb',/羊肉|lamb|\bcuu\b/g,'羊肉','thịt cừu'],
      ['seafood',/海鲜|鱼肉|鱼|虾|蟹|seafood|\b(?:hai san|tom)\b|\b(?:ca|cua)\b(?=\s+(?:chien|nuong|hap|rang|sot|hoi|ngu|loc|thu))|\b(?:an|thit|mon)\s+(?:ca|cua)\b(?!\s+(?:phe|quan|minh|toi|ban|hang))/g,'鱼虾或海鲜','cá hoặc hải sản']
    ];
    const proteinEvents=[];
    for(const [key,pattern,labelZh,labelVi] of proteinRules)for(const match of text.matchAll(pattern)) {
      const prefix=text.slice(Math.max(0,match.index-30),match.index),suffix=text.slice(match.index+match[0].length,match.index+match[0].length+8);
      proteinEvents.push({key,labelZh,labelVi,index:match.index,negative:negativeBefore(text,match.index)||/^\s*过敏/.test(suffix),explicit:/想吃|改成|换成|改吃|换|可以吃|muon an|doi sang|an duoc/.test(prefix)});
    }
    proteinEvents.sort((a,b)=>a.index-b.index);
    let protein=null;const avoidedProteins=new Set();
    for(const event of proteinEvents) {
      if(event.negative){avoidedProteins.add(event.key);if(protein===event.key)protein=null;}
      else {protein=event.key;if(event.explicit)avoidedProteins.delete(event.key);}
    }
    const noChicken=avoidedProteins.has('chicken');
    const chicken=protein==='chicken'&&!noChicken&&!vegetarian;
    if(protein&&protein!=='chicken'&&!vegetarian&&!avoidedProteins.has(protein)) {
      const rule=proteinRules.find(rule=>rule[0]===protein);
      unsupported.push(labels('protein-'+protein,rule[2],rule[3]));
    }

    const patterns=[['noodles',/河粉|\bpho\b/gi],['soup',/热汤|汤河粉|米线|喝汤|soup|nuoc dung|mon nuoc|\bbun\b|\bsup\b/gi],['mixed',/干拌|拌河粉|mixed|\btron\b/gi],['rice',/米饭|鸡肉饭|鸡饭|饭套餐|炒饭|rice|\bcom\b/gi],['bread',/法棍|面包|banh mi/gi],['coffee',/咖啡|美式|coffee|ca phe|americano|espresso/gi],['tea',/下午茶|奶茶|果茶|饮品|茶饮|饮料|柠檬茶|青柠茶|tea|\btra\b|do uong|nuoc uong/gi],['veggie',/素食|吃素|vegetarian|vegan|\bchay\b/gi]];
    let categories=[],excluded=[];
    for(const clause of clauses) {
      const desired=[],rejected=[];
      for(const [name,pattern] of patterns) {
        const match=[...clause.matchAll(pattern)].at(-1);if(!match)continue;
        if(negativeBefore(clause,match.index))rejected.push(name);else desired.push(name);
      }
      if(/不要汤|不喝汤|khong (?:an |uong )?(?:mon )?(?:nuoc|sup)/.test(clause))rejected.push('soup');
      if(desired.includes('noodles')&&!desired.includes('mixed')&&!/米线|\bbun\b/i.test(clause)) {
        const soup=desired.indexOf('soup');if(soup>=0)desired.splice(soup,1);
        desired.splice(desired.indexOf('noodles'),1);desired.push('pho');
      } else if(desired.some(name=>['soup','mixed'].includes(name))) {const n=desired.indexOf('noodles');if(n>=0)desired.splice(n,1);}
      if(desired.includes('soup')&&/米线|\bbun\b/i.test(clause)&&!/河粉|\bpho\b/i.test(clause)) {desired.splice(desired.indexOf('soup'),1);desired.push('bun');}
      if(desired.includes('coffee')&&!/或|或者|都可以|\bhoac\b|deu duoc/.test(clause)) {const tea=desired.indexOf('tea');if(tea>=0)desired.splice(tea,1);if(/黄油面包|banh mi bo/.test(clause)){const bread=desired.indexOf('bread');if(bread>=0)desired.splice(bread,1);}}
      if(desired.length){categories=desired;excluded=excluded.filter(name=>!desired.includes(name));}
      excluded=[...new Set([...excluded,...rejected])];categories=categories.filter(name=>!rejected.includes(name));
    }
    if(vegetarian)categories=['veggie'];else categories=categories.filter(name=>name!=='veggie');
    if(categories.some(key=>['coffee','tea'].includes(key))&&/改喝|换成.{0,6}(?:咖啡|茶)|改成.{0,6}(?:咖啡|茶)|doi sang.{0,16}(?:ca phe|tra)|muon uong/.test(text)) {
      for(let index=unsupported.length-1;index>=0;index--)if(unsupported[index].code.startsWith('protein-'))unsupported.splice(index,1);
    }
    const drinkRules=[
      ['milk-tea',/奶茶|milk tea|\btra sua\b/g,'奶茶','trà sữa'],
      ['black-coffee',/黑咖啡|美式|浓缩咖啡|black coffee|americano|espresso|\bca phe den\b/g,'黑咖啡或美式','cà phê đen'],
      ['lemon-tea',/柠檬茶|青柠茶|lemon tea|\btra chanh\b/g,null,null],
      ['milk-coffee',/拿铁|奶咖|炼乳咖啡|latte|\bca phe sua\b/g,null,null]
    ];
    const drinks=[];
    for(const [key,pattern,zh,vi] of drinkRules)for(const match of text.matchAll(pattern))if(!negativeBefore(text,match.index))drinks.push({key,index:match.index,zh,vi});
    drinks.sort((a,b)=>a.index-b.index);const drink=drinks.at(-1);
    if(drink?.zh&&(drink.key==='milk-tea'?categories.includes('tea'):categories.includes('coffee')))unsupported.push(labels(drink.key,drink.zh,drink.vi));
    const specificDishes=[
      ['butter-bread',/黄油面包|\bbanh mi bo\b/g,'单点黄油面包','bánh mì bơ riêng'],
      ['pizza',/披萨|比萨|\bpizza\b/g,'披萨','pizza'],
      ['sushi',/寿司|刺身|生鱼片|\bsushi\b|sashimi/g,'寿司或刺身','sushi hoặc sashimi'],
      ['burger',/汉堡|\bburger\b|hamburger/g,'汉堡','burger'],
      ['fried-chicken',/炸鸡|fried chicken|\bga (?:ran|chien)\b/g,'炸鸡','gà rán'],
      ['fried-rice',/炒饭|fried rice|\bcom (?:rang|chien)\b/g,'炒饭','cơm rang'],
      ['barbecue',/烧烤|烤串|barbecue|\bbbq\b/g,'烧烤','đồ nướng'],
      ['hotpot',/火锅|\blau\b/g,'火锅','lẩu'],
      ['pasta',/意面|意大利面|\bpasta\b/g,'意面','mì Ý'],
      ['dumplings',/饺子|包子|dumplings?|\bbanh bao\b/g,'饺子或包子','há cảo hoặc bánh bao']
    ];
    const specific=[];
    for(const [code,pattern,zh,vi] of specificDishes)for(const match of text.matchAll(pattern))if(!negativeBefore(text,match.index))specific.push({code,index:match.index,end:match.index+match[0].length,zh,vi});
    specific.sort((a,b)=>a.index-b.index);const dish=specific.at(-1);
    if(dish) {
      const changed=patterns.some(([,pattern])=>[...text.matchAll(pattern)].some(match=>match.index>=dish.end&&!negativeBefore(text,match.index)));
      if(!changed&&!(dish.code==='butter-bread'&&categories.includes('coffee')))unsupported.push(labels('dish-'+dish.code,dish.zh,dish.vi));
    }
    const latestFoodClause=[...clauses].reverse().find(clause=>/想吃|想喝|要吃|要喝|改吃|改喝|muon (?:an|uong)/.test(clause)||patterns.some(([,pattern])=>[...clause.matchAll(pattern)].some(match=>!negativeBefore(clause,match.index))));
    if(latestFoodClause&&!patterns.some(([,pattern])=>[...latestFoodClause.matchAll(pattern)].some(match=>!negativeBefore(latestFoodClause,match.index)))&&!/午餐|午饭|晚餐|晚饭|早饭|正餐|吃饭|东西|餐厅|饭店|mon gi|bua (?:trua|toi|sang)|an (?:trua|toi)|do (?:an|uong)|清淡|少油|不辣|少辣|微辣|清爽|吃饱|饱腹|it dau|it cay|khong cay/.test(latestFoodClause)&&!proteinRules.some(([,pattern])=>[...latestFoodClause.matchAll(pattern)].some(match=>!negativeBefore(latestFoodClause,match.index)))&&!specificDishes.some(([,pattern])=>[...latestFoodClause.matchAll(pattern)].length)) {
      unsupported.push(labels('unrecognized-dish','尚未确认的具体餐品','món cụ thể chưa xác định'));
    }
    const noDairy=latest(/不含奶|不要奶|不加奶|无奶|不含乳|无乳|khong (?:co |them |cho )?sua|dairy.free/gi,/可以加奶|正常加奶|要加奶|加回奶|co the them sua|them sua binh thuong/gi);
    const noSugar=latest(/无糖|零糖|不加糖|不要糖|不放糖|khong (?:them |cho )?duong|\b0\s*%?\s*duong/gi,/全糖|正常糖|少糖|低糖|it duong|duong binh thuong|100\s*%\s*duong/gi);
    if(categories.includes('coffee')&&(noDairy||noSugar))unsupported.push(labels(noDairy?'dairy-free-coffee':'sugar-free-coffee',noDairy?'不含奶的咖啡（现有餐品含炼乳）':'无糖咖啡（现有餐品含炼乳）',noDairy?'cà phê không sữa (món hiện có chứa sữa đặc)':'cà phê không đường (món hiện có chứa sữa đặc)'));
    const allergens=[['milk',/牛奶|奶制品|乳制品|乳糖|\bsua\b|milk|dairy/,'奶类','sữa'],['peanut',/花生|坚果|\blac\b|dau phong|peanut|nut/,'花生或坚果','lạc hoặc các loại hạt'],['gluten',/麸质|小麦|gluten|lua mi/,'麸质或小麦','gluten hoặc lúa mì'],['egg',/鸡蛋|蛋类|\btrung\b|egg/,'鸡蛋','trứng'],['seafood',/海鲜|虾|蟹|hai san|\btom\b|\bcua\b/,'海鲜','hải sản'],['soy',/大豆|豆制品|黄豆|豆腐|dau nanh|dau hu|soy/,'大豆或豆制品','đậu nành hoặc đậu hũ']];
    const allergies=new Map();
    for(const clause of clauses)if(/过敏|di ung|allerg/.test(clause)) {
      const found=allergens.filter(([,pattern])=>pattern.test(clause));
      const cancelled=/不过敏|没有.{0,8}过敏|khong (?:bi )?di ung|not allergic/.test(clause);
      if(found.length)for(const [code,,zh,vi] of found) {if(cancelled)allergies.delete(code);else allergies.set(code,labels(code,zh,vi));}
      else if(!cancelled&&!/鸡肉过敏|di ung.{0,10}\bga\b/.test(clause))allergies.set('unknown',labels('unknown','未说明的过敏原','chất gây dị ứng chưa nêu rõ'));
    }
    unverifiedAllergy.push(...allergies.values());

    // Hard delivery limits are filters. A separate, latest preference controls
    // ordering; "closest" and "fastest" must not share the same comparator.
    let maxDistance=null,maxEta=null;
    const numericLimit='('+numeral+'(?:[.,]\\d+)?)';
    for(const match of text.matchAll(new RegExp(numericLimit+'\\s*(公里|千米|km\\b|kilomet(?:er)?\\b|分钟|分鍾|phut\\b|minutes?\\b|min\\b)','g'))) {
      const raw=match[1],value=/^\d/.test(raw)?Number(raw.replace(',','.')):integer(raw);
      const before=text.slice(Math.max(0,match.index-18),match.index),after=text.slice(match.index+match[0].length,match.index+match[0].length+14);
      if(!/(?:不超过|不要超过|不能超过|不高于|最多|以内|控制在|trong|duoi|khong qua|within|under)/.test(before)&&!/^\s*(?:内|以内|以下|范围|送到|到达)/.test(after))continue;
      if(/公里|千米|km|kilomet/.test(match[2]))maxDistance=value;else maxEta=value;
    }
    let priority=null;
    const priorityRules=[['price',/便宜|最低|省钱|划算|总价|\bre\b|tiet kiem|loi hon|thap nhat|tong (?:tien|gia) thap/g],['distance',/最近|更近|就近|附近|离我近|\bgan\b|near(?:est)?/g],['speed',/最快|更快|送得快|快|赶时间|nhanh|kip gio/g]];
    const preferenceEvents=[];
    for(const [key,pattern] of priorityRules)for(const match of text.matchAll(pattern)) {
      const before=text.slice(Math.max(0,match.index-18),match.index);
      preferenceEvents.push({key,index:match.index,negative:/(?:不要求|不用|不必|无需|不要|不是|不)(?:.{0,6})$|khong (?:can|uu tien)(?:.{0,8})$/.test(before)});
    }
    preferenceEvents.sort((a,b)=>a.index-b.index);
    for(const event of preferenceEvents){if(event.negative){if(priority===event.key)priority=null;}else priority=event.key;}
    const openNowRequested=/现在营业|正在营业|还在营业|营业中|当前营业|dang mo cua|con mo cua|open now/.test(text);
    return {budget,quantity,people:people?.value??quantity,invalidQuantity,budgetExplicit,budgetPerPerson,vegetarian,noChicken,chicken:chicken&&!categories.some(name=>['coffee','tea'].includes(name)),protein,categories,excluded,unsupported,unverifiedAllergy,noDairy,noSugar,maxDistance,maxEta,priority,openNowRequested,
      fullMeal:/午餐|午饭|晚餐|晚饭|早饭|夜宵|正餐|吃饭|用餐|餐厅|饭店|quan an|an trua|an toi|bua trua|bua toi|an dem|bua chinh/.test(text)&&!categories.some(name=>['coffee','tea'].includes(name)),vegetables:/多(?:些)?蔬菜|加蔬菜|时蔬|rau cu|them rau/.test(text),
      cheap:priority==='price',close:priority==='distance'||priority==='speed',notes:/香菜|辣椒|忌口|过敏|allerg|rau mui|ngo ri|\bot\b|di ung|kieng/i.test(text)};
  }
  const categoryKeys={pho:['pho'],bun:['bun'],noodles:['pho','mixed'],soup:['pho','bun'],mixed:['mixed'],rice:['rice','veggie'],bread:['banh'],coffee:['coffee'],tea:['tea'],veggie:['veggie']};
  function offerFor(store,key,request=activeRequest) {
    return window.wansoOffers.calculate(store,key,criteria(request).quantity);
  }
  const bestOffer = (store,request='') => Object.keys(store.platforms).map(key=>[key,offerFor(store,key,request)]).sort((a,b)=>a[1].total-b[1].total)[0];
  function comparisonFor(store,request='') {
    const ranked=Object.keys(store.platforms).map(key=>[key,offerFor(store,key,request)]).sort((a,b)=>a[1].total-b[1].total);
    const [winnerKey,winner]=ranked[0],other=ranked[1][1];
    const differences=[
      ['price','Giá món',other.price-winner.price,'thấp hơn','cao hơn'],
      ['merchant','Giảm từ quán',winner.merchantDiscount-other.merchantDiscount,'nhiều hơn','ít hơn'],
      ['coupon','Mã ưu đãi',winner.couponDiscount-other.couponDiscount,'giảm nhiều hơn','giảm ít hơn'],
      ['delivery','Phí giao hàng',other.netDeliveryFee-winner.netDeliveryFee,'thấp hơn','cao hơn']
    ].map(([key,label,amount,positive,negative])=>({key,label,amount,text:window.wansoI18n?.chinese
      ? amount ? `${t(label)}${['merchant','coupon'].includes(key)?amount>0?'多减':'少减':amount>0?'少付':'多付'} ${money(Math.abs(amount))}` : `${t(label)}相同`
      : amount?`${label} ${amount>0?positive:negative} ${money(Math.abs(amount))}`:`${label} bằng nhau`}));
    return {winnerKey,winner,other,differences,saving:other.total-winner.total};
  }
  function calculationText(offer) {
    return [`Tiền món ${money(offer.price)}`,...(offer.merchantDiscount?[`− giảm từ quán ${money(offer.merchantDiscount)}`]:[]),...(offer.couponDiscount?[`− mã ưu đãi ${money(offer.couponDiscount)}`]:[]),`＋ giao hàng ${money(offer.originalFee)}`,...(offer.deliveryDiscount?[`− giảm phí giao ${money(offer.deliveryDiscount)}`]:[]),`＝ ${money(offer.total)}`].join(' ');
  }
  function foodMatches(store,conditions) {
    if(conditions.invalidQuantity||conditions.unsupported.length||conditions.unverifiedAllergy.length)return false;
    if(conditions.vegetarian&&!store.vegetarian)return false;
    if(conditions.fullMeal&&['coffee','tea'].includes(store.key))return false;
    if(conditions.chicken&&!['pho','mixed','rice','banh','bun'].includes(store.key))return false;
    if(conditions.noChicken&&['pho','mixed','rice','banh','bun'].includes(store.key))return false;
    if(conditions.noDairy&&['coffee','tea'].includes(store.key))return false;
    if(conditions.excluded.some(name=>categoryKeys[name]?.includes(store.key)))return false;
    return !conditions.categories.length||conditions.categories.some(name=>categoryKeys[name]?.includes(store.key));
  }
  function matchingStores(request) {
    const conditions=criteria(request),totals=new Map();
    const candidates=catalogForLocation().filter(store=>{
      if(!foodMatches(store,conditions))return false;
      if(conditions.maxDistance!==null&&store.distance>conditions.maxDistance)return false;
      if(conditions.maxEta!==null&&store.eta>conditions.maxEta)return false;
      if(conditions.openNowRequested&&window.wansoHours?.status(store).state!=='open')return false;
      const total=Math.min(...Object.keys(store.platforms).map(key=>window.wansoOffers.summary(store,key,conditions.quantity).total));
      if(total>conditions.budget)return false;
      totals.set(store.id,total);return true;
    });
    candidates.sort((a,b)=> {
      const price=totals.get(a.id)-totals.get(b.id);
      if(conditions.priority==='price')return price||a.distance-b.distance||a.eta-b.eta;
      if(conditions.priority==='distance')return a.distance-b.distance||a.eta-b.eta||price;
      if(conditions.priority==='speed')return a.eta-b.eta||a.distance-b.distance||price;
      const vegScore=Number(conditions.vegetables&&['rice','veggie'].includes(b.key))-Number(conditions.vegetables&&['rice','veggie'].includes(a.key));
      if(vegScore)return vegScore;
      const local=Number(b.district===location.district)-Number(a.district===location.district);
      return local||price||b.rating-a.rating;
    });
    return {candidates,conditions};
  }
  function selectedStores({limit=5,query:request=query,surface='search',preferredIds=[],excludedScenes=[]}={}) {
    const {candidates}=matchingStores(request);
    // Keep Explore's food/price rules, but avoid photographs already shown on another surface when possible.
    let eligible=candidates;
    if(surface.startsWith('explore:')) {
      const photos=candidates.filter(store=>store.imageKind==='photo');
      eligible=[...photos.filter(store=>!imageLastSeen.has(photoScene(store))),...photos.filter(store=>imageLastSeen.has(photoScene(store)))];
    }
    return variedStores(eligible,{limit,key:surface+':'+request+':'+limit,excludedScenes,preferredIds,preserveOrder:true});
  }

  function picture(store,className='') {
    return window.wansoMedia.image(store.image,{className,alt:store.imageAlt||store.dishZh+' · Ảnh món ăn',width:220,height:112});
  }
  function platformBadge(key) {
    const badge=element('span','rich-platform-badge',key==='grab'?'G':'S');
    badge.dataset.platform=key;
    badge.title=key==='grab'?'GrabFood':'ShopeeFood';
    return badge;
  }
  function homeCard(store,open,route) {
    const card=button('','ios-home-restaurant rich-home-card',()=>open?open('catalogStore',store.id):route('store-first'),'Xem '+store.name);
    card.dataset.storeId=store.id;
    const cover=element('div','rich-pick-cover');
    cover.append(picture(store),element('span','rich-ai-pick','✦ AI GỢI Ý'));
    const details=element('div','ios-home-store-info');
    const tags=element('div','rich-tags');
    store.tags.forEach(tag=>tags.append(element('span','',tag)));
    const offer=bestOffer(store)[1];
    const platforms=element('div','rich-home-platforms');
    platforms.append(platformBadge('grab'),platformBadge('shopee'),element('span','','Hai nền tảng'));
    details.append(element('strong','',store.name),element('span','rich-category',store.category),tags,
      element('span','rich-pick-stats',`★ ${store.rating.toLocaleString(window.wansoI18n?.locale||'vi-VN',{minimumFractionDigits:1})} (${store.reviewCount.toLocaleString(window.wansoI18n?.locale||'vi-VN')}) · ${store.distance.toLocaleString(window.wansoI18n?.locale||'vi-VN',{minimumFractionDigits:1})} km`),
      element('span','rich-delivery',`🛵 ${offer.netDeliveryFee?'Phí giao '+money(offer.netDeliveryFee):'Miễn phí giao hàng'} · Khoảng ${store.eta} phút`),platforms);
    card.append(cover,details);
    return card;
  }
  function paintFeatured(rail) {
    const list=catalogForLocation();
    const candidates=[...list.slice(featuredOffset),...list.slice(0,featuredOffset)];
    const picked=variedStores(candidates,{key:'home:'+featuredOffset,limit:5});
    rail.replaceChildren(...picked.map(store=>homeCard(store,rail.openStore,rail.routeStore)));
    rail.scrollLeft=0;
    rail.dataset.batch=String(Math.floor(featuredOffset/5)+1);
  }
  function homeRestaurants(route,open) {
    const rail=element('div','ios-carousel ios-home-carousel rich-home-rail');
    rail.tabIndex=0; rail.setAttribute('aria-label',t('Wanso tuyển chọn, 5 quán trên hai nền tảng. Vuốt ngang để xem.'));
    rail.routeStore=route;rail.openStore=open;
    featuredRails.add(rail);paintFeatured(rail);
    return rail;
  }
  function refreshFeatured() {
    featuredOffset=(featuredOffset+5)%catalogForLocation().length;
    for (const rail of featuredRails) {
      if(rail.isConnected) paintFeatured(rail);
      else featuredRails.delete(rail);
    }
    return Math.floor(featuredOffset/5)+1;
  }
  function restaurantCard(store,route,open,request,showPhoto=true) {
    const shell=element('article','ios-recommendation rich-recommendation');
    shell.dataset.storeId=store.id;
    const card=element('div','ios-restaurant rich-restaurant');
    if(!showPhoto)card.classList.add('rich-restaurant--text-only');
    shell.dataset.photoState=showPhoto?'shown':'omitted';
    const main=button('','ios-restaurant-main',()=>open('catalogStore',{id:store.id,request}),'Xem thực đơn '+store.name);
    const photo=element('div','ios-restaurant-photo');
    if(showPhoto)photo.append(picture(store),element('span','ios-rating','⭐ '+store.rating.toLocaleString(window.wansoI18n?.locale||'vi-VN',{minimumFractionDigits:1})));
    const info=element('div','ios-restaurant-info');
    const tags=element('div','rich-tags');
    tags.append(element('span','rich-smart','✨ Gợi ý phù hợp'),element('span','','💰 Trong ngân sách'),element('span','',store.tags[0]));
    const stats=element('dl','ios-restaurant-stats');
    const cheapest=bestOffer(store,request);
    for(const [name,value] of [['Tiền món',money(cheapest[1].price)],['Phí giao',money(cheapest[1].netDeliveryFee)],['Khoảng cách',store.distance.toLocaleString(window.wansoI18n?.locale||'vi-VN',{minimumFractionDigits:1})+'km']]) {
      const term=element('div');term.append(element('dt','',name),element('dd','',value));stats.append(term);
    }
    info.append(element('strong','ios-restaurant-name',store.name),tags,element('span','ios-sample','✦ '+store.dishZh),stats);
    if(showPhoto)main.append(photo);
    main.append(info);
    const offers=element('div','rich-offers');
    for(const key of Object.keys(store.platforms)) {
      const offer=offerFor(store,key,request);
      const row=button('','rich-offer',()=>open('catalogOrder',{id:store.id,platform:key,request}),store.name+' · '+offer.name+' · Đặt món');
      row.dataset.platform=key;
      row.append(platformBadge(key),element('span','',offer.name),element('strong','',money(offer.total)),element('b','','→'));
      offers.append(row);
    }
    card.append(main,element('small','rich-total-label',`${criteria(request).quantity} phần · Đã gồm giao hàng và ưu đãi`),offers);
    const reason=element('div','ios-card-reason rich-card-reason');
    const comparison=comparisonFor(store,request);
    const reasonText=window.wansoI18n?.chinese
      ? `${recommendationReason(store,request)}

💰 ${cheapest[1].name} 到手价 ${money(cheapest[1].total)}。${comparison.saving?comparison.differences.filter(item=>item.amount).map(item=>item.text).join('；')+'，合计省 '+money(comparison.saving)+'。':'两平台到手价相同，可结合预计送达时间与账号权益选择。'}
${cheapest[1].couponDiscount?'🎟️ '+t(cheapest[1].couponTerms):'本单没有额外可用平台券，已按满足条件的活动计算总价。'}`
      : recommendationReason(store,request)+`\n\n💰 Tổng trên ${cheapest[1].name}: ${money(cheapest[1].total)}. `+(comparison.saving?`${comparison.differences.filter(item=>item.amount).map(item=>item.text).join('; ')}. Tổng cộng tiết kiệm ${money(comparison.saving)}.`:'Hai nền tảng có cùng tổng tiền. Bạn có thể cân nhắc thời gian giao dự kiến và quyền lợi tài khoản của mình.')+`\n${cheapest[1].couponDiscount?'🎟️ '+cheapest[1].couponTerms:'Đơn này không có mã nền tảng đủ điều kiện; các ưu đãi phù hợp đã được tính vào tổng.'}`;
    reason.append(element('span','','✨'),element('p','',reasonText));
    shell.append(card,reason);
    return shell;
  }

  function stepPanel(parent,done,{compact=false,request=query,onCancel}={}) {
    const stages=[['Hiểu nhu cầu của bạn','Ghi nhận món, ngân sách và món cần tránh'],['Xác định cách tìm','Dựa trên thành phố và điều kiện của bạn'],['Tìm trên hai nền tảng','Đối chiếu GrabFood và ShopeeFood'],['Sắp xếp lựa chọn','So độ phù hợp, tổng tiền và khoảng cách'],['Tổng hợp gợi ý','Nêu rõ món nên chọn và lý do'],['Sắp xong rồi','Kiểm tra phép tính và bước tiếp theo']];
    const panel=element('section','rich-processing'+(compact?' rich-processing-compact':''));
    panel.setAttribute('role','status');panel.setAttribute('aria-live','polite');
    const heading=element('h2','','Wanso đang chọn món cho bạn');
    const caption=element('p','rich-processing-query',request);
    const progress=element('div','rich-progress');const fill=element('span');progress.append(fill);
    const list=element('ol','rich-step-list');
    const rows=stages.map(([label,hint])=>{
      const item=element('li');item.dataset.state='pending';
      const marker=element('span','rich-step-marker','·');const copy=element('div');copy.append(element('strong','',label),element('small','',hint));
      item.append(marker,copy);list.append(item);return item;
    });
    panel.append(heading,caption,progress,list);
    parent.append(panel);
    let step=0,timer;
    const advance=()=>{
      if(!panel.isConnected) {panel.remove();onCancel?.();return;}
      rows.forEach((row,index)=>{
        row.dataset.state=index<step?'done':index===step?'active':'pending';
        row.querySelector('.rich-step-marker').textContent=t(index<step?'✓':index===step?'':'·');
      });
      fill.style.transform=`scaleX(${Math.min(step/6,.88)})`;
      if(step===stages.length) {fill.style.transform='scaleX(1)';timer=setTimeout(()=>{if(panel.isConnected)done?.(panel);},120);return;}
      step+=1;
      timer=setTimeout(advance,reducedMotion()?170:480);
    };
    requestAnimationFrame(advance);
    return ()=>{clearTimeout(timer);panel.remove();};
  }
  function mountProgress(layer,done) {
    layer.querySelector('.rich-processing-screen')?.remove();
    const scroller=element('section','phone-scroll rich-processing-screen');
    scroller.tabIndex=0;scroller.setAttribute('aria-label',t('Các bước tìm món phù hợp'));layer.append(scroller);
    return stepPanel(scroller,done);
  }
  function requestSummary(request) {
    const c=criteria(request),zh=window.wansoI18n?.chinese;
    const notes=window.wansoReplyCards.tasteNotes(request);
    const budget=c.budgetExplicit
      ? zh?`总预算 ${money(c.budget)}，包含配送${c.budgetPerPerson?'（按人均预算合计）':''}`:`Tổng ngân sách ${money(c.budget)}, gồm phí giao${c.budgetPerPerson?' (cộng ngân sách mỗi người)':''}`
      : zh?`尚未指定预算，先按总额 ${money(c.budget)} 筛选，可随时修改`:`Bạn chưa đặt ngân sách; tạm lọc theo tổng ${money(c.budget)}, có thể đổi bất cứ lúc nào`;
    const limits=[c.maxDistance!=null?(zh?`距离不超过 ${c.maxDistance} 公里`:`Cách tối đa ${c.maxDistance} km`):'',c.maxEta!=null?(zh?`预计送达不超过 ${c.maxEta} 分钟`:`Dự kiến giao trong ${c.maxEta} phút`):''].filter(Boolean);
    return (zh?`${t(location.label)} · ${c.quantity} 份。${budget}。`:`${location.label} · ${c.quantity} phần. ${budget}. `)
      +(limits.length?limits.join(zh?'；':'; ')+(zh?'。':'. '):'')
      +(notes.length?(zh?`口味备注：${notes.join('、')}；需要店家按备注确认。`:`Ghi chú khẩu vị: ${notes.join(', ')}; cần quán xác nhận khi đặt.`):'');
  }
  function recommendationReason(store,request) {
    const c=criteria(request),zh=window.wansoI18n?.chinese,offer=bestOffer(store,request)[1];
    const facts={
      pho:['🍜 鸡腿汤河粉：鸡腿肉、河粉和热汤，适合想吃汤粉的这餐。清淡可备注少盐、辣椒另放。','🍜 Phở gà đùi gồm thịt đùi gà, bánh phở và nước dùng nóng. Muốn thanh đạm, ghi ít muối và ớt riêng.'],
      mixed:['🥢 鸡肉拌河粉：河粉拌酱汁，适合想吃干拌、不喝汤的时候。酱汁可备注另放，方便自己调整用量。','🥢 Phở trộn gà dùng sốt thay vì nước dùng, hợp khi muốn món khô. Có thể ghi sốt riêng để tự điều chỉnh lượng dùng.'],
      rice:['🍚 白切鸡饭：一份包含鸡肉、米饭和配菜，适合作为正餐。酱料可备注另放，方便按自己的口味添加。','🍚 Cơm gà luộc gồm gà, cơm và rau ăn kèm cho một bữa chính. Ghi sốt riêng nếu muốn tự điều chỉnh vị.'],
      banh:['🥖 鸡肉法棍：鸡肉、面包和蔬菜夹馅，方便携带。份量比米饭套餐轻；如果饭量较大，加菜后的费用需要重新计算。','🥖 Bánh mì gà có thịt gà và rau trong bánh mì, dễ mang theo. Phần ăn nhẹ hơn suất cơm; nếu thêm món, cần tính lại tổng tiền.'],
      veggie:['🥬 豆腐蔬菜饭：以豆腐、米饭和蔬菜为主，适合寻找植物食材正餐。可以备注少油、酱料另放。','🥬 Cơm đậu hũ rau củ dùng đậu hũ, cơm và rau cho bữa chính. Có thể ghi ít dầu và sốt riêng.'],
      coffee:['☕ 炼乳咖啡配黄油面包：这是饮品加小食的套餐，含奶和咖啡因。少糖可备注减少炼乳。','☕ Cà phê sữa kèm bánh mì bơ là combo đồ uống và món nhẹ, có sữa và caffeine. Giảm sữa đặc giúp bớt ngọt.'],
      tea:['🍋 青柠茶配燕麦饼干：适合茶饮和小食需求。茶可备注甜度、冰量；饼干配料需单独核对。','🍋 Trà chanh kèm bánh yến mạch dành cho đồ uống và món nhẹ. Ghi đường và đá cho trà; kiểm tra riêng thành phần bánh.'],
      bun:['🍲 鸡肉香菇米线：细米线、鸡肉、香菇和热汤，适合想换成米线口感的正餐。香草和辣椒可备注另放。','🍲 Bún gà nấm gồm bún sợi nhỏ, gà, nấm và nước dùng nóng. Có thể ghi rau thơm và ớt riêng.']
    };
    const fact=facts[store.key]?.[zh?0:1]||t(store.description);
    const remainder=c.budget-offer.total;
    const fit=zh?`按本次 ${c.quantity} 份计算，${offer.name} 含配送 ${money(offer.total)}${remainder>=0?'，比总预算低 '+money(remainder):'，超出总预算 '+money(-remainder)}。约 ${store.distance.toFixed(1)} 公里，预计 ${store.eta} 分钟送达。`:`Với ${c.quantity} phần, tổng trên ${offer.name} là ${money(offer.total)} gồm phí giao${remainder>=0?', thấp hơn ngân sách '+money(remainder):', vượt ngân sách '+money(-remainder)}. Cách khoảng ${store.distance.toFixed(1)} km, dự kiến ${store.eta} phút.`;
    return fact+'\n'+fit;
  }
  function emptyReply(request) {
    const c=criteria(request),zh=window.wansoI18n?.chinese;
    const labels=items=>(items||[]).map(item=>item[zh?'labelZh':'labelVi']).join(zh?'、':', ');
    if(c.invalidQuantity)return zh?`请先确认用餐份数\n请提供 1–99 之间的整数份数，我不会把小数或超出范围的人数自动改小。请确认这单实际需要多少份。`:`Cần xác nhận số phần\nCần số phần là số nguyên từ 1 đến 99. Mình không tự làm tròn hay giảm số người; hãy xác nhận số phần thực tế.`;
    if(c.unverifiedAllergy?.length)return zh?`🔎 这项忌口需要先核实\n你提到${labels(c.unverifiedAllergy)}。当前菜单没有足够的成分和共用加工信息，不能据此确认餐品适合你，因此先不自动推荐。\n\n保留的选餐条件\n${requestSummary(request)}\n\n下一步\n请先向店家核对相关原料和加工方式；确认可选的餐厅后，再比较同一菜品的两平台费用。`:`🔎 Cần xác nhận yêu cầu dị ứng\nBạn đã nêu ${labels(c.unverifiedAllergy)}. Thông tin thành phần và chế biến dùng chung chưa đủ để xác nhận món phù hợp, nên mình chưa tự chọn quán.\n\nCác điều kiện được giữ\n${requestSummary(request)}\n\nBước tiếp theo\nHãy xác nhận nguyên liệu và cách chế biến với quán. Sau khi xác định quán phù hợp, có thể so chi phí cùng món trên hai nền tảng.`;
    const unsupported=labels(c.unsupported);
    return zh?`🔎 这次没有直接匹配的餐品\n${unsupported?`当前可直接比较的餐品中，没有满足“${unsupported}”的餐品。我不会用另一种肉类、饮品或套餐代替。`:'当前候选中，没有同时满足这次菜品、总预算和距离／送达限制的餐品。'}\n\n已保留你的条件\n${requestSummary(request)}\n\n怎样继续\n${unsupported?'可以明确告诉我是否接受鸡肉河粉、白切鸡饭、豆腐蔬菜饭或青柠茶等其他菜品；同意更换前，不会替你选。':'可以只调整一项条件，例如预算或送达时间，再重新查找。原来的菜品和忌口会保留。'}`:`🔎 Chưa có món khớp yêu cầu\n${unsupported?`Các món hiện có báo giá để so sánh chưa đáp ứng “${unsupported}”. Mình không tự thay loại thịt, đồ uống hay combo khác.`:'Chưa có món đồng thời đáp ứng loại món, tổng ngân sách và giới hạn khoảng cách/thời gian giao.'}\n\nGiữ nguyên điều kiện\n${requestSummary(request)}\n\nBạn có thể tiếp tục\n${unsupported?'Hãy cho biết nếu bạn chấp nhận đổi sang phở gà, cơm gà, cơm đậu hũ rau củ hoặc trà chanh. Mình chỉ đổi khi bạn đồng ý.':'Có thể chỉnh một điều kiện như ngân sách hoặc thời gian giao rồi tìm lại. Loại món và yêu cầu kiêng vẫn được giữ.'}`;
  }
  function replyTextZh(request,stores) {
    if(!stores.length)return emptyReply(request);
    const c=criteria(request),first=stores[0],result=comparisonFor(first,request),offer=result.winner;
    const order=c.priority==='speed'?'优先看预计送达较快的候选':c.priority==='distance'?'优先看距离较近的候选':c.priority==='price'?'优先看含配送总额较低的候选':'从满足条件的候选中比较菜品、到手价与送达信息';
    const alternatives=stores.slice(1,3).map((store,index)=>`${index+2}. ${t(store.name)} · ${t(store.dish)}\n${bestOffer(store,request)[1].name} 含配送 ${money(bestOffer(store,request)[1].total)}；约 ${store.distance.toFixed(1)} 公里，预计 ${store.eta} 分钟。`).join('\n');
    const equation=`餐品 ${money(offer.price)}${offer.merchantDiscount?' − 店铺折扣 '+money(offer.merchantDiscount):''}${offer.couponDiscount?' − 平台券 '+money(offer.couponDiscount):''} ＋ 配送 ${money(offer.originalFee)}${offer.deliveryDiscount?' − 配送优惠 '+money(offer.deliveryDiscount):''} ＝ ${money(offer.total)}`;
    return `🍽️ 先核对这次的要求\n${requestSummary(request)}\n${order}。这轮列出 ${stores.length} 家，每张卡对应具体餐品和同份量报价。\n\n🎯 可以先看这家\n${t(first.name)} · ${t(first.dish)}\n${recommendationReason(first,request)}${alternatives?'\n\n📍 '+(stores.length>2?'再看两家候选':'再看另一家候选')+'\n'+alternatives:''}\n\n💰 首推这家，费用怎么算\n下面仅计算${t(first.name)}的 ${c.quantity} 份${t(first.dish)}，不代表所有店都在同一个平台更便宜。\n${equation}。${result.saving?`${offer.name} 比 ${result.other.name} 少付 ${money(result.saving)}。`:'两平台最终实付相同，无需只因价格切换平台。'}${offer.couponDiscount?'用券条件：'+t(offer.couponTerms)+'。':'本单没有使用平台券。'}\n\n👇 继续选餐\n左右滑动查看其余候选；对某家感兴趣，可以打开店铺看菜单。下方“继续问”会比较首推店的两个平台，确认店铺后还可以调整份数和口味。`;
  }
  function replyText(request,stores) {
    if(window.wansoI18n?.chinese)return replyTextZh(request,stores);
    if(!stores.length)return emptyReply(request);
    const c=criteria(request),first=stores[0],result=comparisonFor(first,request),offer=result.winner;
    const order=c.priority==='speed'?'Ưu tiên thời gian giao dự kiến ngắn hơn':c.priority==='distance'?'Ưu tiên khoảng cách gần hơn':c.priority==='price'?'Ưu tiên tổng tiền gồm giao hàng thấp hơn':'Đối chiếu món, tổng tiền và thông tin giao hàng trong nhóm phù hợp';
    const alternatives=stores.slice(1,3).map((store,index)=>`${index+2}. ${store.name} · ${store.dish}\n${money(bestOffer(store,request)[1].total)} trên ${bestOffer(store,request)[1].name}, gồm phí giao; khoảng ${store.distance.toFixed(1)} km, dự kiến ${store.eta} phút.`).join('\n');
    return `🍽️ Kiểm tra yêu cầu bữa này\n${requestSummary(request)}\n${order}. Có ${stores.length} quán trong lượt này; mỗi thẻ ghi rõ món và chi phí cùng số phần.\n\n🎯 Có thể xem quán này trước\n${first.name} · ${first.dish}\n${recommendationReason(first,request)}${alternatives?'\n\n📍 '+(stores.length>2?'Hai lựa chọn khác':'Một lựa chọn khác')+'\n'+alternatives:''}\n\n💰 Chi phí của quán đầu tiên\nChỉ tính ${c.quantity} phần ${first.dish} tại ${first.name}; nền tảng rẻ hơn có thể khác ở quán khác.\n${calculationText(offer)}. ${result.saving?`${offer.name} thấp hơn ${result.other.name} ${money(result.saving)}.`:'Hai nền tảng có cùng tổng tiền; không cần đổi chỉ vì giá.'} ${offer.couponDiscount?'Điều kiện mã: '+offer.couponTerms+'.':'Đơn này không áp dụng mã nền tảng.'}\n\n👇 Chọn tiếp thế nào?\nVuốt ngang xem các quán còn lại hoặc mở quán để xem thực đơn. “Hỏi tiếp” bên dưới so hai nền tảng của quán đầu tiên; khi đã chọn quán, bạn vẫn có thể đổi số phần và khẩu vị.`;
  }
  function answerContent(text) {
    const message=element('div','ios-assistant-message');
    for(const block of text.split('\n\n')) {
      const paragraph=element('section','rich-answer-section');
      const [heading,...body]=block.split('\n');
      if(body.length) paragraph.append(element('strong','rich-answer-heading',heading),element('p','',body.join('\n')));
      else paragraph.append(element('p','',heading));
      message.append(paragraph);
    }
    return message;
  }
  function restaurantReferences(prompt,stores) {
    const text=normalizeQuery(prompt)
      .replace(/第([一二三四五六七八九十]|\d+)(?=[、，,和及])/g,'第$1家')
      .replace(/\b(va|voi) thu (mot|nhat|hai|ba|bon|nam|sau|bay|tam|chin|muoi|\d+)\b/g,'$1 quan thu $2');
    const includesName=name=>{
      const value=normalizeQuery(name);let at=text.indexOf(value);
      while(at>=0){if(!/^\s*\d/.test(text.slice(at+value.length)))return true;at=text.indexOf(value,at+1);}
      return false;
    };
    const matches=store=>includesName(store.name)||includesName(t(store.name));
    const named=stores.filter(matches);
    if(named.length)return {stores:named,invalid:false};
    const ordinals=[...text.matchAll(/第\s*([一二三四五六七八九十]|\d+)\s*家|quan\s*(?:thu\s*)?(mot|nhat|hai|ba|bon|nam|sau|bay|tam|chin|muoi|\d+)\b(?!\s*(?:phan|suat|nguoi)\b)/g)];
    if(ordinals.length) {
      const numbers={一:1,二:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10,mot:1,nhat:1,hai:2,ba:3,bon:4,nam:5,sau:6,bay:7,tam:8,chin:9,muoi:10};
      const indexes=ordinals.map(match=>(numbers[match[1]||match[2]]||Number(match[1]||match[2]))-1);
      return {stores:[...new Set(indexes)].map(index=>stores[index]).filter(Boolean),invalid:indexes.some(index=>!stores[index])};
    }
    const global=catalogForLocation().find(matches);
    return {stores:global?[global]:[],invalid:false};
  }
  function contextualText(kind,stores,request,prompt='') {
    const zh=window.wansoI18n?.chinese,c=criteria(request),store=stores[0];
    const notes=window.wansoReplyCards.tasteNotes(request);
    if(kind==='refine')return zh
      ? `👌 已更新这次用餐要求\n按 ${c.quantity} 份、含配送预算 ${money(c.budget)} 继续考虑。${notes.length?'口味保留：'+notes.join('、')+'。':''}当前还没有选定某一家店，我会保留上面的候选，不替你跳到某个平台。\n\n接下来可以怎么选？\n告诉我“选第几家”，再比较那家店的两平台费用；或问“这些店哪家最便宜”，一起核算新的总价。`
      : `👌 Đã cập nhật yêu cầu bữa ăn\nTiếp tục tính ${c.quantity} phần, ngân sách ${money(c.budget)} gồm giao hàng. ${notes.length?'Khẩu vị: '+notes.join(', ')+'. ':''}Bạn chưa chọn một quán cụ thể, nên mình giữ các quán phía trên và chưa chọn nền tảng thay bạn.\n\nBạn muốn chọn tiếp thế nào?\nNói “chọn quán thứ mấy” để so hai nền tảng cho đúng quán, hoặc hỏi “quán nào có tổng giá thấp nhất” để tính lại cả danh sách.`;
    if(!store)return replyText(request,stores);
    if(kind==='platforms')return zh
      ? `💰 逐家看，在哪个平台下单更省\n这 ${stores.length} 家都按 ${c.quantity} 份计算，分别对照 GrabFood 和 ShopeeFood 的适用优惠与配送费。每一行都是同一家店、同一道菜的比较；较便宜的平台可能因店铺和优惠门槛而不同。`
      : `💰 Nên đặt mỗi quán trên nền tảng nào?\nTính ${c.quantity} phần cho từng quán trong ${stores.length} quán, đối chiếu ưu đãi và phí giao của GrabFood với ShopeeFood. Mỗi dòng so cùng quán, cùng món; nền tảng rẻ hơn có thể thay đổi theo quán và điều kiện dùng mã.`;
    if(kind==='ranking') {
      const affordable=stores.filter(store=>bestOffer(store,request)[1].total<=c.budget).length;
      const budgetNote=affordable===0?(zh?`这几家目前都超过 ${money(c.budget)} 的预算；这里保留原候选供你比较，也可以继续要求重新找预算内的店。`:`Các quán này đều vượt ngân sách ${money(c.budget)}. Mình giữ danh sách để bạn đối chiếu; bạn có thể yêu cầu tìm quán khác trong ngân sách.`):zh?`其中 ${affordable} 家在 ${money(c.budget)} 的预算内。`:`Có ${affordable} quán trong ngân sách ${money(c.budget)}.`;
      return zh
        ? `💰 这几家里，${t(store.name)}的到手价最低\n每家都按 ${c.quantity} 份计算，先核算两个平台的店铺优惠、平台券和配送费，再按最低到手价排序。${budgetNote}不同店的菜品与份量可能不同，价格最低只是一个参考。`
        : `💰 So ${stores.length} quán trong cùng danh sách\nTính ${c.quantity} phần mỗi quán, gồm giảm của quán, mã nền tảng và phí giao; xếp theo tổng thấp nhất của hai nền tảng. ${budgetNote} Món và khẩu phần giữa các quán có thể khác nhau, nên giá thấp nhất chỉ là một tiêu chí.`;
    }
    const result=comparisonFor(store,request),over=result.winner.total-c.budget;
    const unmet=[c.maxDistance!=null&&store.distance>c.maxDistance?(zh?`约 ${store.distance.toFixed(1)} 公里，超过 ${c.maxDistance} 公里的限制`:`cách ${store.distance.toFixed(1)} km, vượt giới hạn ${c.maxDistance} km`):'',c.maxEta!=null&&store.eta>c.maxEta?(zh?`预计 ${store.eta} 分钟送达，超过 ${c.maxEta} 分钟的限制`:`dự kiến giao ${store.eta} phút, vượt giới hạn ${c.maxEta} phút`):''].filter(Boolean);
    const limitNote=unmet.length?(zh?`注意：这家${unmet.join('；')}，不符合你新加的配送条件。`:`Lưu ý: quán này ${unmet.join('; ')}, chưa đáp ứng điều kiện giao hàng mới. `):'';
    const noteText=(notes.length?(zh?`口味备注仍保留：${notes.join('、')}，需要店家确认。`:`Ghi chú khẩu vị được giữ: ${notes.join(', ')}; cần quán xác nhận. `):'')+limitNote;
    const budget=zh
      ? over>0?`这单超出预算 ${money(over)}，我保留你指定的店铺如实比较。可以减少份数、调整预算，或再找其他店。`:`含配送后，预算还余 ${money(-over)}。`
      : over>0?`Đơn này vượt ngân sách ${money(over)}. Mình vẫn so đúng quán bạn chọn; có thể giảm số phần, điều chỉnh ngân sách hoặc tìm quán khác.`:`Sau phí giao, còn dư ${money(-over)} trong ngân sách.`;
    const couponQuestion=/优惠券|券.{0,10}(?:用|满|减)|满.{0,16}减|ma giam|dung ma/.test(normalizeQuery(prompt));
    const couponNote=couponQuestion?(zh?'\n\n🎟️ 这张券是否计入？\n当前仅计入下方“费用与用券明细”列出的适用优惠。你提到的其他券需要核对账户是否可用、店铺范围及叠加规则，不能直接把优惠额再减一次；券门槛也不会改变你原来的预算。':'\n\n🎟️ Mã này đã được tính chưa?\nHiện chỉ tính ưu đãi đủ điều kiện trong “Chi tiết phí & mã giảm” bên dưới. Mã khác bạn nhắc đến cần kiểm tra tài khoản, phạm vi quán và quy tắc cộng dồn; chưa thể trừ thêm một lần. Mức dùng mã không thay đổi ngân sách của bạn.') : '';
    if(kind==='compare')return zh
      ? `💰 ${result.saving?'这单 '+result.winner.name+' 的费用更低，少付 '+money(result.saving):'这单两平台实付相同'}\n比较${t(store.name)}的${t(store.dishZh)}，共 ${c.quantity} 份。优惠门槛、封顶金额和配送减免均按这单计算，下面可以展开每项费用。${noteText}${budget}${couponNote}`
      : `💰 ${result.saving?'Tổng tiền trên '+result.winner.name+' thấp hơn '+money(result.saving):'Hai nền tảng có cùng tổng tiền cho đơn này'}\nSo ${store.dishZh} tại ${store.name}, ${c.quantity} phần. Tính mức dùng mã, giới hạn giảm và ưu đãi giao hàng theo đúng đơn này; có thể mở từng khoản phí bên dưới. ${noteText}${budget}${couponNote}`;
    const order=window.wansoReplyCards.orderChoice({store,request});
    const selected=order.platform?offerFor(store,order.platform,request):result.winner;
    const selectedOver=selected.total-c.budget;
    const orderSummary=order.platform
      ? (zh?`${selected.name} 的订单合计 ${money(selected.total)}，已计入适用优惠和配送费。`:`Tổng đơn trên ${selected.name} là ${money(selected.total)}, đã tính ưu đãi áp dụng và phí giao. `)
      : (zh?`两平台的订单合计均为 ${money(selected.total)}，可以在 Order 中选择下单平台。`:`Hai nền tảng cùng tổng ${money(selected.total)}; bạn có thể chọn nền tảng trong Order. `);
    const selectedBudget=selectedOver>0
      ? (zh?`这单超出预算 ${money(selectedOver)}，请先调整份数或预算。`:`Đơn vượt ngân sách ${money(selectedOver)}; cần điều chỉnh số phần hoặc ngân sách. `)
      : (zh?`预算还余 ${money(-selectedOver)}。`:`Còn ${money(-selectedOver)} trong ngân sách. `);
    return zh
      ? `🥢 ${selectedOver>0?'已保留选择，请先确认预算':'已选定这家餐厅'}\n${t(store.name)} · ${t(store.dishZh)}，共 ${c.quantity} 份。${orderSummary}${selectedBudget}\n${noteText}在 Order 中可以核对每项费用，或返回菜单查看菜品规格。`
      : `🥢 ${selectedOver>0?'Đã giữ lựa chọn, cần xác nhận ngân sách':'Đã chọn quán cho bữa ăn này'}\n${store.name} · ${store.dishZh}, ${c.quantity} phần. ${orderSummary}${selectedBudget}\n${noteText}Xem từng khoản phí trong Order, hoặc quay lại thực đơn để kiểm tra khẩu phần.`;
  }
  function mountChat(layer,route,open,onCarousel) {
    const scroller=element('section','phone-scroll ios-chat rich-chat');
    const header=element('div','rich-chat-header');
    header.append(element('strong','','Trò chuyện chọn món'),element('small','',location.label+' · '+new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date())));
    layer.append(header);
    scroller.tabIndex=0;scroller.setAttribute('aria-label',t('Cuộc trò chuyện chọn món, cuộn để xem'));
    const requests=[query];
    const reveal=node=>scroller.scrollTo({top:scroller.scrollTop+node.getBoundingClientRect().top-scroller.getBoundingClientRect().top,behavior:reducedMotion()?'instant':'smooth'});
    let busy=false,candidateStores=[],focusedStore,moreStores=true;
    let send,input,composer,nextQuestionRow,latestFollowups=[];
    function followupButton(suggestion,className='reply-followup') {
      const action=button(suggestion.label,className,()=>submitPrompt(suggestion.prompt,{preserveDraft:true,storeId:suggestion.storeId,candidateIds:suggestion.candidateIds}));
      action.dataset.followup=suggestion.key;
      action.setAttribute('aria-label',suggestion.prompt);
      if(suggestion.storeId)action.dataset.followupStoreId=suggestion.storeId;
      if(suggestion.candidateIds)action.dataset.candidateIds=JSON.stringify(suggestion.candidateIds);
      action.disabled=busy||(suggestion.key==='other-restaurants'&&!moreStores);
      return action;
    }
    function updateNextQuestion() {
      if(!nextQuestionRow)return;
      nextQuestionRow.replaceChildren();
      nextQuestionRow.hidden=!latestFollowups.length;
      if(latestFollowups.length) {
        const primary=latestFollowups.find(item=>item.key!=='other-restaurants')||latestFollowups[0];
        const refresh=latestFollowups.find(item=>item.key==='other-restaurants');
        nextQuestionRow.append(element('span','chat-next-label',window.wansoI18n?.chinese?'继续问':'Hỏi tiếp'),followupButton(primary,'chat-next-question'));
        if(refresh&&refresh!==primary)nextQuestionRow.append(followupButton({...refresh,label:window.wansoI18n?.chinese?'换一组':'Đổi nhóm'},'chat-refresh-question'));
      }
      requestAnimationFrame(()=>window.wansoControls.resizeTextarea(input));
    }
    function setBusy(value) {
      busy=value;
      for(const action of layer.querySelectorAll('[data-followup],.reply-context-choice'))action.disabled=value||(action.dataset.followup==='other-restaurants'&&!moreStores);
      if(send)send.disabled=value||!input.value.trim();
    }
    const shownScenes=new Set(imageLastSeen.keys());
    const shownStores=new Set();
    scroller.addEventListener('click',event=>{
      const id=event.target.closest('[data-store-id]')?.dataset.storeId;
      if(id)focusedStore=window.wansoCatalog.find(store=>store.id===id)||focusedStore;
    });
    const appendRound=(prompt,animate=false,storeId)=>{
      scroller.append(element('p','ios-user-message',prompt));
      const appendAnswer=()=>{
        const joined=requests.join('。');activeRequest=joined;
        const boundStore=storeId?window.wansoCatalog.find(store=>store.id===storeId):undefined;
        const references=boundStore?{stores:[boundStore],invalid:false}:restaurantReferences(prompt,candidateStores);
        const reference=references.stores.length===1?references.stores[0]:undefined;
        const current=criteria(prompt),previous=criteria(requests.slice(0,-1).join('。'));
        const combined=criteria(joined),conflict=reference&&!foodMatches(reference,combined);
        candidateStores=candidateStores.filter(store=>foodMatches(store,combined));
        if(focusedStore&&!foodMatches(focusedStore,combined))focusedStore=undefined;
        const changedFood=requests.length>1&&!reference&&(current.categories.length&&current.categories.join()!==previous.categories.join()||current.noChicken&&!previous.noChicken||current.protein&&combined.protein!==previous.protein);
        const changedLimit=requests.length>1&&!reference&&(combined.maxDistance!==previous.maxDistance||combined.maxEta!==previous.maxEta||combined.openNowRequested!==previous.openNowRequested);
        let kind=window.wansoIntent.classify(prompt,{reference:Boolean(reference),multipleReferences:references.stores.length>1,invalidReference:references.invalid,focused:Boolean(focusedStore),candidates:candidateStores.length,foodRequest:current.categories.length>0||Boolean(current.protein),foodChanged:changedFood});
        if(changedFood||changedLimit||conflict||combined.unsupported?.length||combined.unverifiedAllergy?.length||combined.invalidQuantity)kind='discover';
        let stores;const photosThisRound=new Set();
        if(kind==='discover') {
          const eligible=matchingStores(joined).candidates.filter(store=>!shownStores.has(store.id));
          stores=variedStores(eligible,{limit:5,excludedScenes:shownScenes,preserveOrder:true});
          const selectedIds=new Set(stores.map(store=>store.id));
          for(const store of eligible) {
            if(stores.length>=5)break;
            if(!selectedIds.has(store.id)){stores.push(store);selectedIds.add(store.id);}
          }
          const positions=new Map(eligible.map((store,index)=>[store.id,index]));
          stores.sort((a,b)=>positions.get(a.id)-positions.get(b.id));
          moreStores=eligible.length>stores.length;
          if(stores.length)candidateStores=stores;
          focusedStore=undefined;
          stores.forEach(store=>{
            if(!shownScenes.has(photoScene(store))){photosThisRound.add(store.id);shownScenes.add(photoScene(store));}
            shownStores.add(store.id);
          });
        } else {
          if(references.stores.length>1&&['ranking','platforms'].includes(kind))candidateStores=references.stores.filter(store=>foodMatches(store,combined));
          if(reference)focusedStore=reference;
          if(kind==='decision'&&!focusedStore&&candidateStores.length) {
            focusedStore=/便宜|划算|最低|re nhat|thap nhat/.test(normalizeQuery(prompt))
              ? [...candidateStores].sort((a,b)=>bestOffer(a,joined)[1].total-bestOffer(b,joined)[1].total)[0]:candidateStores[0];
          }
          if(kind==='ranking')candidateStores.sort((a,b)=>bestOffer(a,joined)[1].total-bestOffer(b,joined)[1].total);
          stores=['ranking','platforms','refine','clarify'].includes(kind)?candidateStores:focusedStore?[focusedStore]:[];
          if(['compare','decision'].includes(kind)&&!stores.length)kind='clarify';
        }
        const reply=element('div','ios-chat-reply');
        reply.dataset.kind=kind;
        const avatar=element('span','ios-avatar','✦');avatar.setAttribute('aria-hidden','true');
        const content=element('div','ios-chat-answer');
        const priceQuestion=window.wansoIntent.platformQuestion(prompt)||/费用|价格|便宜|多少钱|到手|总价|gia\b|re\b|chi phi|bao nhieu/.test(normalizeQuery(prompt));
        const clarification=references.invalid
          ? window.wansoI18n?.chinese?`这轮候选里还没有这个序号\n目前有 ${stores.length} 家餐厅可选，请从下面选择，或告诉我店铺名称，我不会替你换成另一家。`:`Số thứ tự này chưa có trong danh sách\nHiện có ${stores.length} quán. Hãy chọn bên dưới hoặc cho mình tên quán; mình không tự đổi sang quán khác.`
          : !priceQuestion
            ? window.wansoI18n?.chinese?`接下来想怎么选？\n可以告诉我想吃什么、预算多少，让我找几家餐厅；也可以先选定一家，继续看菜品、口味和两个平台的费用。`:`Bạn muốn chọn tiếp thế nào?\nCho mình món muốn ăn và ngân sách để tìm quán, hoặc chọn một quán để xem món, khẩu vị và chi phí trên hai nền tảng.`
            : window.wansoI18n?.chinese
              ? `先确认一下，要比较哪家店？\n平台是否更划算，要按同一家店、同一道菜和份数计算，不能只凭平台名称判断。${stores.length?'你还没有选定餐厅，可以直接选择下面一家，我再告诉你该选哪个平台、能省多少。':'告诉我餐厅名称，或先说想吃什么、预算多少，我会先帮你找店。'}`
              : `Bạn muốn so nền tảng cho quán nào?\nCần cùng quán, món và số phần để so ưu đãi và phí giao, không thể chọn chỉ từ tên nền tảng. ${stores.length?'Bạn chưa chọn quán; hãy chọn một quán bên dưới, mình sẽ tính nền tảng nào rẻ hơn và tiết kiệm bao nhiêu.':'Cho mình tên quán, hoặc món muốn ăn và ngân sách để tìm quán trước.'}`;
        let text=kind==='discover'?replyText(joined,stores):kind==='clarify'
          ? clarification
          :contextualText(kind,stores,joined,prompt);
        if(conflict)text=(window.wansoI18n?.chinese
          ? `你指定的${t(reference.name)}这道菜不符合刚补充的饮食要求，我先保留忌口条件，不直接替你选它。\n\n`
          : `Món tại ${reference.name} không đáp ứng yêu cầu ăn uống vừa bổ sung. Mình giữ điều kiện kiêng và chưa chọn món này cho bạn.\n\n`)+text;
        if(kind==='discover'&&!stores.length&&window.wansoIntent.fresh(prompt)&&!combined.unsupported.length&&!combined.unverifiedAllergy.length&&!combined.invalidQuantity)
          text=window.wansoI18n?.chinese?'这组条件下的候选已看完\n没有重复推荐已经出现的餐厅。可以回看上面的候选，或明确调整菜品、预算、距离／送达限制后继续查找。':'Đã xem hết quán phù hợp điều kiện này\nMình không lặp lại quán đã hiện. Bạn có thể xem lại các nhóm trên hoặc điều chỉnh món, ngân sách, khoảng cách/thời gian giao để tìm tiếp.';
        content.append(answerContent(text));
        if(stores.length&&kind==='discover') {
          const rail=element('div','ios-carousel rich-chat-rail');rail.tabIndex=0;
          rail.setAttribute('aria-label',t(`${stores.length} quán được gợi ý, vuốt ngang để so sánh`));
          rail.append(...stores.map(store=>restaurantCard(store,route,open,joined,photosThisRound.has(store.id))));
          const counter=element('p','rich-carousel-count',`1 / ${stores.length} quán · Vuốt ngang để xem`);
          let scheduled=false;
          rail.addEventListener('scroll',()=>{
            if(scheduled)return;scheduled=true;
            requestAnimationFrame(()=>{
              scheduled=false;
              const width=rail.firstElementChild?.getBoundingClientRect().width||1;
              const position=Math.min(stores.length,Math.round(rail.scrollLeft/(width+10*scroller.clientWidth/370))+1);
              counter.textContent=t(`${position} / ${stores.length} quán · Vuốt ngang để xem`);
            });
          },{passive:true});
          content.append(rail,counter);
        } else if(stores.length&&!['clarify','refine'].includes(kind))content.append(window.wansoReplyCards.render({kind,stores,request:joined,open}));
        if(kind==='clarify'||kind==='refine') {
          const choices=element('div','reply-clarify-options');
          if(kind==='clarify')stores.slice(0,5).forEach((store,index)=>choices.append(button(`${index+1}. ${t(store.name)}`,'reply-context-choice',()=>submitPrompt(priceQuestion
            ? window.wansoI18n?.chinese?`比较${t(store.name)}这家店的两个平台，哪个更便宜？`:`So sánh hai nền tảng cho ${store.name}, bên nào rẻ hơn?`
            : window.wansoI18n?.chinese?`选择${t(store.name)}这家店，帮我确认菜品。`:`Chọn ${store.name}, xác nhận món giúp mình.`))));
          else if(stores.length)choices.append(button(window.wansoI18n?.chinese?'比较这些店的新总价':'So tổng tiền mới của các quán','reply-context-choice',()=>submitPrompt(window.wansoI18n?.chinese?'这些店哪家总价最低？':'Quán nào có tổng giá thấp nhất?')));
          choices.append(button(window.wansoI18n?.chinese?'补充想吃什么，先找餐厅':'Nhập món muốn ăn để tìm quán','reply-context-choice',()=>{input.placeholder=window.wansoI18n?.chinese?'想吃什么、预算多少？':'Bạn muốn ăn gì, ngân sách bao nhiêu?';input.focus();}));
          content.append(choices);
        }
        const actions=element('div','ios-reply-actions');
        const copy=button('⧉ Sao chép','',async()=>{try{await navigator.clipboard.writeText(text+'\n'+[...content.querySelectorAll('.reply-comparison,.reply-decision,.reply-ranking,.reply-multi-platform')].map(node=>node.innerText).join('\n'));copy.textContent=t('Đã sao chép');}catch{open('share');}});
        const useful=button('👍 Hữu ích','',()=>{useful.setAttribute('aria-pressed',String(useful.getAttribute('aria-pressed')!=='true'));});
        useful.setAttribute('aria-pressed','false');actions.append(copy,useful,button('Góp ý','',()=>open('feedback')));
        content.append(actions);
        latestFollowups=window.wansoReplyCards.followups({kind,stores,request:joined,candidates:candidateStores});
        if(latestFollowups.length) {
          const suggestions=element('section','reply-followups');
          suggestions.setAttribute('aria-label',window.wansoI18n?.chinese?'继续追问':'Câu hỏi tiếp theo');
          suggestions.append(element('p','reply-followups-title',window.wansoI18n?.chinese?'接下来，还可以这样问':'Bạn có thể hỏi tiếp'));
          suggestions.append(...latestFollowups.map(suggestion=>followupButton(suggestion)));
          content.append(suggestions);
        }
        reply.append(avatar,content);scroller.append(reply);
        updateNextQuestion();setBusy(false);
        if(animate)reveal(reply);
        if(send) send.disabled=!input.value.trim();
        if((animate||!demoConversation)&&kind==='decision'&&stores.length===1&&window.wansoIntent.isConfirmSelection(prompt)) {
          const order=window.wansoReplyCards.orderChoice({store:stores[0],request:joined});
          requestAnimationFrame(()=>{if(reply.isConnected)open('catalogOrder',order);});
        }
      };
      if(animate){setBusy(true);stepPanel(scroller,panel=>{panel.remove();appendAnswer();},{compact:true,request:prompt,onCancel:()=>{setBusy(false);scroller.append(element('p','rich-thread-label','Lượt hỏi này đã tạm dừng. Bạn có thể gửi lại.'));}});reveal(scroller.lastElementChild);}
      else appendAnswer();
    };
    scroller.append(element('p','rich-thread-label','Chọn món · So giá · Chốt khẩu vị'));
    appendRound(query);
    if(demoConversation&&candidateStores.length) {
      const followups=window.wansoI18n?.chinese
        ? ['比较第1家店两个平台，哪边含配送更便宜？','就选第1家，保留前面的口味要求，帮我确认一下。']
        : ['So sánh hai nền tảng cho quán thứ nhất, bên nào rẻ hơn khi gồm phí giao?','Chọn quán thứ nhất, giữ các yêu cầu khẩu vị ở trên và xác nhận giúp mình.'];
      followups.forEach(prompt=>{requests.push(prompt);appendRound(prompt);});
    }
    composer=element('form','ios-composer has-followups');
    nextQuestionRow=element('div','chat-next-row');
    const inputRow=element('div','chat-input-row');
    input=element('textarea');input.rows=1;input.enterKeyHint='enter';input.placeholder=t('Nhắn thêm yêu cầu…');
    input.setAttribute('aria-label',t('Hỏi tiếp'));input.maxLength=300;
    send=element('button','ios-send','➤');send.type='submit';send.disabled=true;send.setAttribute('aria-label',t('Gửi câu hỏi'));
    const resizeComposer=()=>window.wansoControls.resizeTextarea(input);
    input.addEventListener('input',()=>{send.disabled=busy||!input.value.trim();resizeComposer();});
    input.addEventListener('keydown',event=>{
      if(event.key==='Enter'&&!event.isComposing&&(event.ctrlKey||event.metaKey)) {event.preventDefault();composer.requestSubmit();}
    });
    function submitPrompt(text,{preserveDraft=false,storeId,candidateIds}={}) {
      text=text.trim();if(!text||busy)return;
      if(candidateIds)candidateStores=candidateIds.map(id=>window.wansoControls.storeFor(id)).filter(Boolean);
      if(!preserveDraft)input.value='';
      send.disabled=true;resizeComposer();
      requests.push(text);
      appendRound(text,true,storeId);
    }
    composer.addEventListener('submit',event=>{event.preventDefault();submitPrompt(input.value);});
    inputRow.append(input,send);composer.append(nextQuestionRow,inputRow);layer.append(scroller,composer);
    updateNextQuestion();
    requestAnimationFrame(resizeComposer);
    return scroller;
  }
  function setLocation(value) {
    location={...location,...value};featuredOffset=0;
    for(const rail of featuredRails) {if(rail.isConnected)paintFeatured(rail);else featuredRails.delete(rail);}
  }
  return {criteria,load,appendMenu,mountChat,homeRestaurants,refreshFeatured,mountProgress,selectedStores,catalogForLocation,offerFor,comparisonFor,calculationText,
    startChat:text=>{query=String(text).trim()||query;activeRequest=query;demoConversation=false;},
    setQuery:text=>{query=String(text).trim()||query;activeRequest=query;},getQuery:()=>query,setLocation,getLocation:()=>({...location}),
    resetChat:()=>{},restaurants:()=>archive};
})();
