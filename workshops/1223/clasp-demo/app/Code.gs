/**
 * 公開課教學版：請在「測試用」Google 試算表的擴充功能 > Apps Script 貼上。
 * 這份程式不讀取或修改正式 115 學年度資料。
 * 時區：appsscript.json 已設為 Asia/Taipei。
 *
 * 【修正紀錄（工作坊版）】
 *  1. 開始／結束時間以文字寫入總表，避免試算表自動轉成時間值，導致同步時「時間請填 HH:mm」錯誤。
 *  2. time_() 也接受試算表的時間值，舊資料一樣能同步。
 *  3. calendarId 未設定時，自動建立／沿用「公開課練習日曆」，講師不用先手動複製日曆 ID。
 *  4. 學校網域 CFG.domain 留白時，自動用執行者帳號的網域，任何學校帳號都能直接用。
 *  5. 部署一覽表後把網址貼到 CFG.dashboardUrl；學校帳號的 getUrl() 會給出打不開的網址。
 */
const CFG = {
  year: 115,
  domain: '',   // 留白＝自動用「執行程式的人」的學校網域（例如 ms.tyc.edu.tw）；要指定再填
  calendarId: '',   // 留白＝自動建立「公開課練習日曆」；要用指定日曆再填日曆 ID
  dashboardUrl: '', // 部署網頁後，把 /exec 網址貼在引號裡（通知信會用到）
  master: '公開課總表', roster: '教師名冊', notices: '通知佇列',
  tz: 'Asia/Taipei'
};
const HEAD = ['學年度','姓名','電子郵件','職稱','日期','開始時間','結束時間','授課班級','地點','觀課人員','狀態','日曆活動ID','更新時間'];
const NOTICE_HEAD = ['勾選寄送','類型','姓名','電子郵件','主旨','內容','寄送時間','結果'];
const Q = {name:'姓名', role:'職稱', date:'公開課日期', start:'開始時間（HH:mm）', end:'結束時間（HH:mm）',
  klass:'授課班級', place:'地點', observers:'觀課人員（以、分隔）'};

function onOpen() {
  SpreadsheetApp.getUi().createMenu('公開課教學系統')
    .addItem('1. 建立資料表與兩份表單', 'setupDemo')
    .addItem('2. 安裝表單觸發器', 'installDemoTriggers')
    .addItem('3. 同步全部課程到日曆', 'syncAllLessons')
    .addItem('4. 建立三類通知佇列', 'buildNoticeQueue')
    .addItem('5. 勾選全部通知', 'selectAllNotices')
    .addItem('6. 寄送已勾選通知', 'sendSelectedNotices')
    .addItem('測試：產生模擬資料', 'addTestData')
    .addItem('測試：用我的帳號建立一筆', 'addMyRealTest')
    .addItem('查看兩份表單及網頁網址', 'showDemoLinks')
    .addToUi();
}
/** 學校網域：CFG.domain 有填就用它，沒填就用執行者（擁有者）帳號的網域 */
function dashUrl_(){
  // 學校帳號下 getUrl() 會給出打不開的網址，所以只用 CFG 填好的網址
  return CFG.dashboardUrl || '';
}
function domain_(){
  if (CFG.domain) return String(CFG.domain).toLowerCase();
  const me = String(Session.getEffectiveUser().getEmail() || '');
  return (me.split('@')[1] || '').toLowerCase();
}
function showDemoLinks(){
  const p=PropertiesService.getDocumentProperties();
  SpreadsheetApp.getUi().alert('新增表單：'+(p.getProperty('NEW_FORM_URL')||'尚未建立')+
    '\n修改表單：'+(p.getProperty('CHANGE_FORM_URL')||'尚未建立')+
    '\n儀表板：'+(dashUrl_()||'尚未設定：部署後把 /exec 網址貼到 CFG.dashboardUrl'));
}

function sheet_(name, headers) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let s = ss.getSheetByName(name);
  if (!s) s = ss.insertSheet(name);
  if (s.getLastRow() === 0) s.appendRow(headers);
  return s;
}
function setupDemo() {
  sheet_(CFG.master, HEAD); sheet_(CFG.roster, ['姓名','電子郵件','職稱']);
  sheet_(CFG.notices, NOTICE_HEAD);
  const props = PropertiesService.getDocumentProperties();
  ['新增／補填公開課','修改公開課時間'].forEach((title, i) => {
    const key = i ? 'CHANGE_FORM_ID' : 'NEW_FORM_ID';
    if (props.getProperty(key)) return; // 重跑不會重建表單
    const f = FormApp.create(CFG.year + '學年度' + title);
    f.setDescription('請使用學校信箱登入；修改申請必須使用原填報信箱。');
    f.setCollectEmail(true);
    if (!i) {
      f.addTextItem().setTitle(Q.name).setRequired(true);
      f.addTextItem().setTitle(Q.role).setRequired(true);
    }
    f.addDateItem().setTitle(Q.date).setRequired(true);
    [Q.start,Q.end,Q.klass,Q.place,Q.observers].forEach(x => f.addTextItem().setTitle(x).setRequired(true));
    props.setProperty(key, f.getId());
    props.setProperty(i ? 'CHANGE_FORM_URL' : 'NEW_FORM_URL', f.getPublishedUrl());
  });
  targetCalendar_(); // 順便建立／確認測試日曆
  SpreadsheetApp.getUi().alert('資料表、兩份表單、測試日曆都已建立。\n下一步：先在「教師名冊」填入測試教師，再選「2. 安裝表單觸發器」。');
}

function installDemoTriggers() {
  const props = PropertiesService.getDocumentProperties();
  const ids = [props.getProperty('NEW_FORM_ID'), props.getProperty('CHANGE_FORM_ID')];
  if (ids.some(x => !x)) throw Error('請先執行 setupDemo');
  const handlers = ['onNewLesson','onLessonChange'];
  ScriptApp.getProjectTriggers().filter(t => handlers.includes(t.getHandlerFunction())).forEach(t => ScriptApp.deleteTrigger(t));
  ids.forEach((id,i) => ScriptApp.newTrigger(handlers[i]).forForm(FormApp.openById(id)).onFormSubmit().create());
}

function answers_(e) {
  if (!e || !e.response) throw Error('只能由表單提交觸發');
  const a = {};
  e.response.getItemResponses().forEach(x => a[x.getItem().getTitle()] = x.getResponse());
  const email = String(e.response.getRespondentEmail() || '').trim().toLowerCase();
  if (!email.endsWith('@' + domain_())) throw Error('須使用學校信箱');
  const date = a[Q.date] instanceof Date ? a[Q.date] : new Date(a[Q.date]);
  const day = Utilities.formatDate(date, CFG.tz, 'yyyy-MM-dd');
  const start = time_(a[Q.start]), end = time_(a[Q.end]);
  const begin = new Date(day+'T'+start+':00+08:00'), finish = new Date(day+'T'+end+':00+08:00');
  const year = Number(day.slice(0,4)), month = Number(day.slice(5,7)), first = CFG.year+1911;
  if (year < first || year > first+1 || (year === first && month < 8) || (year === first+1 && month > 7))
    throw Error('日期不在 '+CFG.year+' 學年度');
  if (finish <= begin) throw Error('結束時間必須晚於開始時間');
  const observers = String(a[Q.observers] || '').split(/[、,，;；]/).map(x=>x.trim()).filter(Boolean);
  if (observers.length < 2) throw Error('觀課人員至少兩位，請用「、」分隔');
  return {email, day, start, end, begin, finish, klass:String(a[Q.klass]||''),
    place:String(a[Q.place]||''), observers:observers.join('、'), name:String(a[Q.name]||''), role:String(a[Q.role]||'')};
}
function time_(v) {
  if (v instanceof Date) v = Utilities.formatDate(v, SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), 'HH:mm');
  const m = String(v||'').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!m) throw Error('時間請填 HH:mm，例如 09:40');
  return m[1].padStart(2,'0')+':'+m[2];
}
function findByEmail_(s,email) {
  if (s.getLastRow()<2) return 0;
  const data=s.getRange(2,1,s.getLastRow()-1,HEAD.length).getValues();
  const i=data.findIndex(r=>Number(r[0])===CFG.year && String(r[2]).toLowerCase()===email);
  return i<0?0:i+2;
}
function rosterPerson_(email) {
  const s=sheet_(CFG.roster,['姓名','電子郵件','職稱']);
  if(s.getLastRow()<2)return null;
  const row=s.getRange(2,1,s.getLastRow()-1,3).getValues()
    .find(r=>String(r[1]).trim().toLowerCase()===email);
  return row ? {name:String(row[0]),role:String(row[2])} : null;
}

function onNewLesson(e) { saveSubmission_(e,false); }
function onLessonChange(e) { saveSubmission_(e,true); }
function saveSubmission_(e,isChange) {
  const lock=LockService.getDocumentLock(); lock.waitLock(30000);
  try {
    const v=answers_(e), s=sheet_(CFG.master,HEAD), old=findByEmail_(s,v.email);
    const person=rosterPerson_(v.email);
    if (!person) throw Error('教師名冊找不到此 Email，交由承辦人核對');
    if (isChange && !old) throw Error('修改信箱與原填報信箱不符，未更動總表');
    if (!isChange && v.name.trim()!==person.name.trim()) throw Error('姓名與教師名冊不符');
    const id=old?String(s.getRange(old,12).getValue()||''):'';
    const row=[CFG.year,person.name,v.email,person.role,v.day,v.start,v.end,v.klass,v.place,v.observers,'待同步',id,new Date()];
    const n=old||s.getLastRow()+1;
    s.getRange(n,6,1,2).setNumberFormat('@'); // 時間當文字存，不讓試算表自動轉換
    s.getRange(n,1,1,HEAD.length).setValues([row]);
    syncRow_(s,n);
  } finally { lock.releaseLock(); }
}

function targetCalendar_() {
  let id=CFG.calendarId;
  if(!id){
    const p=PropertiesService.getDocumentProperties();
    id=p.getProperty('DEMO_CALENDAR_ID');
    if(!id||!CalendarApp.getCalendarById(id)){
      id=CalendarApp.createCalendar('公開課練習日曆',{color:CalendarApp.Color.TEAL}).getId();
      p.setProperty('DEMO_CALENDAR_ID',id);
    }
  }
  const c=CalendarApp.getCalendarById(id);
  if(!c)throw Error('無法存取指定日曆');
  return c;
}
function owned_(cal,event) {
  if(!event)return false;
  const a=new Date(event.getStartTime().getTime()-60000), b=new Date(event.getEndTime().getTime()+60000);
  return cal.getEvents(a,b).some(x=>x.getId()===event.getId());
}
function syncRow_(s,n) {
  const r=s.getRange(n,1,1,HEAD.length).getValues()[0];
  const day=r[4] instanceof Date?Utilities.formatDate(r[4],CFG.tz,'yyyy-MM-dd'):String(r[4]).replaceAll('/','-');
  const cal=targetCalendar_(), start=new Date(day+'T'+time_(r[5])+':00+08:00');
  const end=new Date(day+'T'+time_(r[6])+':00+08:00');
  const name=String(r[1]), id=String(r[11]||'');
  let ev=id?cal.getEventById(id):null;
  if(ev && (!owned_(cal,ev)||ev.getTitle()!==name))ev=null;
  // 只在同時段搜尋「同一教師」；同一天別的教師不會被覆寫。
  if(!ev)ev=cal.getEvents(new Date(start.getTime()-60000),new Date(end.getTime()+60000))
    .find(x=>x.getTitle()===name && x.getStartTime().getTime()===start.getTime())||null;
  const description='授課班級：'+r[7]+'\n觀課人員：'+r[9];
  if(ev){ev.setTime(start,end);ev.setLocation(String(r[8]));ev.setDescription(description);}
  else ev=cal.createEvent(name,start,end,{location:String(r[8]),description});
  s.getRange(n,11,1,3).setValues([['已同步',ev.getId(),new Date()]]);
}
function syncAllLessons() {
  const s=sheet_(CFG.master,HEAD), failures=[];
  for(let n=2;n<=s.getLastRow();n++){
    try{syncRow_(s,n);}catch(err){s.getRange(n,11).setValue('待確認：'+err.message);failures.push(n);}
  }
  SpreadsheetApp.getUi().alert('同步完成；待確認資料列：'+(failures.join('、')||'無'));
}

/** 測試用：一鍵產生模擬資料（虛構教師＋4 堂公開課），並同步到日曆。重複執行不會重複新增。 */
function addTestData() {
  const people = [
    ['測試教師甲','demo-a@example.org','導師'],
    ['測試教師乙','demo-b@example.org','導師'],
    ['測試教師丙','demo-c@example.org','科任'],
    ['測試教師丁','demo-d@example.org','導師'],
    ['測試教師戊','demo-e@example.org','科任'],  // 戊、己 故意不排課 → 一覽表「尚未填寫」
    ['測試教師己','demo-f@example.org','導師']
  ];
  const lessons = [ // 信箱, 日期, 開始, 結束, 班級, 地點, 觀課人員
    ['demo-a@example.org','2027-03-03','08:50','09:30','601','601教室','測試教師乙、測試教師丙'],
    ['demo-b@example.org','2027-03-10','10:00','10:40','502','自然教室','測試教師甲、測試教師丁'],
    ['demo-c@example.org','2027-03-17','13:30','14:10','403','403教室','測試教師甲、測試教師乙'],
    ['demo-d@example.org','2027-04-14','09:40','10:20','304','電腦教室','測試教師丙、測試教師戊']
  ];
  // 1. 教師名冊：沒有的才加
  const roster = sheet_(CFG.roster, ['姓名','電子郵件','職稱']);
  const have = roster.getLastRow() < 2 ? [] :
    roster.getRange(2, 2, roster.getLastRow()-1, 1).getValues().map(r => String(r[0]).trim().toLowerCase());
  const add = people.filter(p => !have.includes(p[1]));
  if (add.length) roster.getRange(roster.getLastRow()+1, 1, add.length, 3).setValues(add);
  // 2. 公開課總表：沒排過的才加，加完馬上同步到日曆
  const s = sheet_(CFG.master, HEAD);
  let n2 = 0;
  lessons.forEach(l => {
    if (findByEmail_(s, l[0])) return;
    const p = people.find(x => x[1] === l[0]);
    const n = s.getLastRow() + 1;
    s.getRange(n, 6, 1, 2).setNumberFormat('@');
    s.getRange(n, 1, 1, HEAD.length).setValues([[CFG.year, p[0], l[0], p[2], l[1], l[2], l[3], l[4], l[5], l[6], '待同步', '', new Date()]]);
    syncRow_(s, n);
    n2++;
  });
  SpreadsheetApp.getUi().alert('模擬資料完成：名冊新增 ' + add.length + ' 位、總表新增 ' + n2 + ' 堂（已同步到日曆）。\n' +
    '想自己測表單：選單「測試：用我的帳號建立一筆」。');
}

/** 測試用：用「我自己的帳號」走一次真實流程（名冊 → 預填表單 → 提交 → 總表 → 日曆）。 */
function addMyRealTest() {
  const ui = SpreadsheetApp.getUi();
  const me = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  if (!me.endsWith('@' + domain_())) { ui.alert('請用學校帳號（@' + domain_() + '）開這份試算表再試一次。'); return; }
  // 1. 名冊：沒有我就加（第一次會問姓名、職稱）
  let person = rosterPerson_(me);
  if (!person) {
    const a = ui.prompt('把你加進教師名冊', '請輸入你的姓名（之後填表單要一模一樣）：', ui.ButtonSet.OK_CANCEL);
    if (a.getSelectedButton() !== ui.Button.OK || !a.getResponseText().trim()) return;
    const b = ui.prompt('把你加進教師名冊', '職稱（例如：導師、科任）：', ui.ButtonSet.OK_CANCEL);
    if (b.getSelectedButton() !== ui.Button.OK) return;
    person = {name: a.getResponseText().trim(), role: b.getResponseText().trim() || '教師'};
    sheet_(CFG.roster, ['姓名','電子郵件','職稱']).appendRow([person.name, me, person.role]);
  }
  // 2. 門鈴沒裝就順手裝好
  const hasTrigger = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'onNewLesson');
  if (!hasTrigger) installDemoTriggers();
  // 3. 做一個「已幫你填好」的新增表單連結，打開按提交就好
  const id = PropertiesService.getDocumentProperties().getProperty('NEW_FORM_ID');
  if (!id) { ui.alert('請先執行選單「1. 建立資料表與兩份表單」'); return; }
  const form = FormApp.openById(id), r = form.createResponse();
  const fill = {}; fill[Q.name] = person.name; fill[Q.role] = person.role;
  fill[Q.start] = '10:00'; fill[Q.end] = '10:40'; fill[Q.klass] = '601'; fill[Q.place] = '601教室';
  fill[Q.observers] = '測試教師甲、測試教師乙';
  form.getItems().forEach(it => {
    const t = it.getTitle();
    if (t === Q.date) r.withItemResponse(it.asDateItem().createResponse(new Date((CFG.year + 1912) + '-05-12T12:00:00+08:00')));
    else if (fill[t]) r.withItemResponse(it.asTextItem().createResponse(fill[t]));
  });
  const url = r.toPrefilledUrl();
  const esc = x => String(x).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const html = HtmlService.createHtmlOutput(
    '<div style="font-family:sans-serif;font-size:15px;line-height:1.7">' +
    '<p>✅ 名冊已有：<b>' + esc(person.name) + '</b>（' + esc(me) + '）</p>' +
    '<p>① 按下面按鈕打開表單，資料已幫你填好，可以自己改。<br>② 用<b>同一個學校帳號</b>按「提交」。<br>③ 回到「公開課總表」，幾秒後出現你這一列，狀態「已同步」。</p>' +
    '<p><a href="' + esc(url) + '" target="_blank" style="display:inline-block;background:#12574e;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">打開預填好的新增表單</a></p></div>'
  ).setWidth(460).setHeight(300);
  ui.showModalDialog(html, '用我的帳號建立一筆');
}

function doGet() {
  const email=Session.getActiveUser().getEmail().toLowerCase();
  if(!email.endsWith('@'+domain_()))return HtmlService.createHtmlOutput('請以學校信箱登入查看。');
  return HtmlService.createTemplateFromFile('Dashboard').evaluate().setTitle(CFG.year+'學年度公開課一覽');
}
function dashboardData() {
  const viewer=Session.getActiveUser().getEmail().toLowerCase();
  if(!viewer.endsWith('@'+domain_()))throw Error('請使用學校信箱登入');
  const s=sheet_(CFG.master,HEAD), roster=sheet_(CFG.roster,['姓名','電子郵件','職稱']);
  const rows=s.getLastRow()<2?[]:s.getRange(2,1,s.getLastRow()-1,HEAD.length).getValues()
    .filter(r=>Number(r[0])===CFG.year).map(r=>({name:r[1],role:r[3],day:dateText_(r[4]),
      time:timeText_(r[5])+'–'+timeText_(r[6]),klass:r[7],place:r[8],observers:r[9],status:r[10]}));
  const filled=new Set(s.getLastRow()<2?[]:s.getRange(2,3,s.getLastRow()-1,1).getValues().map(r=>String(r[0]).toLowerCase()));
  const missing=roster.getLastRow()<2?[]:roster.getRange(2,1,roster.getLastRow()-1,3).getValues()
    .filter(r=>r[1]&&!filled.has(String(r[1]).toLowerCase())).map(r=>({name:r[0],role:r[2]}));
  const p=PropertiesService.getDocumentProperties();
  return {year:CFG.year,rows,missing,newUrl:p.getProperty('NEW_FORM_URL')||'',changeUrl:p.getProperty('CHANGE_FORM_URL')||''};
}
function timeText_(v){try{return time_(v);}catch(err){return String(v||'');}}
function dateText_(v){return v instanceof Date?Utilities.formatDate(v,CFG.tz,'yyyy/MM/dd'):String(v).replaceAll('-','/');}

function buildNoticeQueue() {
  const data=dashboardData(), s=sheet_(CFG.notices,NOTICE_HEAD);
  if(s.getLastRow()>1)s.getRange(2,1,s.getLastRow()-1,NOTICE_HEAD.length).clearContent();
  const p=PropertiesService.getDocumentProperties();
  const newUrl=p.getProperty('NEW_FORM_URL')||'',changeUrl=p.getProperty('CHANGE_FORM_URL')||'';
  const dashboard=dashUrl_()||'（儀表板網址尚未設定）';
  const out=[];
  data.missing.forEach(x=>{const person=rosterName_(x.name);if(person)out.push([false,'未填寫',x.name,person,'【公開課】請填報公開課資料',x.name+'老師您好：請填報公開課時間：'+newUrl+'\n公開課一覽：'+dashboard+'\n請使用學校信箱查看。','','']);});
  data.rows.forEach(x=>{const person=rosterName_(x.name);if(!person)return;
    const correction=String(x.status).includes('待確認')||String(x.status).includes('待補');
    const kind=correction?'資料修正':'資料確認';
    const body=x.name+'老師您好：您的公開課資料為 '+x.day+' '+x.time+'，地點 '+x.place+'，觀課人員 '+x.observers+'。\n請以學校信箱查看：'+dashboard+'\n如需修改：'+changeUrl;
    out.push([false,kind,x.name,person,'【公開課】'+kind,body,'','']);
  });
  if(out.length){s.getRange(2,1,out.length,NOTICE_HEAD.length).setValues(out);s.getRange(2,1,out.length,1).insertCheckboxes();}
}
function rosterName_(name){const s=sheet_(CFG.roster,['姓名','電子郵件','職稱']);if(s.getLastRow()<2)return '';
  const found=s.getRange(2,1,s.getLastRow()-1,3).getValues().filter(r=>String(r[0])===String(name));
  return found.length===1?String(found[0][1]):'';}
function selectAllNotices(){const s=sheet_(CFG.notices,NOTICE_HEAD);if(s.getLastRow()>1)s.getRange(2,1,s.getLastRow()-1,1).setValue(true);}
function sendSelectedNotices(){const s=sheet_(CFG.notices,NOTICE_HEAD), lock=LockService.getDocumentLock();lock.waitLock(30000);
  try{for(let n=2;n<=s.getLastRow();n++){const r=s.getRange(n,1,1,NOTICE_HEAD.length).getValues()[0];
    if(r[0]!==true||r[6])continue; // 已寄送者不重寄
    try{MailApp.sendEmail(String(r[3]),String(r[4]),String(r[5]));s.getRange(n,7,1,2).setValues([[new Date(),'已寄送']]);}
    catch(err){s.getRange(n,8).setValue('失敗：'+err.message);}
  }}finally{lock.releaseLock();}}
