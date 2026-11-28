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
  function variedStores(candidates,{limit=5,key,preferredIds=[],excludedScenes=[]}={}) {
    const excluded=new Set(excludedScenes);
    const cacheKey=location.city+':'+location.district+':'+key+':'+[...excluded].sort().join('|');
    if(key&&selectionCache.has(cacheKey))return selectionCache.get(cacheKey);
    const selected=[],images=new Set(),brands=new Set();
    const add=store=>{
      if(selected.length>=limit||images.has(photoScene(store))||excluded.has(photoScene(store)))return false;
      selected.push(store);images.add(photoScene(store));brands.add(store.name.split(' · ')[0]);return true;
    };
    // A price/quantity follow-up keeps its eligible restaurant identities; opening a
    // different page prefers pictures not shown elsewhere in this browser visit.
    const preferred=new Set(preferredIds);
    for(const store of candidates)if(preferred.has(store.id))add(store);
    selection: for(const photo of [true,false])for(const unseen of [true,false])for(const distinctBrand of [true,false]) {
      if(selected.length>=limit)break selection;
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
    const values={一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10,mot:1,hai:2,ba:3,bon:4};
    const chineseNumber=value=>value.includes('十') ? (value.split('十')[0]?values[value.split('十')[0]]:1)*10+(values[value.split('十')[1]]||0) : values[value];
    const quantities=[...text.matchAll(/(\d+|两|二|三|四|一|\bmot|\bhai|\bba|\bbon)\s*(?:个人|人|位|份|nguoi\b|phan\b|suat\b)/g)].filter(match=>text[match.index-1]!=='各');
    const quantity=Math.max(1,Math.min(4,quantities.length?Number(quantities.at(-1)[1])||chineseNumber(quantities.at(-1)[1]):1));
    // Dots in 80.000đ are thousands separators, not sentence boundaries.
    const amounts=[...text.matchAll(/(\d{1,3}(?:[.,]\d{3})+)\s*(?:vnd|d\b|dong\b)?|(\d+(?:[.,]\d+)?)\s*(万|千|k\b|nghin\b|ngan\b|trieu\b)|([一二两三四五六七八九十]+)万|(?:预算|不超过|budget|ngan sach|khong qua|toi da|duoi)\s*(\d{4,7})|(\d{4,7})\s*(?:vnd|d\b|dong\b)/gi)];
    const last=amounts.at(-1);
    const budget=last ? last[1]?Number(last[1].replace(/[.,]/g,'')):last[2]?Number(last[2].replace(',','.'))*(last[3]==='万'?10000:last[3]==='trieu'?1000000:1000):last[4]?chineseNumber(last[4])*10000:Number(last[5]||last[6]) : 80000*quantity;
    const latest=(positive,negative)=>{
      const affirmative=[...text.matchAll(positive)].at(-1),negativeMatch=[...text.matchAll(negative)].at(-1);
      const yes=affirmative?affirmative.index+affirmative[0].length:-1;
      const no=negativeMatch?negativeMatch.index+negativeMatch[0].length:-1;
      return yes>=0 && yes>no;
    };
    const vegetarian=latest(/素食|吃素|vegetarian|vegan|\b(?:an |mon )?chay\b/gi,/不吃素|不要素食|荤素都行|改成鸡肉|换鸡肉|khong (?:an |chon )?chay|doi sang (?:thit )?ga/gi);
    const chicken=latest(/鸡肉|鸡腿|chicken|\bga\b/gi,/不吃鸡肉|不要鸡肉|鸡肉过敏|khong (?:an |chon |dung )?(?:thit )?ga|di ung (?:voi )?(?:thit )?ga/gi);
    const noChicken=latest(/不吃鸡肉|不要鸡肉|鸡肉过敏|khong (?:an |chon |dung )?(?:thit )?ga|di ung (?:voi )?(?:thit )?ga/gi,/想吃鸡肉|改成鸡肉|换鸡肉|muon an (?:thit )?ga|doi sang (?:thit )?ga/gi);
    const patterns=[['noodles',/河粉|\bpho\b/gi],['soup',/热汤|汤河粉|米线|喝汤|soup|nuoc dung|mon nuoc|\bbun\b|\bsup\b/gi],['mixed',/干拌|拌河粉|mixed|\btron\b/gi],['rice',/米饭|鸡肉饭|鸡饭|饭套餐|炒饭|rice|\bcom\b/gi],['bread',/法棍|面包|banh mi/gi],['coffee',/咖啡|coffee|ca phe/gi],['tea',/下午茶|奶茶|果茶|饮品|茶饮|tea|\btra\b|do uong|nuoc uong/gi],['veggie',/素食|吃素|vegetarian|vegan|\bchay\b/gi]];
    let categories=[],excluded=[];
    for(const clause of text.split(/[。！？!?;；\n]|\.(?!\d)/)) {
      const desired=[],rejected=[];
      for(const [name,pattern] of patterns) {
        const matches=[...clause.matchAll(pattern)];
        if(!matches.length) continue;
        const match=matches.at(-1),prefix=clause.slice(Math.max(0,match.index-24),match.index);
        if(/(?:不要|不吃|不喝|不想吃|不想喝|不选)$|(?:khong|bo qua)(?: muon)?(?: an| uong| chon)?\s*$/.test(prefix)) rejected.push(name);
        else desired.push(name);
      }
      if(/不要汤|不喝汤|khong (?:an |uong )?(?:mon )?(?:nuoc|sup)/.test(clause)) rejected.push('soup');
      if(desired.includes('noodles')&&!desired.includes('mixed')&&!/米线|\bbun\b/i.test(clause)) {
        const soup=desired.indexOf('soup');if(soup>=0)desired.splice(soup,1);
        desired.splice(desired.indexOf('noodles'),1);desired.push('pho');
      } else if(desired.some(name=>['soup','mixed'].includes(name))) {const genericNoodles=desired.indexOf('noodles');if(genericNoodles>=0)desired.splice(genericNoodles,1);}
      if(desired.includes('soup')&&/米线|\bbun\b/i.test(clause)&&!/河粉|\bpho\b/i.test(clause)) {desired.splice(desired.indexOf('soup'),1);desired.push('bun');}
      if(desired.includes('coffee')&&!/或|或者|都可以|\bhoac\b|deu duoc/.test(clause)) {const genericTea=desired.indexOf('tea');if(genericTea>=0)desired.splice(genericTea,1);}
      if(desired.length) {categories=desired;excluded=excluded.filter(name=>!desired.includes(name));}
      excluded=[...new Set([...excluded,...rejected])];
      categories=categories.filter(name=>!rejected.includes(name));
    }
    if(vegetarian) categories=['veggie'];
    else categories=categories.filter(name=>name!=='veggie');
    return {budget,quantity,vegetarian,noChicken,chicken:chicken&&!vegetarian&&!categories.some(name=>['coffee','tea'].includes(name)),categories,excluded,
      fullMeal:/午餐|晚餐|夜宵|正餐|bua trua|bua toi|an dem|bua chinh/.test(text)&&!categories.some(name=>['coffee','tea'].includes(name)),vegetables:/蔬菜|时蔬|\brau\b/.test(text),
      cheap:/便宜|最低|省钱|划算|总价|\bre\b|tiet kiem|loi hon|thap nhat|tong (?:tien|gia) thap/i.test(text),close:/近|快|赶时间|near|\bgan\b|nhanh|kip gio/i.test(text),notes:/香菜|辣椒|忌口|过敏|allerg|rau mui|ngo ri|\bot\b|di ung|kieng/i.test(text)};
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
    if(conditions.vegetarian&&!store.vegetarian)return false;
    if(conditions.fullMeal&&['coffee','tea'].includes(store.key))return false;
    if(conditions.chicken&&!['pho','mixed','rice','banh','bun'].includes(store.key))return false;
    if(conditions.noChicken&&['pho','mixed','rice','banh','bun'].includes(store.key))return false;
    if(conditions.excluded.some(name=>categoryKeys[name]?.includes(store.key)))return false;
    return !conditions.categories.length||conditions.categories.some(name=>categoryKeys[name]?.includes(store.key));
  }
  function matchingStores(request) {
    const conditions=criteria(request);
    const totals=new Map();
    const candidates=catalogForLocation().filter(store=>{
      if(!foodMatches(store,conditions))return false;
      const total=Math.min(...Object.keys(store.platforms).map(key=>conditions.quantity===1?store.platforms[key].total:window.wansoOffers.summary(store,key,conditions.quantity).total));
      if(total>conditions.budget)return false;
      totals.set(store.id,total);return true;
    });
    candidates.sort((a,b)=> {
      const vegScore=Number(conditions.vegetables&&['rice','veggie'].includes(b.key))-Number(conditions.vegetables&&['rice','veggie'].includes(a.key));
      if(vegScore)return vegScore;
      if(conditions.cheap)return totals.get(a.id)-totals.get(b.id) || a.distance-b.distance;
      const local=Number(b.district===location.district)-Number(a.district===location.district);
      if(local) return local;
      if(conditions.close) return a.eta-b.eta || a.distance-b.distance;
      return totals.get(a.id)-totals.get(b.id) || b.rating-a.rating;
    });
    return {candidates,conditions};
  }
  function selectedStores({limit=5,query:request=query,surface='search',preferredIds=[],excludedScenes=[]}={}) {
    const {candidates,conditions}=matchingStores(request);
    return variedStores(candidates,{limit,key:surface+':'+request+':'+limit,excludedScenes,preferredIds:(conditions.cheap||conditions.close)&&!preferredIds.length?candidates.slice(0,1).map(store=>store.id):preferredIds});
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
  function restaurantCard(store,route,open,request) {
    const shell=element('article','ios-recommendation rich-recommendation');
    shell.dataset.storeId=store.id;
    const card=element('div','ios-restaurant rich-restaurant');
    const main=button('','ios-restaurant-main',()=>open('catalogStore',{id:store.id,request}),'Xem thực đơn '+store.name);
    const photo=element('div','ios-restaurant-photo');
    photo.append(picture(store),element('span','ios-rating','⭐ '+store.rating.toLocaleString(window.wansoI18n?.locale||'vi-VN',{minimumFractionDigits:1})));
    const info=element('div','ios-restaurant-info');
    const tags=element('div','rich-tags');
    tags.append(element('span','rich-smart','✨ Gợi ý phù hợp'),element('span','','💰 Trong ngân sách'),element('span','',store.tags[0]));
    const stats=element('dl','ios-restaurant-stats');
    const cheapest=bestOffer(store,request);
    for(const [name,value] of [['Tiền món',money(cheapest[1].price)],['Phí giao',money(cheapest[1].netDeliveryFee)],['Khoảng cách',store.distance.toLocaleString(window.wansoI18n?.locale||'vi-VN',{minimumFractionDigits:1})+'km']]) {
      const term=element('div');term.append(element('dt','',name),element('dd','',value));stats.append(term);
    }
    info.append(element('strong','ios-restaurant-name',store.name),tags,element('span','ios-sample','✦ '+store.dishZh),stats);
    main.append(photo,info);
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
      ? `${t(store.reason)}

💰 ${cheapest[1].name} 到手价 ${money(cheapest[1].total)}。${comparison.saving?comparison.differences.filter(item=>item.amount).map(item=>item.text).join('；')+'，合计省 '+money(comparison.saving)+'。':'两平台到手价相同，可结合预计送达时间与账号权益选择。'}
${cheapest[1].couponDiscount?'🎟️ '+t(cheapest[1].couponTerms):'本单没有额外可用平台券，已按满足条件的活动计算总价。'}`
      : store.reason+`\n\n💰 Tổng trên ${cheapest[1].name}: ${money(cheapest[1].total)}. `+(comparison.saving?`${comparison.differences.filter(item=>item.amount).map(item=>item.text).join('; ')}. Tổng cộng tiết kiệm ${money(comparison.saving)}.`:'Hai nền tảng có cùng tổng tiền. Bạn có thể cân nhắc thời gian giao dự kiến và quyền lợi tài khoản của mình.')+`\n${cheapest[1].couponDiscount?'🎟️ '+cheapest[1].couponTerms:'Đơn này không có mã nền tảng đủ điều kiện; các ưu đãi phù hợp đã được tính vào tổng.'}`;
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
  function replyTextZh(request,stores) {
    const c=criteria(request),city=t(location.label||'Hà Nội');
    if(!stores.length)return `🔎 先保留你在意的条件
在${city}还没有找到同时符合预算、份数与口味要求的餐品。我没有把超预算的店混进推荐，也没有擅自放宽忌口。

可以怎样继续？
告诉我是否接受换一种主食、稍远一点的店，或把预算提高一些。之前提到的过敏和忌口会继续保留，我们一次只调整你愿意放宽的条件。`;
    const first=stores[0],result=comparisonFor(first,request),offer=result.winner;
    const dish=t(first.dishZh);
    const equation=current=>`餐品 ${money(current.price)}${current.merchantDiscount?' − 店铺折扣 '+money(current.merchantDiscount):''}${current.couponDiscount?' − 平台券 '+money(current.couponDiscount):''} ＋ 配送 ${money(current.originalFee)}${current.deliveryDiscount?' − 配送优惠 '+money(current.deliveryDiscount):''} ＝ ${money(current.total)}`;
    const terms=current=>current.applied.length?current.applied.map(item=>`${t(item.label)}：${t(item.terms)}`).join('；')+'。':'本单没有满足门槛的优惠，按餐品金额加配送费计算。';
    const direction=result.differences.filter(item=>item.amount).map(item=>t(item.text)).join('；');
    const conclusion=result.saving?`${offer.name} 比 ${result.other.name} 少付 ${money(result.saving)}。${direction}；把四项差额合在一起，才是这单真正节省的金额。`:'两平台本单到手价相同，可再比较账号会员权益和预计送达时间。';
    const alternatives=stores.slice(1,3).map((store,index)=>`${index+1}. ${store.name} · ${t(store.dishZh)}
${store.tags.slice(0,3).map(t).join(' · ')}。在 ${bestOffer(store,request)[1].name} 到手 ${money(bestOffer(store,request)[1].total)}，预计 ${store.eta} 分钟，距离约 ${store.distance.toFixed(1)} 公里。`).join('\n');
    return `🍽️ 这顿饭的要求，我记住了
位置在${city}，共 ${c.quantity} 份，含配送不超过 ${money(c.budget)}。按菜品、预算和距离筛选后，保留 ${stores.length} 家餐厅供你比较。${c.notes?'你提到的口味与忌口也会保留到下一轮。':'还可以补充口味、忌口或饭量，我会在当前预算内调整。'}

🎯 这道菜值得先看
${first.name} · ${dish}
${t(first.reason).replace(/^[^\p{L}\p{N}]+/u,'')}

💡 另外两种选择，各有侧重
${alternatives||'目前仅一家满足全部条件，可放宽一项要求后再比较。'}

💰 到手价不是只看菜单价
${equation(offer)}。
${conclusion}
${terms(offer)}

👇 接下来，你可以这样选
左右滑动查看每家店的具体菜品、推荐理由和两平台报价；打开店铺可以核对菜单、优惠条件和用餐建议。也可以继续问“算上配送哪个平台更便宜？”或“改成两个人，优惠怎么变？”，我会把份数、门槛与总价一起重算。`;
  }

  function replyText(request,stores) {
    if(window.wansoI18n?.chinese)return replyTextZh(request,stores);
    const conditions=criteria(request);
    const city=location.label || (location.city==='hcm'?'TP. Hồ Chí Minh':'Hà Nội');
    if(!stores.length) return `🔎 Mình vẫn giữ các yêu cầu của bạn
Chưa tìm thấy món tại ${city} đồng thời phù hợp ngân sách và yêu cầu ăn uống. Mình không đưa quán vượt ngân sách vào danh sách chỉ để có thêm kết quả.

Bạn muốn điều chỉnh điều kiện nào?
Có thể đổi loại món, tăng ngân sách hoặc xem quán xa hơn một chút. Cho mình biết ngân sách có cần bao gồm đồ uống không; các yêu cầu kiêng và dị ứng bạn đã nói vẫn được giữ cho lần tìm tiếp theo.`;
    const first=stores[0],comparison=comparisonFor(first,request),offer=comparison.winner;
    const appliedText=current=>current.applied.length?'Đã áp dụng: '+current.applied.map(item=>item.label+' ('+item.terms+')').join('; ')+'.':'Đơn chưa có ưu đãi đủ điều kiện; tổng tiền gồm giá món và phí giao hàng.';
    const ruleText=appliedText(offer);
    const description=first.reason.replace(/^[^\p{L}\p{N}]+/u,'');
    const cause=comparison.differences.filter(item=>item.amount).map(item=>item.text).join('; ');
    const conclusion=comparison.saving?`${offer.name} thấp hơn ${comparison.other.name} ${money(comparison.saving)}. ${cause}; cộng các chênh lệch này mới ra số tiền tiết kiệm cuối cùng.`:'Hai nền tảng có cùng tổng tiền cho đơn này. Bạn có thể so thêm quyền lợi thành viên và thời gian giao dự kiến trên tài khoản của mình.';
    const alternatives=stores.slice(1,3).map((store,index)=>{
      const alternative=bestOffer(store,request)[1];
      return `${index+1}. ${store.name} · ${store.dishZh}. ${store.tags.slice(0,3).join(' · ')}. Tổng ${money(alternative.total)} trên ${alternative.name}, dự kiến ${store.eta} phút, cách khoảng ${store.distance.toLocaleString(window.wansoI18n?.locale||'vi-VN',{minimumFractionDigits:1})} km.`;
    }).join('\n');
    return `🍽️ Mình đã nắm yêu cầu cho bữa này
Tìm tại ${city}, ${conditions.quantity} phần, tối đa ${money(conditions.budget)} đã gồm phí giao hàng; có ${stores.length} quán để bạn tiếp tục so sánh. ${conditions.notes?'Các lưu ý khẩu vị và món cần tránh sẽ được giữ khi bạn hỏi tiếp.':'Bạn có thể bổ sung món cần tránh, loại món ưa thích hoặc khẩu phần; mình sẽ điều chỉnh trong ngân sách này.'}

🎯 Món đáng xem trước
${first.name}. ${description}

💡 Hai phương án khác cũng phù hợp
${alternatives||'Hiện chỉ một quán đáp ứng đủ điều kiện. Có thể nới một yêu cầu để so thêm phương án.'}

💰 Tổng tiền được tính thế nào?
${calculationText(offer)}. ${conclusion}
${ruleText}

👇 Bạn có thể chọn tiếp thế nào?
Vuốt ngang để xem lý do gợi ý từng quán; mở quán để xem thực đơn, mã ưu đãi và lưu ý khẩu vị. Hoặc hỏi “Đổi thành hai người thì mã giảm được bao nhiêu?” hay “Muốn thêm rau hơn”. Mình sẽ tính lại số phần, mức dùng mã và tổng tiền cùng nhau.`;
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
    const matches=store=>text.includes(normalizeQuery(store.name.split(' · ')[0]))&&
      (text.includes(normalizeQuery(store.name))||text.includes(normalizeQuery(t(store.name))));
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
  function contextualText(kind,stores,request) {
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
    const noteText=notes.length?(zh?`口味要求仍保留：${notes.join('、')}。`:`Giữ yêu cầu khẩu vị: ${notes.join(', ')}. `):'';
    const budget=zh
      ? over>0?`这单超出预算 ${money(over)}，我保留你指定的店铺如实比较。可以减少份数、调整预算，或再找其他店。`:`含配送后，预算还余 ${money(-over)}。`
      : over>0?`Đơn này vượt ngân sách ${money(over)}. Mình vẫn so đúng quán bạn chọn; có thể giảm số phần, điều chỉnh ngân sách hoặc tìm quán khác.`:`Sau phí giao, còn dư ${money(-over)} trong ngân sách.`;
    if(kind==='compare')return zh
      ? `💰 ${result.saving?'这单建议选 '+result.winner.name+'，少付 '+money(result.saving):'这单两平台实付相同'}\n比较${t(store.name)}的${t(store.dishZh)}，共 ${c.quantity} 份。优惠门槛、封顶金额和配送减免均按这单计算，下面可以展开每项费用。${noteText}${budget}`
      : `💰 ${result.saving?'Đơn này nên chọn '+result.winner.name+', tiết kiệm '+money(result.saving):'Hai nền tảng có cùng tổng tiền cho đơn này'}\nSo ${store.dishZh} tại ${store.name}, ${c.quantity} phần. Tính mức dùng mã, giới hạn giảm và ưu đãi giao hàng theo đúng đơn này; có thể mở từng khoản phí bên dưới. ${noteText}${budget}`;
    return zh
      ? `🥢 就看${t(store.name)}这家店\n推荐的菜品是${t(store.dishZh)}：${t(store.description)} ${budget}口味要求、平台与费用结论都保留在下面，也可以打开菜单继续确认。`
      : `🥢 Chốt một quán để dễ quyết định\n${store.dishZh} tại ${store.name}: ${store.description} ${budget}Bên dưới là món, nền tảng và tổng tiền; bạn có thể mở thực đơn hoặc lưu quán ngay.`;
  }
  function mountChat(layer,route,open,onCarousel) {
    const scroller=element('section','phone-scroll ios-chat rich-chat');
    const header=element('div','rich-chat-header');
    header.append(element('strong','','Trò chuyện chọn món'),element('small','',location.label+' · '+new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date())));
    layer.append(header);
    scroller.tabIndex=0;scroller.setAttribute('aria-label',t('Cuộc trò chuyện chọn món, cuộn để xem'));
    const requests=[query];
    const reveal=node=>scroller.scrollTo({top:scroller.scrollTop+node.getBoundingClientRect().top-scroller.getBoundingClientRect().top,behavior:reducedMotion()?'instant':'smooth'});
    let busy=false,candidateStores=[],focusedStore;
    let send,input,composer,nextQuestionRow,latestFollowups=[];
    function followupButton(suggestion,className='reply-followup') {
      const action=button(suggestion.label,className,()=>submitPrompt(suggestion.prompt,{preserveDraft:true,storeId:suggestion.storeId,candidateIds:suggestion.candidateIds}));
      action.dataset.followup=suggestion.key;
      action.setAttribute('aria-label',suggestion.prompt);
      if(suggestion.storeId)action.dataset.followupStoreId=suggestion.storeId;
      if(suggestion.candidateIds)action.dataset.candidateIds=JSON.stringify(suggestion.candidateIds);
      action.disabled=busy;
      return action;
    }
    function updateNextQuestion() {
      if(!nextQuestionRow)return;
      nextQuestionRow.replaceChildren();
      nextQuestionRow.hidden=!latestFollowups.length;
      if(latestFollowups.length)nextQuestionRow.append(element('span','chat-next-label',window.wansoI18n?.chinese?'继续问':'Hỏi tiếp'),followupButton(latestFollowups[0],'chat-next-question'));
      requestAnimationFrame(()=>window.wansoControls.resizeTextarea(input));
    }
    function setBusy(value) {
      busy=value;
      for(const action of layer.querySelectorAll('[data-followup],.reply-context-choice'))action.disabled=value;
      if(send)send.disabled=value||!input.value.trim();
    }
    const shownScenes=new Set(imageLastSeen.keys());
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
        const changedFood=requests.length>1&&!reference&&(current.categories.length&&current.categories.join()!==previous.categories.join()||current.noChicken&&!previous.noChicken);
        let kind=window.wansoIntent.classify(prompt,{reference:Boolean(reference),multipleReferences:references.stores.length>1,invalidReference:references.invalid,focused:Boolean(focusedStore),candidates:candidateStores.length,foodRequest:current.categories.length>0,foodChanged:changedFood});
        if(changedFood||conflict)kind='discover';
        let stores,photoLimited=false;
        if(kind==='discover') {
          stores=selectedStores({query:joined,surface:'chat',excludedScenes:shownScenes});
          photoLimited=stores.length<5&&shownScenes.size>0&&matchingStores(joined).candidates.length>stores.length;
          if(stores.length||!photoLimited)candidateStores=stores;
          focusedStore=undefined;
          stores.forEach(store=>shownScenes.add(photoScene(store)));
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
          :contextualText(kind,stores,joined);
        if(conflict)text=(window.wansoI18n?.chinese
          ? `你指定的${t(reference.name)}这道菜不符合刚补充的饮食要求，我先保留忌口条件，不直接替你选它。\n\n`
          : `Món tại ${reference.name} không đáp ứng yêu cầu ăn uống vừa bổ sung. Mình giữ điều kiện kiêng và chưa chọn món này cho bạn.\n\n`)+text;
        if(kind==='discover'&&photoLimited) {
          const remaining=window.wansoI18n?.chinese
            ? '🔎 不重复展示已看过的图片\n符合当前条件的新照片不足五组，所以这轮只列出尚未出现的餐厅。你可以继续比较之前的候选，或调整菜品与预算再找。'
            : '🔎 Không lặp lại ảnh đã xem\nChưa đủ năm nhóm ảnh mới phù hợp yêu cầu, nên lượt này chỉ hiển thị quán chưa xuất hiện. Bạn có thể so lại danh sách trước hoặc điều chỉnh món và ngân sách.';
          text=stores.length?text+'\n\n'+remaining:remaining;
        }
        content.append(answerContent(text));
        if(stores.length&&kind==='discover') {
          const rail=element('div','ios-carousel rich-chat-rail');rail.tabIndex=0;
          rail.setAttribute('aria-label',t(`${stores.length} quán được gợi ý, vuốt ngang để so sánh`));
          rail.append(...stores.map(store=>restaurantCard(store,route,open,joined)));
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
        const copy=button('⧉ Sao chép','',async()=>{try{await navigator.clipboard.writeText(text+'\n'+[...content.querySelectorAll('.reply-comparison,.reply-decision,.reply-ranking')].map(node=>node.innerText).join('\n'));copy.textContent=t('Đã sao chép');}catch{open('share');}});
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
  return {load,appendMenu,mountChat,homeRestaurants,refreshFeatured,mountProgress,selectedStores,catalogForLocation,offerFor,comparisonFor,calculationText,
    startChat:text=>{query=String(text).trim()||query;activeRequest=query;demoConversation=false;},
    setQuery:text=>{query=String(text).trim()||query;activeRequest=query;},getQuery:()=>query,setLocation,getLocation:()=>({...location}),
    resetChat:()=>{},restaurants:()=>archive};
})();
