import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const sandbox={window:{}};vm.createContext(sandbox);vm.runInContext(readFileSync(new URL('../prototypes/wanso/intent.js',import.meta.url),'utf8'),sandbox);
const classify=sandbox.window.wansoIntent.classify;
const candidates={candidates:5}; const focused={...candidates,focused:true};
const cases=[
 ['推荐5家鸡肉河粉，含配送预算8万',{...focused,foodRequest:true},'discover'],
 ['推荐一家两个平台都有的店',{...focused,foodRequest:true},'discover'],
 ['帮我推荐一个比较划算的平台',{},'clarify'],
 ['哪家平台便宜',focused,'compare'],
 ['哪家店价格最低',candidates,'ranking'],
 ['想吃两份鸡肉饭，算上优惠和配送',{foodRequest:true},'discover'],
 ['Gợi ý 5 quán phở gà cho 2 người, có ưu đãi giao hàng',{...focused,foodRequest:true},'discover'],
 ['Nên chọn app nào?',focused,'compare'],
 ['Quán này có trên cả hai app, nên đặt ở đâu?',focused,'compare'],
 ['Quán nào có tổng giá thấp nhất?',candidates,'ranking'],
 ['我还想看3家鸡肉河粉，2个人含配送15万',{...focused,foodRequest:true},'discover'],
 ['不要香菜，不要辣',focused,'decision'],
 ['不要香菜，不要辣',candidates,'refine'],
 ['Bớt cay và không rau mùi nhé',focused,'decision'],
 ['比较GrabFood和ShopeeFood哪个便宜',{},'clarify'],
 ['这些店分别在哪个平台更省',candidates,'platforms'],
 ['So sánh GrabFood và ShopeeFood cho từng quán',candidates,'platforms'],
 ['选第2家，不放香菜，来两份',{...focused,reference:true},'decision'],
 ['两份',focused,'compare'],
 ['两份',candidates,'refine'],
 ['帮我选一家最便宜的',candidates,'decision'],
 ['不用比较平台，再推荐5家店',focused,'discover'],
 ['不要推荐店，比较两个平台',focused,'compare'],
 ['换一批，优惠和配送都算上',focused,'discover'],
 ['这家想吃鸡肉饭，哪个平台便宜',{...focused,foodRequest:true},'compare'],
 ['第一家和第二家哪个划算',{...candidates,reference:true,multipleReferences:true},'ranking'],
 ['第一家和第二家分别在哪个平台更便宜',{...candidates,reference:true,multipleReferences:true},'platforms'],
 ['选第9家',{...candidates,invalidReference:true},'clarify'],
 ['改吃素，推荐几家',{...focused,foodRequest:true,foodChanged:true},'discover'],
 ['Trong các quán vừa gợi ý, quán nào rẻ nhất?',candidates,'ranking'],
 ['刚才推荐的这些店哪家最便宜',candidates,'ranking'],
 ['你推荐的这几家店，分别在哪个平台便宜',candidates,'platforms'],
 ['刚才推荐的店不喜欢，再推荐5家',candidates,'discover'],
 ['Sau giờ làm muốn phở gà nước nóng, không cay, ngân sách80.000đ gồm giao hàng.',{foodRequest:true},'discover'],
 ['来碗鸡肉河粉，含配送不要超过8万',{foodRequest:true},'discover'],
 ['Muốn biết giá phở gà trên GrabFood và ShopeeFood',{foodRequest:true},'clarify'],
 ['两平台都有的店推荐几个',{},'discover'],
 ['这些店推荐的平台哪个好',candidates,'platforms'],
 ['这五家店在哪个平台更便宜',candidates,'platforms'],
 ['5 quán này nên đặt app nào',candidates,'platforms'],
 ['Năm quán này trên nền tảng nào rẻ hơn?',focused,'platforms'],
 ['好的',candidates,'clarify'],
];
for(const [prompt,context,expected] of cases)assert.equal(classify(prompt,context),expected,prompt);
console.log(`PASS: ${cases.length} action/object/constraint routing cases`);
