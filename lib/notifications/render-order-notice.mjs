// Canonical legacy-format renderer. No send/credentials/network. Caller must supply the independently verified configured ERP origin, not a request input.
function renderOrderNotice(row,{erpOrigin,mode}){
 if(!["test","production"].includes(mode)||typeof erpOrigin!=="string"||!/^https:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(erpOrigin)||erpOrigin.includes(".."))throw Error("invalid configured ERP origin");
 const testOrigin="https://mqdriven-pro-test-m95fzufdl-bp-5f70f10d.vercel.app";
 if(mode==="test"&&erpOrigin!==testOrigin||mode==="production"&&erpOrigin===testOrigin)throw Error("ERP environment mismatch");
 if(!row||typeof row.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.id))throw Error("invalid order ID");
 const clean=(v,max)=>{if(typeof v!=="string"||!v.trim()||v.length>max||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(v))throw Error("invalid notification field");return v.trim()};
 const number=clean(row.orderNumber,64),product=clean(row.productName,200),sales=clean(row.salespersonName,100);
 if(!/^[A-Za-z0-9-]{1,64}$/.test(number)||mode==="test"&&!/^TEST-[A-Z0-9-]{1,59}$/.test(number)||mode==="production"&&/^TEST-/i.test(number))throw Error("invalid order number for environment");
 if(!Array.isArray(row.files)||row.files.length>10)throw Error("invalid attachment list");
 const files=row.files.map(v=>clean(v,255)),url=erpOrigin+"/?orderEntryId="+row.id.toLowerCase();
 const esc=v=>v.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
 const widgets=[["受注番号",number],["品名 / 案件名",product],["担当者",sales]].map(([topLabel,value])=>({decoratedText:{topLabel,text:esc(value)}}));
 for(const f of files)widgets.push({decoratedText:{topLabel:"添付ファイル",text:'<a href="'+url+'">'+esc(f)+'</a>'}});
 widgets.push({buttonList:{buttons:[{text:"📁 案件フォルダ",onClick:{openLink:{url}}}]}},{textParagraph:{text:"▼ この案件の連絡はスレッドで返信してください"}});
 const test=mode==="test";
 return {chat:{text:"#"+number+" "+esc(product)+" "+esc(sales),cardsV2:[{cardId:"order",card:{header:{title:test?"📦 新規受注（テスト）":"📦 新規受注",subtitle:number+"｜"+product+"｜"+sales},sections:[{widgets}]}}]},gmail:{subject:(test?"【テスト・新規受注】":"【新規受注】")+" "+number+" / "+product+" / "+sales,text:(test?"新しい受注が登録されました（テスト）":"新しい受注が登録されました")+"\n\n受注番号\n"+number+"\n\n品名 / 案件名\n"+product+"\n\n担当者\n"+sales+"\n\n案件フォルダ\n"+url}};
}
function selfTest(){
 const testOrigin="https://mqdriven-pro-test-m95fzufdl-bp-5f70f10d.vercel.app",prodOrigin="https://erp.example.invalid";
 const row={id:"70100000-0000-4000-8000-000000000001",orderNumber:"00123456",productName:"架空印刷案件",salespersonName:"試験 担当者",files:["作業指示書.pdf"]},url=prodOrigin+"/?orderEntryId="+row.id;
 const n=renderOrderNotice(row,{erpOrigin:prodOrigin,mode:"production"}),card=n.chat.cardsV2[0].card,w=card.sections[0].widgets;
 let passed=0;const ck=v=>{if(!v)throw Error("layout test "+passed);passed++};
 ck(n.chat.text==="#00123456 架空印刷案件 試験 担当者");
 ck(card.header.title==="📦 新規受注"&&card.header.subtitle==="00123456｜架空印刷案件｜試験 担当者");
 ck(w.slice(0,3).map(x=>x.decoratedText.topLabel).join("|")==="受注番号|品名 / 案件名|担当者");
 ck(w[0].decoratedText.text==="00123456");
 ck(w[3].decoratedText.text==='<a href="'+url+'">作業指示書.pdf</a>');
 ck(w[4].buttonList.buttons[0].text==="📁 案件フォルダ"&&w[4].buttonList.buttons[0].onClick.openLink.url===url);
 ck(w[5].textParagraph.text==="▼ この案件の連絡はスレッドで返信してください");
 ck(n.gmail.subject==="【新規受注】 00123456 / 架空印刷案件 / 試験 担当者");
 ck(n.gmail.text==="新しい受注が登録されました\n\n受注番号\n00123456\n\n品名 / 案件名\n架空印刷案件\n\n担当者\n試験 担当者\n\n案件フォルダ\n"+url);
 ck(!n.gmail.text.includes("添付ファイル")&&!n.gmail.text.includes("作業指示書.pdf"));
 ck(!JSON.stringify(n).includes("/storage/v1/")&&!JSON.stringify(n).includes("ci.bp.express"));
 const t=renderOrderNotice({...row,orderNumber:"TEST-NOTIFY-ATTACH-001",productName:"<users/all> & <b>試験</b>",files:['<a href="https://example.invalid">資料</a>.pdf']},{erpOrigin:testOrigin,mode:"test"});
 ck(t.chat.text.startsWith("#TEST-NOTIFY-ATTACH-001 ")&&!t.chat.text.includes("<users/all>"));
 ck(t.chat.cardsV2[0].card.header.title==="📦 新規受注（テスト）"&&t.gmail.subject.startsWith("【テスト・新規受注】 "));
 ck(t.chat.cardsV2[0].card.sections[0].widgets[3].decoratedText.text.includes("&lt;a href=&quot;")&&!t.chat.cardsV2[0].card.sections[0].widgets[3].decoratedText.text.includes('href="https://example.invalid"'));
 ck(renderOrderNotice({...row,files:[]},{erpOrigin:prodOrigin,mode:"production"}).chat.cardsV2[0].card.sections[0].widgets.length===5);
 for(const [r,c] of [[{...row,productName:"a\r\nBcc: x"},{erpOrigin:prodOrigin,mode:"production"}],[{...row,id:"../"},{erpOrigin:prodOrigin,mode:"production"}],[{...row,files:Array(11).fill("a.pdf")},{erpOrigin:prodOrigin,mode:"production"}],[row,{erpOrigin:prodOrigin+"/?x",mode:"production"}],[row,{erpOrigin:testOrigin,mode:"production"}],[row,{erpOrigin:testOrigin,mode:"test"}],[{...row,orderNumber:"TEST-X"},{erpOrigin:prodOrigin,mode:"production"}]]){let denied=false;try{renderOrderNotice(r,c)}catch{denied=true}ck(denied)}
 return {passed,externalRequests:0};
}
export {renderOrderNotice,selfTest};
