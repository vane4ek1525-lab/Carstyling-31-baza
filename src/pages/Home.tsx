import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { trpc, useOnline, connectGithub, disconnectGithub, getRepoName, unlockGithub } from "@/lib/trpc";
import { secureStorage, hasSecureVault, hasStoredGithubConfig, setupVault, unlockVault } from "@/lib/secure-storage";
import { applyNeon } from "@/lib/color";
import LANCER_REFERENCE from "../lancer9-reference.jpeg.png";
import StudioManagement from "../StudioManagement";

const LOGO = import.meta.env.BASE_URL + "brand/logo.png";
const STAFF_SHARE_BASE_URL = "https://vane4ek1525-lab.github.io/Carstyling-31-baza/";
import { Search, Plus, CarFront, Users, ClipboardList, Settings, MoreHorizontal, Phone, CalendarDays, ChevronRight, X, Trash2, Sparkles, LayoutDashboard, Pencil, CalendarRange, TrendingUp, BarChart3, Send, Boxes } from "lucide-react";
import { loadConfig, fetchTelegramState, queueTelegramReminder, queueTelegramWorkEvent, fetchStaffShareConfig, saveStaffShareConfig, fetchDemoShareConfig, saveDemoShareConfig, type TelegramState, type StaffShareConfig, type DemoShareConfig } from "@/lib/github";

type WorkStatus = "Запланировано" | "В работе" | "Выполнено" | "Отменено";
type ServiceCategory = { name: string; items: string[] };
type DamageType = "dent" | "chip" | "deepScratch" | "lightScratch";
type DamageView = "top" | "left" | "right" | "front" | "rear";
type DamageMark = { x: number; y: number; type: DamageType; view?: DamageView; coordinateSpace?: "lancer9-reference-v1"; photo?: string };
type Work = { id: number; date: string; time?: string; status?: WorkStatus; damageMarks?: DamageMark[]; interiorPhotos?: string[]; interiorItems?: { title: string; done: boolean }[]; checklist?: { title: string; done: boolean }[]; materials?: { inventoryId: string; name: string; quantity: number; unit: string; unitCost: number }[]; filmStockConsumed?: boolean; durationMinutes?: number; services: { name: string; category: string; price: number; unitPrice?: number; quantity?: number; cost?: number; widthM?: number; heightM?: number; areaM2?: number; ratePerM2?: number }[]; note: string };
type ServiceDimension = { width: string; height: string };
type ServiceQuantities = Record<string, string>;
type Car = { id: number; plate: string; brand: string; model: string; photo?: string; works: Work[] };
type Client = { id: number; name: string; phone: string; telegramConnectCode?: string; debt?: number; cars: Car[] };
type AppointmentStatus = "Запланирована" | "Подтверждена" | "Завершена" | "Отменена";
type Appointment = { id: number; date: string; time: string; clientId: number; carId: number; service: string; category?: string; price?: number; note: string; status: AppointmentStatus; workId?: number };

type Modal = "client" | "editClient" | "clientDetail" | "car" | "editCar" | "work" | "appointment" | null;
type WorkRecord = { client: Client; car: Car; work: Work };

const statuses: WorkStatus[] = ["Запланировано", "В работе", "Выполнено", "Отменено"];
const serviceCategories: ServiceCategory[] = [
  { name: "Оклейка броне плёнкой", items: ["Капот","Крыша ЧГ","крыша полоса","Пер. крылья","П бампер","Фары","Птф","Ст ср","Ст з","Стп","ДВ П","ДВ З","КР ЗАД","ВЗБ","ПОРОГИ","ПОРОЖКИ ВНУТРИ","СТОП СИГНАЛЫ","ЗЕРКАЛА","СТЫК БАМПЕР КРЫЛО","Кр багажника","Свой вариант"] },
  { name: "Шумовиброизоляция", items: ["Двери","Пол","Крыша","Арки улица","Арки внутри","Кр багажника","Зад крылья","Капот","Подкрылки","Свой вариант"] },
  { name: "Фары", items: ["Полировка фар","Полировка + броня","Полировка + тонер","Броня фар","Тонер фар","Тонер стопов","Свой вариант"] },
  { name: "Электро", items: ["Уст. контурной подсветки салона","Уст. Магнитолы","Уст. Птф","Уст. Доводчиков дверей","Уст. Электро привода кр багажника","Пересвет приборки","Уст. БиЛед","Свой вариант"] },
  { name: "Доп услуги", items: ["Полировка автомобиля","Керамика","Антидождь","Подкрас сколов","Пайка пластиковых элементов","Оклейка винилом пластик салона","Антихром","Свой вариант"] },
];
const DEMO_CLIENT_IDS = new Set([1, 2, 3, 4]);
const DEMO_CLIENT_NAMES = new Set(["Александр Ковалёв", "Мария Белова", "Дмитрий Орлов", "Илья Мартынов"]);
function isDemoClient(client: Client) { return DEMO_CLIENT_IDS.has(client.id) && DEMO_CLIENT_NAMES.has(client.name); }
function withoutDemoClients(clients: Client[]) { return clients.filter(client => !isDemoClient(client)); }
const seed: Client[] = [];
type StudioSettings = { phone: string; city: string; filmRate: number; soundRate: number; serviceCategories: ServiceCategory[]; telegramBotUsername: string; telegramEnabled: boolean; telegramMessageTemplate: string; telegramReadyEnabled?: boolean; telegramReviewEnabled?: boolean; telegramReviewUrl?: string; inventory?: { id: string; name: string; unit: string; stock: number; price: number; minStock: number }[]; workdayStart?: string; workdayEnd?: string; slotMinutes?: number };
const defaultStudioSettings: StudioSettings = { phone: "+7 (4722) 00-31-31", city: "Белгород", filmRate: 0, soundRate: 0, serviceCategories, telegramBotUsername: "", telegramEnabled: false, telegramMessageTemplate: "Здравствуйте, {name}! Напоминаем о вашей записи в CARSTYLING 31.\nДата: {date}\nВремя: {time}\nУслуги:\n{services}\nИтого: {total}", telegramReadyEnabled: true, telegramReviewEnabled: true, telegramReviewUrl: "" };
function normalizeStudioSettings(value: unknown): StudioSettings {
  const raw = value && typeof value === "object" ? value as Partial<StudioSettings> : {};
  const sourceCategories = Array.isArray(raw.serviceCategories) ? raw.serviceCategories : serviceCategories;
  const normalizedCategories = sourceCategories
    .filter((category): category is ServiceCategory => Boolean(category && typeof category.name === "string" && Array.isArray(category.items)))
    .map(category => ({ name: category.name.trim(), items: category.items.filter((item): item is string => typeof item === "string" && Boolean(item.trim())).map(item => item.trim()) }))
    .filter(category => Boolean(category.name));
  return {
    ...defaultStudioSettings,
    ...raw,
    phone: typeof raw.phone === "string" ? raw.phone : defaultStudioSettings.phone,
    city: typeof raw.city === "string" ? raw.city : defaultStudioSettings.city,
    filmRate: Number.isFinite(Number(raw.filmRate)) ? Math.max(0, Number(raw.filmRate)) : 0,
    soundRate: Number.isFinite(Number(raw.soundRate)) ? Math.max(0, Number(raw.soundRate)) : 0,
    serviceCategories: normalizedCategories.length ? normalizedCategories : serviceCategories,
    telegramBotUsername: typeof raw.telegramBotUsername === "string" ? raw.telegramBotUsername.replace(/^@/, "").trim() : "",
    telegramEnabled: raw.telegramEnabled === true,
    telegramMessageTemplate: typeof raw.telegramMessageTemplate === "string" ? raw.telegramMessageTemplate : defaultStudioSettings.telegramMessageTemplate,
    telegramReadyEnabled: raw.telegramReadyEnabled !== false,
    telegramReviewEnabled: raw.telegramReviewEnabled !== false,
    telegramReviewUrl: typeof raw.telegramReviewUrl === "string" ? raw.telegramReviewUrl : "",
  };
}

const carBrandSlugs: Record<string, string> = {
  "audi": "audi", "ауди": "audi", "bmw": "bmw", "бмв": "bmw", "мерседес": "mercedes", "mercedes": "mercedesbenz", "mercedes-benz": "mercedesbenz", "мб": "mercedesbenz",
  "volkswagen": "volkswagen", "фольксваген": "volkswagen", "toyota": "toyota", "тойота": "toyota", "lexus": "lexus", "лексус": "lexus", "porsche": "porsche", "порше": "porsche",
  "skoda": "skoda", "шкода": "skoda", "kia": "kia", "киа": "kia", "hyundai": "hyundai", "хендай": "hyundai", "ford": "ford", "форд": "ford", "chevrolet": "chevrolet", "шевроле": "chevrolet",
  "honda": "honda", "хонда": "honda", "nissan": "nissan", "ниссан": "nissan", "mazda": "mazda", "мазда": "mazda", "mitsubishi": "mitsubishi", "митсубиси": "mitsubishi", "subaru": "subaru", "субару": "subaru",
  "volvo": "volvo", "вольво": "volvo", "jaguar": "jaguar", "ягуар": "jaguar", "land rover": "landrover", "landrover": "landrover", "tesla": "tesla", "тесла": "tesla", "infiniti": "infiniti", "инфинити": "infiniti",
  "renault": "renault", "рено": "renault", "peugeot": "peugeot", "пежо": "peugeot", "citroen": "citroen", "ситроен": "citroen", "lada": "lada", "лада": "lada", "ваз": "lada", "geely": "geely", "джили": "geely",
  "chery": "chery", "чери": "chery", "haval": "haval", "хавал": "haval", "exeed": "exeed", "эксид": "exeed", "omoda": "omoda", "омода": "omoda", "jetour": "jetour", "джетур": "jetour", "changan": "changan", "чанган": "changan", "zeekr": "zeekr", "зикр": "zeekr"
};

function carBrandSlug(brand: string) {
  const normalized = brand.trim().toLowerCase().replace(/ё/g, "е");
  return carBrandSlugs[normalized] || normalized.replace(/[^a-z0-9]+/g, "");
}

function VehicleBrandLogo({ brand, photo, className = "" }: { brand?: string; photo?: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (photo) return <img className={`${className} vehicle-photo-avatar`} src={photo} alt={`Фото автомобиля ${brand || "клиента"}`} />;
  const slug = brand ? carBrandSlug(brand) : "";
  if (!slug || failed) return <CarFront className={className} aria-label={brand ? `Автомобиль ${brand}` : "Автомобиль"} />;
  return <img className={className} src={`https://cdn.simpleicons.org/${slug}`} alt={`Логотип ${brand}`} onError={() => setFailed(true)} loading="lazy" />;
}

type UiSettings = { backgroundImage: string; menuStyle: "standard" | "compact"; navLabels: Record<string, string>; navIcons: Record<string, string>; dashboardOrder: string[]; dashboardVisible: Record<string, boolean> };
const defaultUiSettings: UiSettings = { backgroundImage: "", menuStyle: "standard", navLabels: {}, navIcons: {}, dashboardOrder: ["stats", "overview", "analytics"], dashboardVisible: { stats: true, overview: true, analytics: true } };
function normalizeUiSettings(value: unknown): UiSettings {
  const raw = value && typeof value === "object" ? value as Partial<UiSettings> : {};
  const allowedOrder = ["stats", "overview", "analytics"];
  const order = Array.isArray(raw.dashboardOrder) ? raw.dashboardOrder.filter((item): item is string => allowedOrder.includes(item)) : defaultUiSettings.dashboardOrder;
  return {
    ...defaultUiSettings,
    ...raw,
    backgroundImage: typeof raw.backgroundImage === "string" ? raw.backgroundImage : "",
    menuStyle: raw.menuStyle === "compact" ? "compact" : "standard",
    navLabels: { ...defaultUiSettings.navLabels, ...(raw.navLabels || {}) },
    navIcons: { ...defaultUiSettings.navIcons, ...(raw.navIcons || {}) },
    dashboardOrder: [...order, ...allowedOrder.filter(item => !order.includes(item))],
    dashboardVisible: { ...defaultUiSettings.dashboardVisible, ...(raw.dashboardVisible || {}) },
  };
}
type PendingSync = { clients: Client[]; appointments: Appointment[]; studioSettings: StudioSettings | null; neonColor: string; uiSettings: UiSettings; uiSettingsUpdatedAt: string | null; baseVersion: string | null };
const PENDING_SYNC_KEY = "carstyling31-pending-sync";
function cloudDataFingerprint(data: { clients: unknown; appointments: unknown; studioSettings?: unknown; neonColor?: unknown; uiSettings?: unknown; uiSettingsUpdatedAt?: unknown }) {
  return JSON.stringify({ clients: data.clients, appointments: data.appointments, studioSettings: data.studioSettings || null, neonColor: data.neonColor || "#69f4ed", uiSettings: data.uiSettings || defaultUiSettings, uiSettingsUpdatedAt: data.uiSettingsUpdatedAt || null });
}
function readPendingSync(): PendingSync | null {
  try {
    const value = JSON.parse(secureStorage.getItem(PENDING_SYNC_KEY) || "null");
    return value && Array.isArray(value.clients) && Array.isArray(value.appointments) ? { ...value, studioSettings: value.studioSettings || null, uiSettings: normalizeUiSettings(value.uiSettings), uiSettingsUpdatedAt: typeof value.uiSettingsUpdatedAt === "string" ? value.uiSettingsUpdatedAt : null } : null;
  } catch { return null; }
}
function samePendingData(a: PendingSync, b: PendingSync) {
  return JSON.stringify(a.clients) === JSON.stringify(b.clients) && JSON.stringify(a.appointments) === JSON.stringify(b.appointments) && JSON.stringify(a.studioSettings) === JSON.stringify(b.studioSettings) && a.neonColor === b.neonColor && JSON.stringify(a.uiSettings) === JSON.stringify(b.uiSettings) && a.uiSettingsUpdatedAt === b.uiSettingsUpdatedAt;
}
function mergeById<T extends { id: number }>(remote: T[], local: T[]) {
  const values = new Map(remote.map(item => [item.id, item]));
  local.forEach(item => values.set(item.id, item));
  return [...values.values()];
}

function money(value: number) { return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value) + " ₽"; }
function parseDecimal(value: unknown) {
  const normalized = String(value ?? "").trim().replace(/\s/g, "").replace(",", ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}
function parseMoneyInput(value: unknown) { return Number(String(value ?? "").replace(/[^0-9]/g, "")) || 0; }
function isAreaBasedCategory(category: string) { return category === "Оклейка броне плёнкой" || category === "Шумовиброизоляция"; }
function calculateAreaMetrics(category: string, dimensions: ServiceDimension | undefined, settings: StudioSettings) {
  const width = parseDecimal(dimensions?.width);
  const height = parseDecimal(dimensions?.height);
  const area = Math.round(width * height * 1000000) / 1000000;
  const filmMaterial = settings.inventory?.find(item => item.id === "protective-film-roll");
  const rate = category === "Оклейка броне плёнкой" ? (filmMaterial?.price ?? settings.filmRate) : category === "Шумовиброизоляция" ? settings.soundRate : 0;
  return { width, height, area, rate, cost: Math.round(area * rate * 100) / 100 };
}
function calculateSelectedExpenses(prices: Record<string, string>, costs: Record<string, string>, dimensions: Record<string, ServiceDimension>, settings: StudioSettings, quantities: ServiceQuantities = {}) {
  return Object.keys(prices).reduce((total, key) => {
    const category = key.split("::")[0];
    const quantity = Math.max(1, Math.floor(parseDecimal(quantities[key]) || 1));
    const unitCost = isAreaBasedCategory(category) ? calculateAreaMetrics(category, dimensions[key], settings).cost : parseMoneyInput(costs[key]);
    return total + unitCost * quantity;
  }, 0);
}
function isWorkCompleted(work: Work) { return !work.status || work.status === "Выполнено"; }
function workTotal(work: Work) { return isWorkCompleted(work) ? work.services.reduce((sum, service) => sum + service.price, 0) : 0; }
function workExpenses(work: Work) { return isWorkCompleted(work) ? work.services.reduce((sum, service) => sum + (service.cost || 0), 0) + (work.materials || []).reduce((sum, item) => sum + item.quantity * item.unitCost, 0) : 0; }
function workProfit(work: Work) { return workTotal(work) - workExpenses(work); }
function clientExpenses(client: Client) { return client.cars.reduce((sum, car) => sum + car.works.reduce((inner, work) => inner + workExpenses(work), 0), 0); }
function carTotal(car: Car) { return car.works.reduce((sum, work) => sum + workTotal(work), 0); }
function clientTotal(client: Client) { return client.cars.reduce((sum, car) => sum + carTotal(car), 0); }
function todayISO() { return new Date().toISOString().slice(0, 10); }
function formatWorkDate(value: string) { if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T12:00:00`).toLocaleDateString("ru-RU", { day: "2-digit", month: "long", year: "numeric" }); return value; }
function appointmentDateParts(value: string) { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return { day: "—", month: value }; const date = new Date(`${value}T12:00:00`); return { day: date.toLocaleDateString("ru-RU", { day: "2-digit" }), month: date.toLocaleDateString("ru-RU", { month: "short" }).replace(".", "") }; }
const russianMonths: Record<string, string> = { января: "01", февраля: "02", марта: "03", апреля: "04", мая: "05", июня: "06", июля: "07", августа: "08", сентября: "09", октября: "10", ноября: "11", декабря: "12" };
function workMonthKey(value: string) { if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.slice(0, 7); const match = value.toLowerCase().match(/\d{1,2}\s+([а-яё]+)\s+(\d{4})/); return match ? `${match[2]}-${russianMonths[match[1]] || "01"}` : ""; }
function compressCarPhoto(file: File): Promise<string> { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => { const image = new Image(); image.onload = () => { const scale = Math.min(1, 640 / image.width, 420 / image.height); const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale)); canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height); resolve(canvas.toDataURL("image/jpeg", 0.74)); }; image.onerror = reject; image.src = String(reader.result); }; reader.onerror = reject; reader.readAsDataURL(file); }); }
function compressDamagePhoto(file: File): Promise<string> { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => { const image = new Image(); image.onload = () => { const scale = Math.min(1, 1100 / image.width, 850 / image.height); const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale)); canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height); resolve(canvas.toDataURL("image/jpeg", 0.7)); }; image.onerror = reject; image.src = String(reader.result); }; reader.onerror = reject; reader.readAsDataURL(file); }); }

export default function Home() {
  const [clients, setClients] = useState<Client[]>(() => { try { const pending = readPendingSync(); const cached = JSON.parse(secureStorage.getItem("carstyling31-clients") || "null"); return withoutDemoClients(pending?.clients || (Array.isArray(cached) ? cached : seed)); } catch { return seed; } });
  const [appointments, setAppointments] = useState<Appointment[]>(() => { try { const pending = readPendingSync(); return pending?.appointments || JSON.parse(secureStorage.getItem("carstyling31-appointments") || "[]"); } catch { return []; } });
  const [studioSettings, setStudioSettings] = useState<StudioSettings>(() => { try { const pending = readPendingSync(); const cached = JSON.parse(secureStorage.getItem("carstyling31-studio") || "null"); return normalizeStudioSettings(pending?.studioSettings || cached || defaultStudioSettings); } catch { return defaultStudioSettings; } });
  const [activeNav, setActiveNav] = useState("overview");
  const [selectedClientId, setSelectedClientId] = useState(1);
  const [selectedCarId, setSelectedCarId] = useState(11);
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState<Modal>(null);
  const [financeOpen, setFinanceOpen] = useState(false);
  const [financeMonth, setFinanceMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [serviceCategory, setServiceCategory] = useState(0);
  const [workPrices, setWorkPrices] = useState<Record<string, string>>({});
  const [damageMarks, setDamageMarks] = useState<DamageMark[]>([]);
  const [damageType, setDamageType] = useState<DamageType>("dent");
  const [intakePhotos, setIntakePhotos] = useState<string[]>([]);
  const [intakeItems, setIntakeItems] = useState<{ title: string; done: boolean }[]>([]);
  const [workCosts, setWorkCosts] = useState<Record<string, string>>({});
  const [workDimensions, setWorkDimensions] = useState<Record<string, ServiceDimension>>({});
  const [workQuantities, setWorkQuantities] = useState<ServiceQuantities>({});
  const [customServiceNames, setCustomServiceNames] = useState<Record<string, string>>({});
  const [carPhoto, setCarPhoto] = useState("");
  const [editingClientId, setEditingClientId] = useState<number | null>(null);
  const [editingCarId, setEditingCarId] = useState<number | null>(null);
  const [editingWorkId, setEditingWorkId] = useState<number | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(new Date(2026, 11, 1));
  const [calendarDateDetails, setCalendarDateDetails] = useState<string | null>(null);
  const [neonColor, setNeonColor] = useState(() => readPendingSync()?.neonColor || secureStorage.getItem("carstyling31-neon-color") || "#69f4ed");
  const [uiSettings, setUiSettings] = useState<UiSettings>(() => { try { return normalizeUiSettings(JSON.parse(secureStorage.getItem("carstyling31-ui-settings") || "null")); } catch { return defaultUiSettings; } });
  const [uiSettingsUpdatedAt, setUiSettingsUpdatedAt] = useState<string | null>(() => readPendingSync()?.uiSettingsUpdatedAt || secureStorage.getItem("carstyling31-ui-settings-updated-at") || null);
  const [workFilter, setWorkFilter] = useState<"Все" | WorkStatus>("Все");
  const [workClientId, setWorkClientId] = useState(1);
  const [workCarId, setWorkCarId] = useState(11);
  const [workNewClient, setWorkNewClient] = useState(false);
  const [appointmentClientId, setAppointmentClientId] = useState(1);
  const [appointmentCarId, setAppointmentCarId] = useState(11);
  const [appointmentNewClient, setAppointmentNewClient] = useState(false);
  const [appointmentService, setAppointmentService] = useState("");
  const [appointmentCustomService, setAppointmentCustomService] = useState("");
  const [appointmentPrice, setAppointmentPrice] = useState("");
  const [appointmentServicePrices, setAppointmentServicePrices] = useState<Record<string, string>>({});
  const [appointmentServiceCosts, setAppointmentServiceCosts] = useState<Record<string, string>>({});
  const [appointmentServiceDimensions, setAppointmentServiceDimensions] = useState<Record<string, ServiceDimension>>({});
  const [appointmentServiceQuantities, setAppointmentServiceQuantities] = useState<ServiceQuantities>({});
  const [appointmentCustomServiceNames, setAppointmentCustomServiceNames] = useState<Record<string, string>>({});
  const [newServiceCategoryName, setNewServiceCategoryName] = useState("");
  const [newServiceName, setNewServiceName] = useState("");
  const [newServiceTargetCategory, setNewServiceTargetCategory] = useState(serviceCategories[0]?.name || "");
  const [syncStatus, setSyncStatus] = useState<"idle" | "saving" | "error">("idle");
  const [syncError, setSyncError] = useState("");
  const [telegramState, setTelegramState] = useState<TelegramState>({});
  const [sendingReminderId, setSendingReminderId] = useState<number | null>(null);
  const [telegramActionMessage, setTelegramActionMessage] = useState("");
  const [staffShare, setStaffShare] = useState<StaffShareConfig>({ enabled: false, token: "" });
  const [staffShareLoading, setStaffShareLoading] = useState(false);
  const [staffShareBusy, setStaffShareBusy] = useState(false);
  const [staffShareMessage, setStaffShareMessage] = useState("");
  const [demoShare, setDemoShare] = useState<DemoShareConfig>({ enabled: false, token: "" });
  const [demoShareLoading, setDemoShareLoading] = useState(false);
  const [demoShareBusy, setDemoShareBusy] = useState(false);
  const [demoShareMessage, setDemoShareMessage] = useState("");
  const activeServiceCategories = studioSettings.serviceCategories || serviceCategories;
  const online = useOnline();
  const authQuery = trpc.auth.me.useQuery(undefined);
  const cloudData = trpc.crm.getData.useQuery(undefined, { enabled: Boolean(authQuery.data) });
  const saveCloudData = trpc.crm.saveData.useMutation();
  const appliedCloudVersion = useRef<string | null>(null);
  const appliedCloudFingerprint = useRef<string | null>(null);
  const clientsRef = useRef(clients);
  const appointmentsRef = useRef(appointments);
  const pendingSyncRef = useRef<PendingSync | null>(readPendingSync());
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const studioSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enqueueCloudSave = (payload: Omit<PendingSync, "baseVersion">) => {
    const pending: PendingSync = { ...payload, uiSettingsUpdatedAt: payload.uiSettingsUpdatedAt ?? uiSettingsUpdatedAt, baseVersion: appliedCloudVersion.current === "migration-pending" ? null : appliedCloudVersion.current };
    pendingSyncRef.current = pending;
    secureStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(pending));
    setSyncStatus("saving");
    setSyncError("");
    saveQueueRef.current = saveQueueRef.current.catch(() => undefined).then(async () => {
      await saveCloudData.mutateAsync({ ...payload, uiSettingsUpdatedAt: pending.uiSettingsUpdatedAt, studioSettings: payload.studioSettings || defaultStudioSettings });
      const current = readPendingSync();
      if (current && samePendingData(current, pending)) {
        pendingSyncRef.current = null;
        secureStorage.removeItem(PENDING_SYNC_KEY);
      }
      setSyncStatus(readPendingSync() ? "saving" : "idle");
      setSyncError("");
      await cloudData.refetch();
      }).catch(error => {
        setSyncStatus("error");
        setSyncError(error instanceof Error ? error.message : "Не удалось сохранить данные в облако");
      });
  };
  useEffect(() => {
    if (!syncError || !pendingSyncRef.current) return;
    const retry = window.setInterval(() => {
      const pending = readPendingSync();
      if (pending) enqueueCloudSave(pending);
    }, 5000);
    return () => window.clearInterval(retry);
  }, [syncError]);
  const saveStudioSettings = (next: StudioSettings, immediate = false, nextNeonColor = neonColor) => {
    setStudioSettings(next);
    secureStorage.setItem("carstyling31-studio", JSON.stringify(next));
    if (studioSaveTimerRef.current) clearTimeout(studioSaveTimerRef.current);
    const persistSettings = () => { if (authQuery.data) enqueueCloudSave({ clients: clientsRef.current, appointments: appointmentsRef.current, studioSettings: next, neonColor: nextNeonColor, uiSettings, uiSettingsUpdatedAt }); };
    if (immediate) persistSettings();
    else studioSaveTimerRef.current = setTimeout(persistSettings, 650);
  };
  useEffect(() => () => { if (studioSaveTimerRef.current) clearTimeout(studioSaveTimerRef.current); }, []);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const cfg = loadConfig();
      if (!cfg || !navigator.onLine) return;
      try {
        const state = await fetchTelegramState(cfg);
        if (active) setTelegramState(state);
      } catch {
        // Keep the last known delivery state if Telegram status is temporarily unavailable.
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    if (activeNav !== "settings") return;
    let active = true;
    const cfg = loadConfig();
    if (!cfg) {
      setStaffShare({ enabled: false, token: "" });
      setStaffShareMessage("Сначала подключите приватную базу GitHub.");
      return;
    }
    setStaffShareLoading(true);
    fetchStaffShareConfig(cfg)
      .then(value => { if (active) { setStaffShare(value); setStaffShareMessage(""); } })
      .catch(error => { if (active) setStaffShareMessage(error instanceof Error ? error.message : "Не удалось загрузить настройки ссылки."); })
      .finally(() => { if (active) setStaffShareLoading(false); });
    return () => { active = false; };
  }, [activeNav]);
  useEffect(() => {
    if (activeNav !== "settings") return;
    let active = true;
    const cfg = loadConfig();
    if (!cfg) { setDemoShare({ enabled: false, token: "" }); setDemoShareMessage("Сначала подключите приватную базу GitHub."); return; }
    setDemoShareLoading(true);
    fetchDemoShareConfig(cfg).then(value => { if (active) { setDemoShare(value); setDemoShareMessage(""); } })
      .catch(error => { if (active) setDemoShareMessage(error instanceof Error ? error.message : "Не удалось загрузить настройки демоссылки."); })
      .finally(() => { if (active) setDemoShareLoading(false); });
    return () => { active = false; };
  }, [activeNav]);
  const changeDemoShare = async (action: "create" | "rotate" | "disable") => {
    if (demoShareBusy) return;
    const cfg = loadConfig();
    if (!cfg) { setDemoShareMessage("Сначала подключите приватную базу GitHub."); return; }
    setDemoShareBusy(true); setDemoShareMessage("");
    try {
      const current = await fetchDemoShareConfig(cfg);
      let token = "";
      if (action !== "disable") { const bytes = new Uint8Array(32); window.crypto.getRandomValues(bytes); token = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join(""); }
      const saved = await saveDemoShareConfig(cfg, { ...current, enabled: action !== "disable", token });
      setDemoShare(saved);
      setDemoShareMessage(action === "disable" ? "Демо-ссылка отключена. Закрытие произойдёт после обновления публикации." : "Демо-ссылка создана. Публикация обычно занимает до 5 минут.");
    } catch (error) { setDemoShareMessage(error instanceof Error ? error.message : "Не удалось изменить демоссылку."); }
    finally { setDemoShareBusy(false); }
  };
  const demoShareUrl = demoShare.enabled && demoShare.token ? (() => { const url = new URL("demo/", STAFF_SHARE_BASE_URL); url.hash = "key=" + demoShare.token; return url.toString(); })() : "";
  const copyDemoShareUrl = async () => { if (!demoShareUrl) return; try { await navigator.clipboard.writeText(demoShareUrl); setDemoShareMessage("Демо-ссылка скопирована."); } catch { setDemoShareMessage("Не удалось скопировать автоматически. Скопируйте ссылку из поля."); } };
  const changeStaffShare = async (action: "create" | "rotate" | "disable") => {
    if (staffShareBusy) return;
    const cfg = loadConfig();
    if (!cfg) { setStaffShareMessage("Сначала подключите приватную базу GitHub."); return; }
    setStaffShareBusy(true);
    setStaffShareMessage("");
    try {
      const current = await fetchStaffShareConfig(cfg);
      let token = "";
      if (action !== "disable") {
        const bytes = new Uint8Array(32);
        window.crypto.getRandomValues(bytes);
        token = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
      }
      const saved = await saveStaffShareConfig(cfg, { ...current, enabled: action !== "disable", token });
      setStaffShare(saved);
      setStaffShareMessage(action === "disable"
        ? "Ссылка отключена. Публичная страница будет закрыта после обновления публикации."
        : "Ссылка создана. Публикация расписания обычно занимает до 5 минут.");
    } catch (error) {
      setStaffShareMessage(error instanceof Error ? error.message : "Не удалось изменить ссылку сотрудника.");
    } finally {
      setStaffShareBusy(false);
    }
  };
  const staffShareUrl = staffShare.enabled && staffShare.token
    ? (() => { const url = new URL("staff/", STAFF_SHARE_BASE_URL); url.hash = "key=" + staffShare.token; return url.toString(); })()
    : "";
  const copyStaffShareUrl = async () => {
    if (!staffShareUrl) return;
    try {
      await navigator.clipboard.writeText(staffShareUrl);
      setStaffShareMessage("Ссылка скопирована. Отправьте её сотруднику.");
    } catch {
      setStaffShareMessage("Не удалось скопировать автоматически. Выделите ссылку в поле и скопируйте вручную.");
    }
  };
  const uiSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const updateUiSettings = (next: UiSettings) => {
    const changedAt = new Date().toISOString();
    setUiSettings(next);
    setUiSettingsUpdatedAt(changedAt);
    secureStorage.setItem("carstyling31-ui-settings", JSON.stringify(next));
    secureStorage.setItem("carstyling31-ui-settings-updated-at", changedAt);
    if (uiSaveTimerRef.current) clearTimeout(uiSaveTimerRef.current);
    uiSaveTimerRef.current = setTimeout(() => {
      if (authQuery.data) enqueueCloudSave({ clients: clientsRef.current, appointments: appointmentsRef.current, studioSettings, neonColor, uiSettings: next, uiSettingsUpdatedAt: changedAt });
    }, 500);
  };
  const resetUiSettings = () => {
    if (!window.confirm("Вернуть стандартное оформление и расположение главной страницы? Данные клиентов и работ не изменятся.")) return;
    updateUiSettings(defaultUiSettings);
  };
  const moveDashboardBlock = (blockId: string, direction: -1 | 1) => {
    const order = [...uiSettings.dashboardOrder];
    const currentIndex = order.indexOf(blockId);
    const nextIndex = currentIndex + direction;
    if (currentIndex < 0 || nextIndex < 0 || nextIndex >= order.length) return;
    [order[currentIndex], order[nextIndex]] = [order[nextIndex], order[currentIndex]];
    updateUiSettings({ ...uiSettings, dashboardOrder: order });
  };
  const selectedClient = clients.find(c => c.id === selectedClientId) || clients[0];
  const selectedCar = selectedClient?.cars.find(c => c.id === selectedCarId) || selectedClient?.cars[0];
  const filteredClients = useMemo(() => clients.filter(c => `${c.name} ${c.phone} ${c.cars.map(car => `${car.plate} ${car.brand} ${car.model}`).join(" ")}`.toLowerCase().includes(query.toLowerCase())), [clients, query]);
  const allWorks = useMemo<WorkRecord[]>(() => clients.flatMap(client => client.cars.flatMap(car => car.works.map(work => ({ client, car, work })))), [clients]);
  const activeAppointments = useMemo(() => appointments.filter(appointment => {
    if (appointment.workId === undefined || appointment.workId === null) return true;
    const client = clients.find(item => item.id === appointment.clientId);
    const car = client?.cars.find(item => item.id === appointment.carId);
    return Boolean(car?.works.some(work => work.id === appointment.workId));
  }), [appointments, clients]);
  const visibleWorks = workFilter === "Все" ? allWorks : allWorks.filter(item => (item.work.status || "Выполнено") === workFilter);
  const totalWorks = allWorks.length;
  const totalRevenue = allWorks.reduce((sum, item) => sum + workTotal(item.work), 0);
  const totalExpenses = allWorks.reduce((sum, item) => sum + workExpenses(item.work), 0);
  const totalProfit = totalRevenue - totalExpenses;
  const persist = (next: Client[], nextStudioSettings: StudioSettings = studioSettings) => { clientsRef.current = next; setClients(next); secureStorage.setItem("carstyling31-clients", JSON.stringify(next)); if (nextStudioSettings !== studioSettings) { setStudioSettings(nextStudioSettings); secureStorage.setItem("carstyling31-studio", JSON.stringify(nextStudioSettings)); if (studioSaveTimerRef.current) clearTimeout(studioSaveTimerRef.current); } if (authQuery.data) enqueueCloudSave({ clients: next, appointments: appointmentsRef.current, studioSettings: nextStudioSettings, neonColor, uiSettings, uiSettingsUpdatedAt }); };
  const setClientDebt = (clientId: number, amount: number) => persist(clients.map(client => client.id === clientId ? { ...client, debt: amount } : client));
  const repayClientDebt = (clientId: number, amount: number) => persist(clients.map(client => client.id === clientId ? { ...client, debt: Math.max(0, (Number(client.debt) || 0) - amount) } : client));
  const persistAppointments = (next: Appointment[], nextStudioSettings: StudioSettings = studioSettings) => { appointmentsRef.current = next; setAppointments(next); secureStorage.setItem("carstyling31-appointments", JSON.stringify(next)); if (authQuery.data) enqueueCloudSave({ clients: clientsRef.current, appointments: next, studioSettings: nextStudioSettings, neonColor, uiSettings, uiSettingsUpdatedAt }); };
  const updateWorkDetails = (clientId: number, carId: number, workId: number, patch: Partial<Work>) => persist(clients.map(client => client.id !== clientId ? client : { ...client, cars: client.cars.map(car => car.id !== carId ? car : { ...car, works: car.works.map(work => work.id === workId ? { ...work, ...patch } : work) }) }));
  useEffect(() => { applyNeon(neonColor); }, [neonColor]);
  useEffect(() => {
    if (!authQuery.data || !cloudData.isSuccess || appliedCloudVersion.current !== null) return;
    if (cloudData.data) {
      const rawRemoteClients = cloudData.data.clients as Client[];
      const removedClientIds = new Set(rawRemoteClients.filter(isDemoClient).map(client => client.id));
      const removedCarIds = new Set(rawRemoteClients.filter(isDemoClient).flatMap(client => client.cars.map(car => car.id)));
      const cleanRemoteClients = withoutDemoClients(rawRemoteClients);
      const rawRemoteAppointments = cloudData.data.appointments as Appointment[];
      const cleanRemoteAppointments = rawRemoteAppointments.filter(appointment => !removedClientIds.has(appointment.clientId) && !removedCarIds.has(appointment.carId));
      const version = String(cloudData.data.updatedAt);
      const fingerprint = cloudDataFingerprint(cloudData.data);
      const pending = pendingSyncRef.current || readPendingSync();
      // If a local snapshot is still in the queue, it represents changes that must not be lost.
      const pendingMatchesRemote = Boolean(pending && pending.baseVersion === version);
      const remoteClients = pendingMatchesRemote ? withoutDemoClients(pending!.clients) : pending ? withoutDemoClients(mergeById(cleanRemoteClients, pending.clients)) : cleanRemoteClients;
      const remoteAppointments = pendingMatchesRemote ? pending!.appointments : pending ? mergeById(cleanRemoteAppointments, pending.appointments) : cleanRemoteAppointments;
      const remoteStudioSettings = normalizeStudioSettings(pending?.studioSettings || cloudData.data.studioSettings || defaultStudioSettings);
      const remoteNeonColor = pending?.neonColor || cloudData.data.neonColor || "#69f4ed";
      const pendingUiIsNewer = Boolean(pending?.uiSettingsUpdatedAt && (!cloudData.data.uiSettingsUpdatedAt || pending.uiSettingsUpdatedAt > cloudData.data.uiSettingsUpdatedAt));
      const remoteUiSettings = normalizeUiSettings(pendingUiIsNewer ? pending!.uiSettings : cloudData.data.uiSettings ?? pending?.uiSettings);
      const remoteUiSettingsUpdatedAt = pendingUiIsNewer ? pending!.uiSettingsUpdatedAt : cloudData.data.uiSettingsUpdatedAt || null;
      appliedCloudVersion.current = version;
      appliedCloudFingerprint.current = fingerprint;
      clientsRef.current = remoteClients;
      appointmentsRef.current = remoteAppointments;
      setClients(remoteClients);
      setAppointments(remoteAppointments);
      setStudioSettings(remoteStudioSettings);
      setNeonColor(remoteNeonColor);
      setUiSettings(remoteUiSettings);
    setUiSettingsUpdatedAt(remoteUiSettingsUpdatedAt);
    if (remoteUiSettingsUpdatedAt) secureStorage.setItem("carstyling31-ui-settings-updated-at", remoteUiSettingsUpdatedAt);
    else secureStorage.removeItem("carstyling31-ui-settings-updated-at");
      secureStorage.setItem("carstyling31-clients", JSON.stringify(remoteClients));
      secureStorage.setItem("carstyling31-appointments", JSON.stringify(remoteAppointments));
      secureStorage.setItem("carstyling31-studio", JSON.stringify(remoteStudioSettings));
      secureStorage.setItem("carstyling31-neon-color", remoteNeonColor);
      secureStorage.setItem("carstyling31-ui-settings", JSON.stringify(remoteUiSettings));
      if (rawRemoteClients.length !== remoteClients.length || remoteAppointments.length !== (cloudData.data.appointments as Appointment[]).length) {
        enqueueCloudSave({ clients: remoteClients, appointments: remoteAppointments, studioSettings: remoteStudioSettings, neonColor: remoteNeonColor, uiSettings: remoteUiSettings, uiSettingsUpdatedAt: remoteUiSettingsUpdatedAt });
      } else if (pending) {
        enqueueCloudSave({ clients: remoteClients, appointments: remoteAppointments, studioSettings: remoteStudioSettings, neonColor: remoteNeonColor, uiSettings: remoteUiSettings, uiSettingsUpdatedAt: remoteUiSettingsUpdatedAt });
      }
    } else {
      appliedCloudVersion.current = "migration-pending";
      const pending = pendingSyncRef.current || readPendingSync();
      let cachedClients: unknown = null;
      let cachedAppointments: unknown = null;
      let cachedStudio: unknown = null;
      let cachedUiSettings: unknown = null;
      try { cachedClients = JSON.parse(secureStorage.getItem("carstyling31-clients") || "null"); } catch { /* use current state */ }
      try { cachedAppointments = JSON.parse(secureStorage.getItem("carstyling31-appointments") || "null"); } catch { /* use current state */ }
      try { cachedStudio = JSON.parse(secureStorage.getItem("carstyling31-studio") || "null"); } catch { /* use current state */ }
      try { cachedUiSettings = JSON.parse(secureStorage.getItem("carstyling31-ui-settings") || "null"); } catch { /* use current state */ }
      const restoredClients = withoutDemoClients(pending?.clients || (Array.isArray(cachedClients) ? cachedClients as Client[] : clients));
      const restoredAppointments = pending?.appointments || (Array.isArray(cachedAppointments) ? cachedAppointments as Appointment[] : appointments);
      const restoredStudio = normalizeStudioSettings(pending?.studioSettings || cachedStudio || studioSettings);
      const restoredNeon = pending?.neonColor || secureStorage.getItem("carstyling31-neon-color") || neonColor;
      const restoredUi = normalizeUiSettings(pending?.uiSettings || cachedUiSettings || uiSettings);
      const restoredUiUpdatedAt = pending?.uiSettingsUpdatedAt || secureStorage.getItem("carstyling31-ui-settings-updated-at") || uiSettingsUpdatedAt;
      clientsRef.current = restoredClients;
      appointmentsRef.current = restoredAppointments;
      setClients(restoredClients);
      setAppointments(restoredAppointments);
      setStudioSettings(restoredStudio);
      setNeonColor(restoredNeon);
      setUiSettings(restoredUi);
      setUiSettingsUpdatedAt(restoredUiUpdatedAt);
      enqueueCloudSave({ clients: restoredClients, appointments: restoredAppointments, studioSettings: restoredStudio, neonColor: restoredNeon, uiSettings: restoredUi, uiSettingsUpdatedAt: restoredUiUpdatedAt });
    }
  }, [authQuery.data, cloudData.data, cloudData.isSuccess]);
  useEffect(() => {
    if (!authQuery.data || !cloudData.isSuccess || !cloudData.data || appliedCloudVersion.current === null) return;
    const version = String(cloudData.data.updatedAt);
    const fingerprint = cloudDataFingerprint(cloudData.data);
    if (version === appliedCloudVersion.current && fingerprint === appliedCloudFingerprint.current) return;
    appliedCloudVersion.current = version;
    appliedCloudFingerprint.current = fingerprint;
    const rawRemoteClients = cloudData.data.clients as Client[];
    const cleanRemoteClients = withoutDemoClients(rawRemoteClients);
    const removedClientIds = new Set(rawRemoteClients.filter(isDemoClient).map(client => client.id));
    const removedCarIds = new Set(rawRemoteClients.filter(isDemoClient).flatMap(client => client.cars.map(car => car.id)));
    const rawRemoteAppointments = cloudData.data.appointments as Appointment[];
    const cleanRemoteAppointments = rawRemoteAppointments.filter(appointment => !removedClientIds.has(appointment.clientId) && !removedCarIds.has(appointment.carId));
    const pending = pendingSyncRef.current || readPendingSync();
    const pendingMatchesRemote = Boolean(pending && pending.baseVersion === version);
    const remoteClients = pendingMatchesRemote ? withoutDemoClients(pending!.clients) : pending ? withoutDemoClients(mergeById(cleanRemoteClients, pending.clients)) : cleanRemoteClients;
    const remoteAppointments = pendingMatchesRemote ? pending!.appointments : pending ? mergeById(cleanRemoteAppointments, pending.appointments) : cleanRemoteAppointments;
    const remoteStudioSettings = normalizeStudioSettings(pending?.studioSettings || cloudData.data.studioSettings || defaultStudioSettings);
    const remoteNeonColor = pending?.neonColor || cloudData.data.neonColor || "#69f4ed";
    const pendingUiIsNewer = Boolean(pending?.uiSettingsUpdatedAt && (!cloudData.data.uiSettingsUpdatedAt || pending.uiSettingsUpdatedAt > cloudData.data.uiSettingsUpdatedAt));
    const remoteUiSettings = normalizeUiSettings(pendingUiIsNewer ? pending!.uiSettings : cloudData.data.uiSettings ?? pending?.uiSettings);
    const remoteUiSettingsUpdatedAt = pendingUiIsNewer ? pending!.uiSettingsUpdatedAt : cloudData.data.uiSettingsUpdatedAt || null;
    clientsRef.current = remoteClients;
    appointmentsRef.current = remoteAppointments;
    setClients(remoteClients);
    setAppointments(remoteAppointments);
    setStudioSettings(remoteStudioSettings);
    setNeonColor(remoteNeonColor);
    setUiSettings(remoteUiSettings);
    setUiSettingsUpdatedAt(remoteUiSettingsUpdatedAt);
    if (remoteUiSettingsUpdatedAt) secureStorage.setItem("carstyling31-ui-settings-updated-at", remoteUiSettingsUpdatedAt);
    else secureStorage.removeItem("carstyling31-ui-settings-updated-at");
    secureStorage.setItem("carstyling31-clients", JSON.stringify(remoteClients));
    secureStorage.setItem("carstyling31-appointments", JSON.stringify(remoteAppointments));
    secureStorage.setItem("carstyling31-studio", JSON.stringify(remoteStudioSettings));
    secureStorage.setItem("carstyling31-neon-color", remoteNeonColor);
    secureStorage.setItem("carstyling31-ui-settings", JSON.stringify(remoteUiSettings));
    if (rawRemoteClients.length !== remoteClients.length || rawRemoteAppointments.length !== remoteAppointments.length || pending) {
      enqueueCloudSave({ clients: remoteClients, appointments: remoteAppointments, studioSettings: remoteStudioSettings, neonColor: remoteNeonColor, uiSettings: remoteUiSettings, uiSettingsUpdatedAt: remoteUiSettingsUpdatedAt });
    }
  }, [cloudData.data, authQuery.data, cloudData.isSuccess]);
  useEffect(() => {
    if (!financeOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setFinanceOpen(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [financeOpen]);
  useEffect(() => {
    if (!authQuery.data || !cloudData.isSuccess || appliedCloudVersion.current === null) return;
    const linkedWorkIds = new Set(appointments.map(item => item.workId).filter(Boolean));
    const legacyAppointments: Appointment[] = allWorks.flatMap(({ client, car, work }) => {
      if (!work.time || !/^\d{4}-\d{2}-\d{2}$/.test(work.date) || linkedWorkIds.has(work.id)) return [];
      return [{ id: work.id + 1000000000, workId: work.id, date: work.date, time: work.time, clientId: client.id, carId: car.id, service: work.services.map(service => service.name).join(", "), category: work.services.map(service => service.category).join(", "), price: work.services.reduce((sum, service) => sum + service.price, 0), note: work.note, status: "Запланирована" }];
    });
    if (legacyAppointments.length) persistAppointments([...appointments, ...legacyAppointments]);
  }, [authQuery.data, cloudData.isSuccess, cloudData.data]);
  const exportDatabaseCsv = () => {
    const headers = ["Клиент", "Телефон", "Автомобиль", "Марка", "Модель", "Госномер", "ID работы", "Дата", "Время", "Статус", "Категория", "Услуга", "Цена услуги", "Расходы услуги", "Учитывается в тратах", "Итого работы", "Расходы работы", "Чистая прибыль", "Итого автомобиль", "Итого клиент", "Комментарий"];
    const rows = clients.flatMap(client => client.cars.flatMap(car => { if (!car.works.length) return [[client.name, client.phone, `${car.brand} ${car.model}`, car.brand, car.model, car.plate, "", "", "", "", "", "", "", "", 0, 0, "Да", 0, 0, 0, carTotal(car), clientTotal(client), ""]]; return car.works.flatMap(work => work.services.map(service => [client.name, client.phone, `${car.brand} ${car.model}`, car.brand, car.model, car.plate, work.id, work.date, work.time || "", work.status || "Выполнено", service.category, service.name, service.price, service.cost || 0, work.status === "Отменено" ? "Нет" : "Да", workTotal(work), workExpenses(work), workProfit(work), carTotal(car), clientTotal(client), work.note])); }));
    const escapeCell = (value: unknown) => { const text = String(value ?? ""); return /[;"\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text; };
    const csv = "\uFEFF" + [headers, ...rows].map(row => row.map(escapeCell).join(";")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `carstyling31-base-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(url);
  };
  const goTo = (section: string) => { setActiveNav(section); setQuery(""); setModal(null); setFinanceOpen(false); setCalendarDateDetails(null); };
  const openWork = () => { setEditingWorkId(null); setWorkPrices({}); setWorkCosts({}); setWorkDimensions({}); setWorkQuantities({}); setCustomServiceNames({}); setWorkClientId(selectedClient?.id || clients[0]?.id || 0); setWorkCarId(selectedCar?.id || selectedClient?.cars[0]?.id || clients[0]?.cars[0]?.id || 0); setWorkNewClient(false); setModal("work"); };
  const openAddServicesToWork = (work: Work) => { if (!selectedClient || !selectedCar || (work.status !== "Запланировано" && work.status !== "В работе")) return; setEditingWorkId(work.id); setWorkPrices({}); setWorkCosts({}); setWorkDimensions({}); setCustomServiceNames({}); setWorkClientId(selectedClient.id); setWorkCarId(selectedCar.id); setWorkNewClient(false); setServiceCategory(0); setModal("work"); };
  const openAppointment = () => { setAppointmentServiceDimensions({}); setAppointmentServiceQuantities({}); setAppointmentClientId(selectedClient?.id || clients[0]?.id || 0); setAppointmentCarId(selectedClient?.cars[0]?.id || clients[0]?.cars[0]?.id || 0); setAppointmentNewClient(false); setAppointmentService(""); setAppointmentCustomService(""); setAppointmentPrice(""); setAppointmentServicePrices({}); setAppointmentServiceCosts({}); setAppointmentCustomServiceNames({}); setServiceCategory(0); setModal("appointment"); };
  const openCar = () => { setCarPhoto(""); setEditingCarId(null); setModal("car"); };
  const openEditCar = (car: Car) => { setEditingCarId(car.id); setCarPhoto(car.photo || ""); setModal("editCar"); };
  const openEditClient = (client: Client) => { setEditingClientId(client.id); setModal("editClient"); };
  const openClientDetail = (client: Client, carId?: number) => { setSelectedClientId(client.id); setSelectedCarId(carId || client.cars[0]?.id || 0); setModal("clientDetail"); };

  const createTelegramLink = (clientId: number) => { const bytes = new Uint8Array(16); crypto.getRandomValues(bytes); const code = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join(""); persist(clients.map(client => client.id === clientId ? { ...client, telegramConnectCode: code } : client)); };
  const addClient = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); const client: Client = { id: Date.now(), name: String(f.get("name") || "Новый клиент"), phone: String(f.get("phone") || ""), cars: [] }; persist([client, ...clients]); setSelectedClientId(client.id); setModal("car"); };
  const editClient = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); persist(clients.map(c => c.id === editingClientId ? { ...c, name: String(f.get("name") || c.name), phone: String(f.get("phone") || c.phone) } : c)); setModal("clientDetail"); };
  const addOrEditCar = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); const data = { plate: String(f.get("plate") || ""), brand: String(f.get("brand") || ""), model: String(f.get("model") || ""), photo: carPhoto || undefined }; const newCarId = Date.now(); const next = editingCarId ? clients.map(c => c.id === selectedClient.id ? { ...c, cars: c.cars.map(car => car.id === editingCarId ? { ...car, ...data } : car) } : c) : clients.map(c => c.id === selectedClient.id ? { ...c, cars: [...c.cars, { id: newCarId, ...data, works: [] }] } : c); persist(next); const car = editingCarId ? { id: editingCarId, ...data } : { id: newCarId, ...data }; setSelectedCarId(car.id); setModal("clientDetail"); };
  const restoreWorkMaterials = (works: Work[], currentSettings: StudioSettings = studioSettings): StudioSettings => {
    const returned = new Map<string, number>();
    works.forEach(work => (work.materials || []).forEach(material => {
      if (!material.inventoryId || !Number.isFinite(material.quantity) || material.quantity <= 0) return;
      returned.set(material.inventoryId, (returned.get(material.inventoryId) || 0) + material.quantity);
    }));
    if (!returned.size) return currentSettings;
    const inventory = (currentSettings.inventory || []).map(item => {
      const quantity = returned.get(item.id) || 0;
      return quantity > 0 ? { ...item, stock: Math.round((item.stock + quantity) * 10000) / 10000 } : item;
    });
    return { ...currentSettings, inventory };
  };
  const deleteClient = (id = selectedClient?.id) => { if (!id) return; const removedWorks = clients.find(c => c.id === id)?.cars.flatMap(car => car.works) || []; const nextSettings = restoreWorkMaterials(removedWorks); const next = clients.filter(c => c.id !== id); persist(next, nextSettings); persistAppointments(appointments.filter(item => item.clientId !== id), nextSettings); const fallback = next[0]; if (fallback) { setSelectedClientId(fallback.id); setSelectedCarId(fallback.cars[0]?.id || 0); } setModal(null); };
  const deleteCar = (carId = selectedCar?.id, clientId = selectedClient?.id) => { if (!clientId || !carId) return; const owner = clients.find(client => client.id === clientId); const removedCar = owner?.cars.find(car => car.id === carId); const removedWorkIds = new Set(removedCar?.works.map(work => work.id) || []); const nextSettings = restoreWorkMaterials(removedCar?.works || []); const next = clients.map(client => client.id === clientId ? { ...client, cars: client.cars.filter(car => car.id !== carId) } : client); persist(next, nextSettings); persistAppointments(appointments.filter(item => item.clientId !== clientId || (item.carId !== carId && !removedWorkIds.has(item.workId || -1))), nextSettings); setSelectedClientId(clientId); setSelectedCarId(next.find(client => client.id === clientId)?.cars[0]?.id || 0); };
  const addWork = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const selected = Object.entries(workPrices).map(([key, value]) => {
      const [category, ...parts] = key.split("::");
      const base = parts.join("::");
      const area = calculateAreaMetrics(category, workDimensions[key], studioSettings);
      const areaBased = isAreaBasedCategory(category);
      const quantity = Math.max(1, Math.floor(parseDecimal(workQuantities[key]) || 1));
      const unitPrice = parseMoneyInput(value);
      return { name: base === "Свой вариант" ? (customServiceNames[category] || base) : base, category, unitPrice, quantity, price: unitPrice * quantity, cost: areaBased ? (category === "Оклейка броне плёнкой" ? 0 : area.cost * quantity) : parseMoneyInput(workCosts[key]) * quantity, ...(areaBased ? { widthM: area.width, heightM: area.height, areaM2: Math.round(area.area * quantity * 1000000) / 1000000, ratePerM2: area.rate } : {}) };
    }).filter(service => service.price > 0);
    if (!selected.length) return;
    if (editingWorkId !== null) {
      const currentWork = clients.flatMap(client => client.cars.flatMap(car => car.works)).find(work => work.id === editingWorkId);
      if (!currentWork || (currentWork.status !== "Запланировано" && currentWork.status !== "В работе")) { window.alert("Эту работу уже нельзя изменять."); setEditingWorkId(null); setModal("clientDetail"); return; }
      const existingKeys = new Set(currentWork.services.map(service => `${service.category}::${service.name}`));
      const additions = selected.filter(service => !existingKeys.has(`${service.category}::${service.name}`));
      if (!additions.length) { window.alert("Такие услуги уже добавлены в эту работу."); return; }
      const updatedServices = [...currentWork.services, ...additions];
      const next = clients.map(client => ({ ...client, cars: client.cars.map(car => ({ ...car, works: car.works.map(work => work.id === editingWorkId ? { ...work, services: updatedServices } : work) })) }));
      persist(next);
      persistAppointments(appointments.map(item => item.workId === editingWorkId ? { ...item, service: updatedServices.map(service => service.name).join(", "), category: updatedServices.map(service => service.category).join(", "), price: updatedServices.reduce((sum, service) => sum + service.price, 0) } : item));
      setEditingWorkId(null);
      setModal("clientDetail");
      return;
    }
    let nextClients = clients;
    let clientId = Number(f.get("workClientId"));
    let carId = Number(f.get("workCarId"));
    if (workNewClient) {
      clientId = Date.now();
      carId = clientId + 1;
      const newClient: Client = { id: clientId, name: String(f.get("newWorkName") || "Новый клиент"), phone: String(f.get("newWorkPhone") || ""), cars: [{ id: carId, plate: String(f.get("newWorkPlate") || ""), brand: String(f.get("newWorkBrand") || ""), model: String(f.get("newWorkModel") || ""), works: [] }] };
      nextClients = [newClient, ...clients];
    }
    const work: Work = { id: Date.now() + 2, date: String(f.get("workDate") || todayISO()), time: String(f.get("workTime") || "12:00"), status: String(f.get("status") || "Запланировано") as WorkStatus, services: selected, note: String(f.get("note") || ""), damageMarks: damageMarks.map(mark => ({ ...mark })), interiorPhotos: [...intakePhotos], interiorItems: intakeItems.map(item => ({ ...item })) };
    let updated = nextClients.map(client => client.id === clientId ? { ...client, cars: client.cars.map(car => car.id === carId ? { ...car, works: [work, ...car.works] } : car) } : client);
    let nextSettings = studioSettings; if (work.status === "Выполнено") { const consumed = consumeProtectiveFilm(work.id, updated); if (!consumed) return; updated = consumed.clients; nextSettings = consumed.settings; }
    const calendarItem: Appointment = { id: Date.now() + 3, workId: work.id, date: work.date, time: work.time || "12:00", clientId, carId, service: work.services.map(service => service.name).join(", "), category: work.services.map(service => service.category).join(", "), price: work.services.reduce((sum, service) => sum + service.price, 0), note: work.note, status: work.status === "Выполнено" ? "Завершена" : work.status === "Отменено" ? "Отменена" : work.status === "В работе" ? "Подтверждена" : "Запланирована" };
    persist(updated, nextSettings);
    persistAppointments([...appointments.filter(item => item.workId !== work.id), calendarItem], nextSettings);
    setDamageMarks([]);
    setDamageType("dent");
    setIntakePhotos([]);
    setIntakeItems([]);
    setSelectedClientId(clientId);
    setSelectedCarId(carId);
    setModal("clientDetail");
  };
  const syncAppointmentStatus = (workId: number, status: WorkStatus, currentAppointments = appointments, currentStudioSettings: StudioSettings = studioSettings) => { const appointmentStatus = status === "Выполнено" ? "Завершена" : status === "Отменено" ? "Отменена" : status === "В работе" ? "Подтверждена" : "Запланирована"; persistAppointments(currentAppointments.map(item => item.workId === workId ? { ...item, status: appointmentStatus } : item), currentStudioSettings); };
  const updateWorkServicePrice = (workId: number, serviceIndex: number, price: number) => { const next = clients.map(client => ({ ...client, cars: client.cars.map(car => ({ ...car, works: car.works.map(work => work.id === workId && (work.status === "Запланировано" || work.status === "В работе") ? { ...work, services: work.services.map((service, index) => index === serviceIndex ? { ...service, price: Math.max(0, price) } : service) } : work) })) })); const updatedWork = next.flatMap(client => client.cars.flatMap(car => car.works)).find(work => work.id === workId); if (!updatedWork) return; persist(next); persistAppointments(appointments.map(item => item.workId === workId ? { ...item, price: updatedWork.services.reduce((sum, service) => sum + service.price, 0), service: updatedWork.services.map(service => service.name).join(", "), category: updatedWork.services.map(service => service.category).join(", ") } : item)); };
  const consumeProtectiveFilm = (workId: number, nextClients: Client[]): { clients: Client[]; settings: StudioSettings } | null => {
    const work = nextClients.flatMap(client => client.cars.flatMap(car => car.works)).find(item => item.id === workId);
    if (!work || work.filmStockConsumed) return { clients: nextClients, settings: studioSettings };
    const filmServices = work.services.filter(service => service.category === "Оклейка броне плёнкой");
    const serviceAreas = filmServices.map(service => Number(service.areaM2) || (Number(service.widthM)||0)*(Number(service.heightM)||0));
    const area = Math.round(serviceAreas.reduce((sum, value) => sum + value, 0) * 10000) / 10000;
    if (serviceAreas.some(value => !Number.isFinite(value) || value <= 0)) {
      window.alert("Нельзя завершить оклейку: не указаны размеры одной или нескольких деталей. Откройте заказ, укажите ширину и высоту каждой детали в метрах и сохраните изменения.");
      return null;
    }
    if (area <= 0) return { clients: nextClients, settings: studioSettings };
    const film = (studioSettings.inventory || []).find(item => item.id === "protective-film-roll");
    if (!film || film.stock + 0.000001 < area) {
      window.alert("Недостаточно защитной плёнки на складе. Нужно: " + area.toLocaleString("ru-RU") + " м². Остаток: " + (film?.stock || 0).toLocaleString("ru-RU") + " м². Добавьте рулон в разделе «Управление → Материалы».");
      return null;
    }
    const used = { inventoryId: film.id, name: film.name, quantity: area, unit: "м²", unitCost: film.price };
    const nextInventory = (studioSettings.inventory || []).map(item => item.id === film.id ? { ...item, stock: Math.max(0, Math.round((item.stock-area)*10000)/10000) } : item);
    const nextSettings = { ...studioSettings, inventory: nextInventory };
    const updatedClients = nextClients.map(client => ({ ...client, cars: client.cars.map(car => ({ ...car, works: car.works.map(item => item.id === workId ? { ...item, status: "Выполнено" as WorkStatus, filmStockConsumed: true, materials: [...(item.materials || []), used] } : item) })) }));
    return { clients: updatedClients, settings: nextSettings };
  };
  const updateWorkStatus = (workId: number, status: WorkStatus) => { if (!selectedClient || !selectedCar) return; const existing = selectedCar.works.find(work => work.id === workId); if (!existing || !existing.status || existing.status === "Выполнено" || existing.status === "Отменено") return; let next = clients.map(c => c.id === selectedClient.id ? { ...c, cars: c.cars.map(car => car.id === selectedCar.id ? { ...car, works: car.works.map(w => w.id === workId ? { ...w, status } : w) } : car) } : c); let nextSettings = studioSettings; if (status === "Выполнено") { const consumed = consumeProtectiveFilm(workId, next); if (!consumed) return; next = consumed.clients; nextSettings = consumed.settings; } persist(next, nextSettings); syncAppointmentStatus(workId, status, appointments, nextSettings); if (status === "Выполнено") queueCompletedWorkNotifications(workId); };
  const updateAnyWorkStatus = (workId: number, status: WorkStatus) => { const existing = clients.flatMap(client => client.cars.flatMap(car => car.works)).find(work => work.id === workId); if (!existing || !existing.status || existing.status === "Выполнено" || existing.status === "Отменено") return; let next = clients.map(c => ({ ...c, cars: c.cars.map(car => ({ ...car, works: car.works.map(w => w.id === workId ? { ...w, status } : w) })) })); let nextSettings = studioSettings; if (status === "Выполнено") { const consumed = consumeProtectiveFilm(workId, next); if (!consumed) return; next = consumed.clients; nextSettings = consumed.settings; } persist(next, nextSettings); syncAppointmentStatus(workId, status, appointments, nextSettings); if (status === "Выполнено") queueCompletedWorkNotifications(workId); };
  const updateAppointmentStatus = (appointmentId: number, status: AppointmentStatus) => {
    const existingAppointment = appointments.find(item => item.id === appointmentId);
    if (!existingAppointment || existingAppointment.status === "Завершена" || existingAppointment.status === "Отменена") return;
    const nextAppointments = appointments.map(item => item.id === appointmentId ? { ...item, status } : item);
    const appointment = appointments.find(item => item.id === appointmentId);
    let nextSettings = studioSettings;
    if (appointment?.workId) {
      const workStatus: WorkStatus = status === "Завершена" ? "Выполнено" : status === "Отменена" ? "Отменено" : status === "Подтверждена" ? "В работе" : "Запланировано";
      let nextClients = clients.map(client => ({ ...client, cars: client.cars.map(car => ({ ...car, works: car.works.map(work => work.id === appointment.workId ? { ...work, status: workStatus } : work) })) }));
      if (workStatus === "Выполнено") {
        const consumed = consumeProtectiveFilm(appointment.workId, nextClients);
        if (!consumed) return;
        nextClients = consumed.clients;
        nextSettings = consumed.settings;
      }
      persist(nextClients, nextSettings);
      if (workStatus === "Выполнено") queueCompletedWorkNotifications(appointment.workId);
    }
    persistAppointments(nextAppointments, nextSettings);
  };
  const deleteWork = (workId: number) => { const removedWork = clients.flatMap(client => client.cars.flatMap(car => car.works)).find(work => work.id === workId); if (!removedWork) return; const nextSettings = restoreWorkMaterials([removedWork]); const next = clients.map(client => ({ ...client, cars: client.cars.map(car => ({ ...car, works: car.works.filter(work => work.id !== workId) })) })); persist(next, nextSettings); persistAppointments(appointments.filter(item => item.workId !== workId), nextSettings); };
  const addAppointment = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); let nextClients = clients; let clientId = Number(f.get("clientId")); let carId = Number(f.get("carId")); if (appointmentNewClient) { const clientIdNew = Date.now(); const carIdNew = clientIdNew + 1; const newCar: Car = { id: carIdNew, plate: String(f.get("newPlate") || ""), brand: String(f.get("newBrand") || ""), model: String(f.get("newModel") || ""), works: [] }; const newClient: Client = { id: clientIdNew, name: String(f.get("newName") || "Новый клиент"), phone: String(f.get("newPhone") || ""), cars: [newCar] }; nextClients = [newClient, ...clients]; clientId = clientIdNew; carId = carIdNew; setSelectedClientId(clientId); setSelectedCarId(carId); } const selectedAppointmentServices = Object.entries(appointmentServicePrices).map(([key, value]) => { const [category, ...parts] = key.split("::"); const item = parts.join("::"); const isCustom = item === "Свой вариант"; const area = calculateAreaMetrics(category, appointmentServiceDimensions[key], studioSettings); const areaBased = isAreaBasedCategory(category); const quantity = Math.max(1, Math.floor(parseDecimal(appointmentServiceQuantities[key]) || 1)); const unitPrice = parseMoneyInput(value); return { name: isCustom ? (appointmentCustomServiceNames[category] || item) : item, category, unitPrice, quantity, price: unitPrice * quantity, cost: areaBased ? (category === "Оклейка броне плёнкой" ? 0 : area.cost * quantity) : parseMoneyInput(appointmentServiceCosts[key]) * quantity, ...(areaBased ? { widthM: area.width, heightM: area.height, areaM2: Math.round(area.area * quantity * 1000000) / 1000000, ratePerM2: area.rate } : {}) }; }).filter(service => service.name); if (!selectedAppointmentServices.length) return; const workId = Date.now() + 2; const work: Work = { id: workId, date: String(f.get("date") || todayISO()), time: String(f.get("time") || "10:00"), status: "Запланировано", services: selectedAppointmentServices, note: String(f.get("note") || "") }; const updated = nextClients.map(c => c.id === clientId ? { ...c, cars: c.cars.map(car => car.id === carId ? { ...car, works: [work, ...car.works] } : car) } : c); const item: Appointment = { id: Date.now() + 3, workId, date: work.date, time: work.time || "10:00", clientId, carId, service: work.services.map(service => service.name).join(", "), category: work.services.map(service => service.category).join(", "), price: work.services.reduce((sum, service) => sum + service.price, 0), note: work.note, status: "Запланирована" }; persist(updated); persistAppointments([...appointments, item]); setModal(null); };
  const renderServiceOptions = (mode: "work" | "appointment") => {
    const category = activeServiceCategories[serviceCategory] || activeServiceCategories[0];
    if (!category) return null;
    const prices = mode === "work" ? workPrices : appointmentServicePrices;
    const costs = mode === "work" ? workCosts : appointmentServiceCosts;
    const dimensions = mode === "work" ? workDimensions : appointmentServiceDimensions;
    const quantities = mode === "work" ? workQuantities : appointmentServiceQuantities;
    const setQuantities = mode === "work" ? setWorkQuantities : setAppointmentServiceQuantities;
    const setPrices = mode === "work" ? setWorkPrices : setAppointmentServicePrices;
    const setCosts = mode === "work" ? setWorkCosts : setAppointmentServiceCosts;
    const setDimensions = mode === "work" ? setWorkDimensions : setAppointmentServiceDimensions;
    const customNames = mode === "work" ? customServiceNames : appointmentCustomServiceNames;
    const setCustomNames = mode === "work" ? setCustomServiceNames : setAppointmentCustomServiceNames;
    const areaBased = isAreaBasedCategory(category.name);
    return category.items.map(item => {
      const serviceKey = `${category.name}::${item}`;
      const selectedService = Object.prototype.hasOwnProperty.call(prices, serviceKey);
      const dimension = dimensions[serviceKey] || { width: "", height: "" };
      const area = calculateAreaMetrics(category.name, dimension, studioSettings);
      return <label className={`service-option ${selectedService ? "selected" : ""} ${areaBased ? "service-option-area" : ""}`} key={serviceKey}>
        <input type="checkbox" checked={selectedService} onChange={e => setPrices((current: Record<string, string>) => { const next = { ...current }; if (e.target.checked) next[serviceKey] = next[serviceKey] || ""; else delete next[serviceKey]; return next; })} />
        <span className="service-option-title">{item}</span>
        {item === "Свой вариант" && <input className="custom-service-name" onClick={e => e.stopPropagation()} value={customNames[category.name] || ""} onChange={e => setCustomNames((current: Record<string, string>) => ({ ...current, [category.name]: e.target.value }))} placeholder="Название" />}
        {item !== "Свой вариант" && <span className="service-spacer" />}
        <input onClick={e => e.stopPropagation()} value={prices[serviceKey] || ""} onChange={e => setPrices((current: Record<string, string>) => ({ ...current, [serviceKey]: e.target.value }))} placeholder="Цена за 1 шт." aria-label={`Цена за одну штуку: ${item}`} inputMode="numeric" />
        <small>₽</small>
        {areaBased ? <>
          <input className="service-dimension-input" type="text" inputMode="decimal" value={dimension.width} required={selectedService} pattern="[0-9]+([,.][0-9]+)?" title="Введите размер в метрах, например 0,85" onClick={e => e.stopPropagation()} onChange={e => setDimensions((current: Record<string, ServiceDimension>) => ({ ...current, [serviceKey]: { ...(current[serviceKey] || { width: "", height: "" }), width: e.target.value } }))} placeholder="Ширина, м" aria-label={`Ширина в метрах: ${item}`} />
          <input className="service-dimension-input" type="text" inputMode="decimal" value={dimension.height} required={selectedService} pattern="[0-9]+([,.][0-9]+)?" title="Введите размер в метрах, например 0,85" onClick={e => e.stopPropagation()} onChange={e => setDimensions((current: Record<string, ServiceDimension>) => ({ ...current, [serviceKey]: { ...(current[serviceKey] || { width: "", height: "" }), height: e.target.value } }))} placeholder="Высота, м" aria-label={`Высота в метрах: ${item}`} />
          <input className="service-dimension-input service-quantity-input" type="text" inputMode="numeric" pattern="[0-9]*" value={quantities[serviceKey] || "1"} onClick={e => e.stopPropagation()} onFocus={e => e.currentTarget.select()} onChange={e => setQuantities((current: ServiceQuantities) => ({ ...current, [serviceKey]: e.target.value.replace(/[^0-9]/g, "") }))} placeholder="Количество, шт." aria-label={`Количество ${item}`} />
          <span className="service-area-value">{area.area ? `${(area.area * Math.max(1, Math.floor(parseDecimal(quantities[serviceKey]) || 1))).toLocaleString("ru-RU", { maximumFractionDigits: 4 })} м² всего` : "м² всего"}</span>
          <strong className="service-area-cost">{money(area.cost * Math.max(1, Math.floor(parseDecimal(quantities[serviceKey]) || 1)))}</strong>
        </> : <>
          <input className="service-cost-input" onClick={e => e.stopPropagation()} value={costs[serviceKey] || ""} onChange={e => setCosts((current: Record<string, string>) => ({ ...current, [serviceKey]: e.target.value }))} placeholder="Расходы" inputMode="numeric" />
          <small>₽</small>
        </>}
      </label>;
    });
  };
  const monthDays = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0).getDate();
  const firstDay = (new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1).getDay() + 6) % 7;
  const navItems = [["overview", "Обзор", LayoutDashboard], ["clients", "Клиенты", Users], ["cars", "Автомобили", CarFront], ["history", "История работ", ClipboardList], ["calendar", "Календарь", CalendarRange], ["studio", "Управление", Boxes]] as const;
  const statusBadge = (status?: WorkStatus) => <span className={`status-badge status-${(status || "Выполнено").replace(/ /g, "-")}`}>{status || "Выполнено"}</span>;
  const clientReminderAppointments = (clientId: number) => {
    const now = Date.now();
    return appointments
      .filter(item => item.clientId === clientId && (item.status === "Запланирована" || item.status === "Подтверждена"))
      .map(item => ({ appointment: item, startsAt: new Date(`${item.date}T${item.time || "10:00"}:00+03:00`).getTime() }))
      .filter(item => Number.isFinite(item.startsAt) && item.startsAt >= now && item.startsAt <= now + 24 * 60 * 60 * 1000)
      .sort((a, b) => a.startsAt - b.startsAt);
  };
  const reminderKey = (appointment: Appointment) => `${appointment.id}:${appointment.date}:${appointment.time}`;
  const queueCompletedWorkNotifications = (workId: number) => {
    const record = clients.flatMap(client => client.cars.flatMap(car => car.works.map(work => ({ client, work })))).find(item => item.work.id === workId);
    if (!record) return;
    const cfg = loadConfig();
    if (!cfg) return;
    const tasks: Promise<TelegramState>[] = [];
    if (studioSettings.telegramReadyEnabled !== false) tasks.push(queueTelegramWorkEvent(cfg, record.client.id, workId, "ready"));
    if (studioSettings.telegramReviewEnabled !== false) tasks.push(queueTelegramWorkEvent(cfg, record.client.id, workId, "review", 24 * 60 * 60 * 1000));
    if (tasks.length) void Promise.all(tasks).then(states => setTelegramState(states[states.length - 1])).catch(error => setTelegramActionMessage(error instanceof Error ? error.message : "Не удалось поставить уведомление о готовности/отзыве в очередь."));
  };
  const sendManualReminder = async (appointment: Appointment) => {
    if (sendingReminderId !== null) return;
    const cfg = loadConfig();
    if (!cfg) { window.alert("Сначала подключите приватный GitHub-репозиторий."); return; }
    setSendingReminderId(appointment.id);
    try {
      const nextState = await queueTelegramReminder(cfg, appointment.id);
      setTelegramState(nextState);
      setTelegramActionMessage("Запрос на отправку добавлен. Бот проверяет очередь примерно каждые 5 минут.");
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Не удалось поставить напоминание в очередь.");
    } finally {
      setSendingReminderId(null);
    }
  };
  const clientRow = (client: Client) => {
    const primaryCar = client.cars[0];
    const vehicleName = primaryCar ? `${primaryCar.brand || "Марка не указана"}${primaryCar.model ? ` ${primaryCar.model}` : ""}` : "Автомобиль не указан";
    const due = clientReminderAppointments(client.id);
    const allDelivered = due.length > 0 && due.every(({ appointment }) => telegramState.deliveries?.[reminderKey(appointment)]?.status === "sent" || (telegramState.sent || []).includes(reminderKey(appointment)));
    const nextUnsent = due.find(({ appointment }) => telegramState.deliveries?.[reminderKey(appointment)]?.status !== "sent" && !(telegramState.sent || []).includes(reminderKey(appointment)))?.appointment;
    return <div key={client.id} className={`client-row ${client.id === selectedClientId ? "selected" : ""}`} role="button" tabIndex={0} onClick={() => openClientDetail(client)} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) openClientDetail(client); }}>
      <div className="client-avatar vehicle-brand-avatar" title={primaryCar?.photo ? `Фото автомобиля: ${vehicleName}` : `Автомобиль: ${vehicleName}`}><VehicleBrandLogo brand={primaryCar?.brand} photo={primaryCar?.photo} /></div>
      <div className="client-main"><strong>{client.name}</strong><span>{client.phone || "Телефон не указан"}</span><small className="client-vehicle">Авто: {vehicleName}</small><small>{client.cars.length} {client.cars.length === 1 ? "автомобиль" : "автомобиля"}</small><small className="client-spent">За всё время: {money(clientTotal(client))}</small></div>
      {due.length > 0 && <div className="client-reminder-controls" onClick={event => event.stopPropagation()}>
        <span className={`telegram-delivery-dot ${allDelivered ? "is-sent" : "is-pending"}`} title={allDelivered ? "Напоминание отправлено" : (due.map(({ appointment }) => telegramState.deliveries?.[reminderKey(appointment)]?.error).find(Boolean) || "Напоминание ещё не отправлено")} aria-label={allDelivered ? "Напоминание отправлено" : "Напоминание не отправлено"} />
        {nextUnsent && <button type="button" className="telegram-send-btn" title="Отправить напоминание вручную" aria-label="Отправить напоминание вручную" disabled={sendingReminderId !== null} onClick={() => void sendManualReminder(nextUnsent)}><Send size={14} /></button>}
      </div>}
      <ChevronRight size={16} />
    </div>;
  };
  const carCard = (client: Client, car: Car) => <div className="car-card" key={car.id} onClick={() => openClientDetail(client, car.id)}><div className="car-card-photo">{car.photo ? <img src={car.photo} alt={`${car.brand} ${car.model}`} /> : <CarFront size={30} />}</div><div className="car-card-info"><span className="eyebrow">{client.name}</span><h3>{car.brand} {car.model}</h3><span className="plate">{car.plate}</span><small>{car.works.length} записей в истории</small><small className="car-spent">Потрачено: {money(carTotal(car))}</small></div><div className="card-actions"><button className="icon-btn" onClick={e => { e.stopPropagation(); setSelectedClientId(client.id); setSelectedCarId(car.id); openEditCar(car); }} title="Редактировать автомобиль"><Pencil size={15} /></button><button className="icon-btn danger-icon" onClick={e => { e.stopPropagation(); setSelectedClientId(client.id); setSelectedCarId(car.id); deleteCar(car.id, client.id); }} title="Удалить автомобиль"><Trash2 size={15} /></button></div></div>;

  if (authQuery.isLoading || (authQuery.data && cloudData.isLoading)) return <AccessLoading />;
  if (!authQuery.data) return <AccessScreen />;

  return <div className={`app-shell ${uiSettings.menuStyle === "compact" ? "menu-compact" : ""}`} style={uiSettings.backgroundImage ? { backgroundImage: `linear-gradient(rgba(8,10,14,.90), rgba(8,10,14,.94)), url("${uiSettings.backgroundImage.replace(/"/g, "%22")}")`, backgroundSize: "cover", backgroundPosition: "center", backgroundAttachment: "fixed" } : undefined}><aside className="sidebar"><div className="brand"><div className="brand-mark"><img src={LOGO} /></div><div><div className="brand-name">CAR<span>STYLING</span> 31</div><div className="brand-sub">ДЕТЕЙЛИНГ СТУДИЯ</div></div></div><div className="workspace"><span className="status-dot" /> Рабочий кабинет</div><nav><div className="nav-label">РАЗДЕЛЫ</div>{navItems.map(([id, label, Icon]) => <button key={id} className={`nav-item ${activeNav === id ? "active" : ""}`} onClick={() => goTo(id)}>{uiSettings.navIcons[id] ? <img className="custom-nav-icon" src={uiSettings.navIcons[id]} alt="" /> : <Icon size={17} />} {uiSettings.navLabels[id] || label}{id === "overview" && <span className="nav-count">{clients.length}</span>}</button>)}<div className="nav-label second">СИСТЕМА</div><button className={`nav-item ${activeNav === "settings" ? "active" : ""}`} onClick={() => goTo("settings")}>{uiSettings.navIcons.settings ? <img className="custom-nav-icon" src={uiSettings.navIcons.settings} alt="" /> : <Settings size={17} />} {uiSettings.navLabels.settings || "Настройки"}</button></nav><div className="sidebar-bottom"><div className="user-mini"><div className="avatar">И</div><div><strong>{authQuery.data.name || "Сотрудник"}</strong><small>CARSTYLING 31</small></div><MoreHorizontal size={17} /></div><div className="version">v1.0 · Белгород</div></div></aside>
    <main className="main-content"><header className="topbar"><div><div className="eyebrow">{`РАБОЧИЙ КАБИНЕТ / ${new Date().toLocaleDateString("ru-RU", { day: "2-digit", month: "short", year: "numeric" }).replace(/\s?г\.?$/, "").replace(/\./g, "").toUpperCase()}`}</div><h1>{activeNav === "overview" ? "Обзор" : activeNav === "clients" ? "Клиенты" : activeNav === "cars" ? "Автомобили" : activeNav === "history" ? "История работ" : activeNav === "calendar" ? "Календарь записей" : activeNav === "studio" ? "Управление студией" : "Настройки"}</h1></div><div className={`sync-indicator sync-${!online || (cloudData.error && appliedCloudVersion.current === null) ? "error" : syncStatus}`} title={syncError || cloudData.error || "Состояние облачной синхронизации"}><span className="sync-dot" />{!online ? "Офлайн: ожидает отправки" : cloudData.error && appliedCloudVersion.current === null ? "Нет связи с облаком" : syncStatus === "saving" ? "Сохраняем в облако…" : syncStatus === "error" ? "Ожидает синхронизации" : "Синхронизировано"}</div><button className="primary-btn" onClick={() => activeNav === "calendar" ? openAppointment() : activeNav === "cars" ? openCar() : activeNav === "clients" ? setModal("client") : setModal("client")}><Plus size={18} /> {activeNav === "calendar" ? "Новая запись" : activeNav === "cars" ? "Новый автомобиль" : "Новый клиент"}</button></header>
      {activeNav === "overview" && <div className="dashboard-layout">{uiSettings.dashboardVisible.stats !== false && <section className="stats dashboard-block" style={{ order: Math.max(0, uiSettings.dashboardOrder.indexOf("stats")) }}><div className="stat-card"><div className="stat-icon blue"><Users size={19} /></div><div><span>Всего клиентов</span><strong>{clients.length}</strong><small>активная база</small></div></div><div className="stat-card"><div className="stat-icon cyan"><CarFront size={19} /></div><div><span>Автомобилей</span><strong>{clients.reduce((s, c) => s + c.cars.length, 0)}</strong><small>в базе</small></div></div><div className="stat-card"><div className="stat-icon purple"><ClipboardList size={19} /></div><div><span>Записей работ</span><strong>{totalWorks}</strong><small>в истории</small></div></div><div className="stat-card revenue finance-trigger" role="button" tabIndex={0} onClick={() => setFinanceOpen(true)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") setFinanceOpen(true); }}><div className="stat-icon gold"><Sparkles size={19} /></div><div><span>Оборот по истории</span><strong>{money(totalRevenue)}</strong><small>Нажмите для детализации</small></div></div><div className="stat-card expense finance-trigger" role="button" tabIndex={0} onClick={() => setFinanceOpen(true)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") setFinanceOpen(true); }}><div className="stat-icon coral"><BarChart3 size={19} /></div><div><span>Расходы</span><strong>{money(totalExpenses)}</strong><small>Нажмите для детализации</small></div></div><div className="stat-card profit finance-trigger" role="button" tabIndex={0} onClick={() => setFinanceOpen(true)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") setFinanceOpen(true); }}><div className="stat-icon lime"><TrendingUp size={19} /></div><div><span>Чистая прибыль</span><strong>{money(totalProfit)}</strong><small>Нажмите для детализации</small></div></div></section>}{uiSettings.dashboardVisible.overview !== false && <div className="overview-grid dashboard-block" style={{ order: Math.max(0, uiSettings.dashboardOrder.indexOf("overview")) }}><section className="panel"><div className="panel-head"><div><h2>Быстрый доступ</h2><p>Основные действия сотрудника</p></div></div><div className="quick-actions"><button onClick={() => setModal("client")}>{uiSettings.navIcons.quick_client ? <img className="custom-nav-icon" src={uiSettings.navIcons.quick_client} alt="" /> : <Users size={18} />} Добавить клиента</button><button onClick={openWork}>{uiSettings.navIcons.quick_work ? <img className="custom-nav-icon" src={uiSettings.navIcons.quick_work} alt="" /> : <ClipboardList size={18} />} Добавить работу</button><button onClick={openAppointment}>{uiSettings.navIcons.quick_appointment ? <img className="custom-nav-icon" src={uiSettings.navIcons.quick_appointment} alt="" /> : <CalendarDays size={18} />} Создать запись</button></div></section><section className="panel"><div className="panel-head"><div><h2>Ближайшие записи</h2><p>{activeAppointments.filter(a => a.status === "Запланирована" || a.status === "Подтверждена").length ? `${activeAppointments.filter(a => a.status === "Запланирована" || a.status === "Подтверждена").length} активных записей` : "Активных записей нет"}</p></div><button className="icon-btn" onClick={() => goTo("calendar")}><ChevronRight size={18} /></button></div>{activeAppointments.filter(a => a.status === "Запланирована" || a.status === "Подтверждена").slice(0, 3).map(a => { const client = clients.find(c => c.id === a.clientId); const car = client?.cars.find(item => item.id === a.carId); const dateParts = appointmentDateParts(a.date); return <div className="appointment-mini" key={a.id}><div className="appointment-date"><strong>{dateParts.day}</strong><span>{dateParts.month}</span><b>{a.time}</b></div><div className="appointment-info"><strong>{a.service || "Новая запись"}</strong><span>{client?.name || "Клиент"}{car ? ` · ${car.brand} ${car.model}` : ""}</span><small>{car?.plate || "Автомобиль не указан"}</small></div><span className={`appointment-status appointment-status-${a.status}`}>{a.status}</span></div>; })}{!activeAppointments.some(a => a.status === "Запланирована" || a.status === "Подтверждена") && <div className="empty-small">Добавьте первую запись через календарь</div>}</section></div>}{uiSettings.dashboardVisible.analytics !== false && <div className="dashboard-block" style={{ order: Math.max(0, uiSettings.dashboardOrder.indexOf("analytics")) }}><SpendingAnalytics clients={clients} /></div>}</div>}
      {activeNav === "clients" && <section className="panel full-panel clients-directory"><div className="panel-head"><div><h2>Клиентская база</h2><p>Нажмите на клиента — карточка откроется в отдельном окне</p></div><button className="icon-btn" onClick={() => setModal("client")}><Plus size={18} /></button></div><div className="search-box"><Search size={17} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Поиск по имени, номеру или авто..." /></div>{telegramActionMessage && <div className="telegram-action-notice">{telegramActionMessage}</div>}<div className="client-list">{filteredClients.map(clientRow)}</div>{!filteredClients.length && <div className="empty-history"><Users size={28} /><strong>Клиенты не найдены</strong></div>}</section>}
      {activeNav === "cars" && <section className="panel full-panel"><div className="panel-head"><div><h2>Автомобили клиентов</h2><p>Нажмите на автомобиль, чтобы открыть клиента и историю работ</p></div></div><div className="cars-grid">{clients.flatMap(client => client.cars.map(car => carCard(client, car)))}{!clients.some(c => c.cars.length) && <div className="empty-history"><CarFront size={28} /><strong>Автомобилей пока нет</strong></div>}</div></section>}
      {activeNav === "history" && <section className="panel full-panel"><div className="panel-head"><div><h2>История работ</h2><p>Все работы с возможностью изменить рабочий статус</p></div><select className="history-filter" value={workFilter} onChange={e => setWorkFilter(e.target.value as "Все" | WorkStatus)}><option>Все</option>{statuses.map(status => <option key={status}>{status}</option>)}</select></div><div className="history-table">{visibleWorks.map(({ client, car, work }) => <div className="history-row" key={work.id} onClick={() => openClientDetail(client, car.id)}><div><strong>{client.name}</strong><span>{car.brand} {car.model} · {car.plate}</span></div><div className="history-services">{work.services.slice(0, 2).map(s => s.name).join(", ")}</div><div><select className="history-status-select" value={work.status || "Выполнено"} disabled={!work.status || work.status === "Выполнено" || work.status === "Отменено"} onClick={e => e.stopPropagation()} onChange={e => updateAnyWorkStatus(work.id, e.target.value as WorkStatus)}>{statuses.map(status => <option key={status}>{status}</option>)}</select></div><strong>{work.status === "Отменено" ? "Не учитывается" : money(work.services.reduce((sum, service) => sum + service.price, 0))}</strong></div>)}{!visibleWorks.length && <div className="empty-history"><ClipboardList size={28} /><strong>Работ с таким статусом нет</strong></div>}</div></section>}
      {activeNav === "calendar" && <CalendarView month={calendarMonth} setMonth={setCalendarMonth} appointments={activeAppointments.filter(a => (a.status === "Запланирована" || a.status === "Подтверждена"))} clients={clients} onAdd={openAppointment} onDayClick={setCalendarDateDetails} onStatusChange={updateAppointmentStatus} />}
      {activeNav === "studio" && <StudioManagement clients={clients} appointments={appointments} settings={studioSettings} onSaveSettings={next => saveStudioSettings({ ...studioSettings, ...next }, true)} onUpdateWork={updateWorkDetails} />}
      {activeNav === "settings" && <section className="panel settings-page"><div className="panel-head"><div><h2>Настройки кабинета</h2><p>Данные студии и рабочие параметры</p></div></div><form onSubmit={e => { e.preventDefault(); saveStudioSettings(studioSettings, true); secureStorage.setItem("carstyling31-neon-color", neonColor); }}><div className="settings-share-card"><div className="ui-customizer-subhead">Общая ссылка для сотрудника</div><p className="settings-help">Одна ссылка на все предстоящие работы. Без входа и пароля. Показываются только дата, время, имя клиента, автомобиль, услуги и статус — без цен, телефонов, долгов и заметок.</p>{staffShareLoading ? <p className="settings-help">Загружаем настройки ссылки…</p> : staffShare.enabled && staffShareUrl ? <><label>Ссылка на расписание<input readOnly value={staffShareUrl} onFocus={event => event.currentTarget.select()} /></label><div className="settings-share-actions"><button className="outline-btn" type="button" disabled={staffShareBusy} onClick={() => void copyStaffShareUrl()}>Скопировать ссылку</button><button className="outline-btn" type="button" disabled={staffShareBusy} onClick={() => void changeStaffShare("rotate")}>Создать новую ссылку</button><button className="outline-btn danger-icon" type="button" disabled={staffShareBusy} onClick={() => { if (window.confirm("Отключить общую ссылку? Сотрудник больше не сможет открыть расписание после обновления публикации.")) void changeStaffShare("disable"); }}>Отключить</button></div></> : <button className="outline-btn" type="button" disabled={staffShareBusy} onClick={() => void changeStaffShare("create")}>{staffShareBusy ? "Создаём…" : "Создать ссылку для сотрудника"}</button>}{staffShareMessage && <p className="settings-help" role="status">{staffShareMessage}</p>}</div><div className="settings-share-card"><div className="ui-customizer-subhead">Временная демонстрационная ссылка</div><p className="settings-help">Отдельная интерактивная копия CARSTYLING 31 с тестовыми данными. Посетители могут добавлять тестовых клиентов, автомобили и записи. Рабочая база, реальные клиенты, телефоны, финансовые данные и настройки владельца недоступны. Изменения сохраняются только в браузере посетителя.</p>{demoShareLoading ? <p className="settings-help">Загружаем настройки демоссылки…</p> : demoShare.enabled && demoShareUrl ? <><label>Временная ссылка<input readOnly value={demoShareUrl} onFocus={event => event.currentTarget.select()} /></label><div className="settings-share-actions"><button className="outline-btn" type="button" disabled={demoShareBusy} onClick={() => void copyDemoShareUrl()}>Скопировать ссылку</button><button className="outline-btn" type="button" disabled={demoShareBusy} onClick={() => void changeDemoShare("rotate")}>Обновить ссылку</button><button className="outline-btn danger-icon" type="button" disabled={demoShareBusy} onClick={() => { if (window.confirm("Закрыть демонстрационный доступ?")) void changeDemoShare("disable"); }}>Закрыть доступ</button></div></> : <button className="outline-btn" type="button" disabled={demoShareBusy} onClick={() => void changeDemoShare("create")}>{demoShareBusy ? "Создаём…" : "Создать демоссылку"}</button>}{demoShareMessage && <p className="settings-help" role="status">{demoShareMessage}</p>}</div><div className="ui-customizer-subhead">Telegram-напоминания и уведомления</div><label className="settings-check"><input type="checkbox" checked={studioSettings.telegramReadyEnabled !== false} onChange={e => saveStudioSettings({ ...studioSettings, telegramReadyEnabled: e.target.checked }, true)} /> Автоматически сообщать клиенту, когда автомобиль готов</label><label className="settings-check"><input type="checkbox" checked={studioSettings.telegramReviewEnabled !== false} onChange={e => saveStudioSettings({ ...studioSettings, telegramReviewEnabled: e.target.checked }, true)} /> Просить отзыв через 24 часа после завершения заказа</label><label>Ссылка на страницу отзывов<input value={studioSettings.telegramReviewUrl || ""} onChange={e => saveStudioSettings({ ...studioSettings, telegramReviewUrl: e.target.value })} placeholder="https://..." /></label><label>Имя Telegram-бота<input value={studioSettings.telegramBotUsername} onChange={e => saveStudioSettings({ ...studioSettings, telegramBotUsername: e.target.value.replace(/^@/, "").trim() })} placeholder="Например, CarStyling31Bot" /></label><label className="settings-check"><input type="checkbox" checked={studioSettings.telegramEnabled} onChange={e => saveStudioSettings({ ...studioSettings, telegramEnabled: e.target.checked }, true)} /> Включить напоминания в 18:00 накануне записи</label><label>Свой шаблон сообщения (необязательно)<textarea rows={5} value={studioSettings.telegramMessageTemplate} onChange={e => saveStudioSettings({ ...studioSettings, telegramMessageTemplate: e.target.value })} /></label><p className="settings-help">Уведомление о готовности отправляется сразу после завершения заказа, запрос отзыва — через 24 часа. Для доставки клиент должен подключить Telegram в своей карточке. Если оставить стандартный шаблон, бот будет случайно выбирать один из 30 разных текстов и не повторять предыдущий. Если вписать свой текст, будет отправляться он. Переменные: {`{name}`} — имя, {`{date}`} — дата, {`{time}`} — время, {`{services}`} — услуги с ценами, {`{total}`} — итог.</p><label>Телефон студии<input name="phone" value={studioSettings.phone} onChange={e => saveStudioSettings({ ...studioSettings, phone: e.target.value })} /></label><label>Город<input name="city" value={studioSettings.city} onChange={e => saveStudioSettings({ ...studioSettings, city: e.target.value })} /></label><div className="neon-settings-card"><div><strong>Цвет неоновой подсветки</strong><span>Меню, активные карточки и акценты интерфейса</span></div><div className="neon-color-control"><input aria-label="Выбрать цвет неоновой подсветки" type="color" value={neonColor} onChange={e => { const color = e.target.value; setNeonColor(color); secureStorage.setItem("carstyling31-neon-color", color); saveStudioSettings(studioSettings, false, color); }} /><code>{neonColor.toUpperCase()}</code></div></div><div className="service-rates-settings">
  <div className="ui-customizer-subhead">Тарифы расхода материалов</div>
  <div className="service-rate-grid">
    <label>Плёнка — цена за 1 м²<input type="number" min="0" step="0.01" value={studioSettings.filmRate} onChange={e => saveStudioSettings({ ...studioSettings, filmRate: Math.max(0, Number(e.target.value) || 0) })} /></label>
    <label>Шумка — цена за 1 м²<input type="number" min="0" step="0.01" value={studioSettings.soundRate} onChange={e => saveStudioSettings({ ...studioSettings, soundRate: Math.max(0, Number(e.target.value) || 0) })} /></label>
  </div>
  <div className="ui-customizer-subhead">Категории и услуги</div>
  <div className="service-catalog-editor">
    <label>Новая категория<input value={newServiceCategoryName} onChange={e => setNewServiceCategoryName(e.target.value)} placeholder="Название категории" /></label>
    <button className="outline-btn" type="button" onClick={() => { const name = newServiceCategoryName.trim(); if (!name || activeServiceCategories.some(category => category.name.toLowerCase() === name.toLowerCase())) return; const next = [...activeServiceCategories, { name, items: [] }]; saveStudioSettings({ ...studioSettings, serviceCategories: next }, true); setNewServiceCategoryName(""); setNewServiceTargetCategory(name); }}>Добавить категорию</button>
    <label>Категория для новой услуги<select value={newServiceTargetCategory || activeServiceCategories[0]?.name || ""} onChange={e => setNewServiceTargetCategory(e.target.value)}>{activeServiceCategories.map(category => <option key={category.name} value={category.name}>{category.name}</option>)}</select></label>
    <label>Новая услуга / подраздел<input value={newServiceName} onChange={e => setNewServiceName(e.target.value)} placeholder="Название услуги" /></label>
    <button className="outline-btn" type="button" onClick={() => { const name = newServiceName.trim(); if (!name) return; const next = activeServiceCategories.map(category => category.name === newServiceTargetCategory ? { ...category, items: category.items.some(item => item.toLowerCase() === name.toLowerCase()) ? category.items : [...category.items, name] } : category); if (next.every((category, index) => category.items === activeServiceCategories[index].items)) return; saveStudioSettings({ ...studioSettings, serviceCategories: next }, true); setNewServiceName(""); }}>Добавить услугу</button>
  </div>
</div>
  <div className="ui-customizer">
  <div className="ui-customizer-head"><div><strong>Оформление интерфейса</strong><span>Эти настройки синхронизируются между устройствами через GitHub.</span></div><button className="outline-btn" type="button" onClick={resetUiSettings}>Сбросить оформление</button></div>
  <label>Ссылка на фоновое изображение<input value={uiSettings.backgroundImage} onChange={e => updateUiSettings({ ...uiSettings, backgroundImage: e.target.value.trim() })} placeholder="https://..." /></label>
  <label>Стиль бокового меню<select value={uiSettings.menuStyle} onChange={e => updateUiSettings({ ...uiSettings, menuStyle: e.target.value as UiSettings["menuStyle"] })}><option value="standard">Стандартный</option><option value="compact">Компактный</option></select></label>
  <div className="ui-customizer-subhead">Названия и изображения пунктов меню</div>
  {([...navItems, ["settings", "Настройки", Settings] as const]).map(([id, label]) => <div className="ui-menu-editor" key={id}><strong>{label}</strong><input aria-label={`Название пункта меню ${label}`} value={uiSettings.navLabels[id] || ""} onChange={e => updateUiSettings({ ...uiSettings, navLabels: { ...uiSettings.navLabels, [id]: e.target.value } })} placeholder={label} /><input aria-label={`URL иконки ${label}`} value={uiSettings.navIcons[id] || ""} onChange={e => updateUiSettings({ ...uiSettings, navIcons: { ...uiSettings.navIcons, [id]: e.target.value } })} placeholder="Ссылка на изображение иконки" /></div>)}
  <div className="ui-customizer-subhead">Изображения быстрых кнопок</div>
  {([{ id: "quick_client", label: "Добавить клиента" }, { id: "quick_work", label: "Добавить работу" }, { id: "quick_appointment", label: "Создать запись" }] as const).map(item => <label key={item.id}>{item.label}<input value={uiSettings.navIcons[item.id] || ""} onChange={e => updateUiSettings({ ...uiSettings, navIcons: { ...uiSettings.navIcons, [item.id]: e.target.value } })} placeholder="Ссылка на изображение" /></label>)}
  <div className="ui-customizer-subhead">Блоки главной страницы</div>
  {([{ id: "stats", label: "Карточки показателей" }, { id: "overview", label: "Быстрый доступ и ближайшие записи" }, { id: "analytics", label: "Финансовая аналитика" }] as const).map(item => <label className="settings-check" key={item.id}><input type="checkbox" checked={uiSettings.dashboardVisible[item.id] !== false} onChange={e => updateUiSettings({ ...uiSettings, dashboardVisible: { ...uiSettings.dashboardVisible, [item.id]: e.target.checked } })} /> {item.label}</label>)}
  <div className="ui-order-editor">{([{ id: "stats", label: "Карточки показателей" }, { id: "overview", label: "Быстрый доступ и ближайшие записи" }, { id: "analytics", label: "Финансовая аналитика" }] as const).map(item => <div className="ui-order-row" key={item.id}><span>{item.label}</span><div><button type="button" className="icon-btn" onClick={() => moveDashboardBlock(item.id, -1)} aria-label={`Переместить ${item.label} выше`}>↑</button><button type="button" className="icon-btn" onClick={() => moveDashboardBlock(item.id, 1)} aria-label={`Переместить ${item.label} ниже`}>↓</button></div></div>)}</div>
</div><label className="settings-check"><input type="checkbox" defaultChecked /> Показывать подсказки в формах</label><button className="primary-btn" type="submit">Сохранить настройки</button><div className="settings-export"><div><strong>Резервный экспорт базы</strong><span>Клиенты, автомобили, история работ и траты в CSV для Excel</span></div><button className="outline-btn" type="button" onClick={exportDatabaseCsv}>Скачать CSV</button></div><div className="settings-export"><div><strong>Облако GitHub</strong><span>{getRepoName() || "не подключено"} · данные хранятся на устройстве и синхронизируются при наличии сети</span></div><button className="outline-btn" type="button" onClick={() => { if (window.confirm("Выйти из кабинета на этом устройстве? Данные в облаке останутся. Несинхронизированные изменения на этом устройстве пропадут.")) { disconnectGithub(); window.location.reload(); } }}>Выйти</button></div></form></section>}
    </main>
    {financeOpen && <FinanceModal month={financeMonth} setMonth={setFinanceMonth} records={allWorks} onClose={() => setFinanceOpen(false)} />}
    {modal && <ModalContent modal={modal} setModal={setModal} editingWorkId={editingWorkId} selectedClient={selectedClient} selectedCar={selectedCar} editingClientId={editingClientId} editingCarId={editingCarId} clients={clients} addClient={addClient} editClient={editClient} addOrEditCar={addOrEditCar} addWork={addWork} addAppointment={addAppointment} openAddServicesToWork={openAddServicesToWork} updateWorkServicePrice={updateWorkServicePrice} openEditClient={openEditClient} openEditCar={openEditCar} deleteClient={deleteClient} openCar={openCar} openWork={openWork} updateWorkStatus={updateWorkStatus} onUpdateWorkIntake={updateWorkDetails} deleteWork={deleteWork} selectCar={setSelectedCarId} workPrices={workPrices} setWorkPrices={setWorkPrices} workCosts={workCosts} setWorkCosts={setWorkCosts} customServiceNames={customServiceNames} setCustomServiceNames={setCustomServiceNames} serviceCategory={serviceCategory} setServiceCategory={setServiceCategory} carPhoto={carPhoto} setCarPhoto={setCarPhoto} workClientId={workClientId} setWorkClientId={(id: number) => { setWorkClientId(id); setWorkCarId(clients.find(c => c.id === id)?.cars[0]?.id || 0); }} workCarId={workCarId} setWorkCarId={setWorkCarId} workNewClient={workNewClient} setWorkNewClient={setWorkNewClient} damageMarks={damageMarks} setDamageMarks={setDamageMarks} damageType={damageType} setDamageType={setDamageType} intakePhotos={intakePhotos} setIntakePhotos={setIntakePhotos} intakeItems={intakeItems} setIntakeItems={setIntakeItems} appointmentClientId={appointmentClientId} setAppointmentClientId={(id: number) => { setAppointmentClientId(id); setAppointmentCarId(clients.find(c => c.id === id)?.cars[0]?.id || 0); }} appointmentCarId={appointmentCarId} setAppointmentCarId={setAppointmentCarId} appointmentNewClient={appointmentNewClient} setAppointmentNewClient={setAppointmentNewClient} appointmentService={appointmentService} setAppointmentService={setAppointmentService} appointmentCustomService={appointmentCustomService} setAppointmentCustomService={setAppointmentCustomService} appointmentPrice={appointmentPrice} setAppointmentPrice={setAppointmentPrice} appointmentServicePrices={appointmentServicePrices} setAppointmentServicePrices={setAppointmentServicePrices} appointmentServiceCosts={appointmentServiceCosts} setAppointmentServiceCosts={setAppointmentServiceCosts} appointmentCustomServiceNames={appointmentCustomServiceNames} setAppointmentCustomServiceNames={setAppointmentCustomServiceNames} activeServiceCategories={activeServiceCategories} renderServiceOptions={renderServiceOptions} workDimensions={workDimensions} workQuantities={workQuantities} appointmentServiceDimensions={appointmentServiceDimensions} appointmentServiceQuantities={appointmentServiceQuantities} studioSettings={studioSettings} setClientDebt={setClientDebt} repayClientDebt={repayClientDebt} createTelegramLink={createTelegramLink} />}{calendarDateDetails && <DayAppointmentsModal date={calendarDateDetails} appointments={activeAppointments.filter(appointment => appointment.status === "Запланирована" || appointment.status === "Подтверждена")} clients={clients} onClose={() => setCalendarDateDetails(null)} onStatusChange={updateAppointmentStatus} />}
  </div>;
}

function AccessLoading() {
  return <div className="access-screen"><div className="access-card"><img src={LOGO} alt="CARSTYLING 31" /><div className="access-spinner" /><strong>Проверяем доступ…</strong><span>Подключаем защищённую CRM-базу</span></div></div>;
}

function AccessScreen() {
  const [mode] = useState<"unlock" | "migrate" | "connect">(() => {
    const vault = hasSecureVault();
    const config = hasStoredGithubConfig();
    return vault && config ? "unlock" : !vault && config ? "migrate" : "connect";
  });
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [repo, setRepo] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const existingVault = hasSecureVault();

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      if (mode === "unlock") {
        await unlockVault(pin);
        await unlockGithub();
      } else if (mode === "migrate") {
        if (hasSecureVault()) await unlockVault(pin);
        else await setupVault(pin);
        await unlockGithub();
      } else {
        if (hasSecureVault()) await unlockVault(pin);
        else {
          if (pin !== confirmPin) throw new Error("PIN-коды не совпадают");
          await setupVault(pin);
        }
        await connectGithub(repo, token);
      }
    } catch (connectError) {
      setError(connectError instanceof Error ? connectError.message : "Не удалось открыть локальное хранилище");
    } finally {
      setPending(false);
    }
  };

  const resetLocalVault = () => {
    if (!window.confirm("Будет удалена локальная копия, включая несинхронизированные изменения, и сохранённый токен. Облачная база в приватном GitHub-репозитории не удаляется. После сброса потребуется снова указать репозиторий и токен. Продолжить?")) return;
    disconnectGithub();
    window.location.reload();
  };

  return <div className="access-screen"><form className="access-card access-form" onSubmit={submit}>
    <img src={LOGO} alt="CARSTYLING 31" />
    <div className="eyebrow">{mode === "unlock" ? "ЗАЩИЩЁННОЕ ЛОКАЛЬНОЕ ХРАНИЛИЩЕ" : mode === "migrate" ? "ЗАЩИТА УЖЕ СОХРАНЁННЫХ ДАННЫХ" : "ПОДКЛЮЧЕНИЕ К ОБЛАЧНОЙ БАЗЕ"}</div>
    <h1>CARSTYLING <span>31</span></h1>
    <p>{mode === "unlock" ? "Введите PIN, чтобы расшифровать локальную копию и открыть приложение." : mode === "migrate" ? "Создайте PIN. Существующий токен и локальные данные будут зашифрованы на этом устройстве." : "Создайте PIN для защиты локальных данных и укажите приватный GitHub-репозиторий с базой."}</p>
    <label>{mode === "unlock" ? "PIN приложения" : "Новый PIN (6 цифр)"}<input type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="••••••" required /></label>
    {mode !== "unlock" && !existingVault && <label>Повторите PIN<input type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" value={confirmPin} onChange={e => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="••••••" required /></label>}
    {mode === "connect" && <>
      <label>Репозиторий с данными<input value={repo} onChange={e => setRepo(e.target.value)} placeholder="владелец/carstyling31-data" autoCapitalize="none" autoCorrect="off" spellCheck={false} required /></label>
      <label>Токен доступа GitHub<input type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)} placeholder="github_pat_…" required /></label>
    </>}
    {error && <div className="access-error">{error}</div>}
    <button className="primary-btn" type="submit" disabled={pending}>{pending ? "Проверяем…" : mode === "unlock" ? "Разблокировать" : mode === "migrate" ? "Зашифровать и открыть" : "Защитить и подключить"} {!pending && <ChevronRight size={17} />}</button>
    {(hasSecureVault() || hasStoredGithubConfig()) && <button className="outline-btn" type="button" onClick={resetLocalVault} disabled={pending}>Сбросить локальную защиту</button>}
    <small>PIN и ключ шифрования остаются на этом устройстве. Локальная копия и токен хранятся в зашифрованном виде. Если забыть PIN, локальную копию восстановить нельзя; облачная база останется в приватном репозитории.</small>
  </form></div>;
}

function SpendingAnalytics({ clients }: { clients: Client[] }) {
  const monthly = useMemo(() => {
    const anchor = new Date();
    const result = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(anchor.getFullYear(), anchor.getMonth() - 5 + index, 1);
      return { key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`, label: date.toLocaleDateString("ru-RU", { month: "short" }).replace(".", ""), revenue: 0, expenses: 0, profit: 0 };
    });
    clients.forEach(client => client.cars.forEach(car => car.works.forEach(work => {
      if (!isWorkCompleted(work) || !/^\d{4}-\d{2}-\d{2}$/.test(work.date)) return;
      const month = result.find(item => item.key === work.date.slice(0, 7));
      if (month) { month.revenue += workTotal(work); month.expenses += workExpenses(work); month.profit += workProfit(work); }
    })));
    return result;
  }, [clients]);
  const ranking = useMemo(() => clients.map(client => ({ client, total: clientTotal(client) })).filter(item => item.total > 0).sort((a, b) => b.total - a.total).slice(0, 5), [clients]);
  const maxValue = Math.max(...monthly.flatMap(item => [item.revenue, item.expenses, item.profit]), 1);
  const points = (field: "revenue" | "expenses" | "profit") => monthly.map((item, index) => `${40 + index * 128},${214 - (item[field] / maxValue) * 164}`).join(" ");
  const compactMoney = (value: number) => value >= 1000000 ? `${(value / 1000000).toFixed(1).replace(".0", "")} млн` : value >= 1000 ? `${Math.round(value / 1000)} тыс.` : `${value} ₽`;
  return <section className="analytics-grid"><div className="panel analytics-panel spending-chart"><div className="panel-head"><div><h2><TrendingUp size={17} /> Финансовая динамика</h2><p>Оборот, расходы и чистая прибыль за 6 месяцев</p></div><span className="analytics-caption">Без отменённых</span></div><div className="analytics-legend"><span><i className="legend-revenue" /> Оборот</span><span><i className="legend-expenses" /> Расходы</span><span><i className="legend-profit" /> Чистая прибыль</span></div><div className="chart-wrap"><svg viewBox="0 0 720 260" role="img" aria-label="График оборота, расходов и чистой прибыли"><defs><linearGradient id="spendingArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--neon-cyan)" stopOpacity=".2" /><stop offset="100%" stopColor="var(--neon-cyan)" stopOpacity="0" /></linearGradient></defs>{[0,1,2,3].map(line => <line key={line} x1="40" x2="680" y1={50 + line * 55} y2={50 + line * 55} className="chart-grid-line" />)}<polygon points={`40,214 ${points("revenue")} 680,214`} fill="url(#spendingArea)" /><polyline points={points("revenue")} className="spending-line line-revenue" /><polyline points={points("expenses")} className="spending-line line-expenses" /><polyline points={points("profit")} className="spending-line line-profit" />{monthly.map((item, index) => { const x = 40 + index * 128; return <g key={item.key}><circle cx={x} cy={214 - (item.revenue / maxValue) * 164} r="4" className="chart-point point-revenue" /><circle cx={x} cy={214 - (item.expenses / maxValue) * 164} r="3" className="chart-point point-expenses" /><circle cx={x} cy={214 - (item.profit / maxValue) * 164} r="3" className="chart-point point-profit" /><text x={x} y="242" textAnchor="middle" className="chart-label">{item.label}</text></g>; })}</svg>{!monthly.some(item => item.revenue > 0 || item.expenses > 0) && <div className="chart-empty"><BarChart3 size={22} /> Данных для графика пока нет</div>}</div></div><div className="panel analytics-panel client-ranking"><div className="panel-head"><div><h2><BarChart3 size={17} /> Клиенты по тратам</h2><p>Топ клиентов за всё время</p></div></div><div className="ranking-list">{ranking.map((item, index) => <div className="ranking-row" key={item.client.id}><span className="ranking-index">0{index + 1}</span><div className="ranking-client"><strong>{item.client.name}</strong><span>{item.client.cars.length} авто</span></div><div className="ranking-bar"><i style={{ width: `${Math.max(8, (item.total / ranking[0].total) * 100)}%` }} /></div><strong className="ranking-value">{compactMoney(item.total)}</strong></div>)}{!ranking.length && <div className="chart-empty"><BarChart3 size={22} /> История трат пока пуста</div>}</div></div></section>;
}

function DamageHistory({ marks }: { marks: DamageMark[] }) {
  const [expanded, setExpanded] = useState(false);
  const [view, setView] = useState<DamageView>("top");
  const [selectedPoint, setSelectedPoint] = useState<number | null>(null);
  const labels: Record<DamageType, string> = { dent: "Вмятина", chip: "Скол", deepScratch: "Глубокая царапина", lightScratch: "Лёгкая царапина" };
  const colors: Record<DamageType, string> = { dent: "#ef4444", chip: "#facc15", deepScratch: "#a855f7", lightScratch: "#22c55e" };
  const views: { id: DamageView; label: string }[] = [{ id: "top", label: "Сверху" }, { id: "left", label: "Левый бок" }, { id: "right", label: "Правый бок" }, { id: "front", label: "Спереди" }, { id: "rear", label: "Сзади" }];
  const crops: Record<DamageView, { x: number; y: number; width: number; height: number; legacyWidth: number; legacyHeight: number }> = {
    top: { x: 0, y: 82, width: 280, height: 855, legacyWidth: 100, legacyHeight: 180 },
    rear: { x: 390, y: 180, width: 370, height: 320, legacyWidth: 180, legacyHeight: 100 },
    left: { x: 765, y: 175, width: 770, height: 320, legacyWidth: 180, legacyHeight: 100 },
    front: { x: 390, y: 555, width: 370, height: 325, legacyWidth: 180, legacyHeight: 100 },
    right: { x: 770, y: 555, width: 765, height: 325, legacyWidth: 180, legacyHeight: 100 },
  };
  const crop = crops[view];
  const visible = marks.map((mark, sourceIndex) => {
    const sourceView = mark.view || "top";
    const sourceCrop = crops[sourceView];
    const isReferenceCoordinate = mark.coordinateSpace === "lancer9-reference-v1";
    return { ...mark, sourceIndex, view: sourceView, displayX: isReferenceCoordinate ? mark.x : mark.x * sourceCrop.width / sourceCrop.legacyWidth, displayY: isReferenceCoordinate ? mark.y : mark.y * sourceCrop.height / sourceCrop.legacyHeight };
  }).filter(mark => mark.view === view);
  return <section className="damage-history-view">
    <div className="damage-history-toolbar">
      <div className="damage-history-summary">Повреждения: <b>{marks.length}</b> <span>{marks.map((mark, index) => <i key={index} style={{ background: colors[mark.type] }} />)}</span></div>
      <button type="button" className="outline-btn damage-history-toggle" onClick={() => setExpanded(value => !value)}>{expanded ? "Скрыть карту" : "Посмотреть карту"}</button>
    </div>
    {expanded && <div className="damage-map-preview">
      <div className="damage-map-views">{views.map(item => <button type="button" key={item.id} className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}>{item.label}</button>)}</div>
      <div className="damage-map-canvas">
        <svg viewBox={`0 0 ${crop.width} ${crop.height}`} role="img" aria-label={`Mitsubishi Lancer IX: ${views.find(item => item.id === view)?.label}`}>
          <image href={LANCER_REFERENCE} x={-crop.x} y={-crop.y} width="1536" height="1040" preserveAspectRatio="none" />
          {visible.map((mark, index) => <g key={mark.sourceIndex} onClick={() => setSelectedPoint(mark.sourceIndex)} style={{ cursor: "pointer" }}><circle cx={mark.displayX} cy={mark.displayY} r={view === "top" ? 11 : 9} fill={colors[mark.type]} fillOpacity=".9" stroke={selectedPoint === mark.sourceIndex ? "#69f4ed" : "#fff"} strokeWidth={selectedPoint === mark.sourceIndex ? 4 : 2.5}/><circle cx={mark.displayX} cy={mark.displayY} r="2.5" fill="#fff"/><text x={mark.displayX} y={mark.displayY + 3} textAnchor="middle" fontSize="8" fontWeight="700" fill="#101820">{index + 1}</text>{mark.photo && <text x={mark.displayX + 9} y={mark.displayY - 8} fontSize="12">📷</text>}</g>)}
        </svg>
        <span className="damage-map-hint">{views.find(item => item.id === view)?.label} · {visible.length} отметок · нажмите на точку для просмотра фото</span>
      </div>
      {selectedPoint !== null && marks[selectedPoint] && <div className="damage-history-photo"><strong>Точка {selectedPoint + 1} · {labels[marks[selectedPoint].type]}</strong>{marks[selectedPoint].photo ? <img src={marks[selectedPoint].photo} alt={`Фото повреждения, точка ${selectedPoint + 1}`} /> : <span>К этой точке фотография не прикреплена.</span>}</div>}
      <div className="damage-preview-legend">{(Object.keys(labels) as DamageType[]).map(type => <span key={type}><i style={{ background: colors[type] }} />{labels[type]}</span>)}</div>
      <ol className="damage-preview-points">{marks.map((mark, index) => <li key={index} className={selectedPoint === index ? "active" : ""} onClick={() => setSelectedPoint(index)}><i style={{ background: colors[mark.type] }} /><b>Точка {index + 1}:</b> {labels[mark.type]} · {views.find(item => item.id === (mark.view || "top"))?.label} {mark.photo && <small>📷 Фото</small>} <small>({Math.round(mark.x)}, {Math.round(mark.y)})</small></li>)}</ol>
    </div>}
  </section>;
}

function buildTelegramConnectUrl(botUsername: string, connectCode: string): string | null {
  const username = botUsername.replace(/^@/, "").trim();
  if (!/^[A-Za-z0-9_]{5,32}$/.test(username)) return null;
  const url = new URL("https://t.me/");
  url.pathname = `/${encodeURIComponent(username)}`;
  url.searchParams.set("start", connectCode);
  return url.href;
}

function InteriorHistoryEditor({ work, clientId, carId, onSave }: { work: Work; clientId: number; carId: number; onSave: (clientId: number, carId: number, workId: number, patch: Partial<Work>) => void }) {
  const [items, setItems] = useState<{ title: string; done: boolean }[]>(() => (work.interiorItems || []).map(item => ({ ...item })));
  const [newItem, setNewItem] = useState("");
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => { setItems((work.interiorItems || []).map(item => ({ ...item }))); setEditing(false); }, [work.id, work.interiorItems]);
  const save = () => { onSave(clientId, carId, work.id, { interiorItems: items.map(item => ({ ...item })), interiorPhotos: [...(work.interiorPhotos || [])] }); setEditing(false); };
  const add = () => { const title = newItem.trim(); if (!title) return; setItems(current => [...current, { title, done: true }]); setNewItem(""); setEditing(true); };
  return <div className="interior-history-view">
    <div className="interior-history-head"><strong>Опись салона</strong><button type="button" className="outline-btn" onClick={() => setEditing(value => !value)}>{editing ? "Закрыть редактирование" : "Редактировать опись"}</button></div>
    {work.interiorPhotos?.length ? <div className="interior-photo-grid">{work.interiorPhotos.map((photo, index) => <button type="button" className="interior-history-photo-button" key={index} onClick={() => setSelectedPhoto(photo)} aria-label={`Открыть фото салона ${index + 1}`}><img src={photo} alt={`Фото салона ${index + 1}`} /><span>Фото {index + 1} · Просмотр</span></button>)}</div> : <span className="interior-history-empty">Фотографии салона не добавлены.</span>}
    {items.length ? <ul className="interior-history-items">{items.map((item, index) => <li key={index} className={item.done ? "done" : ""}>{editing ? <><input type="checkbox" checked={item.done} onChange={event => setItems(current => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, done: event.target.checked } : entry))} /><input className="interior-history-edit-input" value={item.title} onChange={event => setItems(current => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, title: event.target.value } : entry))} aria-label={`Название предмета ${index + 1}`} /><button type="button" className="interior-history-remove" onClick={() => setItems(current => current.filter((_, itemIndex) => itemIndex !== index))} aria-label="Удалить предмет">×</button></> : <span>{item.done ? "✓" : "○"} {item.title}</span>}</li>)}</ul> : <span className="interior-history-empty">Предметы пока не внесены.</span>}
    {editing && <><div className="interior-add-item"><input value={newItem} onChange={event => setNewItem(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); add(); } }} placeholder="Добавить предмет, например: очки" /><button type="button" onClick={add}>Добавить</button></div><button type="button" className="primary-btn" onClick={save}>Сохранить опись</button></>}
    {selectedPhoto && <div className="interior-photo-viewer" role="dialog" aria-modal="true" aria-label="Просмотр фотографии салона" onClick={() => setSelectedPhoto(null)}><div className="interior-photo-viewer-content" onClick={event => event.stopPropagation()}><button type="button" className="icon-btn" onClick={() => setSelectedPhoto(null)}>Закрыть</button><img src={selectedPhoto} alt="Фотография салона автомобиля" /></div></div>}
  </div>;
}

function ClientDetail({ selectedClient, selectedCar, openEditClient, openEditCar, deleteClient, openCar, openWork, openAddServicesToWork, updateWorkStatus, updateWorkServicePrice, deleteWork, selectCar, telegramBotUsername, onCreateTelegramLink, onSetDebt, onRepayDebt, onUpdateWorkIntake }: { selectedClient?: Client; selectedCar?: Car; openEditClient: (c: Client) => void; openEditCar: (c: Car) => void; deleteClient: () => void; openCar: () => void; openWork: () => void; openAddServicesToWork: (work: Work) => void; updateWorkStatus: (id: number, status: WorkStatus) => void; updateWorkServicePrice: (workId: number, serviceIndex: number, price: number) => void; deleteWork: (id: number) => void; selectCar: (id: number) => void; telegramBotUsername: string; onCreateTelegramLink: (id: number) => void; onSetDebt: (clientId: number, amount: number) => void; onRepayDebt: (clientId: number, amount: number) => void; onUpdateWorkIntake: (clientId: number, carId: number, workId: number, patch: Partial<Work>) => void }) {
  const [debtEditorOpen, setDebtEditorOpen] = useState(false);
  const [debtInput, setDebtInput] = useState("");
  const [repaymentInput, setRepaymentInput] = useState("");
  if (!selectedClient) return <div className="empty-history"><Users size={28} /><strong>Выберите клиента</strong></div>;
  const debt = Math.max(0, Number(selectedClient.debt) || 0);
  const telegramConnectUrl = selectedClient.telegramConnectCode ? buildTelegramConnectUrl(telegramBotUsername, selectedClient.telegramConnectCode) : null;
  const saveDebt = () => { const amount = parseMoneyInput(debtInput); if (amount <= 0) { window.alert("Введите сумму долга больше нуля."); return; } onSetDebt(selectedClient.id, amount); setDebtInput(""); setDebtEditorOpen(false); };
  const repayDebt = () => { const amount = parseMoneyInput(repaymentInput); if (amount <= 0) { window.alert("Введите сумму погашения больше нуля."); return; } if (amount > debt) { window.alert("Сумма погашения не может превышать остаток долга."); return; } onRepayDebt(selectedClient.id, amount); setRepaymentInput(""); };
  return <div className="client-detail-window"><div className="detail-head"><div><div className="eyebrow">КАРТОЧКА КЛИЕНТА</div><h2>{selectedClient.name}</h2><div className="contact"><Phone size={14} /><PhoneActions phone={selectedClient.phone} /></div><div className="client-total">Всего потрачено за всё время: <strong>{money(clientTotal(selectedClient))}</strong></div><div className="client-debt-panel"><div className="client-debt-head"><strong>Долг: <span>{money(debt)}</span></strong><button type="button" className="outline-btn" onClick={() => setDebtEditorOpen(value => !value)}>Долг</button></div>{debtEditorOpen && <div className="client-debt-entry"><label>Сумма долга, ₽<input type="number" min="1" step="1" inputMode="numeric" value={debtInput} onChange={event => setDebtInput(event.target.value)} placeholder="Введите сумму долга" /></label><button type="button" className="primary-btn" onClick={saveDebt}>Сохранить долг</button></div>}{debt > 0 && <div className="client-debt-entry"><label>Сумма, которую отдал клиент, ₽<input type="number" min="1" step="1" inputMode="numeric" value={repaymentInput} onChange={event => setRepaymentInput(event.target.value)} placeholder="Введите сумму" /></label><button type="button" className="primary-btn" onClick={repayDebt}>Отдал</button></div>}{debt === 0 && selectedClient.debt !== undefined && <small className="client-debt-paid">Долг полностью погашен</small>}</div><div className="telegram-connect">{telegramBotUsername ? selectedClient.telegramConnectCode ? (telegramConnectUrl ? <a href={telegramConnectUrl} target="_blank" rel="noreferrer">Подключить Telegram клиента</a> : <span>Проверьте имя Telegram-бота в настройках.</span>) : <button type="button" className="outline-btn" onClick={() => onCreateTelegramLink(selectedClient.id)}>Создать ссылку для Telegram</button> : <span>Укажите имя бота в настройках, чтобы подключить Telegram.</span>}</div></div><div className="card-actions"><button className="icon-btn" onClick={() => openEditClient(selectedClient)} title="Редактировать клиента"><Pencil size={15} /></button><button className="danger-ghost" onClick={() => deleteClient()} title="Удалить клиента"><Trash2 size={16} /></button></div></div><div className="car-tabs">{selectedClient.cars.map(car => <button key={car.id} className={car.id === selectedCar?.id ? "active" : ""} onClick={() => selectCar(car.id)}>{car.plate}</button>)}<button className="add-car-tab" onClick={openCar}><Plus size={15} /> Автомобиль</button></div>{selectedCar ? <><div className="vehicle-card"><div className="vehicle-visual">{selectedCar.photo ? <img src={selectedCar.photo} alt={`${selectedCar.brand} ${selectedCar.model}`} /> : <CarFront size={34} />}</div><div><span className="eyebrow">АВТОМОБИЛЬ</span><h3>{selectedCar.brand} {selectedCar.model}</h3><div className="plate">{selectedCar.plate}</div><div className="car-total">Потрачено за автомобиль: <strong>{money(carTotal(selectedCar))}</strong></div></div><button className="more-btn" onClick={() => openEditCar(selectedCar)} title="Редактировать автомобиль"><Pencil size={17} /></button></div><div className="history-head"><div><h3>История работ</h3><span>{selectedCar.works.length ? `${selectedCar.works.length} записи` : "Пока нет записей"}</span></div><button className="outline-btn" onClick={openWork}><Plus size={16} /> Добавить работу</button></div><div className="history-list">{selectedCar.works.map(work => <div className="work-card" key={work.id}><div className="work-card-head"><div className="work-date"><CalendarDays size={14} />{formatWorkDate(work.date)}{work.time && <b>{work.time}</b>}</div><button type="button" className="work-delete" onClick={() => deleteWork(work.id)} title="Удалить запись"><Trash2 size={13} /></button></div><div className="work-status-line"><span>Статус выполнения</span><select value={work.status || "Выполнено"} disabled={!work.status || work.status === "Выполнено" || work.status === "Отменено"} onChange={e => updateWorkStatus(work.id, e.target.value as WorkStatus)}>{statuses.map(status => <option key={status}>{status}</option>)}</select></div>{work.services.map((s, i) => <div className="service-line" key={`${s.category}-${s.name}-${i}`}><span><b>{s.category}</b>{s.name}</span>{work.status === "Запланировано" || work.status === "В работе" ? <input aria-label={`Цена услуги ${s.name}`} className="work-service-price-input" type="number" min="0" step="1" defaultValue={s.price} onBlur={event => { const nextPrice = parseMoneyInput(event.currentTarget.value); if (nextPrice !== s.price) updateWorkServicePrice(work.id, i, nextPrice); }} /> : <strong>{work.status === "Отменено" ? "—" : money(s.price)}</strong>}</div>)}{(work.status === "Запланировано" || work.status === "В работе") && <button type="button" className="outline-btn" onClick={() => openAddServicesToWork(work)}><Plus size={14} /> Добавить услугу</button>}{work.note && <div className="work-note">{work.note}</div>}{work.damageMarks?.length ? <DamageHistory marks={work.damageMarks} /> : null}{(work.interiorPhotos?.length || work.interiorItems?.length) ? <InteriorHistoryEditor work={work} clientId={selectedClient.id} carId={selectedCar.id} onSave={onUpdateWorkIntake} /> : null}<div className="work-total"><span>Итого</span><strong>{work.status === "Отменено" ? "Не учитывается" : money(workTotal(work))}</strong></div>{isWorkCompleted(work) && <div className="work-finance"><span>Расходы <b>{money(workExpenses(work))}</b></span><span>Чистая прибыль <b>{money(workProfit(work))}</b></span></div>}{!isWorkCompleted(work) && work.status !== "Отменено" && <div className="work-finance"><span>Финансы появятся после выполнения работы</span></div>}</div>)}{!selectedCar.works.length && <div className="empty-history"><ClipboardList size={28} /><strong>История пока пуста</strong><span>Добавьте первую запись о выполненных работах</span><button className="outline-btn" onClick={openWork}><Plus size={16} /> Добавить работу</button></div>}</div></> : <div className="empty-history"><CarFront size={28} /><strong>У клиента пока нет автомобиля</strong><button className="outline-btn" onClick={openCar}><Plus size={16} /> Добавить автомобиль</button></div>}</div>;
}

function CalendarView({ month, setMonth, appointments, clients, onAdd, onDayClick, onStatusChange }: { month: Date; setMonth: (d: Date) => void; appointments: Appointment[]; clients: Client[]; onAdd: () => void; onDayClick: (date: string) => void; onStatusChange: (id: number, status: AppointmentStatus) => void }) {
  const visibleAppointments = appointments.filter(appointment => appointment.status === "Запланирована" || appointment.status === "Подтверждена");
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate(); const offset = (new Date(month.getFullYear(), month.getMonth(), 1).getDay() + 6) % 7; const label = month.toLocaleDateString("ru-RU", { month: "long", year: "numeric" }); const monthPrefix = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`; const busyDays = new Set(visibleAppointments.filter(a => a.date.startsWith(monthPrefix)).map(a => a.date)).size;
  return <section className="panel calendar-panel"><div className="calendar-toolbar"><div><h2>{label[0].toUpperCase() + label.slice(1)}</h2><p>Запланированные и подтверждённые записи{busyDays ? ` · Загруженных дней: ${busyDays}` : ""}</p></div><div className="calendar-actions"><span className="status-badge status-Запланировано">Запланирована</span><span className="status-badge status-Подтверждена">Подтверждена</span><button className="icon-btn" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>‹</button><button className="outline-btn" onClick={() => setMonth(new Date(2026, 11, 1))}>Сегодня</button><button className="icon-btn" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>›</button><button className="primary-btn" onClick={onAdd}><Plus size={16} /> Запись</button></div></div><div className="calendar-weekdays">{["Пн","Вт","Ср","Чт","Пт","Сб","Вс"].map(day => <span key={day}>{day}</span>)}</div><div className="calendar-grid">{Array.from({ length: offset }).map((_, i) => <div className="calendar-cell muted-cell" key={`empty-${i}`} />)}{Array.from({ length: days }).map((_, i) => { const day = i + 1; const iso = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`; const dayAppointments = visibleAppointments.filter(a => a.date === iso); return <div className={`calendar-cell ${dayAppointments.length ? "has-appointments" : ""} ${dayAppointments.length >= 3 ? "busy-high" : dayAppointments.length === 2 ? "busy-medium" : dayAppointments.length === 1 ? "busy-low" : ""}`} key={iso} onClick={() => onDayClick(iso)} title={dayAppointments.length >= 2 ? `Высокая загрузка: ${dayAppointments.length} записи` : undefined}><b>{day}</b>{dayAppointments.length > 0 && <div className="calendar-load"><span className="calendar-load-dot" />{dayAppointments.length} {dayAppointments.length === 1 ? "запись" : "записи"}</div>}{dayAppointments.map(a => { const client = clients.find(c => c.id === a.clientId); const car = client?.cars.find(c => c.id === a.carId); return <div className={`calendar-event ${a.status === "Подтверждена" ? "calendar-event-confirmed" : ""}`} key={a.id}><strong>{a.time} · {a.service || "Запись"}</strong><span>{client?.name || "Клиент"}</span><small>{car ? `${car.brand} ${car.model}` : "Автомобиль"}</small><small className="calendar-event-status">{a.status}</small></div>; })}</div>; })}</div></section>;
}

function PhoneActions({ phone }: { phone?: string }) {
  const [copied, setCopied] = useState(false);
  if (!phone) return <span>Телефон не указан</span>;
  const copyPhone = async () => {
    try { await navigator.clipboard.writeText(phone); setCopied(true); window.setTimeout(() => setCopied(false), 1400); } catch { /* clipboard may be unavailable */ }
  };
  return <span className="phone-actions"><span>{phone}</span><button type="button" onClick={e => { e.stopPropagation(); void copyPhone(); }} title="Скопировать номер">{copied ? "Скопировано" : "Копировать"}</button></span>;
}

function DayAppointmentsModal({ date, appointments, clients, onClose, onStatusChange }: { date: string; appointments: Appointment[]; clients: Client[]; onClose: () => void; onStatusChange: (id: number, status: AppointmentStatus) => void }) {
  const dayAppointments = appointments.filter(a => a.date === date).sort((a, b) => a.time.localeCompare(b.time));
  const label = new Date(`${date}T12:00:00`).toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className="modal day-appointments-modal"><div className="modal-head"><div><div className="eyebrow">КАЛЕНДАРЬ ЗАПИСЕЙ</div><h2>{label[0].toUpperCase() + label.slice(1)}</h2><p className="modal-subtitle">{dayAppointments.length ? `${dayAppointments.length} записи на этот день` : "Записей на этот день нет"}</p></div><button className="icon-btn" onClick={onClose}><X size={18} /></button></div><div className="day-appointments-list">{dayAppointments.map(item => { const client = clients.find(c => c.id === item.clientId); const car = client?.cars.find(c => c.id === item.carId); return <div className="day-appointment-card" key={item.id}><div className="day-appointment-time">{item.time}</div><div className="day-appointment-main"><strong>{client?.name || "Клиент не найден"}</strong><PhoneActions phone={client?.phone} /><span>{car ? `${car.brand} ${car.model} · ${car.plate}` : "Автомобиль не найден"}</span><b>{item.service || "Услуга не указана"}</b>{item.status !== "Отменена" && typeof item.price === "number" && item.price > 0 && <strong>{money(item.price)}</strong>}{item.note && <small>{item.note}</small>}</div><select className="appointment-status-select" value={item.status} onChange={e => onStatusChange(item.id, e.target.value as AppointmentStatus)}><option value="Запланирована">Запланирована</option><option value="Подтверждена">Подтверждена</option><option value="Завершена">Завершена</option><option value="Отменена">Отменена</option></select></div>; })}{!dayAppointments.length && <div className="empty-history"><CalendarDays size={28} /><strong>На эту дату записей нет</strong></div>}</div></div></div>;
}

function FinanceModal({ month, setMonth, records, onClose }: { month: string; setMonth: (value: string) => void; records: WorkRecord[]; onClose: () => void }) {
  const monthRecords = useMemo(() => records.filter(({ work }) => isWorkCompleted(work) && workMonthKey(work.date) === month), [records, month]);
  const services = useMemo(() => monthRecords.flatMap(({ client, car, work }) => work.services.map(service => ({ client, car, work, service }))), [monthRecords]);
  const revenue = monthRecords.reduce((sum, item) => sum + workTotal(item.work), 0);
  const expenses = monthRecords.reduce((sum, item) => sum + workExpenses(item.work), 0);
  const monthLabel = month ? new Date(`${month}-01T12:00:00`).toLocaleDateString("ru-RU", { month: "long", year: "numeric" }) : "Выберите месяц";
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className="modal finance-modal"><div className="modal-head"><div><div className="eyebrow">ФИНАНСОВЫЙ ОТЧЁТ</div><h2>Затраты и прибыль</h2><p className="modal-subtitle">Детализация по услугам за выбранный месяц</p></div><button className="icon-btn" onClick={onClose}><X size={18} /></button></div><div className="finance-content"><label className="finance-period">Период<input type="month" value={month} onChange={e => setMonth(e.target.value)} /></label><div className="finance-summary"><div><span>Оборот</span><strong>{money(revenue)}</strong></div><div><span>Расходы</span><strong>{money(expenses)}</strong></div><div><span>Чистая прибыль</span><strong>{money(revenue - expenses)}</strong></div></div><div className="finance-report-title"><div><h3>{monthLabel[0]?.toUpperCase() + monthLabel.slice(1)}</h3><span>{services.length ? `${services.length} услуг · ${monthRecords.length} работ` : "Нет работ за этот месяц"}</span></div></div>{services.length ? <div className="finance-detail-list">{services.map(({ client, car, work, service }, index) => <div className="finance-detail-row" key={`${work.id}-${service.category}-${service.name}-${index}`}><div className="finance-detail-main"><strong>{service.name}</strong><span>{service.category} · {client.name} · {car.brand} {car.model}</span><small>{formatWorkDate(work.date)}{work.time ? ` · ${work.time}` : ""}</small></div><div className="finance-detail-values"><span><em>Оборот</em>{money(service.price)}</span><span className="expense-value"><em>Расходы</em>{money(service.cost || 0)}</span><span className="profit-value"><em>Прибыль</em>{money((service.price || 0) - (service.cost || 0))}</span></div></div>)}</div> : <div className="finance-empty"><BarChart3 size={25} /><strong>За {monthLabel} данных нет</strong><span>Выберите другой месяц или добавьте работу с указанной датой.</span></div>}</div></div></div>;
}

function DamageMap({ marks, setMarks, activeType, setActiveType }: { marks: DamageMark[]; setMarks: (marks: DamageMark[]) => void; activeType: DamageType; setActiveType: (type: DamageType) => void }) {
  const [view, setView] = useState<DamageView>("top");
  const [selectedPoint, setSelectedPoint] = useState<number | null>(null);
  const damageTypes: { id: DamageType; label: string; color: string }[] = [
    { id: "dent", label: "Вмятина", color: "#ef4444" },
    { id: "chip", label: "Скол", color: "#facc15" },
    { id: "deepScratch", label: "Глубокая царапина", color: "#a855f7" },
    { id: "lightScratch", label: "Лёгкая царапина", color: "#22c55e" },
  ];
  const views: { id: DamageView; label: string }[] = [{ id: "top", label: "Сверху" }, { id: "left", label: "Левый бок" }, { id: "right", label: "Правый бок" }, { id: "front", label: "Спереди" }, { id: "rear", label: "Сзади" }];
  const crops: Record<DamageView, { x: number; y: number; width: number; height: number; legacyWidth: number; legacyHeight: number }> = {
    top: { x: 0, y: 82, width: 210, height: 855, legacyWidth: 120, legacyHeight: 220 },
    rear: { x: 390, y: 180, width: 370, height: 320, legacyWidth: 200, legacyHeight: 130 },
    left: { x: 765, y: 175, width: 770, height: 320, legacyWidth: 240, legacyHeight: 130 },
    front: { x: 390, y: 555, width: 370, height: 325, legacyWidth: 200, legacyHeight: 130 },
    right: { x: 770, y: 555, width: 765, height: 325, legacyWidth: 240, legacyHeight: 130 },
  };
  const crop = crops[view];
  const activeColor = damageTypes.find(item => item.id === activeType)?.color || "#ef4444";
  const visible = marks.map((mark, sourceIndex) => {
    const legacy = crops[mark.view || "top"];
    const isCurrent = mark.coordinateSpace === "lancer9-reference-v1";
    return {
      ...mark,
      sourceIndex,
      view: mark.view || "top",
      displayX: isCurrent ? mark.x : mark.x * cropForMarkWidth(mark.view || "top", crops) / legacy.legacyWidth,
      displayY: isCurrent ? mark.y : mark.y * cropForMarkHeight(mark.view || "top", crops) / legacy.legacyHeight,
    };
  }).filter(mark => mark.view === view);
  const addMark = (event: ReactPointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(2, Math.min(crop.width - 2, ((event.clientX - rect.left) / rect.width) * crop.width));
    const y = Math.max(2, Math.min(crop.height - 2, ((event.clientY - rect.top) / rect.height) * crop.height));
    setMarks([...marks, { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, type: activeType, view, coordinateSpace: "lancer9-reference-v1" }]);
    setSelectedPoint(marks.length);
  };
  return <section className="damage-map-section">
    <div className="damage-map-heading"><div><strong>Повреждения автомобиля</strong><span>Выберите ракурс и тип повреждения, затем отметьте место на схеме. Нажмите на точку, чтобы добавить или посмотреть фото.</span></div><b>{marks.length} точек</b></div>
    <div className="damage-map-types">{damageTypes.map(item => <button key={item.id} type="button" className={activeType === item.id ? "active" : ""} onClick={() => setActiveType(item.id)}><i style={{ background: item.color }} />{item.label}</button>)}</div>
    <div className="damage-map-views">{views.map(item => <button key={item.id} type="button" className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}>{item.label}</button>)}</div>
    <div className="damage-map-canvas">
      <svg viewBox={`0 0 ${crop.width} ${crop.height}`} role="img" aria-label={`Mitsubishi Lancer IX, вид ${views.find(item => item.id === view)?.label}. Нажмите на место повреждения`} onPointerDown={addMark}>
        <image href={LANCER_REFERENCE} x={-crop.x} y={-crop.y} width="1536" height="1040" preserveAspectRatio="none" />
        {visible.map((mark, index) => <g key={mark.sourceIndex} onPointerDown={event => { event.stopPropagation(); setSelectedPoint(mark.sourceIndex); }} style={{ cursor: "pointer" }}><circle cx={mark.displayX} cy={mark.displayY} r={view === "top" ? 11 : 9} fill={damageTypes.find(item => item.id === mark.type)?.color || activeColor} fillOpacity=".88" stroke={selectedPoint === mark.sourceIndex ? "#69f4ed" : "#fff"} strokeWidth={selectedPoint === mark.sourceIndex ? 4 : 2.5}/><circle cx={mark.displayX} cy={mark.displayY} r="2.5" fill="#fff"/><text x={mark.displayX} y={mark.displayY + 3} textAnchor="middle" fontSize="8" fontWeight="700" fill="#101820">{index + 1}</text>{mark.photo && <text x={mark.displayX + 9} y={mark.displayY - 8} fontSize="12">📷</text>}</g>)}
      </svg>
      <span className="damage-map-hint">{views.find(item => item.id === view)?.label} · нажмите на кузов, чтобы добавить точку; на маркер — чтобы выбрать её</span>
    </div>
    {marks.length > 0 && <div className="damage-map-list">{marks.map((mark, index) => <button type="button" key={index} className={selectedPoint === index ? "active" : ""} onClick={() => setSelectedPoint(index)}><i style={{ background: damageTypes.find(item => item.id === mark.type)?.color }} />{damageTypes.find(item => item.id === mark.type)?.label} · {views.find(item => item.id === (mark.view || "top"))?.label} · точка {index + 1}{mark.photo && <span>📷</span>}</button>)}<button type="button" className="damage-map-clear" onClick={() => { setMarks([]); setSelectedPoint(null); }}>Очистить карту</button></div>}
    {selectedPoint !== null && marks[selectedPoint] && <div className="damage-point-editor"><div className="damage-point-editor-head"><strong>Точка {selectedPoint + 1} · {damageTypes.find(item => item.id === marks[selectedPoint].type)?.label}</strong><button type="button" className="damage-point-delete" onClick={() => { setMarks(marks.filter((_, index) => index !== selectedPoint)); setSelectedPoint(null); }}>Удалить точку</button></div><label className="damage-photo-upload">Прикрепить фото повреждения <input type="file" accept="image/*" onChange={async event => { const input = event.currentTarget; const file = input.files?.[0]; if (!file) return; try { const photo = await compressDamagePhoto(file); setMarks(marks.map((mark, index) => index === selectedPoint ? { ...mark, photo } : mark)); } catch { window.alert("Не удалось обработать фотографию. Попробуйте другой файл."); } input.value = ""; }} /></label>{marks[selectedPoint].photo ? <div className="damage-point-photo"><img src={marks[selectedPoint].photo} alt={`Повреждение, точка ${selectedPoint + 1}`} /><button type="button" onClick={() => setMarks(marks.map((mark, index) => index === selectedPoint ? { ...mark, photo: undefined } : mark))}>Удалить фото</button></div> : <p className="damage-photo-optional">Фотография необязательна. Точку можно сохранить без снимка.</p>}</div>}
  </section>;
}

function cropForMarkWidth(view: DamageView, crops: Record<DamageView, { width: number }>) { return crops[view].width; }
function cropForMarkHeight(view: DamageView, crops: Record<DamageView, { height: number }>) { return crops[view].height; }

function ModalContent({ modal, setModal, editingWorkId, selectedClient, selectedCar, editingClientId, editingCarId, clients, addClient, editClient, addOrEditCar, addWork, addAppointment, openEditClient, openEditCar, deleteClient, openCar, openWork, openAddServicesToWork, updateWorkStatus, updateWorkServicePrice, deleteWork, selectCar, workPrices, setWorkPrices, workCosts, setWorkCosts, customServiceNames, setCustomServiceNames, serviceCategory, setServiceCategory, carPhoto, setCarPhoto, workClientId, setWorkClientId, workCarId, setWorkCarId, workNewClient, setWorkNewClient, damageMarks, setDamageMarks, damageType, setDamageType, intakePhotos, setIntakePhotos, intakeItems, setIntakeItems, appointmentClientId, setAppointmentClientId, appointmentCarId, setAppointmentCarId, appointmentNewClient, setAppointmentNewClient, appointmentService, setAppointmentService, appointmentCustomService, setAppointmentCustomService, appointmentPrice, setAppointmentPrice, appointmentServicePrices, setAppointmentServicePrices, appointmentServiceCosts, setAppointmentServiceCosts, appointmentCustomServiceNames, setAppointmentCustomServiceNames, activeServiceCategories, renderServiceOptions, workDimensions, appointmentServiceDimensions, workQuantities, appointmentServiceQuantities, studioSettings, createTelegramLink, setClientDebt, repayClientDebt, onUpdateWorkIntake }: any) {
  const [intakeTab, setIntakeTab] = useState<"damage" | "interior" | null>(null);
  const [newIntakeItem, setNewIntakeItem] = useState("");
  const [intakeAiBusy, setIntakeAiBusy] = useState(false);
  const [intakeAiStatus, setIntakeAiStatus] = useState("");
  const isIPhoneDevice = /iPhone|iPod/i.test(navigator.userAgent);
  const runInteriorRecognition = async () => {
    if (!isIPhoneDevice || !intakePhotos.length || intakeAiBusy) return;
    setIntakeAiBusy(true);
    setIntakeAiStatus("Подготавливаем локальную модель ИИ…");
    try {
      const { recognizeInteriorPhotos } = await import("@/lib/interior-ai");
      const detected = await recognizeInteriorPhotos(intakePhotos as string[], (message: string) => setIntakeAiStatus(message));
      if (!detected.length) {
        setIntakeAiStatus("ИИ не обнаружил уверенно различимые личные предметы. Проверьте фото или заполните список вручную.");
      } else {
        setIntakeItems((current: { title: string; done: boolean }[]) => {
          const known = new Set(current.map(item => item.title.trim().toLocaleLowerCase("ru-RU")));
          const additions = detected.filter(title => !known.has(title.trim().toLocaleLowerCase("ru-RU"))).map(title => ({ title, done: true }));
          return [...current, ...additions];
        });
        setIntakeAiStatus(`Распознано пунктов: ${detected.length}. Проверьте список: ИИ может ошибаться.`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Неизвестная ошибка";
      setIntakeAiStatus(`Не удалось запустить локальное распознавание: ${message}`);
    } finally {
      setIntakeAiBusy(false);
    }
  };
  useEffect(() => { if (modal === "work") { setDamageMarks([]); setDamageType("dent"); setIntakePhotos([]); setIntakeItems([]); setIntakeTab(null); setNewIntakeItem(""); setIntakeAiBusy(false); setIntakeAiStatus(""); } }, [modal]);
  const geometryKey = `carstyling31-modal-geometry:${modal || "default"}`;
  const [modalGeometry, setModalGeometry] = useState<{ width?: number; height?: number; left?: number; top?: number }>(() => {
    try { return JSON.parse(secureStorage.getItem(geometryKey) || "null") || {}; } catch { return {}; }
  });
  const modalPanelRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; left: number; top: number } | null>(null);
  useEffect(() => {
    try { setModalGeometry(JSON.parse(secureStorage.getItem(geometryKey) || "null") || {}); } catch { setModalGeometry({}); }
  }, [geometryKey]);
  useEffect(() => {
    if (window.matchMedia("(max-width: 760px)").matches) return;
    const panel = modalPanelRef.current;
    if (!panel || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const rect = panel.getBoundingClientRect();
      if (rect.width < 300 || rect.height < 220) return;
      const previous = (() => { try { return JSON.parse(secureStorage.getItem(geometryKey) || "{}"); } catch { return {}; } })();
      const next = { ...previous, width: Math.round(rect.width), height: Math.round(rect.height) };
      secureStorage.setItem(geometryKey, JSON.stringify(next));
      setModalGeometry(current => ({ ...current, width: next.width, height: next.height }));
    });
    observer.observe(panel);
    return () => observer.disconnect();
  }, [geometryKey]);
  const startModalDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    // Touch interaction must never initiate window dragging, even if the device reports a wide viewport.
    if (event.pointerType === "touch" || window.matchMedia("(max-width: 760px)").matches) return;
    if ((event.target as HTMLElement).closest("button,input,select,textarea")) return;
    const panel = modalPanelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    const left = rect.left;
    const top = rect.top;
    setModalGeometry(current => {
      const next = { ...current, left, top };
      secureStorage.setItem(geometryKey, JSON.stringify(next));
      return next;
    });
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, left, top };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveModalDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const panel = modalPanelRef.current;
    if (!panel) return;
    const left = Math.max(8, Math.min(window.innerWidth - panel.offsetWidth - 8, drag.left + event.clientX - drag.startX));
    const top = Math.max(8, Math.min(window.innerHeight - 80, drag.top + event.clientY - drag.startY));
    panel.style.position = "fixed";
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    panel.style.margin = "0";
    panel.style.transform = "none";
    setModalGeometry(current => ({ ...current, left, top }));
  };
  const endModalDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const panel = modalPanelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    const next = { ...modalGeometry, left: Math.round(rect.left), top: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) };
    secureStorage.setItem(geometryKey, JSON.stringify(next));
    setModalGeometry(next);
  };
  const editClientData = clients.find((c: Client) => c.id === editingClientId) || selectedClient;
  const editCarData = selectedClient?.cars.find((c: Car) => c.id === editingCarId) || selectedCar;
  const appointmentCars: Car[] = clients.find((c: Client) => c.id === appointmentClientId)?.cars || [];
  const workCars: Car[] = clients.find((c: Client) => c.id === workClientId)?.cars || [];
  return <div className={`modal-backdrop ${["client", "clientDetail", "work"].includes(modal) ? "mobile-fullscreen-backdrop" : ""}`} onMouseDown={e => { if (e.target === e.currentTarget) setModal(null); }}><div ref={modalPanelRef} className={`modal modal-${modal} ${modal === "clientDetail" ? "detail-modal" : ""} ${["client", "clientDetail", "work"].includes(modal) ? "mobile-fullscreen" : ""}`} style={{ ...(modalGeometry.width ? { width: modalGeometry.width } : {}), ...(modalGeometry.height ? { height: modalGeometry.height } : {}), ...(modalGeometry.left !== undefined && modalGeometry.top !== undefined ? { position: "fixed", left: modalGeometry.left, top: modalGeometry.top, margin: 0, transform: "none" } : {}) }}><div className="modal-head" onPointerDown={startModalDrag} onPointerMove={moveModalDrag} onPointerUp={endModalDrag} onPointerCancel={endModalDrag}><div><div className="eyebrow">CARSTYLING 31</div><h2>{modal === "client" ? "Новый клиент" : modal === "editClient" ? "Редактировать клиента" : modal === "clientDetail" ? "Карточка клиента" : modal === "car" ? "Добавить автомобиль" : modal === "editCar" ? "Редактировать автомобиль" : modal === "work" ? (editingWorkId !== null ? "Добавить услугу к работе" : "Новая запись о работе") : "Новая запись в календаре"}</h2></div><button className="icon-btn" onClick={() => setModal(null)}><X size={18} /></button></div>{modal === "clientDetail" && <ClientDetail selectedClient={selectedClient} selectedCar={selectedCar} openEditClient={openEditClient} openEditCar={openEditCar} deleteClient={deleteClient} openCar={openCar} openWork={openWork} openAddServicesToWork={openAddServicesToWork} updateWorkStatus={updateWorkStatus} updateWorkServicePrice={updateWorkServicePrice} deleteWork={deleteWork} selectCar={selectCar} telegramBotUsername={studioSettings.telegramBotUsername} onCreateTelegramLink={createTelegramLink} onSetDebt={setClientDebt} onRepayDebt={repayClientDebt} onUpdateWorkIntake={onUpdateWorkIntake} />}{(modal === "client" || modal === "editClient") && <form onSubmit={modal === "client" ? addClient : editClient}><label>Имя клиента<input name="name" required defaultValue={modal === "editClient" ? editClientData?.name : ""} placeholder="Например, Сергей Иванов" /></label><label>Телефон<input name="phone" defaultValue={modal === "editClient" ? editClientData?.phone : ""} placeholder="+7 (___) ___-__-__" /></label><button className="primary-btn full" type="submit">{modal === "client" ? "Создать клиента" : "Сохранить изменения"} <ChevronRight size={17} /></button></form>}{(modal === "car" || modal === "editCar") && <form onSubmit={addOrEditCar}><label>Фото автомобиля<input type="file" accept="image/*" onChange={async e => { const file = e.target.files?.[0]; if (file) setCarPhoto(await compressCarPhoto(file)); }} /></label>{carPhoto && <div className="photo-preview"><img src={carPhoto} alt="Предпросмотр автомобиля" /><span>Фото готово к сохранению</span></div>}<label>Госномер<input name="plate" required defaultValue={editCarData?.plate || ""} placeholder="А 123 ВС 31" /></label><div className="form-two"><label>Марка<input name="brand" required defaultValue={editCarData?.brand || ""} placeholder="BMW" /></label><label>Модель<input name="model" required defaultValue={editCarData?.model || ""} placeholder="M4 Competition" /></label></div><button className="primary-btn full" type="submit">{modal === "car" ? "Сохранить автомобиль" : "Сохранить изменения"} <ChevronRight size={17} /></button></form>}{modal === "work" && <form onSubmit={addWork}>{editingWorkId !== null && <p className="settings-help">Добавьте дополнительные услуги к существующей работе. Дата, время и статус сохраняются.</p>}<div className="appointment-mode" style={{ display: editingWorkId !== null ? "none" : undefined }}><button type="button" className={!workNewClient ? "active" : ""} onClick={() => setWorkNewClient(false)}>Клиент из базы</button><button type="button" className={workNewClient ? "active" : ""} onClick={() => setWorkNewClient(true)}>Новый клиент</button></div>{editingWorkId === null && <>{workNewClient ? <><label>Имя клиента<input name="newWorkName" required placeholder="Имя и фамилия" /></label><label>Телефон<input name="newWorkPhone" placeholder="Телефон" /></label><div className="form-two"><label>Марка<input name="newWorkBrand" required placeholder="BMW" /></label><label>Модель<input name="newWorkModel" required placeholder="M4 Competition" /></label></div><label>Госномер<input name="newWorkPlate" required placeholder="А 123 ВС 31" /></label></> : <><label>Клиент<select name="workClientId" required value={workClientId} onChange={e => setWorkClientId(Number(e.target.value))}>{clients.map((client: Client) => <option value={client.id} key={client.id}>{client.name}</option>)}</select></label><label>Автомобиль<select name="workCarId" required value={workCarId || workCars[0]?.id || ""} onChange={e => setWorkCarId(Number(e.target.value))}>{workCars.map((car: Car) => <option value={car.id} key={car.id}>{car.brand} {car.model} ({car.plate})</option>)}</select></label></>}<div className="form-two"><label>Дата<input name="workDate" type="date" required defaultValue={todayISO()} /></label><label>Время<input name="workTime" type="time" required defaultValue="12:00" /></label></div></>}<div className="service-selector"><div className="category-tabs">{(activeServiceCategories as ServiceCategory[]).map((cat, i) => <button type="button" key={cat.name} className={i === serviceCategory ? "active" : ""} onClick={() => setServiceCategory(i)}>{cat.name}</button>)}</div><div className="service-selection-summary">Выбрано услуг: <strong>{Object.keys(workPrices as Record<string, string>).length}</strong> · можно выбрать в разных категориях</div><div className="service-finance"><div><span>Оборот</span><strong>{money(Object.entries(workPrices as Record<string, string>).reduce((sum, [key, value]) => sum + (Number(String(value).replace(/[^0-9]/g, "")) || 0) * Math.max(1, Math.floor(parseDecimal(workQuantities[key]) || 1)), 0))}</strong></div><div><span>Расходы</span><strong>{money(calculateSelectedExpenses(workPrices as Record<string, string>, workCosts, workDimensions, studioSettings, workQuantities))}</strong></div><div><span>Чистая прибыль</span><strong>{money(Object.values(workPrices as Record<string, string>).reduce((sum, value) => sum + (Number(String(value).replace(/[^0-9]/g, "")) || 0), 0) - calculateSelectedExpenses(workPrices as Record<string, string>, workCosts, workDimensions, studioSettings))}</strong></div></div><div className={`service-options ${isAreaBasedCategory(activeServiceCategories[serviceCategory]?.name || "") ? "service-options-area" : ""}`}>{renderServiceOptions("work")}</div></div>{editingWorkId === null && <label>Статус выполнения<select name="status" defaultValue="Запланировано">{statuses.map(status => <option key={status}>{status}</option>)}</select></label>} {editingWorkId === null && <><label>Заметка<textarea name="note" rows={2} placeholder="Комментарий по работе, материалы, рекомендации..." /></label><section className="vehicle-intake">
<div className="vehicle-intake-title"><strong>Приёмка автомобиля</strong><span>Необязательный этап перед началом работ</span></div>
<div className="vehicle-intake-accordion">
<button type="button" className={`vehicle-intake-accordion-trigger ${intakeTab === "damage" ? "active" : ""}`} aria-expanded={intakeTab === "damage"} onClick={() => setIntakeTab(current => current === "damage" ? null : "damage")}><span><CarFront size={16}/>Повреждения кузова</span><ChevronRight size={16} className={intakeTab === "damage" ? "accordion-chevron open" : "accordion-chevron"}/></button>
{intakeTab === "damage" && <div className="vehicle-intake-accordion-panel"><DamageMap marks={damageMarks} setMarks={setDamageMarks} activeType={damageType} setActiveType={setDamageType} /></div>}
<button type="button" className={`vehicle-intake-accordion-trigger ${intakeTab === "interior" ? "active" : ""}`} aria-expanded={intakeTab === "interior"} onClick={() => setIntakeTab(current => current === "interior" ? null : "interior")}><span><ClipboardList size={16}/>Опись салона по фото</span><ChevronRight size={16} className={intakeTab === "interior" ? "accordion-chevron open" : "accordion-chevron"}/></button>
{intakeTab === "interior" && <div className="vehicle-intake-accordion-panel"><div className="interior-intake"><div className="interior-intake-head"><strong>Опись салона по фотографиям</strong><span>Добавьте фотографии. ИИ распознавание появится здесь после проверки локальной модели на iPhone.</span></div><label className="interior-photo-upload">Добавить фотографии салона<input type="file" accept="image/*" multiple onChange={async event => { const input = event.currentTarget; const files = Array.from(input.files || []); if (!files.length) return; try { const photos = await Promise.all(files.map(compressCarPhoto)); setIntakePhotos([...intakePhotos, ...photos]); } catch { window.alert("Не удалось обработать одну из фотографий."); } input.value = ""; }} /></label>
{isIPhoneDevice && <div className="interior-ai-tools"><button type="button" className="interior-ai-button" disabled={!intakePhotos.length || intakeAiBusy} onClick={runInteriorRecognition}><Sparkles size={15}/>{intakeAiBusy ? "Распознаём…" : "Распознать предметы с помощью ИИ"}</button><span>Обработка выполняется на iPhone. Фотографии не отправляются на сервер.</span>{intakeAiStatus && <p role="status">{intakeAiStatus}</p>}</div>}{intakePhotos.length > 0 && <div className="interior-photo-grid">{(intakePhotos as string[]).map((photo: string, index: number) => <div key={index}><img src={photo} alt={`Фото салона ${index + 1}`} /><button type="button" onClick={() => setIntakePhotos((intakePhotos as string[]).filter((_, photoIndex: number) => photoIndex !== index))}>Удалить</button></div>)}</div>}<div className="interior-items-head"><strong>Что находится в салоне</strong><span>{intakeItems.length} пунктов</span></div><div className="interior-add-item"><input value={newIntakeItem} onChange={event => setNewIntakeItem(event.target.value)} placeholder="Например, очки на торпеде" /><button type="button" onClick={() => { const title = newIntakeItem.trim(); if (!title) return; setIntakeItems([...intakeItems, { title, done: true }]); setNewIntakeItem(""); }}>Добавить</button></div>{intakeItems.length > 0 ? <div className="interior-items-list">{(intakeItems as { title: string; done: boolean }[]).map((item: { title: string; done: boolean }, index: number) => <label key={index}><input type="checkbox" checked={item.done} onChange={event => setIntakeItems((intakeItems as { title: string; done: boolean }[]).map((entry: { title: string; done: boolean }, itemIndex: number) => itemIndex === index ? { ...entry, done: event.target.checked } : entry))}/><span>{item.title}</span><button type="button" onClick={() => setIntakeItems((intakeItems as { title: string; done: boolean }[]).filter((_, itemIndex: number) => itemIndex !== index))}>×</button></label>)}</div> : <p className="damage-photo-optional">Список можно заполнить вручную. Фотографии и пункты описи необязательны.</p>}</div></div>}
</div></section></>}<button className="primary-btn full" type="submit">{editingWorkId !== null ? "Добавить выбранные услуги" : "Сохранить запись"} <ChevronRight size={17} /></button></form>}{modal === "appointment" && <form onSubmit={addAppointment}><label>Дата<input name="date" type="date" required defaultValue={todayISO()} /></label><label>Время<input name="time" type="time" required defaultValue="10:00" /></label><div className="appointment-mode"><button type="button" className={!appointmentNewClient ? "active" : ""} onClick={() => setAppointmentNewClient(false)}>Клиент из базы</button><button type="button" className={appointmentNewClient ? "active" : ""} onClick={() => setAppointmentNewClient(true)}>Новый клиент</button></div>{appointmentNewClient ? <><label>Имя клиента<input name="newName" required placeholder="Имя и фамилия" /></label><label>Телефон<input name="newPhone" placeholder="Телефон" /></label><div className="form-two"><label>Марка<input name="newBrand" required placeholder="BMW" /></label><label>Модель<input name="newModel" required placeholder="M4 Competition" /></label></div><label>Госномер<input name="newPlate" required placeholder="А 123 ВС 31" /></label></> : <><label>Клиент<select name="clientId" required value={appointmentClientId} onChange={e => setAppointmentClientId(Number(e.target.value))}>{clients.map((client: Client) => <option value={client.id} key={client.id}>{client.name}</option>)}</select></label><label>Автомобиль<select name="carId" required value={appointmentCarId || appointmentCars[0]?.id || ""} onChange={e => setAppointmentCarId(Number(e.target.value))}>{appointmentCars.map((car: Car) => <option value={car.id} key={car.id}>{car.brand} {car.model} ({car.plate})</option>)}</select></label></>}<div className="service-selector"><div className="category-tabs">{(activeServiceCategories as ServiceCategory[]).map((cat, i) => <button type="button" key={cat.name} className={i === serviceCategory ? "active" : ""} onClick={() => setServiceCategory(i)}>{cat.name}</button>)}</div><div className="service-selection-summary">Выбрано услуг: <strong>{Object.keys(appointmentServicePrices as Record<string, string>).length}</strong> · можно выбрать в разных категориях</div><div className="service-finance"><div><span>Оборот</span><strong>{money(Object.entries(appointmentServicePrices as Record<string, string>).reduce((sum, [key, value]) => sum + (Number(String(value).replace(/[^0-9]/g, "")) || 0) * Math.max(1, Math.floor(parseDecimal(appointmentServiceQuantities[key]) || 1)), 0))}</strong></div><div><span>Расходы</span><strong>{money(calculateSelectedExpenses(appointmentServicePrices as Record<string, string>, appointmentServiceCosts, appointmentServiceDimensions, studioSettings, appointmentServiceQuantities))}</strong></div><div><span>Чистая прибыль</span><strong>{money(Object.values(appointmentServicePrices as Record<string, string>).reduce((sum, value) => sum + (Number(String(value).replace(/[^0-9]/g, "")) || 0), 0) - calculateSelectedExpenses(appointmentServicePrices as Record<string, string>, appointmentServiceCosts, appointmentServiceDimensions, studioSettings))}</strong></div></div><div className={`service-options ${isAreaBasedCategory(activeServiceCategories[serviceCategory]?.name || "") ? "service-options-area" : ""}`}>{renderServiceOptions("appointment")}</div></div><label>Комментарий<textarea name="note" rows={2} placeholder="Дополнительная информация" /></label><button className="primary-btn full" type="submit">Добавить запись <ChevronRight size={17} /></button></form>}</div></div>;
}
