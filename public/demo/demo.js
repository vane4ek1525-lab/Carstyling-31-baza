(() => {
const key = new URLSearchParams(location.hash.slice(1)).get("key") || "";
const $ = id => document.getElementById(id);
const safe = value => String(value ?? "");
let state = { clients: [], appointments: [] };
let cryptoKey = null;
const storageKey = "carstyling31-demo-" + key.slice(0,16);
function el(tag, cls, value){const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n;}
function dateText(value){if(!value)return "Дата не указана";const d=new Date(value+"T12:00:00");return Number.isNaN(d.getTime())?value:d.toLocaleDateString("ru-RU",{day:"2-digit",month:"long",year:"numeric"});}
async function save(){render();if(!cryptoKey)return;try{const iv=crypto.getRandomValues(new Uint8Array(12));const bytes=new TextEncoder().encode(JSON.stringify(state));const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},cryptoKey,bytes);const data=new Uint8Array(encrypted);localStorage.setItem(storageKey,JSON.stringify({iv:btoa(String.fromCharCode(...iv)),data:btoa(String.fromCharCode(...data))}));}catch{}}
function render(){
$("clientCount").textContent=state.clients.length;
$("carCount").textContent=state.clients.reduce((n,c)=>n+(c.cars||[]).length,0);
$("appointmentCount").textContent=state.appointments.length;
const clients=$("clientList");clients.replaceChildren();
if(!state.clients.length)clients.append(el("div","empty","Добавьте первого тестового клиента."));
state.clients.forEach(c=>{const row=el("div","item");const left=el("div");left.append(el("strong","",c.name),el("small","",((c.cars||[])[0]||{}).brand+" "+(((c.cars||[])[0]||{}).model||"")));const actions=el("div","actions");const del=el("button","action delete","Удалить");del.type="button";del.addEventListener("click",()=>{state.clients=state.clients.filter(x=>x.id!==c.id);state.appointments=state.appointments.filter(x=>x.clientId!==c.id);save();});actions.append(del);row.append(left,actions);clients.append(row);});
const appointments=$("appointmentList"),overview=$("overviewAppointments");appointments.replaceChildren();overview.replaceChildren();
if(!state.appointments.length){appointments.append(el("div","empty","Записей пока нет."));overview.append(el("div","empty","Записей пока нет."));}
state.appointments.slice().sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)).forEach(a=>{const client=state.clients.find(c=>c.id===a.clientId);const makeRow=()=>{const row=el("div","item");const left=el("div");left.append(el("strong","",a.service),el("small","",dateText(a.date)+" · "+a.time+" · "+(client?client.name:"Клиент удалён")));const del=el("button","action delete","Удалить");del.type="button";del.addEventListener("click",()=>{state.appointments=state.appointments.filter(x=>x.id!==a.id);save();});row.append(left,del);return row;};appointments.append(makeRow());overview.append(makeRow());});
const select=$("appointmentClient");select.replaceChildren();state.clients.forEach(c=>{const o=document.createElement("option");o.value=c.id;o.textContent=c.name;select.append(o);});
}
function showTab(tab){["overview","clients","calendar"].forEach(x=>$(x).classList.toggle("hidden",x!==tab));document.querySelectorAll("[data-tab]").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));}
document.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>showTab(b.dataset.tab)));
document.querySelectorAll("[data-open]").forEach(b=>b.addEventListener("click",()=>{const id=b.dataset.open==="client"?"clientFormPanel":"appointmentFormPanel";$(id).classList.remove("hidden");if(id==="appointmentFormPanel"&&!state.clients.length){showTab("clients");$("clientFormPanel").classList.remove("hidden");}}));
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>$(b.dataset.close).classList.add("hidden")));
$("clientForm").addEventListener("submit",e=>{e.preventDefault();const f=new FormData(e.currentTarget);state.clients.push({id:Date.now(),name:safe(f.get("name")),phone:safe(f.get("phone")),cars:[{id:Date.now()+1,brand:safe(f.get("brand")),model:safe(f.get("model")),plate:safe(f.get("plate"))}]});e.currentTarget.reset();$("clientFormPanel").classList.add("hidden");save();});
$("appointmentForm").addEventListener("submit",e=>{e.preventDefault();const f=new FormData(e.currentTarget);state.appointments.push({id:Date.now(),clientId:Number(f.get("clientId")),date:safe(f.get("date")),time:safe(f.get("time")),service:safe(f.get("service")),note:safe(f.get("note")),status:"Запланирована"});e.currentTarget.reset();$("appointmentFormPanel").classList.add("hidden");save();});
async function start(){
if(!/^[a-f0-9]{64}$/.test(key))throw new Error("Ссылка недействительна или отключена.");
const url=new URL("../demo-feed/data.enc.json",location.href);url.searchParams.set("v",Date.now());
const response=await fetch(url,{cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer"});if(!response.ok)throw new Error("Демо-доступ закрыт или ссылка отключена.");
const envelope=await response.json();if(envelope.algorithm!=="AES-256-GCM")throw new Error("Неверный формат демосреды.");
const raw=new Uint8Array(key.match(/.{2}/g).map(x=>parseInt(x,16)));
cryptoKey=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt","decrypt"]);
const iv=Uint8Array.from(atob(envelope.iv),c=>c.charCodeAt(0)),data=Uint8Array.from(atob(envelope.data),c=>c.charCodeAt(0));
const plaintext=await crypto.subtle.decrypt({name:"AES-GCM",iv},cryptoKey,data);const seed=JSON.parse(new TextDecoder().decode(plaintext));
if(seed.enabled!==true)throw new Error("Демо-доступ отключён.");
state=seed.data;
try{const saved=JSON.parse(localStorage.getItem(storageKey)||"null");if(saved&&saved.iv&&saved.data){const savedIv=Uint8Array.from(atob(saved.iv),c=>c.charCodeAt(0));const savedData=Uint8Array.from(atob(saved.data),c=>c.charCodeAt(0));const savedPlain=await crypto.subtle.decrypt({name:"AES-GCM",iv:savedIv},cryptoKey,savedData);const restored=JSON.parse(new TextDecoder().decode(savedPlain));if(restored&&Array.isArray(restored.clients)&&Array.isArray(restored.appointments))state=restored;}}catch{}
if(!state||!Array.isArray(state.clients)||!Array.isArray(state.appointments))throw new Error("Данные демонстрации повреждены.");
render();
window.setInterval(async()=>{try{const check=new URL("../demo-feed/data.enc.json",location.href);check.searchParams.set("verify",Date.now());const response=await fetch(check,{cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer"});if(!response.ok)throw new Error("Демонстрационный доступ закрыт владельцем.");}catch(error){document.querySelector(".shell").replaceChildren(el("h1","h1","Демо отключено"),el("div","danger",error.message));}},30000);
}
start().catch(error=>{document.querySelector(".shell").replaceChildren(el("h1","h1","Демо недоступно"),el("div","danger",error.message));});
})();