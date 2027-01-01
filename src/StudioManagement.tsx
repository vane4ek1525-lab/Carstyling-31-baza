import { useMemo, useState } from "react";
import { BarChart3, Boxes, CalendarClock, ClipboardCheck, PackagePlus, Users, Wallet } from "lucide-react";

type Material = { id: string; name: string; unit: string; stock: number; price: number; minStock: number };
type ChecklistItem = { title: string; done: boolean };
type Work = { id: number; date: string; time?: string; status?: "Запланировано" | "В работе" | "Выполнено" | "Отменено"; services: { name: string; category: string; price: number; cost?: number }[]; checklist?: ChecklistItem[]; materials?: { inventoryId: string; name: string; quantity: number; unit: string; unitCost: number }[]; durationMinutes?: number };
type Car = { id: number; brand: string; model: string; plate: string; works: Work[] };
type Client = { id: number; name: string; phone: string; cars: Car[] };
type Appointment = { id: number; date: string; time: string; clientId: number; status: string };
type Settings = { inventory?: Material[]; workdayStart?: string; workdayEnd?: string; slotMinutes?: number };
type RecordItem = { client: Client; car: Car; work: Work };
const CHECKLIST = ["Фото автомобиля до начала работ", "Осмотр кузова и фиксация дефектов", "Согласование объёма и стоимости", "Выполнение работ по технологии", "Контроль качества и проверка результата", "Фото после работ и выдача автомобиля"];
const money = (value: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value) + " ₽";
const dateKey = (date: Date) => [date.getFullYear(), String(date.getMonth()+1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-");
const completed = (work: Work) => !work.status || work.status === "Выполнено";
const revenueOf = (work: Work) => completed(work) ? work.services.reduce((s, item) => s + (Number(item.price)||0), 0) : 0;
const expensesOf = (work: Work) => completed(work) ? work.services.reduce((s, item) => s + (Number(item.cost)||0), 0) + (work.materials||[]).reduce((s,item)=>s+item.quantity*item.unitCost,0) : 0;
function periodRange(period: string) {
  const now = new Date(); const start = new Date(now); const end = new Date(now);
  if (period === "day") { start.setHours(0,0,0,0); end.setHours(23,59,59,999); }
  if (period === "week") { start.setDate(now.getDate() - ((now.getDay()+6)%7)); start.setHours(0,0,0,0); end.setTime(start.getTime()); end.setDate(start.getDate()+6); end.setHours(23,59,59,999); }
  if (period === "month") { start.setDate(1); start.setHours(0,0,0,0); end.setMonth(start.getMonth()+1,0); end.setHours(23,59,59,999); }
  if (period === "year") { start.setMonth(0,1); start.setHours(0,0,0,0); end.setMonth(11,31); end.setHours(23,59,59,999); }
  return { from: dateKey(start), to: dateKey(end) };
}
function previousPeriodRange(period: string) {
  const now = new Date(); let start: Date; let end: Date;
  if (period === "day") { start = new Date(now); start.setDate(now.getDate()-1); end = new Date(start); }
  else if (period === "week") { start = new Date(now); start.setDate(now.getDate()-((now.getDay()+6)%7)-7); end = new Date(start); end.setDate(start.getDate()+6); }
  else if (period === "month") { start = new Date(now.getFullYear(),now.getMonth()-1,1); end = new Date(now.getFullYear(),now.getMonth(),0); }
  else { start = new Date(now.getFullYear()-1,0,1); end = new Date(now.getFullYear()-1,11,31); }
  return {from:dateKey(start),to:dateKey(end)};
}
function formatDate(value: string) { return /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(value+"T12:00:00").toLocaleDateString("ru-RU",{day:"2-digit",month:"short"}) : value; }

export default function StudioManagement({ clients, appointments, settings, onSaveSettings, onUpdateWork }: {
  clients: Client[]; appointments: Appointment[]; settings: Settings;
  onSaveSettings: (next: Settings) => void;
  onUpdateWork: (clientId: number, carId: number, workId: number, patch: Partial<Work>) => void;
}) {
  const [section, setSection] = useState<"overview"|"inventory"|"checklist"|"schedule">("overview");
  const [period, setPeriod] = useState("month");
  const [newName, setNewName] = useState(""); const [newUnit, setNewUnit] = useState("шт.");
  const [newStock, setNewStock] = useState("0"); const [newPrice, setNewPrice] = useState("0"); const [filmRollPrice, setFilmRollPrice] = useState("");
  const [restock, setRestock] = useState<Record<string,string>>({});
  const [usage, setUsage] = useState<Record<string,{itemId:string;quantity:string}>>({});
  const all: RecordItem[] = useMemo(()=>clients.flatMap(client=>client.cars.flatMap(car=>car.works.map(work=>({client,car,work})))),[clients]);
  const finished = all.filter(x=>completed(x.work));
  const range = periodRange(period);
  const selected = finished.filter(x=>x.work.date>=range.from && x.work.date<=range.to);
  const revenue = selected.reduce((sum,x)=>sum+revenueOf(x.work),0);
  const expenses = selected.reduce((sum,x)=>sum+expensesOf(x.work),0);
  const profit = revenue-expenses;
  const avg = selected.length ? revenue/selected.length : 0;
  const previousRange = previousPeriodRange(period);
  const previousSelected = finished.filter(x=>x.work.date>=previousRange.from && x.work.date<=previousRange.to);
  const previousRevenue = previousSelected.reduce((sum,x)=>sum+revenueOf(x.work),0);
  const previousExpenses = previousSelected.reduce((sum,x)=>sum+expensesOf(x.work),0);
  const previousProfit = previousRevenue-previousExpenses;
  const compare = (current:number, previous:number) => previous>0 ? (current-previous)/previous*100 : null;
  const revenueChange=compare(revenue,previousRevenue), expensesChange=compare(expenses,previousExpenses), profitChange=compare(profit,previousProfit);
  const customerStats = clients.map(client=>{
    const jobs=client.cars.flatMap(car=>car.works).filter(completed);
    const total=jobs.reduce((s,w)=>s+revenueOf(w),0);
    const last=jobs.map(w=>w.date).sort().slice(-1)[0]||"";
    return {client,jobs:jobs.length,total,last};
  }).sort((a,b)=>b.jobs-a.jobs || b.total-a.total);
  const repeatCount=customerStats.filter(x=>x.jobs>=2).length;
  const serviceRows = new Map<string,{name:string;category:string;revenue:number;cost:number;count:number;minutes:number}>();
  selected.forEach(({work})=>work.services.forEach(service=>{
    const key=service.category+"::"+service.name; const row=serviceRows.get(key)||{name:service.name,category:service.category,revenue:0,cost:0,count:0,minutes:0};
    const materialShare=(work.materials||[]).reduce((sum,item)=>sum+item.quantity*item.unitCost,0)/Math.max(1,work.services.length);
    row.revenue+=service.price||0; row.cost+=(service.cost||0)+materialShare; row.count++; row.minutes+=work.durationMinutes ? work.durationMinutes/work.services.length : 0; serviceRows.set(key,row);
  }));
  const ranking=[...serviceRows.values()].sort((a,b)=>(b.revenue-b.cost)-(a.revenue-a.cost));
  const inventory=settings.inventory||[];
  const activeWorks=all.filter(x=>x.work.status==="Запланировано"||x.work.status==="В работе");
  const manualInventory=inventory.filter(item=>item.id!=="protective-film-roll");
  const checklistWorks=all.filter(x=>x.work.status!=="Отменено");
  const addMaterial=()=>{
    const name=newName.trim(); if(!name) return;
    const item:Material={id:"mat-"+Date.now(),name,unit:newUnit,stock:Math.max(0,Number(newStock)||0),price:Math.max(0,Number(newPrice)||0),minStock:0};
    onSaveSettings({...settings,inventory:[...inventory,item]}); setNewName("");setNewStock("0");setNewPrice("0");
  };
  const addFilmRoll=()=>{
    const rollPrice=Number(filmRollPrice.replace(",","."));
    if(!Number.isFinite(rollPrice)||rollPrice<=0) return;
    const rollArea=15*1.52;
    const existing=inventory.find(item=>item.id==="protective-film-roll");
    const nextInventory=existing
      ? inventory.map(item=>item.id===existing.id?{...item,stock:Math.round((item.stock+rollArea)*10000)/10000,price:Math.round(((item.stock*item.price+rollPrice)/(item.stock+rollArea))*10000)/10000}:item)
      : [...inventory,{id:"protective-film-roll",name:"Защитная плёнка",unit:"м²",stock:rollArea,price:Math.round((rollPrice/rollArea)*10000)/10000,minStock:0}];
    onSaveSettings({...settings,inventory:nextInventory});
    setFilmRollPrice("");
  };
  const changeStock=(id:string,delta:number)=>{
    onSaveSettings({...settings,inventory:inventory.map(item=>item.id===id?{...item,stock:Math.max(0,item.stock+delta)}:item)});
  };
  const addUsage=(record:RecordItem)=>{
    const value=usage[String(record.work.id)]; const item=inventory.find(x=>x.id===value?.itemId); const quantity=Number(String(value?.quantity||"").replace(",",".")); 
    if(!item||!Number.isFinite(quantity)||quantity<=0||quantity>item.stock) return;
    const materials=[...(record.work.materials||[]),{inventoryId:item.id,name:item.name,quantity,unit:item.unit,unitCost:item.price}];
    onUpdateWork(record.client.id,record.car.id,record.work.id,{materials});
    onSaveSettings({...settings,inventory:inventory.map(x=>x.id===item.id?{...x,stock:Math.max(0,x.stock-quantity)}:x)});
    setUsage(current=>({...current,[String(record.work.id)]:{itemId:item.id,quantity:""}}));
  };
  const updateChecklist=(record:RecordItem,index:number,done:boolean)=>{
    const current=record.work.checklist?.length?record.work.checklist:CHECKLIST.map(title=>({title,done:false}));
    onUpdateWork(record.client.id,record.car.id,record.work.id,{checklist:current.map((item,i)=>i===index?{...item,done}:item)});
  };
  const start=settings.workdayStart||"09:00", finish=settings.workdayEnd||"19:00", slot=Math.max(15,Math.min(240,Number(settings.slotMinutes)||60));
  const slots=useMemo(()=>{
    const result:{date:string;time:string}[]=[];
    for(let d=0;d<7;d++){const date=new Date();date.setDate(date.getDate()+d);const key=dateKey(date);
      const booked=appointments.filter(a=>a.date===key&&["Запланирована","Подтверждена"].includes(a.status)).map(a=>{const [h,mn]=a.time.split(":").map(Number);return h*60+mn;}).filter(Number.isFinite);
      const [sh,sm]=start.split(":").map(Number),[eh,em]=finish.split(":").map(Number);
      for(let m=sh*60+sm;m+slot<=eh*60+em;m+=slot){const time=String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");if(!booked.some(b=>b<m+slot&&b+slot>m)&&(d>0||time>new Date().toTimeString().slice(0,5)))result.push({date:key,time});}
    } return result.slice(0,16);
  },[appointments,start,finish,slot]);
  return <section className="panel studio-tools">
    <div className="panel-head"><div><h2>Управление студией</h2><p>Постоянные клиенты, экономика, материалы и контроль работ</p></div></div>
    <div className="studio-tabs">
      <button className={section==="overview"?"active":""} onClick={()=>setSection("overview")}><BarChart3 size={16}/> Аналитика</button>
      <button className={section==="inventory"?"active":""} onClick={()=>setSection("inventory")}><Boxes size={16}/> Материалы</button>
      <button className={section==="checklist"?"active":""} onClick={()=>setSection("checklist")}><ClipboardCheck size={16}/> Чек-листы</button>
      <button className={section==="schedule"?"active":""} onClick={()=>setSection("schedule")}><CalendarClock size={16}/> Свободное время</button>
    </div>
    {section==="overview"&&<>
      <div className="studio-section-title"><Users size={17}/> Постоянные клиенты</div>
      <div className="studio-kpis"><div><span>Клиентов с 2+ выполненными работами</span><strong>{repeatCount}</strong></div><div><span>Всего клиентов</span><strong>{clients.length}</strong></div><div><span>Доля повторных клиентов</span><strong>{clients.length?Math.round(repeatCount/clients.length*100):0}%</strong></div></div>
      <div className="studio-client-list">{customerStats.slice(0,8).map(x=><div key={x.client.id}><strong>{x.client.name}</strong><span>{x.jobs} выполн. работ · последний визит: {x.last?formatDate(x.last):"—"}</span><b>{money(x.total)}</b></div>)}</div>
      <div className="studio-section-title"><Wallet size={17}/> Финансовая аналитика</div>
      <div className="studio-periods">{[["day","День"],["week","Неделя"],["month","Месяц"],["year","Год"]].map(([key,label])=><button key={key} className={period===key?"active":""} onClick={()=>setPeriod(key)}>{label}</button>)}</div>
      <div className="studio-kpis finance"><div><span>Выручка</span><strong>{money(revenue)}</strong></div><div><span>Расходы</span><strong>{money(expenses)}</strong></div><div><span>Чистая прибыль</span><strong>{money(profit)}</strong></div><div><span>Средний чек</span><strong>{money(avg)}</strong></div></div><div className="studio-period-compare"><span>К предыдущему периоду:</span><b>Выручка {revenueChange===null?"нет базы":(revenueChange>=0?"+":"")+revenueChange.toFixed(0)+"%"}</b><b>Расходы {expensesChange===null?"нет базы":(expensesChange>=0?"+":"")+expensesChange.toFixed(0)+"%"}</b><b>Прибыль {profitChange===null?"нет базы":(profitChange>=0?"+":"")+profitChange.toFixed(0)+"%"}</b></div>
      <div className="studio-section-title"><BarChart3 size={17}/> Прибыльность услуг за период</div>
      <div className="studio-service-list">{ranking.map((x,i)=><div key={x.category+"::"+x.name}><span className="studio-rank">{i+1}</span><div><strong>{x.category} — {x.name}</strong><small>{x.count} оказаний{x.minutes? " · "+Math.round(x.minutes/60*10)/10+" ч · "+money((x.revenue-x.cost)/(x.minutes/60))+"/ч":""}</small></div><b>{money(x.revenue-x.cost)}</b></div>)}{!ranking.length&&<p className="settings-help">За выбранный период выполненных услуг нет.</p>}</div>
      <div className="settings-help">Время по услугам появится после заполнения длительности заказа. Если в заказе несколько услуг, время и стоимость материалов распределяются между ними поровну. Прибыль считается по завершённым работам.</div>
    </>}
    {section==="inventory"&&<>
      <div className="studio-section-title"><Boxes size={17}/> Остатки материалов</div>
      <div className="studio-film-roll">
        <div><strong>Защитная плёнка</strong><small>Рулон 15 м × 1,52 м = 22,8 м². Автосписание при завершении заказа по размерам деталей. Пример: 0,85 × 0,75 = 0,6375 м².</small></div>
        <input aria-label="Закупочная цена одного рулона защитной плёнки" type="number" min="0.01" step="0.01" value={filmRollPrice} onChange={e=>setFilmRollPrice(e.target.value)} placeholder="Цена рулона, ₽"/>
        <button className="primary-btn" type="button" disabled={!filmRollPrice||Number(filmRollPrice.replace(",","."))<=0} onClick={addFilmRoll}><PackagePlus size={16}/> Добавить рулон</button>
        <small>Остаток: {inventory.find(item=>item.id==="protective-film-roll")?.stock.toLocaleString("ru-RU",{maximumFractionDigits:4})||"0"} м²</small>
      </div>
      <div className="studio-inventory-form"><input value={newName} onChange={e=>setNewName(e.target.value)} placeholder="Название материала"/><select value={newUnit} onChange={e=>setNewUnit(e.target.value)}><option>шт.</option><option>м</option><option>м²</option><option>л</option><option>кг</option><option>уп.</option></select><input type="number" min="0" step="0.01" value={newStock} onChange={e=>setNewStock(e.target.value)} placeholder="Начальный остаток"/><input type="number" min="0" step="0.01" value={newPrice} onChange={e=>setNewPrice(e.target.value)} placeholder="Цена за единицу"/><button className="primary-btn" type="button" onClick={addMaterial}><PackagePlus size={16}/> Добавить</button></div>
      <div className="studio-material-list">{inventory.map(item=><div key={item.id}><div><strong>{item.name}</strong><small>{money(item.price)} / {item.unit}</small></div><b className={item.stock<=item.minStock?"low-stock":""}>{item.stock} {item.unit}</b>{item.id!=="protective-film-roll"&&<div className="studio-stock-actions"><input aria-label={"Пополнение "+item.name} type="number" min="0" step="0.01" value={restock[item.id]||""} placeholder="Кол-во" onChange={e=>setRestock(v=>({...v,[item.id]:e.target.value}))}/><button type="button" onClick={()=>{const amount=Number(restock[item.id]);if(amount>0){changeStock(item.id,amount);setRestock(v=>({...v,[item.id]:""}));}}}>Пополнить</button></div>}</div>)}{!inventory.length&&<p className="settings-help">Защитную плёнку добавляйте рулонами выше. Остальные материалы, шумку, химию и расходники можно добавлять вручную.</p>}</div>
      <div className="studio-section-title"><PackagePlus size={17}/> Списание в заказ</div>
      <p className="settings-help">Выберите материал и количество у активной работы. Стоимость списания добавится к расходам заказа, остаток уменьшится.</p>
      {activeWorks.map(record=><div className="studio-usage-row" key={record.work.id}><div><strong>{record.client.name} · {record.car.brand} {record.car.model}</strong><small>{formatDate(record.work.date)} · {record.work.services.map(s=>s.name).join(", ")}</small></div><select value={usage[String(record.work.id)]?.itemId||""} onChange={e=>setUsage(v=>({...v,[String(record.work.id)]:{itemId:e.target.value,quantity:v[String(record.work.id)]?.quantity||""}}))}><option value="">Материал</option>{manualInventory.map(item=><option key={item.id} value={item.id}>{item.name} · {item.stock} {item.unit}</option>)}</select><input type="text" inputMode="decimal" pattern="[0-9]+([,.][0-9]+)?" aria-label="Количество материала для списания" placeholder="Кол-во" value={usage[String(record.work.id)]?.quantity||""} onFocus={e=>e.currentTarget.select()} onChange={e=>setUsage(v=>({...v,[String(record.work.id)]:{itemId:v[String(record.work.id)]?.itemId||"",quantity:e.target.value.replace(/[^0-9,.]/g,"")}}))}/><button type="button" disabled={!usage[String(record.work.id)]?.itemId||!usage[String(record.work.id)]?.quantity} onClick={()=>addUsage(record)}>Списать</button></div>)}
      {!activeWorks.length&&<p className="settings-help">Нет активных заказов для списания материалов.</p>}
    </>}
    {section==="checklist"&&<>
      <div className="studio-section-title"><ClipboardCheck size={17}/> Контроль выполнения работ</div>
      {checklistWorks.map(record=>{const checklist=record.work.checklist?.length?record.work.checklist:CHECKLIST.map(title=>({title,done:false}));const done=checklist.filter(x=>x.done).length;return <article className="studio-check-card" key={record.work.id}><header><div><strong>{record.client.name} · {record.car.brand} {record.car.model}</strong><small>{formatDate(record.work.date)} · {record.work.status}</small></div><b>{done}/{checklist.length}</b><label className="studio-duration">Минуты работы<input type="number" min="0" step="5" defaultValue={record.work.durationMinutes || ""} onBlur={e=>{const value=Number(e.currentTarget.value);if(value>0&&value!==record.work.durationMinutes)onUpdateWork(record.client.id,record.car.id,record.work.id,{durationMinutes:value});}} placeholder="Длительность"/></label></header><div className="studio-check-progress"><i style={{width:(done/checklist.length*100)+"%"}}/></div>{checklist.map((item,index)=><label key={index}><input type="checkbox" checked={item.done} onChange={e=>updateChecklist(record,index,e.target.checked)}/>{item.title}</label>)}</article>})}
      {!checklistWorks.length&&<p className="settings-help">Нет работ для контроля.</p>}
    </>}
    {section==="schedule"&&<>
      <div className="studio-section-title"><CalendarClock size={17}/> Свободные окна на ближайшие 7 дней</div>
      <div className="studio-hours"><label>Начало дня<input type="time" value={start} onChange={e=>onSaveSettings({...settings,workdayStart:e.target.value})}/></label><label>Конец дня<input type="time" value={finish} onChange={e=>onSaveSettings({...settings,workdayEnd:e.target.value})}/></label><label>Шаг слотов<select value={slot} onChange={e=>onSaveSettings({...settings,slotMinutes:Number(e.target.value)})}>{[30,60,90,120].map(v=><option key={v} value={v}>{v} мин</option>)}</select></label></div>
      <div className="studio-slots">{slots.map(x=><div key={x.date+x.time}><strong>{formatDate(x.date)}</strong><span>{x.time}</span></div>)}</div>
      {!slots.length&&<p className="settings-help">Свободных окон по текущим настройкам не найдено.</p>}
      <p className="settings-help">Каждая существующая запись резервирует один выбранный шаг слотов. Точная длительность отдельных услуг пока не учитывается.</p>
    </>}
  </section>;
}
