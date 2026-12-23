import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { trpc, useOnline, connectGithub, disconnectGithub, getRepoName } from "@/lib/trpc";
import { applyNeon } from "@/lib/color";

const LOGO = import.meta.env.BASE_URL + "brand/logo.png";
import { Search, Plus, CarFront, Users, ClipboardList, Settings, MoreHorizontal, Phone, CalendarDays, ChevronRight, X, Trash2, Sparkles, LayoutDashboard, Pencil, CalendarRange, TrendingUp, BarChart3 } from "lucide-react";

type WorkStatus = "Запланировано" | "В работе" | "Выполнено" | "Отменено";
type ServiceCategory = { name: string; items: string[] };
type DamageType = "dent" | "chip" | "deepScratch" | "lightScratch";
type DamageView = "top" | "left" | "right" | "front" | "rear";
type DamageMark = { x: number; y: number; type: DamageType; view?: DamageView };
type Work = { id: number; date: string; time?: string; status?: WorkStatus; damageMarks?: DamageMark[]; services: { name: string; category: string; price: number; cost?: number }[]; note: string };
type Car = { id: number; plate: string; brand: string; model: string; photo?: string; works: Work[] };
type Client = { id: number; name: string; phone: string; cars: Car[] };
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
type StudioSettings = { phone: string; city: string };
const defaultStudioSettings: StudioSettings = { phone: "+7 (4722) 00-31-31", city: "Белгород" };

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
    const value = JSON.parse(localStorage.getItem(PENDING_SYNC_KEY) || "null");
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

function money(value: number) { return new Intl.NumberFormat("ru-RU").format(value) + " ₽"; }
function workTotal(work: Work) { return work.status === "Отменено" ? 0 : work.services.reduce((sum, service) => sum + service.price, 0); }
function workExpenses(work: Work) { return work.status === "Отменено" ? 0 : work.services.reduce((sum, service) => sum + (service.cost || 0), 0); }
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

export default function Home() {
  const [clients, setClients] = useState<Client[]>(() => { try { const pending = readPendingSync(); const cached = JSON.parse(localStorage.getItem("carstyling31-clients") || "null"); return withoutDemoClients(pending?.clients || (Array.isArray(cached) ? cached : seed)); } catch { return seed; } });
  const [appointments, setAppointments] = useState<Appointment[]>(() => { try { const pending = readPendingSync(); return pending?.appointments || JSON.parse(localStorage.getItem("carstyling31-appointments") || "[]"); } catch { return []; } });
  const [studioSettings, setStudioSettings] = useState<StudioSettings>(() => { try { const pending = readPendingSync(); const cached = JSON.parse(localStorage.getItem("carstyling31-studio") || "null"); return pending?.studioSettings || (cached && typeof cached.phone === "string" && typeof cached.city === "string" ? cached : defaultStudioSettings); } catch { return defaultStudioSettings; } });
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
  const [workCosts, setWorkCosts] = useState<Record<string, string>>({});
  const [customServiceNames, setCustomServiceNames] = useState<Record<string, string>>({});
  const [carPhoto, setCarPhoto] = useState("");
  const [editingClientId, setEditingClientId] = useState<number | null>(null);
  const [editingCarId, setEditingCarId] = useState<number | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(new Date(2026, 11, 1));
  const [calendarDateDetails, setCalendarDateDetails] = useState<string | null>(null);
  const [neonColor, setNeonColor] = useState(() => readPendingSync()?.neonColor || localStorage.getItem("carstyling31-neon-color") || "#69f4ed");
  const [uiSettings, setUiSettings] = useState<UiSettings>(() => { try { return normalizeUiSettings(JSON.parse(localStorage.getItem("carstyling31-ui-settings") || "null")); } catch { return defaultUiSettings; } });
  const [uiSettingsUpdatedAt, setUiSettingsUpdatedAt] = useState<string | null>(() => readPendingSync()?.uiSettingsUpdatedAt || localStorage.getItem("carstyling31-ui-settings-updated-at") || null);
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
  const [appointmentCustomServiceNames, setAppointmentCustomServiceNames] = useState<Record<string, string>>({});
  const [syncStatus, setSyncStatus] = useState<"idle" | "saving" | "error">("idle");
  const [syncError, setSyncError] = useState("");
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
    localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(pending));
    setSyncStatus("saving");
    setSyncError("");
    saveQueueRef.current = saveQueueRef.current.catch(() => undefined).then(async () => {
      await saveCloudData.mutateAsync({ ...payload, uiSettingsUpdatedAt: pending.uiSettingsUpdatedAt, studioSettings: payload.studioSettings || defaultStudioSettings });
      const current = readPendingSync();
      if (current && samePendingData(current, pending)) {
        pendingSyncRef.current = null;
        localStorage.removeItem(PENDING_SYNC_KEY);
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
    localStorage.setItem("carstyling31-studio", JSON.stringify(next));
    if (studioSaveTimerRef.current) clearTimeout(studioSaveTimerRef.current);
    const persistSettings = () => { if (authQuery.data && appliedCloudVersion.current) enqueueCloudSave({ clients: clientsRef.current, appointments: appointmentsRef.current, studioSettings: next, neonColor: nextNeonColor, uiSettings, uiSettingsUpdatedAt }); };
    if (immediate) persistSettings();
    else studioSaveTimerRef.current = setTimeout(persistSettings, 650);
  };
  useEffect(() => () => { if (studioSaveTimerRef.current) clearTimeout(studioSaveTimerRef.current); }, []);
  const uiSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const updateUiSettings = (next: UiSettings) => {
    const changedAt = new Date().toISOString();
    setUiSettings(next);
    setUiSettingsUpdatedAt(changedAt);
    localStorage.setItem("carstyling31-ui-settings", JSON.stringify(next));
    localStorage.setItem("carstyling31-ui-settings-updated-at", changedAt);
    if (uiSaveTimerRef.current) clearTimeout(uiSaveTimerRef.current);
    uiSaveTimerRef.current = setTimeout(() => {
      if (authQuery.data && appliedCloudVersion.current) enqueueCloudSave({ clients: clientsRef.current, appointments: appointmentsRef.current, studioSettings, neonColor, uiSettings: next, uiSettingsUpdatedAt: changedAt });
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
  const visibleWorks = workFilter === "Все" ? allWorks : allWorks.filter(item => (item.work.status || "Выполнено") === workFilter);
  const totalWorks = allWorks.length;
  const totalRevenue = allWorks.reduce((sum, item) => sum + workTotal(item.work), 0);
  const totalExpenses = allWorks.reduce((sum, item) => sum + workExpenses(item.work), 0);
  const totalProfit = totalRevenue - totalExpenses;
  const persist = (next: Client[]) => { clientsRef.current = next; setClients(next); localStorage.setItem("carstyling31-clients", JSON.stringify(next)); if (authQuery.data && appliedCloudVersion.current) enqueueCloudSave({ clients: next, appointments: appointmentsRef.current, studioSettings, neonColor, uiSettings, uiSettingsUpdatedAt }); };
  const persistAppointments = (next: Appointment[]) => { appointmentsRef.current = next; setAppointments(next); localStorage.setItem("carstyling31-appointments", JSON.stringify(next)); if (authQuery.data && appliedCloudVersion.current) enqueueCloudSave({ clients: clientsRef.current, appointments: next, studioSettings, neonColor, uiSettings, uiSettingsUpdatedAt }); };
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
      const remoteStudioSettings = pending?.studioSettings || (cloudData.data.studioSettings as StudioSettings | null) || defaultStudioSettings;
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
    if (remoteUiSettingsUpdatedAt) localStorage.setItem("carstyling31-ui-settings-updated-at", remoteUiSettingsUpdatedAt);
    else localStorage.removeItem("carstyling31-ui-settings-updated-at");
      localStorage.setItem("carstyling31-clients", JSON.stringify(remoteClients));
      localStorage.setItem("carstyling31-appointments", JSON.stringify(remoteAppointments));
      localStorage.setItem("carstyling31-studio", JSON.stringify(remoteStudioSettings));
      localStorage.setItem("carstyling31-neon-color", remoteNeonColor);
      localStorage.setItem("carstyling31-ui-settings", JSON.stringify(remoteUiSettings));
      if (rawRemoteClients.length !== remoteClients.length || remoteAppointments.length !== (cloudData.data.appointments as Appointment[]).length) {
        enqueueCloudSave({ clients: remoteClients, appointments: remoteAppointments, studioSettings: remoteStudioSettings, neonColor: remoteNeonColor, uiSettings: remoteUiSettings, uiSettingsUpdatedAt: remoteUiSettingsUpdatedAt });
      } else if (pending) {
        enqueueCloudSave({ clients: remoteClients, appointments: remoteAppointments, studioSettings: remoteStudioSettings, neonColor: remoteNeonColor, uiSettings: remoteUiSettings, uiSettingsUpdatedAt: remoteUiSettingsUpdatedAt });
      }
    } else {
      appliedCloudVersion.current = "migration-pending";
      const pending = pendingSyncRef.current || readPendingSync();
      enqueueCloudSave({ clients: pending?.clients || clients, appointments: pending?.appointments || appointments, studioSettings: pending?.studioSettings || studioSettings, neonColor: pending?.neonColor || neonColor, uiSettings: normalizeUiSettings(pending?.uiSettings || uiSettings), uiSettingsUpdatedAt: pending?.uiSettingsUpdatedAt || uiSettingsUpdatedAt });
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
    const remoteStudioSettings = pending?.studioSettings || (cloudData.data.studioSettings as StudioSettings | null) || defaultStudioSettings;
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
    if (remoteUiSettingsUpdatedAt) localStorage.setItem("carstyling31-ui-settings-updated-at", remoteUiSettingsUpdatedAt);
    else localStorage.removeItem("carstyling31-ui-settings-updated-at");
    localStorage.setItem("carstyling31-clients", JSON.stringify(remoteClients));
    localStorage.setItem("carstyling31-appointments", JSON.stringify(remoteAppointments));
    localStorage.setItem("carstyling31-studio", JSON.stringify(remoteStudioSettings));
    localStorage.setItem("carstyling31-neon-color", remoteNeonColor);
    localStorage.setItem("carstyling31-ui-settings", JSON.stringify(remoteUiSettings));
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
  const openWork = () => { setWorkPrices({}); setWorkCosts({}); setCustomServiceNames({}); setWorkClientId(selectedClient?.id || clients[0]?.id || 0); setWorkCarId(selectedCar?.id || selectedClient?.cars[0]?.id || clients[0]?.cars[0]?.id || 0); setWorkNewClient(false); setModal("work"); };
  const openAppointment = () => { setAppointmentClientId(selectedClient?.id || clients[0]?.id || 0); setAppointmentCarId(selectedClient?.cars[0]?.id || clients[0]?.cars[0]?.id || 0); setAppointmentNewClient(false); setAppointmentService(""); setAppointmentCustomService(""); setAppointmentPrice(""); setAppointmentServicePrices({}); setAppointmentServiceCosts({}); setAppointmentCustomServiceNames({}); setServiceCategory(0); setModal("appointment"); };
  const openCar = () => { setCarPhoto(""); setEditingCarId(null); setModal("car"); };
  const openEditCar = (car: Car) => { setEditingCarId(car.id); setCarPhoto(car.photo || ""); setModal("editCar"); };
  const openEditClient = (client: Client) => { setEditingClientId(client.id); setModal("editClient"); };
  const openClientDetail = (client: Client, carId?: number) => { setSelectedClientId(client.id); setSelectedCarId(carId || client.cars[0]?.id || 0); setModal("clientDetail"); };

  const addClient = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); const client: Client = { id: Date.now(), name: String(f.get("name") || "Новый клиент"), phone: String(f.get("phone") || ""), cars: [] }; persist([client, ...clients]); setSelectedClientId(client.id); setModal("car"); };
  const editClient = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); persist(clients.map(c => c.id === editingClientId ? { ...c, name: String(f.get("name") || c.name), phone: String(f.get("phone") || c.phone) } : c)); setModal("clientDetail"); };
  const addOrEditCar = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); const data = { plate: String(f.get("plate") || ""), brand: String(f.get("brand") || ""), model: String(f.get("model") || ""), photo: carPhoto || undefined }; const newCarId = Date.now(); const next = editingCarId ? clients.map(c => c.id === selectedClient.id ? { ...c, cars: c.cars.map(car => car.id === editingCarId ? { ...car, ...data } : car) } : c) : clients.map(c => c.id === selectedClient.id ? { ...c, cars: [...c.cars, { id: newCarId, ...data, works: [] }] } : c); persist(next); const car = editingCarId ? { id: editingCarId, ...data } : { id: newCarId, ...data }; setSelectedCarId(car.id); setModal("clientDetail"); };
  const deleteClient = (id = selectedClient?.id) => { if (!id) return; const next = clients.filter(c => c.id !== id); persist(next); const fallback = next[0]; if (fallback) { setSelectedClientId(fallback.id); setSelectedCarId(fallback.cars[0]?.id || 0); } setModal(null); };
  const deleteCar = (carId = selectedCar?.id) => { if (!selectedClient || !carId) return; const next = clients.map(c => c.id === selectedClient.id ? { ...c, cars: c.cars.filter(car => car.id !== carId) } : c); persist(next); setSelectedCarId(next.find(c => c.id === selectedClient.id)?.cars[0]?.id || 0); };
  const addWork = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); const selected = Object.entries(workPrices).map(([key, value]) => { const [category, ...parts] = key.split("::"); const base = parts.join("::"); return { name: base === "Свой вариант" ? (customServiceNames[category] || base) : base, category, price: Number(String(value).replace(/[^0-9]/g, "") || 0), cost: Number(String(workCosts[key] || "").replace(/[^0-9]/g, "") || 0) }; }).filter(s => s.price > 0); if (!selected.length) return; let nextClients = clients; let clientId = Number(f.get("workClientId")); let carId = Number(f.get("workCarId")); if (workNewClient) { clientId = Date.now(); carId = clientId + 1; const newClient: Client = { id: clientId, name: String(f.get("newWorkName") || "Новый клиент"), phone: String(f.get("newWorkPhone") || ""), cars: [{ id: carId, plate: String(f.get("newWorkPlate") || ""), brand: String(f.get("newWorkBrand") || ""), model: String(f.get("newWorkModel") || ""), works: [] }] }; nextClients = [newClient, ...clients]; } const work: Work = { id: Date.now() + 2, date: String(f.get("workDate") || todayISO()), time: String(f.get("workTime") || "12:00"), status: String(f.get("status") || "Запланировано") as WorkStatus, services: selected, note: String(f.get("note") || ""), damageMarks: [...damageMarks] }; const updated = nextClients.map(c => c.id === clientId ? { ...c, cars: c.cars.map(car => car.id === carId ? { ...car, works: [work, ...car.works] } : car) } : c); const calendarItem: Appointment = { id: Date.now() + 3, workId: work.id, date: work.date, time: work.time || "12:00", clientId, carId, service: work.services.map(service => service.name).join(", "), category: work.services.map(service => service.category).join(", "), price: work.services.reduce((sum, service) => sum + service.price, 0), note: work.note, status: "Запланирована" }; persist(updated); persistAppointments([...appointments.filter(item => item.workId !== work.id), calendarItem]); setDamageMarks([]); setDamageType("dent"); setSelectedClientId(clientId); setSelectedCarId(carId); setModal("clientDetail"); };
  const syncAppointmentStatus = (workId: number, status: WorkStatus, currentAppointments = appointments) => { const appointmentStatus = status === "Выполнено" ? "Завершена" : status === "Отменено" ? "Отменена" : "Запланирована"; persistAppointments(currentAppointments.map(item => item.workId === workId ? { ...item, status: appointmentStatus } : item)); };
  const updateWorkStatus = (workId: number, status: WorkStatus) => { if (!selectedClient || !selectedCar) return; const next = clients.map(c => c.id === selectedClient.id ? { ...c, cars: c.cars.map(car => car.id === selectedCar.id ? { ...car, works: car.works.map(w => w.id === workId ? { ...w, status } : w) } : car) } : c); persist(next); syncAppointmentStatus(workId, status); };
  const updateAnyWorkStatus = (workId: number, status: WorkStatus) => { persist(clients.map(c => ({ ...c, cars: c.cars.map(car => ({ ...car, works: car.works.map(w => w.id === workId ? { ...w, status } : w) })) }))); syncAppointmentStatus(workId, status); };
  const updateAppointmentStatus = (appointmentId: number, status: AppointmentStatus) => {
    const nextAppointments = appointments.map(item => item.id === appointmentId ? { ...item, status } : item);
    persistAppointments(nextAppointments);
    const appointment = appointments.find(item => item.id === appointmentId);
    if (appointment?.workId) {
      const workStatus: WorkStatus = status === "Завершена" ? "Выполнено" : status === "Отменена" ? "Отменено" : status === "Подтверждена" ? "В работе" : "Запланировано";
      persist(clients.map(client => ({ ...client, cars: client.cars.map(car => ({ ...car, works: car.works.map(work => work.id === appointment.workId ? { ...work, status: workStatus } : work) })) })));
    }
  };
  const deleteWork = (workId: number) => { if (!selectedClient || !selectedCar) return; persist(clients.map(c => c.id === selectedClient.id ? { ...c, cars: c.cars.map(car => car.id === selectedCar.id ? { ...car, works: car.works.filter(w => w.id !== workId) } : car) } : c)); persistAppointments(appointments.filter(item => item.workId !== workId)); };
  const addAppointment = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); let nextClients = clients; let clientId = Number(f.get("clientId")); let carId = Number(f.get("carId")); if (appointmentNewClient) { const clientIdNew = Date.now(); const carIdNew = clientIdNew + 1; const newCar: Car = { id: carIdNew, plate: String(f.get("newPlate") || ""), brand: String(f.get("newBrand") || ""), model: String(f.get("newModel") || ""), works: [] }; const newClient: Client = { id: clientIdNew, name: String(f.get("newName") || "Новый клиент"), phone: String(f.get("newPhone") || ""), cars: [newCar] }; nextClients = [newClient, ...clients]; clientId = clientIdNew; carId = carIdNew; setSelectedClientId(clientId); setSelectedCarId(carId); } const selectedAppointmentServices = Object.entries(appointmentServicePrices).map(([key, value]) => { const [category, ...parts] = key.split("::"); const item = parts.join("::"); const isCustom = item === "Свой вариант"; return { name: isCustom ? (appointmentCustomServiceNames[category] || item) : item, category, price: Number(String(value).replace(/[^0-9]/g, "")) || 0, cost: Number(String(appointmentServiceCosts[key] || "").replace(/[^0-9]/g, "") || 0) }; }).filter(service => service.name); if (!selectedAppointmentServices.length) return; const workId = Date.now() + 2; const work: Work = { id: workId, date: String(f.get("date") || todayISO()), time: String(f.get("time") || "10:00"), status: "Запланировано", services: selectedAppointmentServices, note: String(f.get("note") || "") }; const updated = nextClients.map(c => c.id === clientId ? { ...c, cars: c.cars.map(car => car.id === carId ? { ...car, works: [work, ...car.works] } : car) } : c); const item: Appointment = { id: Date.now() + 3, workId, date: work.date, time: work.time || "10:00", clientId, carId, service: work.services.map(service => service.name).join(", "), category: work.services.map(service => service.category).join(", "), price: work.services.reduce((sum, service) => sum + service.price, 0), note: work.note, status: "Запланирована" }; persist(updated); persistAppointments([...appointments, item]); setModal(null); };
  const monthDays = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0).getDate();
  const firstDay = (new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1).getDay() + 6) % 7;
  const navItems = [["overview", "Обзор", LayoutDashboard], ["clients", "Клиенты", Users], ["cars", "Автомобили", CarFront], ["history", "История работ", ClipboardList], ["calendar", "Календарь", CalendarRange]] as const;
  const statusBadge = (status?: WorkStatus) => <span className={`status-badge status-${(status || "Выполнено").replace(/ /g, "-")}`}>{status || "Выполнено"}</span>;
  const clientRow = (client: Client) => { const primaryCar = client.cars[0]; const vehicleName = primaryCar ? `${primaryCar.brand || "Марка не указана"}${primaryCar.model ? ` ${primaryCar.model}` : ""}` : "Автомобиль не указан"; return <button key={client.id} className={`client-row ${client.id === selectedClientId ? "selected" : ""}`} onClick={() => openClientDetail(client)}><div className="client-avatar vehicle-brand-avatar" title={primaryCar?.photo ? `Фото автомобиля: ${vehicleName}` : `Автомобиль: ${vehicleName}`}><VehicleBrandLogo brand={primaryCar?.brand} photo={primaryCar?.photo} /></div><div className="client-main"><strong>{client.name}</strong><span>{client.phone || "Телефон не указан"}</span><small className="client-vehicle">Авто: {vehicleName}</small><small>{client.cars.length} {client.cars.length === 1 ? "автомобиль" : "автомобиля"}</small><small className="client-spent">За всё время: {money(clientTotal(client))}</small></div><ChevronRight size={16} /></button>; };
  const carCard = (client: Client, car: Car) => <div className="car-card" key={car.id} onClick={() => openClientDetail(client, car.id)}><div className="car-card-photo">{car.photo ? <img src={car.photo} alt={`${car.brand} ${car.model}`} /> : <CarFront size={30} />}</div><div className="car-card-info"><span className="eyebrow">{client.name}</span><h3>{car.brand} {car.model}</h3><span className="plate">{car.plate}</span><small>{car.works.length} записей в истории</small><small className="car-spent">Потрачено: {money(carTotal(car))}</small></div><div className="card-actions"><button className="icon-btn" onClick={e => { e.stopPropagation(); setSelectedClientId(client.id); setSelectedCarId(car.id); openEditCar(car); }} title="Редактировать автомобиль"><Pencil size={15} /></button><button className="icon-btn danger-icon" onClick={e => { e.stopPropagation(); setSelectedClientId(client.id); setSelectedCarId(car.id); deleteCar(car.id); }} title="Удалить автомобиль"><Trash2 size={15} /></button></div></div>;

  if (authQuery.isLoading || (authQuery.data && cloudData.isLoading)) return <AccessLoading />;
  if (!authQuery.data) return <AccessScreen />;

  return <div className={`app-shell ${uiSettings.menuStyle === "compact" ? "menu-compact" : ""}`} style={uiSettings.backgroundImage ? { backgroundImage: `linear-gradient(rgba(8,10,14,.90), rgba(8,10,14,.94)), url("${uiSettings.backgroundImage.replace(/"/g, "%22")}")`, backgroundSize: "cover", backgroundPosition: "center", backgroundAttachment: "fixed" } : undefined}><aside className="sidebar"><div className="brand"><div className="brand-mark"><img src={LOGO} /></div><div><div className="brand-name">CAR<span>STYLING</span> 31</div><div className="brand-sub">ДЕТЕЙЛИНГ СТУДИЯ</div></div></div><div className="workspace"><span className="status-dot" /> Рабочий кабинет</div><nav><div className="nav-label">РАЗДЕЛЫ</div>{navItems.map(([id, label, Icon]) => <button key={id} className={`nav-item ${activeNav === id ? "active" : ""}`} onClick={() => goTo(id)}>{uiSettings.navIcons[id] ? <img className="custom-nav-icon" src={uiSettings.navIcons[id]} alt="" /> : <Icon size={17} />} {uiSettings.navLabels[id] || label}{id === "overview" && <span className="nav-count">{clients.length}</span>}</button>)}<div className="nav-label second">СИСТЕМА</div><button className={`nav-item ${activeNav === "settings" ? "active" : ""}`} onClick={() => goTo("settings")}>{uiSettings.navIcons.settings ? <img className="custom-nav-icon" src={uiSettings.navIcons.settings} alt="" /> : <Settings size={17} />} {uiSettings.navLabels.settings || "Настройки"}</button></nav><div className="sidebar-bottom"><div className="user-mini"><div className="avatar">И</div><div><strong>{authQuery.data.name || "Сотрудник"}</strong><small>CARSTYLING 31</small></div><MoreHorizontal size={17} /></div><div className="version">v1.0 · Белгород</div></div></aside>
    <main className="main-content"><header className="topbar"><div><div className="eyebrow">{`РАБОЧИЙ КАБИНЕТ / ${new Date().toLocaleDateString("ru-RU", { day: "2-digit", month: "short", year: "numeric" }).replace(/\s?г\.?$/, "").replace(/\./g, "").toUpperCase()}`}</div><h1>{activeNav === "overview" ? "Обзор" : activeNav === "clients" ? "Клиенты" : activeNav === "cars" ? "Автомобили" : activeNav === "history" ? "История работ" : activeNav === "calendar" ? "Календарь записей" : "Настройки"}</h1></div><div className={`sync-indicator sync-${!online ? "error" : syncStatus}`} title={syncError || "Состояние облачной синхронизации"}><span className="sync-dot" />{!online ? "Офлайн: сохранено на устройстве" : syncStatus === "saving" ? "Сохраняем в облако…" : syncStatus === "error" ? "Ожидает синхронизации" : "Синхронизировано"}</div><button className="primary-btn" onClick={() => activeNav === "calendar" ? openAppointment() : activeNav === "cars" ? openCar() : activeNav === "clients" ? setModal("client") : setModal("client")}><Plus size={18} /> {activeNav === "calendar" ? "Новая запись" : activeNav === "cars" ? "Новый автомобиль" : "Новый клиент"}</button></header>
      {activeNav === "overview" && <div className="dashboard-layout">{uiSettings.dashboardVisible.stats !== false && <section className="stats dashboard-block" style={{ order: Math.max(0, uiSettings.dashboardOrder.indexOf("stats")) }}><div className="stat-card"><div className="stat-icon blue"><Users size={19} /></div><div><span>Всего клиентов</span><strong>{clients.length}</strong><small>активная база</small></div></div><div className="stat-card"><div className="stat-icon cyan"><CarFront size={19} /></div><div><span>Автомобилей</span><strong>{clients.reduce((s, c) => s + c.cars.length, 0)}</strong><small>в базе</small></div></div><div className="stat-card"><div className="stat-icon purple"><ClipboardList size={19} /></div><div><span>Записей работ</span><strong>{totalWorks}</strong><small>в истории</small></div></div><div className="stat-card revenue finance-trigger" role="button" tabIndex={0} onClick={() => setFinanceOpen(true)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") setFinanceOpen(true); }}><div className="stat-icon gold"><Sparkles size={19} /></div><div><span>Оборот по истории</span><strong>{money(totalRevenue)}</strong><small>Нажмите для детализации</small></div></div><div className="stat-card expense finance-trigger" role="button" tabIndex={0} onClick={() => setFinanceOpen(true)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") setFinanceOpen(true); }}><div className="stat-icon coral"><BarChart3 size={19} /></div><div><span>Расходы</span><strong>{money(totalExpenses)}</strong><small>Нажмите для детализации</small></div></div><div className="stat-card profit finance-trigger" role="button" tabIndex={0} onClick={() => setFinanceOpen(true)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") setFinanceOpen(true); }}><div className="stat-icon lime"><TrendingUp size={19} /></div><div><span>Чистая прибыль</span><strong>{money(totalProfit)}</strong><small>Нажмите для детализации</small></div></div></section>}{uiSettings.dashboardVisible.overview !== false && <div className="overview-grid dashboard-block" style={{ order: Math.max(0, uiSettings.dashboardOrder.indexOf("overview")) }}><section className="panel"><div className="panel-head"><div><h2>Быстрый доступ</h2><p>Основные действия сотрудника</p></div></div><div className="quick-actions"><button onClick={() => setModal("client")}>{uiSettings.navIcons.quick_client ? <img className="custom-nav-icon" src={uiSettings.navIcons.quick_client} alt="" /> : <Users size={18} />} Добавить клиента</button><button onClick={openWork}>{uiSettings.navIcons.quick_work ? <img className="custom-nav-icon" src={uiSettings.navIcons.quick_work} alt="" /> : <ClipboardList size={18} />} Добавить работу</button><button onClick={openAppointment}>{uiSettings.navIcons.quick_appointment ? <img className="custom-nav-icon" src={uiSettings.navIcons.quick_appointment} alt="" /> : <CalendarDays size={18} />} Создать запись</button></div></section><section className="panel"><div className="panel-head"><div><h2>Ближайшие записи</h2><p>{appointments.filter(a => a.status === "Запланирована").length ? `${appointments.filter(a => a.status === "Запланирована").length} запланировано` : "Запланированных записей нет"}</p></div><button className="icon-btn" onClick={() => goTo("calendar")}><ChevronRight size={18} /></button></div>{appointments.filter(a => a.status === "Запланирована").slice(0, 3).map(a => { const client = clients.find(c => c.id === a.clientId); const car = client?.cars.find(item => item.id === a.carId); const dateParts = appointmentDateParts(a.date); return <div className="appointment-mini" key={a.id}><div className="appointment-date"><strong>{dateParts.day}</strong><span>{dateParts.month}</span><b>{a.time}</b></div><div className="appointment-info"><strong>{a.service || "Новая запись"}</strong><span>{client?.name || "Клиент"}{car ? ` · ${car.brand} ${car.model}` : ""}</span><small>{car?.plate || "Автомобиль не указан"}</small></div><span className="appointment-status appointment-status-Запланирована">Запланирована</span></div>; })}{!appointments.some(a => a.status === "Запланирована") && <div className="empty-small">Добавьте первую запись через календарь</div>}</section></div>}{uiSettings.dashboardVisible.analytics !== false && <div className="dashboard-block" style={{ order: Math.max(0, uiSettings.dashboardOrder.indexOf("analytics")) }}><SpendingAnalytics clients={clients} /></div>}</div>}
      {activeNav === "clients" && <section className="panel full-panel clients-directory"><div className="panel-head"><div><h2>Клиентская база</h2><p>Нажмите на клиента — карточка откроется в отдельном окне</p></div><button className="icon-btn" onClick={() => setModal("client")}><Plus size={18} /></button></div><div className="search-box"><Search size={17} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Поиск по имени, номеру или авто..." /></div><div className="client-list">{filteredClients.map(clientRow)}</div>{!filteredClients.length && <div className="empty-history"><Users size={28} /><strong>Клиенты не найдены</strong></div>}</section>}
      {activeNav === "cars" && <section className="panel full-panel"><div className="panel-head"><div><h2>Автомобили клиентов</h2><p>Нажмите на автомобиль, чтобы открыть клиента и историю работ</p></div></div><div className="cars-grid">{clients.flatMap(client => client.cars.map(car => carCard(client, car)))}{!clients.some(c => c.cars.length) && <div className="empty-history"><CarFront size={28} /><strong>Автомобилей пока нет</strong></div>}</div></section>}
      {activeNav === "history" && <section className="panel full-panel"><div className="panel-head"><div><h2>История работ</h2><p>Все работы с возможностью изменить рабочий статус</p></div><select className="history-filter" value={workFilter} onChange={e => setWorkFilter(e.target.value as "Все" | WorkStatus)}><option>Все</option>{statuses.map(status => <option key={status}>{status}</option>)}</select></div><div className="history-table">{visibleWorks.map(({ client, car, work }) => <div className="history-row" key={work.id} onClick={() => openClientDetail(client, car.id)}><div><strong>{client.name}</strong><span>{car.brand} {car.model} · {car.plate}</span></div><div className="history-services">{work.services.slice(0, 2).map(s => s.name).join(", ")}</div><div><select className="history-status-select" value={work.status || "Выполнено"} onClick={e => e.stopPropagation()} onChange={e => updateAnyWorkStatus(work.id, e.target.value as WorkStatus)}>{statuses.map(status => <option key={status}>{status}</option>)}</select></div><strong>{work.status === "Отменено" ? "Не учитывается" : money(workTotal(work))}</strong></div>)}{!visibleWorks.length && <div className="empty-history"><ClipboardList size={28} /><strong>Работ с таким статусом нет</strong></div>}</div></section>}
      {activeNav === "calendar" && <CalendarView month={calendarMonth} setMonth={setCalendarMonth} appointments={appointments.filter(a => a.status === "Запланирована")} clients={clients} onAdd={openAppointment} onDayClick={setCalendarDateDetails} onStatusChange={updateAppointmentStatus} />}
      {activeNav === "settings" && <section className="panel settings-page"><div className="panel-head"><div><h2>Настройки кабинета</h2><p>Данные студии и рабочие параметры</p></div></div><form onSubmit={e => { e.preventDefault(); saveStudioSettings(studioSettings, true); localStorage.setItem("carstyling31-neon-color", neonColor); }}><label>Телефон студии<input name="phone" value={studioSettings.phone} onChange={e => saveStudioSettings({ ...studioSettings, phone: e.target.value })} /></label><label>Город<input name="city" value={studioSettings.city} onChange={e => saveStudioSettings({ ...studioSettings, city: e.target.value })} /></label><div className="neon-settings-card"><div><strong>Цвет неоновой подсветки</strong><span>Меню, активные карточки и акценты интерфейса</span></div><div className="neon-color-control"><input aria-label="Выбрать цвет неоновой подсветки" type="color" value={neonColor} onChange={e => { const color = e.target.value; setNeonColor(color); localStorage.setItem("carstyling31-neon-color", color); saveStudioSettings(studioSettings, false, color); }} /><code>{neonColor.toUpperCase()}</code></div></div><div className="ui-customizer">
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
    {modal && <ModalContent modal={modal} setModal={setModal} selectedClient={selectedClient} selectedCar={selectedCar} editingClientId={editingClientId} editingCarId={editingCarId} clients={clients} addClient={addClient} editClient={editClient} addOrEditCar={addOrEditCar} addWork={addWork} addAppointment={addAppointment} openEditClient={openEditClient} openEditCar={openEditCar} deleteClient={deleteClient} openCar={openCar} openWork={openWork} updateWorkStatus={updateWorkStatus} deleteWork={deleteWork} selectCar={setSelectedCarId} workPrices={workPrices} setWorkPrices={setWorkPrices} workCosts={workCosts} setWorkCosts={setWorkCosts} customServiceNames={customServiceNames} setCustomServiceNames={setCustomServiceNames} serviceCategory={serviceCategory} setServiceCategory={setServiceCategory} carPhoto={carPhoto} setCarPhoto={setCarPhoto} workClientId={workClientId} setWorkClientId={(id: number) => { setWorkClientId(id); setWorkCarId(clients.find(c => c.id === id)?.cars[0]?.id || 0); }} workCarId={workCarId} setWorkCarId={setWorkCarId} workNewClient={workNewClient} setWorkNewClient={setWorkNewClient} damageMarks={damageMarks} setDamageMarks={setDamageMarks} damageType={damageType} setDamageType={setDamageType} appointmentClientId={appointmentClientId} setAppointmentClientId={(id: number) => { setAppointmentClientId(id); setAppointmentCarId(clients.find(c => c.id === id)?.cars[0]?.id || 0); }} appointmentCarId={appointmentCarId} setAppointmentCarId={setAppointmentCarId} appointmentNewClient={appointmentNewClient} setAppointmentNewClient={setAppointmentNewClient} appointmentService={appointmentService} setAppointmentService={setAppointmentService} appointmentCustomService={appointmentCustomService} setAppointmentCustomService={setAppointmentCustomService} appointmentPrice={appointmentPrice} setAppointmentPrice={setAppointmentPrice} appointmentServicePrices={appointmentServicePrices} setAppointmentServicePrices={setAppointmentServicePrices} appointmentServiceCosts={appointmentServiceCosts} setAppointmentServiceCosts={setAppointmentServiceCosts} appointmentCustomServiceNames={appointmentCustomServiceNames} setAppointmentCustomServiceNames={setAppointmentCustomServiceNames} />}{calendarDateDetails && <DayAppointmentsModal date={calendarDateDetails} appointments={appointments.filter(appointment => appointment.status === "Запланирована")} clients={clients} onClose={() => setCalendarDateDetails(null)} onStatusChange={updateAppointmentStatus} />}
  </div>;
}

function AccessLoading() {
  return <div className="access-screen"><div className="access-card"><img src={LOGO} alt="CARSTYLING 31" /><div className="access-spinner" /><strong>Проверяем доступ…</strong><span>Подключаем защищённую CRM-базу</span></div></div>;
}

function AccessScreen() {
  const [repo, setRepo] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      await connectGithub(repo, token);
    } catch (connectError) {
      setError(connectError instanceof Error ? connectError.message : "Не удалось подключиться");
      setPending(false);
    }
  };
  return <div className="access-screen"><form className="access-card access-form" onSubmit={submit}><img src={LOGO} alt="CARSTYLING 31" /><div className="eyebrow">ПОДКЛЮЧЕНИЕ К ОБЛАЧНОЙ БАЗЕ</div><h1>CARSTYLING <span>31</span></h1><p>Укажите приватный репозиторий GitHub с данными и токен доступа. Это нужно один раз на каждом устройстве.</p><label>Репозиторий с данными<input value={repo} onChange={e => setRepo(e.target.value)} placeholder="владелец/carstyling31-data" autoCapitalize="none" autoCorrect="off" spellCheck={false} required /></label><label>Токен доступа GitHub<input type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)} placeholder="github_pat_…" required /></label>{error && <div className="access-error">{error}</div>}<button className="primary-btn" type="submit" disabled={pending}>{pending ? "Проверяем…" : "Подключить"} {!pending && <ChevronRight size={17} />}</button><small>Токен хранится только на этом устройстве. Без него данные не открываются.</small></form></div>;
}

function SpendingAnalytics({ clients }: { clients: Client[] }) {
  const monthly = useMemo(() => {
    const anchor = new Date();
    const result = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(anchor.getFullYear(), anchor.getMonth() - 5 + index, 1);
      return { key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`, label: date.toLocaleDateString("ru-RU", { month: "short" }).replace(".", ""), revenue: 0, expenses: 0, profit: 0 };
    });
    clients.forEach(client => client.cars.forEach(car => car.works.forEach(work => {
      if (work.status === "Отменено" || !/^\d{4}-\d{2}-\d{2}$/.test(work.date)) return;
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
  const labels: Record<DamageType, string> = { dent: "Вмятина", chip: "Скол", deepScratch: "Глубокая царапина", lightScratch: "Лёгкая царапина" };
  const colors: Record<DamageType, string> = { dent: "#ef4444", chip: "#facc15", deepScratch: "#a855f7", lightScratch: "#22c55e" };
  const views: { id: DamageView; label: string }[] = [{ id: "top", label: "Сверху" }, { id: "left", label: "Левый бок" }, { id: "right", label: "Правый бок" }, { id: "front", label: "Спереди" }, { id: "rear", label: "Сзади" }];
  const visible = marks.map((mark, sourceIndex) => ({ ...mark, sourceIndex, view: mark.view || "top" })).filter(mark => mark.view === view);
  const top = view === "top";
  const side = view === "left" || view === "right";
  const viewBox = top ? "0 0 100 180" : "0 0 180 100";
  return <section className="damage-history-view">
    <div className="damage-history-toolbar">
      <div className="damage-history-summary">Повреждения: <b>{marks.length}</b> <span>{marks.map((mark, index) => <i key={index} style={{ background: colors[mark.type] }} />)}</span></div>
      <button type="button" className="outline-btn damage-history-toggle" onClick={() => setExpanded(value => !value)}>{expanded ? "Скрыть карту" : "Посмотреть карту"}</button>
    </div>
    {expanded && <div className="damage-map-preview">
      <div className="damage-map-views">{views.map(item => <button type="button" key={item.id} className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}>{item.label}</button>)}</div>
      <div className="damage-map-canvas">
        <svg viewBox={viewBox} role="img" aria-label={`Карта повреждений автомобиля: ${views.find(item => item.id === view)?.label}`}>
          {top ? <g stroke="#91a9bb" strokeWidth="1.15" strokeLinejoin="round">
            <path d="M50 3 L34 5 Q28 7 26 16 L20 35 L17 48 Q13 54 13 65 L13 130 Q13 141 18 149 L24 166 Q29 176 50 177 Q71 176 76 166 L82 149 Q87 141 87 130 L87 65 Q87 54 83 48 L80 35 L74 16 Q72 7 66 5Z" fill="#263746" />
            <path d="M29 16 L71 16 L76 34 Q50 38 24 34Z" fill="#354b5d" stroke="#a8bac7" />
            <path d="M24 37 Q50 41 76 37 L73 53 L67 59 L33 59 L27 53Z" fill="#10202d" stroke="#648096" />
            <path d="M30 62 L70 62 L73 113 L27 113Z" fill="#152b3b" stroke="#7892a6" />
            <path d="M27 117 L73 117 L76 140 Q50 146 24 140Z" fill="#10202d" stroke="#648096" />
            <path d="M24 145 Q50 151 76 145 L73 163 Q50 171 27 163Z" fill="#354b5d" stroke="#a8bac7" />
            <path d="M25 60 L75 60 M25 113 L75 113" fill="none" stroke="#8ba4b8" strokeWidth=".8" />
            <path d="M17 45 L24 47 M83 45 L76 47 M17 136 L24 134 M83 136 L76 134" fill="none" stroke="#c2d1dc" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M27 43 L21 40 L18 44 L24 50 M73 43 L79 40 L82 44 L76 50" fill="#425b6d" stroke="#a8bac7" />
            <path d="M16 53 Q11 53 11 60 L11 73 Q11 77 16 77 L19 75 L19 56Z M84 53 Q89 53 89 60 L89 73 Q89 77 84 77 L81 75 L81 56Z M16 119 Q11 119 11 126 L11 139 Q11 143 16 143 L19 140 L19 122Z M84 119 Q89 119 89 126 L89 139 Q89 143 84 143 L81 140 L81 122Z" fill="#101820" stroke="#73899a" />
          </g> : side ? <g transform={view === "right" ? "translate(180 0) scale(-1 1)" : undefined} stroke="#9bb1c2" strokeWidth="1.2" strokeLinejoin="round">
            <path d="M7 72 L14 61 L30 57 L42 39 Q48 30 62 29 L111 29 Q125 30 135 41 L150 57 L166 61 L173 72 L171 82 Q168 88 157 88 L23 88 Q11 88 8 81Z" fill="#263746"/>
            <path d="M43 54 L55 36 Q59 32 66 32 L82 32 L82 54Z" fill="#10202d"/>
            <path d="M88 32 L109 32 Q120 33 127 43 L138 54 L88 54Z" fill="#10202d"/>
            <path d="M10 69 L170 69 M84 30 L84 85 M39 56 L39 68 M139 56 L139 68" fill="none" stroke="#718da2"/>
            <path d="M18 77 Q18 61 34 61 Q50 61 50 77 Q50 91 34 91 Q18 91 18 77Z M130 77 Q130 61 146 61 Q162 61 162 77 Q162 91 146 91 Q130 91 130 77Z" fill="#101820" stroke="#8299aa"/>
            <path d="M24 77 Q24 67 34 67 Q44 67 44 77 Q44 85 34 85 Q24 85 24 77Z M136 77 Q136 67 146 67 Q156 67 156 77 Q156 85 146 85 Q136 85 136 77Z" fill="#354b5d"/>
            <path d="M9 65 L18 64 M162 64 L171 66" stroke="#dce8ef" strokeWidth="2.5"/>
          </g> : <g stroke="#9bb1c2" strokeWidth="1.2" strokeLinejoin="round">
            <path d={view === "front" ? "M22 82 L25 48 Q29 19 49 14 L131 14 Q151 19 155 48 L158 82 Q153 92 139 93 L41 93 Q27 92 22 82Z" : "M22 18 Q27 8 41 7 L139 7 Q153 8 158 18 L155 55 Q151 82 131 88 L49 88 Q29 82 25 55Z"} fill="#263746"/>
            <path d={view === "front" ? "M38 48 Q41 25 58 21 L122 21 Q139 25 142 48Z" : "M38 53 Q41 77 58 80 L122 80 Q139 77 142 53Z"} fill="#10202d"/>
            <path d={view === "front" ? "M25 55 L48 52 L54 65 L29 74Z M155 55 L132 52 L126 65 L151 74Z" : "M25 29 L49 32 L54 18 L29 12Z M155 29 L131 32 L126 18 L151 12Z"} fill="#d7e8ef" stroke="#9bb1c2"/>
            <path d={view === "front" ? "M51 76 L129 76 L121 87 L59 87Z" : "M51 24 L129 24 L121 13 L59 13Z"} fill="#101820"/>
            <path d="M72 62 L108 62 M72 66 L108 66" stroke="#8ca4b6" strokeWidth="2"/>
          </g>}
          {visible.map((mark, index) => <g key={index}><circle cx={mark.x} cy={mark.y} r={top ? 4.1 : 4.5} fill={colors[mark.type]} stroke="#fff" strokeWidth="1.2"/><text x={mark.x} y={mark.y + 1.15} textAnchor="middle" fontSize={top ? "3.1" : "4"} fontWeight="700" fill="#101820">{index + 1}</text></g>)}
        </svg>
        <span className="damage-map-hint">{views.find(item => item.id === view)?.label} · {visible.length} отметок</span>
      </div>
      <div className="damage-preview-legend">{(Object.keys(labels) as DamageType[]).map(type => <span key={type}><i style={{ background: colors[type] }} />{labels[type]}</span>)}</div>
      <ol className="damage-preview-points">{marks.map((mark, index) => <li key={index}><i style={{ background: colors[mark.type] }} /><b>Точка {index + 1}:</b> {labels[mark.type]} · {views.find(item => item.id === (mark.view || "top"))?.label} <small>({Math.round(mark.x)}, {Math.round(mark.y)})</small></li>)}</ol>
    </div>}
  </section>;
}

function ClientDetail({ selectedClient, selectedCar, openEditClient, openEditCar, deleteClient, openCar, openWork, updateWorkStatus, deleteWork, selectCar }: { selectedClient?: Client; selectedCar?: Car; openEditClient: (c: Client) => void; openEditCar: (c: Car) => void; deleteClient: () => void; openCar: () => void; openWork: () => void; updateWorkStatus: (id: number, status: WorkStatus) => void; deleteWork: (id: number) => void; selectCar: (id: number) => void }) {
  if (!selectedClient) return <div className="empty-history"><Users size={28} /><strong>Выберите клиента</strong></div>;
  return <div className="client-detail-window"><div className="detail-head"><div><div className="eyebrow">КАРТОЧКА КЛИЕНТА</div><h2>{selectedClient.name}</h2><div className="contact"><Phone size={14} /><PhoneActions phone={selectedClient.phone} /></div><div className="client-total">Всего потрачено за всё время: <strong>{money(clientTotal(selectedClient))}</strong></div></div><div className="card-actions"><button className="icon-btn" onClick={() => openEditClient(selectedClient)} title="Редактировать клиента"><Pencil size={15} /></button><button className="danger-ghost" onClick={() => deleteClient()} title="Удалить клиента"><Trash2 size={16} /></button></div></div><div className="car-tabs">{selectedClient.cars.map(car => <button key={car.id} className={car.id === selectedCar?.id ? "active" : ""} onClick={() => selectCar(car.id)}>{car.plate}</button>)}<button className="add-car-tab" onClick={openCar}><Plus size={15} /> Автомобиль</button></div>{selectedCar ? <><div className="vehicle-card"><div className="vehicle-visual">{selectedCar.photo ? <img src={selectedCar.photo} alt={`${selectedCar.brand} ${selectedCar.model}`} /> : <CarFront size={34} />}</div><div><span className="eyebrow">АВТОМОБИЛЬ</span><h3>{selectedCar.brand} {selectedCar.model}</h3><div className="plate">{selectedCar.plate}</div><div className="car-total">Потрачено за автомобиль: <strong>{money(carTotal(selectedCar))}</strong></div></div><button className="more-btn" onClick={() => openEditCar(selectedCar)} title="Редактировать автомобиль"><Pencil size={17} /></button></div><div className="history-head"><div><h3>История работ</h3><span>{selectedCar.works.length ? `${selectedCar.works.length} записи` : "Пока нет записей"}</span></div><button className="outline-btn" onClick={openWork}><Plus size={16} /> Добавить работу</button></div><div className="history-list">{selectedCar.works.map(work => <div className="work-card" key={work.id}><div className="work-card-head"><div className="work-date"><CalendarDays size={14} />{formatWorkDate(work.date)}{work.time && <b>{work.time}</b>}</div><button type="button" className="work-delete" onClick={() => deleteWork(work.id)} title="Удалить запись"><Trash2 size={13} /></button></div><div className="work-status-line"><span>Статус выполнения</span><select value={work.status || "Выполнено"} onChange={e => updateWorkStatus(work.id, e.target.value as WorkStatus)}>{statuses.map(status => <option key={status}>{status}</option>)}</select></div>{work.services.map((s, i) => <div className="service-line" key={i}><span><b>{s.category}</b>{s.name}</span><strong>{work.status === "Отменено" ? "—" : money(s.price)}</strong></div>)}{work.note && <div className="work-note">{work.note}</div>}{work.damageMarks?.length ? <DamageHistory marks={work.damageMarks} /> : null}<div className="work-total"><span>Итого</span><strong>{work.status === "Отменено" ? "Не учитывается" : money(workTotal(work))}</strong></div>{work.status !== "Отменено" && <div className="work-finance"><span>Расходы <b>{money(workExpenses(work))}</b></span><span>Чистая прибыль <b>{money(workProfit(work))}</b></span></div>}</div>)}{!selectedCar.works.length && <div className="empty-history"><ClipboardList size={28} /><strong>История пока пуста</strong><span>Добавьте первую запись о выполненных работах</span><button className="outline-btn" onClick={openWork}><Plus size={16} /> Добавить работу</button></div>}</div></> : <div className="empty-history"><CarFront size={28} /><strong>У клиента пока нет автомобиля</strong><button className="outline-btn" onClick={openCar}><Plus size={16} /> Добавить автомобиль</button></div>}</div>;
}

function CalendarView({ month, setMonth, appointments, clients, onAdd, onDayClick, onStatusChange }: { month: Date; setMonth: (d: Date) => void; appointments: Appointment[]; clients: Client[]; onAdd: () => void; onDayClick: (date: string) => void; onStatusChange: (id: number, status: AppointmentStatus) => void }) {
  const visibleAppointments = appointments.filter(appointment => appointment.status === "Запланирована");
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate(); const offset = (new Date(month.getFullYear(), month.getMonth(), 1).getDay() + 6) % 7; const label = month.toLocaleDateString("ru-RU", { month: "long", year: "numeric" }); const monthPrefix = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`; const busyDays = new Set(visibleAppointments.filter(a => a.date.startsWith(monthPrefix)).map(a => a.date)).size;
  return <section className="panel calendar-panel"><div className="calendar-toolbar"><div><h2>{label[0].toUpperCase() + label.slice(1)}</h2><p>Только запланированные записи{busyDays ? ` · Загруженных дней: ${busyDays}` : ""}</p></div><div className="calendar-actions"><span className="status-badge status-Запланировано">Запланирована</span><button className="icon-btn" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>‹</button><button className="outline-btn" onClick={() => setMonth(new Date(2026, 11, 1))}>Сегодня</button><button className="icon-btn" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>›</button><button className="primary-btn" onClick={onAdd}><Plus size={16} /> Запись</button></div></div><div className="calendar-weekdays">{["Пн","Вт","Ср","Чт","Пт","Сб","Вс"].map(day => <span key={day}>{day}</span>)}</div><div className="calendar-grid">{Array.from({ length: offset }).map((_, i) => <div className="calendar-cell muted-cell" key={`empty-${i}`} />)}{Array.from({ length: days }).map((_, i) => { const day = i + 1; const iso = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`; const dayAppointments = visibleAppointments.filter(a => a.date === iso); return <div className={`calendar-cell ${dayAppointments.length ? "has-appointments" : ""} ${dayAppointments.length >= 3 ? "busy-high" : dayAppointments.length === 2 ? "busy-medium" : dayAppointments.length === 1 ? "busy-low" : ""}`} key={iso} onClick={() => onDayClick(iso)} title={dayAppointments.length >= 2 ? `Высокая загрузка: ${dayAppointments.length} записи` : undefined}><b>{day}</b>{dayAppointments.length > 0 && <div className="calendar-load"><span className="calendar-load-dot" />{dayAppointments.length} {dayAppointments.length === 1 ? "запись" : "записи"}</div>}{dayAppointments.map(a => { const client = clients.find(c => c.id === a.clientId); const car = client?.cars.find(c => c.id === a.carId); return <div className="calendar-event" key={a.id}><strong>{a.time} · {a.service || "Запись"}</strong><span>{client?.name || "Клиент"}</span><small>{car ? `${car.brand} ${car.model}` : "Автомобиль"}</small></div>; })}</div>; })}</div></section>;
}

function PhoneActions({ phone }: { phone?: string }) {
  const [copied, setCopied] = useState(false);
  if (!phone) return <span>Телефон не указан</span>;
  const tel = phone.replace(/[^\d+]/g, "");
  const copyPhone = async () => {
    try { await navigator.clipboard.writeText(phone); setCopied(true); window.setTimeout(() => setCopied(false), 1400); } catch { /* clipboard may be unavailable */ }
  };
  return <span className="phone-actions"><a href={`tel:${tel}`} onClick={e => e.stopPropagation()}>{phone}</a><button type="button" onClick={e => { e.stopPropagation(); void copyPhone(); }} title="Скопировать номер">{copied ? "Скопировано" : "Копировать"}</button></span>;
}

function DayAppointmentsModal({ date, appointments, clients, onClose, onStatusChange }: { date: string; appointments: Appointment[]; clients: Client[]; onClose: () => void; onStatusChange: (id: number, status: AppointmentStatus) => void }) {
  const dayAppointments = appointments.filter(a => a.date === date).sort((a, b) => a.time.localeCompare(b.time));
  const label = new Date(`${date}T12:00:00`).toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className="modal day-appointments-modal"><div className="modal-head"><div><div className="eyebrow">КАЛЕНДАРЬ ЗАПИСЕЙ</div><h2>{label[0].toUpperCase() + label.slice(1)}</h2><p className="modal-subtitle">{dayAppointments.length ? `${dayAppointments.length} записи на этот день` : "Записей на этот день нет"}</p></div><button className="icon-btn" onClick={onClose}><X size={18} /></button></div><div className="day-appointments-list">{dayAppointments.map(item => { const client = clients.find(c => c.id === item.clientId); const car = client?.cars.find(c => c.id === item.carId); return <div className="day-appointment-card" key={item.id}><div className="day-appointment-time">{item.time}</div><div className="day-appointment-main"><strong>{client?.name || "Клиент не найден"}</strong><PhoneActions phone={client?.phone} /><span>{car ? `${car.brand} ${car.model} · ${car.plate}` : "Автомобиль не найден"}</span><b>{item.service || "Услуга не указана"}</b>{item.status !== "Отменена" && typeof item.price === "number" && item.price > 0 && <strong>{money(item.price)}</strong>}{item.note && <small>{item.note}</small>}</div><select className="appointment-status-select" value={item.status} onChange={e => onStatusChange(item.id, e.target.value as AppointmentStatus)}><option value="Запланирована">Запланирована</option><option value="Подтверждена">Подтверждена</option><option value="Завершена">Завершена</option><option value="Отменена">Отменена</option></select></div>; })}{!dayAppointments.length && <div className="empty-history"><CalendarDays size={28} /><strong>На эту дату записей нет</strong></div>}</div></div></div>;
}

function FinanceModal({ month, setMonth, records, onClose }: { month: string; setMonth: (value: string) => void; records: WorkRecord[]; onClose: () => void }) {
  const monthRecords = useMemo(() => records.filter(({ work }) => work.status !== "Отменено" && workMonthKey(work.date) === month), [records, month]);
  const services = useMemo(() => monthRecords.flatMap(({ client, car, work }) => work.services.map(service => ({ client, car, work, service }))), [monthRecords]);
  const revenue = monthRecords.reduce((sum, item) => sum + workTotal(item.work), 0);
  const expenses = monthRecords.reduce((sum, item) => sum + workExpenses(item.work), 0);
  const monthLabel = month ? new Date(`${month}-01T12:00:00`).toLocaleDateString("ru-RU", { month: "long", year: "numeric" }) : "Выберите месяц";
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className="modal finance-modal"><div className="modal-head"><div><div className="eyebrow">ФИНАНСОВЫЙ ОТЧЁТ</div><h2>Затраты и прибыль</h2><p className="modal-subtitle">Детализация по услугам за выбранный месяц</p></div><button className="icon-btn" onClick={onClose}><X size={18} /></button></div><div className="finance-content"><label className="finance-period">Период<input type="month" value={month} onChange={e => setMonth(e.target.value)} /></label><div className="finance-summary"><div><span>Оборот</span><strong>{money(revenue)}</strong></div><div><span>Расходы</span><strong>{money(expenses)}</strong></div><div><span>Чистая прибыль</span><strong>{money(revenue - expenses)}</strong></div></div><div className="finance-report-title"><div><h3>{monthLabel[0]?.toUpperCase() + monthLabel.slice(1)}</h3><span>{services.length ? `${services.length} услуг · ${monthRecords.length} работ` : "Нет работ за этот месяц"}</span></div></div>{services.length ? <div className="finance-detail-list">{services.map(({ client, car, work, service }, index) => <div className="finance-detail-row" key={`${work.id}-${service.category}-${service.name}-${index}`}><div className="finance-detail-main"><strong>{service.name}</strong><span>{service.category} · {client.name} · {car.brand} {car.model}</span><small>{formatWorkDate(work.date)}{work.time ? ` · ${work.time}` : ""}</small></div><div className="finance-detail-values"><span><em>Оборот</em>{money(service.price)}</span><span className="expense-value"><em>Расходы</em>{money(service.cost || 0)}</span><span className="profit-value"><em>Прибыль</em>{money((service.price || 0) - (service.cost || 0))}</span></div></div>)}</div> : <div className="finance-empty"><BarChart3 size={25} /><strong>За {monthLabel} данных нет</strong><span>Выберите другой месяц или добавьте работу с указанной датой.</span></div>}</div></div></div>;
}

function DamageMap({ marks, setMarks, activeType, setActiveType }: { marks: DamageMark[]; setMarks: (marks: DamageMark[]) => void; activeType: DamageType; setActiveType: (type: DamageType) => void }) {
  const [view, setView] = useState<DamageView>("top");
  const damageTypes: { id: DamageType; label: string; color: string }[] = [
    { id: "dent", label: "Вмятина", color: "#ef4444" },
    { id: "chip", label: "Скол", color: "#facc15" },
    { id: "deepScratch", label: "Глубокая царапина", color: "#a855f7" },
    { id: "lightScratch", label: "Лёгкая царапина", color: "#22c55e" },
  ];
  const views: { id: DamageView; label: string }[] = [{ id: "top", label: "Сверху" }, { id: "left", label: "Левый бок" }, { id: "right", label: "Правый бок" }, { id: "front", label: "Спереди" }, { id: "rear", label: "Сзади" }];
  const activeColor = damageTypes.find(item => item.id === activeType)?.color || "#ef4444";
  const top = view === "top";
  const side = view === "left" || view === "right";
  const viewBox = top ? "0 0 120 220" : side ? "0 0 240 130" : "0 0 200 130";
  const visible = marks.map((mark, sourceIndex) => ({ ...mark, sourceIndex, view: mark.view || "top" })).filter(mark => mark.view === view);
  const addMark = (event: ReactPointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const [width, height] = top ? [120, 220] : side ? [240, 130] : [200, 130];
    const x = Math.max(2, Math.min(width - 2, ((event.clientX - rect.left) / rect.width) * width));
    const y = Math.max(2, Math.min(height - 2, ((event.clientY - rect.top) / rect.height) * height));
    setMarks([...marks, { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, type: activeType, view }]);
  };
  const body = "#263b4b";
  const glass = "#102534";
  const line = "#9fb4c4";
  return <section className="damage-map-section">
    <div className="damage-map-heading"><div><strong>Интерактивная карта кузова</strong><span>Выберите ракурс и тип повреждения, затем нажмите на нужную панель</span></div><b>{marks.length} точек</b></div>
    <div className="damage-map-types">{damageTypes.map(item => <button key={item.id} type="button" className={activeType === item.id ? "active" : ""} onClick={() => setActiveType(item.id)}><i style={{ background: item.color }} />{item.label}</button>)}</div>
    <div className="damage-map-views">{views.map(item => <button key={item.id} type="button" className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}>{item.label}</button>)}</div>
    <div className="damage-map-canvas">
      <svg viewBox={viewBox} role="img" aria-label={\`Mitsubishi Lancer IX, вид \${views.find(item => item.id === view)?.label}. Нажмите на место повреждения\`} onPointerDown={addMark}>
        {top ? <g stroke={line} strokeWidth="1.25" strokeLinejoin="round">
          <path d="M60 5 C48 5 39 9 34 19 L25 43 L19 62 Q14 70 14 84 L14 151 Q14 166 20 178 L29 202 Q34 214 47 216 L73 216 Q86 214 91 202 L100 178 Q106 166 106 151 L106 84 Q106 70 101 62 L95 43 L86 19 Q81 9 72 5Z" fill={body}/>
          <path d="M35 21 Q60 15 85 21 L93 43 Q60 49 27 43Z" fill="#314e61"/>
          <path d="M28 48 Q60 54 92 48 L88 67 Q83 73 76 75 L44 75 Q37 73 32 67Z" fill={glass}/>
          <path d="M36 79 Q60 82 84 79 L88 139 Q60 143 32 139Z" fill={glass}/>
          <path d="M32 144 Q60 148 88 144 L92 169 Q60 176 28 169Z" fill={glass}/>
          <path d="M27 176 Q60 184 93 176 L86 199 Q81 208 72 210 L48 210 Q39 208 34 199Z" fill="#314e61"/>
          <path d="M24 72 Q17 74 17 87 L17 108 M96 72 Q103 74 103 87 L103 108 M24 150 L19 164 M96 150 L101 164" fill="none" stroke="#d4e0e8" strokeWidth="2"/>
          <path d="M28 48 L92 48 M32 75 L88 75 M32 140 L88 140 M28 173 L92 173" fill="none" stroke="#7894a8" strokeWidth=".9"/>
          <path d="M30 58 L22 54 L18 61 L27 68 M90 58 L98 54 L102 61 L93 68" fill="#526d80"/>
          <path d="M14 83 Q6 81 6 92 L6 111 Q6 117 14 117 L17 112 L17 88Z M106 83 Q114 81 114 92 L114 111 Q114 117 106 117 L103 112 L103 88Z M14 151 Q6 149 6 160 L6 178 Q6 184 14 184 L19 178 L19 156Z M106 151 Q114 149 114 160 L114 178 Q114 184 106 184 L101 178 L101 156Z" fill="#0b141c" stroke="#71899b"/>
          <path d="M45 77 L45 141 M75 77 L75 141 M29 141 L91 141" fill="none" stroke="#718da1" strokeDasharray="2 2"/>
          <path d="M40 11 Q60 7 80 11 M40 207 Q60 213 80 207" fill="none" stroke="#c3d1db" strokeWidth="1.5"/>
        </g> : side ? <g transform={view === "right" ? "translate(240 0) scale(-1 1)" : undefined} stroke={line} strokeWidth="1.3" strokeLinejoin="round">
          <path d="M8 91 L14 76 Q18 69 31 66 L48 62 L65 42 Q74 31 91 29 L151 29 Q169 30 180 43 L198 64 L222 70 Q232 74 234 87 L231 101 Q226 108 213 108 L27 108 Q13 108 9 101Z" fill={body}/>
          <path d="M54 61 L70 42 Q77 34 91 34 L116 34 L116 61Z M123 34 L150 34 Q165 35 175 47 L188 61Z" fill={glass}/>
          <path d="M119 34 L119 104 M48 65 L48 101 M190 65 L190 101" fill="none" stroke="#718da1"/>
          <path d="M14 78 L27 75 L37 81 L29 87 L12 87Z M218 77 L231 81 L230 91 L216 89Z" fill="#d9e7ee"/>
          <path d="M11 92 L35 92 M207 93 L231 93" stroke="#c2d0da" strokeWidth="2"/>
          <path d="M31 102 Q31 72 59 72 Q87 72 87 102 M157 102 Q157 72 185 72 Q213 72 213 102" fill="#0a141c" stroke="#879cad" strokeWidth="1.5"/>
          <path d="M39 101 Q39 80 59 80 Q79 80 79 101 M165 101 Q165 80 185 80 Q205 80 205 101" fill="#344e61"/>
          <path d="M48 87 L48 99 M190 87 L190 99 M91 31 L91 102 M151 31 L151 102" stroke="#8da5b7" strokeWidth=".8"/>
          <path d="M102 65 L111 65 M135 65 L144 65" stroke="#d7e3eb" strokeWidth="1.5"/>
          <path d="M22 108 L220 108" stroke="#d4e0e8" strokeWidth="1"/>
        </g> : <g stroke={line} strokeWidth="1.3" strokeLinejoin="round">
          <path d={view === "front" ? "M25 92 L29 53 Q34 25 55 18 L145 18 Q166 25 171 53 L175 92 Q168 106 151 108 L49 108 Q32 106 25 92Z" : "M25 38 Q32 22 49 20 L151 20 Q168 22 175 38 L171 82 Q166 105 145 110 L55 110 Q34 105 29 82Z"} fill={body}/>
          <path d={view === "front" ? "M47 48 Q51 27 66 25 L134 25 Q149 27 153 48Z" : "M47 80 Q51 101 66 104 L134 104 Q149 101 153 80Z"} fill={glass}/>
          <path d={view === "front" ? "M30 56 L53 49 L61 67 L35 79Z M170 56 L147 49 L139 67 L165 79Z" : "M30 39 L54 45 L61 28 L35 27Z M170 39 L146 45 L139 28 L165 27Z"} fill="#d8e8ef"/>
          <path d={view === "front" ? "M45 79 L155 79 L148 91 L52 91Z" : "M45 50 L155 50 L148 38 L52 38Z"} fill="#1a2a36"/>
          {view === "front" ? <>
            <path d="M73 80 L127 80 L132 91 L68 91Z" fill="#0b151e" stroke="#7e98aa"/>
            <path d="M78 83 L122 83 M78 87 L122 87" stroke="#91a9ba" strokeWidth="1.2"/>
            <path d="M29 96 L54 99 M171 96 L146 99" stroke="#d7e4eb" strokeWidth="2"/>
            <path d="M86 96 L114 96" stroke="#b5c7d4" strokeWidth="1.5"/>
          </> : <>
            <path d="M76 45 L124 45 L120 54 L80 54Z" fill="#0b151e" stroke="#7e98aa"/>
            <path d="M35 89 L61 94 M165 89 L139 94" stroke="#d7e4eb" strokeWidth="2"/>
            <path d="M88 96 L112 96" stroke="#b5c7d4" strokeWidth="1.5"/>
          </>}
          <path d="M25 92 Q60 100 100 100 Q140 100 175 92" fill="none" stroke="#718da1"/>
          <path d="M36 108 L164 108" stroke="#d4e0e8" strokeWidth="1"/>
        </g>}
        {visible.map((mark, index) => <g key={index} onPointerDown={event => { event.stopPropagation(); setMarks(marks.filter((_, markIndex) => markIndex !== mark.sourceIndex)); }} style={{ cursor: "pointer" }}><circle cx={mark.x} cy={mark.y} r={top ? 4.2 : 4.5} fill={damageTypes.find(item => item.id === mark.type)?.color || activeColor} stroke="#fff" strokeWidth="1.3"/><circle cx={mark.x} cy={mark.y} r="1.1" fill="#fff"/><text x={mark.x} y={mark.y + 1.15} textAnchor="middle" fontSize="3.1" fontWeight="700" fill="#101820">{index + 1}</text></g>)}
      </svg>
      <span className="damage-map-hint">{views.find(item => item.id === view)?.label} · нажмите на кузов, чтобы добавить отметку; на маркер — чтобы удалить</span>
    </div>
    {marks.length > 0 && <div className="damage-map-list">{marks.map((mark, index) => <button type="button" key={index} onClick={() => setMarks(marks.filter((_, markIndex) => markIndex !== index))}><i style={{ background: damageTypes.find(item => item.id === mark.type)?.color }} />{damageTypes.find(item => item.id === mark.type)?.label} · {views.find(item => item.id === (mark.view || "top"))?.label} · точка {index + 1}<X size={13} /></button>)}<button type="button" className="damage-map-clear" onClick={() => setMarks([])}>Очистить карту</button></div>}
  </section>;
}

function ModalContent({ modal, setModal, selectedClient, selectedCar, editingClientId, editingCarId, clients, addClient, editClient, addOrEditCar, addWork, addAppointment, openEditClient, openEditCar, deleteClient, openCar, openWork, updateWorkStatus, deleteWork, selectCar, workPrices, setWorkPrices, workCosts, setWorkCosts, customServiceNames, setCustomServiceNames, serviceCategory, setServiceCategory, carPhoto, setCarPhoto, workClientId, setWorkClientId, workCarId, setWorkCarId, workNewClient, setWorkNewClient, damageMarks, setDamageMarks, damageType, setDamageType, appointmentClientId, setAppointmentClientId, appointmentCarId, setAppointmentCarId, appointmentNewClient, setAppointmentNewClient, appointmentService, setAppointmentService, appointmentCustomService, setAppointmentCustomService, appointmentPrice, setAppointmentPrice, appointmentServicePrices, setAppointmentServicePrices, appointmentServiceCosts, setAppointmentServiceCosts, appointmentCustomServiceNames, setAppointmentCustomServiceNames }: any) {
  useEffect(() => { if (modal === "work") { setDamageMarks([]); setDamageType("dent"); } }, [modal]);
  const geometryKey = `carstyling31-modal-geometry:${modal || "default"}`;
  const [modalGeometry, setModalGeometry] = useState<{ width?: number; height?: number; left?: number; top?: number }>(() => {
    try { return JSON.parse(localStorage.getItem(geometryKey) || "null") || {}; } catch { return {}; }
  });
  const modalPanelRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; left: number; top: number } | null>(null);
  useEffect(() => {
    try { setModalGeometry(JSON.parse(localStorage.getItem(geometryKey) || "null") || {}); } catch { setModalGeometry({}); }
  }, [geometryKey]);
  useEffect(() => {
    if (window.matchMedia("(max-width: 760px)").matches && ["client", "clientDetail", "work"].includes(modal)) return;
    const panel = modalPanelRef.current;
    if (!panel || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const rect = panel.getBoundingClientRect();
      if (rect.width < 300 || rect.height < 220) return;
      const previous = (() => { try { return JSON.parse(localStorage.getItem(geometryKey) || "{}"); } catch { return {}; } })();
      const next = { ...previous, width: Math.round(rect.width), height: Math.round(rect.height) };
      localStorage.setItem(geometryKey, JSON.stringify(next));
      setModalGeometry(current => ({ ...current, width: next.width, height: next.height }));
    });
    observer.observe(panel);
    return () => observer.disconnect();
  }, [geometryKey]);
  const startModalDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (window.matchMedia("(max-width: 760px)").matches && ["client", "clientDetail", "work"].includes(modal)) return;
    if ((event.target as HTMLElement).closest("button,input,select,textarea")) return;
    const panel = modalPanelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    const left = rect.left;
    const top = rect.top;
    setModalGeometry(current => {
      const next = { ...current, left, top };
      localStorage.setItem(geometryKey, JSON.stringify(next));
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
    localStorage.setItem(geometryKey, JSON.stringify(next));
    setModalGeometry(next);
  };
  const editClientData = clients.find((c: Client) => c.id === editingClientId) || selectedClient;
  const editCarData = selectedClient?.cars.find((c: Car) => c.id === editingCarId) || selectedCar;
  const appointmentCars: Car[] = clients.find((c: Client) => c.id === appointmentClientId)?.cars || [];
  const workCars: Car[] = clients.find((c: Client) => c.id === workClientId)?.cars || [];
  return <div className={`modal-backdrop ${["client", "clientDetail", "work"].includes(modal) ? "mobile-fullscreen-backdrop" : ""}`} onMouseDown={e => { if (e.target === e.currentTarget) setModal(null); }}><div ref={modalPanelRef} className={`modal ${modal === "clientDetail" ? "detail-modal" : ""} ${["client", "clientDetail", "work"].includes(modal) ? "mobile-fullscreen" : ""}`} style={{ ...(modalGeometry.width ? { width: modalGeometry.width } : {}), ...(modalGeometry.height ? { height: modalGeometry.height } : {}), ...(modalGeometry.left !== undefined && modalGeometry.top !== undefined ? { position: "fixed", left: modalGeometry.left, top: modalGeometry.top, margin: 0, transform: "none" } : {}) }}><div className="modal-head" onPointerDown={startModalDrag} onPointerMove={moveModalDrag} onPointerUp={endModalDrag} onPointerCancel={endModalDrag}><div><div className="eyebrow">CARSTYLING 31</div><h2>{modal === "client" ? "Новый клиент" : modal === "editClient" ? "Редактировать клиента" : modal === "clientDetail" ? "Карточка клиента" : modal === "car" ? "Добавить автомобиль" : modal === "editCar" ? "Редактировать автомобиль" : modal === "work" ? "Новая запись о работе" : "Новая запись в календаре"}</h2></div><button className="icon-btn" onClick={() => setModal(null)}><X size={18} /></button></div>{modal === "clientDetail" && <ClientDetail selectedClient={selectedClient} selectedCar={selectedCar} openEditClient={openEditClient} openEditCar={openEditCar} deleteClient={deleteClient} openCar={openCar} openWork={openWork} updateWorkStatus={updateWorkStatus} deleteWork={deleteWork} selectCar={selectCar} />}{(modal === "client" || modal === "editClient") && <form onSubmit={modal === "client" ? addClient : editClient}><label>Имя клиента<input name="name" required defaultValue={modal === "editClient" ? editClientData?.name : ""} placeholder="Например, Сергей Иванов" /></label><label>Телефон<input name="phone" defaultValue={modal === "editClient" ? editClientData?.phone : ""} placeholder="+7 (___) ___-__-__" /></label><button className="primary-btn full" type="submit">{modal === "client" ? "Создать клиента" : "Сохранить изменения"} <ChevronRight size={17} /></button></form>}{(modal === "car" || modal === "editCar") && <form onSubmit={addOrEditCar}><label>Фото автомобиля<input type="file" accept="image/*" onChange={async e => { const file = e.target.files?.[0]; if (file) setCarPhoto(await compressCarPhoto(file)); }} /></label>{carPhoto && <div className="photo-preview"><img src={carPhoto} alt="Предпросмотр автомобиля" /><span>Фото готово к сохранению</span></div>}<label>Госномер<input name="plate" required defaultValue={editCarData?.plate || ""} placeholder="А 123 ВС 31" /></label><div className="form-two"><label>Марка<input name="brand" required defaultValue={editCarData?.brand || ""} placeholder="BMW" /></label><label>Модель<input name="model" required defaultValue={editCarData?.model || ""} placeholder="M4 Competition" /></label></div><button className="primary-btn full" type="submit">{modal === "car" ? "Сохранить автомобиль" : "Сохранить изменения"} <ChevronRight size={17} /></button></form>}{modal === "work" && <form onSubmit={addWork}><div className="appointment-mode"><button type="button" className={!workNewClient ? "active" : ""} onClick={() => setWorkNewClient(false)}>Клиент из базы</button><button type="button" className={workNewClient ? "active" : ""} onClick={() => setWorkNewClient(true)}>Новый клиент</button></div>{workNewClient ? <><label>Имя клиента<input name="newWorkName" required placeholder="Имя и фамилия" /></label><label>Телефон<input name="newWorkPhone" placeholder="Телефон" /></label><div className="form-two"><label>Марка<input name="newWorkBrand" required placeholder="BMW" /></label><label>Модель<input name="newWorkModel" required placeholder="M4 Competition" /></label></div><label>Госномер<input name="newWorkPlate" required placeholder="А 123 ВС 31" /></label></> : <><label>Клиент<select name="workClientId" required value={workClientId} onChange={e => setWorkClientId(Number(e.target.value))}>{clients.map((client: Client) => <option value={client.id} key={client.id}>{client.name}</option>)}</select></label><label>Автомобиль<select name="workCarId" required value={workCarId || workCars[0]?.id || ""} onChange={e => setWorkCarId(Number(e.target.value))}>{workCars.map((car: Car) => <option value={car.id} key={car.id}>{car.brand} {car.model} ({car.plate})</option>)}</select></label></>}<div className="form-two"><label>Дата<input name="workDate" type="date" required defaultValue={todayISO()} /></label><label>Время<input name="workTime" type="time" required defaultValue="12:00" /></label></div><div className="service-selector"><div className="category-tabs">{serviceCategories.map((cat, i) => <button type="button" key={cat.name} className={i === serviceCategory ? "active" : ""} onClick={() => setServiceCategory(i)}>{cat.name}</button>)}</div><div className="service-selection-summary">Выбрано услуг: <strong>{Object.keys(workPrices as Record<string, string>).length}</strong> · можно выбрать в разных категориях</div><div className="service-finance"><div><span>Оборот</span><strong>{money(Object.values(workPrices as Record<string, string>).reduce((sum, value) => sum + (Number(String(value).replace(/[^0-9]/g, "")) || 0), 0))}</strong></div><div><span>Расходы</span><strong>{money(Object.values(workCosts as Record<string, string>).reduce((sum, value) => sum + (Number(String(value).replace(/[^0-9]/g, "")) || 0), 0))}</strong></div><div><span>Чистая прибыль</span><strong>{money(Object.values(workPrices as Record<string, string>).reduce((sum, value) => sum + (Number(String(value).replace(/[^0-9]/g, "")) || 0), 0) - Object.values(workCosts as Record<string, string>).reduce((sum, value) => sum + (Number(String(value).replace(/[^0-9]/g, "")) || 0), 0))}</strong></div></div><div className="service-options">{serviceCategories[serviceCategory].items.map(item => { const serviceKey = `${serviceCategories[serviceCategory].name}::${item}`; const selectedService = Object.prototype.hasOwnProperty.call(workPrices, serviceKey); return <label className={`service-option ${selectedService ? "selected" : ""}`} key={item}><input type="checkbox" checked={selectedService} onChange={e => setWorkPrices((current: Record<string, string>) => { const next = { ...current }; if (e.target.checked) next[serviceKey] = next[serviceKey] || ""; else delete next[serviceKey]; return next; })} /><span>{item}</span>{item === "Свой вариант" && <input className="custom-service-name" onClick={e => e.stopPropagation()} value={customServiceNames[serviceCategories[serviceCategory].name] || ""} onChange={e => setCustomServiceNames((current: Record<string, string>) => ({ ...current, [serviceCategories[serviceCategory].name]: e.target.value }))} placeholder="Название" />}{item !== "Свой вариант" && <span className="service-spacer" />}<input onClick={e => e.stopPropagation()} value={workPrices[serviceKey] || ""} onChange={e => setWorkPrices((current: Record<string, string>) => ({ ...current, [serviceKey]: e.target.value }))} placeholder="Цена" inputMode="numeric" /><small>₽</small><input className="service-cost-input" onClick={e => e.stopPropagation()} value={workCosts[serviceKey] || ""} onChange={e => setWorkCosts((current: Record<string, string>) => ({ ...current, [serviceKey]: e.target.value }))} placeholder="Расходы" inputMode="numeric" /><small>₽</small></label>; })}</div></div><label>Статус выполнения<select name="status" defaultValue="Запланировано">{statuses.map(status => <option key={status}>{status}</option>)}</select></label><label>Заметка<textarea name="note" rows={2} placeholder="Комментарий по работе, материалы, рекомендации..." /></label><DamageMap marks={damageMarks} setMarks={setDamageMarks} activeType={damageType} setActiveType={setDamageType} /><button className="primary-btn full" type="submit">Сохранить запись <ChevronRight size={17} /></button></form>}{modal === "appointment" && <form onSubmit={addAppointment}><label>Дата<input name="date" type="date" required defaultValue={todayISO()} /></label><label>Время<input name="time" type="time" required defaultValue="10:00" /></label><div className="appointment-mode"><button type="button" className={!appointmentNewClient ? "active" : ""} onClick={() => setAppointmentNewClient(false)}>Клиент из базы</button><button type="button" className={appointmentNewClient ? "active" : ""} onClick={() => setAppointmentNewClient(true)}>Новый клиент</button></div>{appointmentNewClient ? <><label>Имя клиента<input name="newName" required placeholder="Имя и фамилия" /></label><label>Телефон<input name="newPhone" placeholder="Телефон" /></label><div className="form-two"><label>Марка<input name="newBrand" required placeholder="BMW" /></label><label>Модель<input name="newModel" required placeholder="M4 Competition" /></label></div><label>Госномер<input name="newPlate" required placeholder="А 123 ВС 31" /></label></> : <><label>Клиент<select name="clientId" required value={appointmentClientId} onChange={e => setAppointmentClientId(Number(e.target.value))}>{clients.map((client: Client) => <option value={client.id} key={client.id}>{client.name}</option>)}</select></label><label>Автомобиль<select name="carId" required value={appointmentCarId || appointmentCars[0]?.id || ""} onChange={e => setAppointmentCarId(Number(e.target.value))}>{appointmentCars.map((car: Car) => <option value={car.id} key={car.id}>{car.brand} {car.model} ({car.plate})</option>)}</select></label></>}<div className="service-selector"><div className="category-tabs">{serviceCategories.map((cat, i) => <button type="button" key={cat.name} className={i === serviceCategory ? "active" : ""} onClick={() => setServiceCategory(i)}>{cat.name}</button>)}</div><div className="service-selection-summary">Выбрано услуг: <strong>{Object.keys(appointmentServicePrices as Record<string, string>).length}</strong> · можно выбрать в разных категориях</div><div className="service-finance"><div><span>Оборот</span><strong>{money(Object.values(appointmentServicePrices as Record<string, string>).reduce((sum, value) => sum + (Number(String(value).replace(/[^0-9]/g, "")) || 0), 0))}</strong></div><div><span>Расходы</span><strong>{money(Object.values(appointmentServiceCosts as Record<string, string>).reduce((sum, value) => sum + (Number(String(value).replace(/[^0-9]/g, "")) || 0), 0))}</strong></div><div><span>Чистая прибыль</span><strong>{money(Object.values(appointmentServicePrices as Record<string, string>).reduce((sum, value) => sum + (Number(String(value).replace(/[^0-9]/g, "")) || 0), 0) - Object.values(appointmentServiceCosts as Record<string, string>).reduce((sum, value) => sum + (Number(String(value).replace(/[^0-9]/g, "")) || 0), 0))}</strong></div></div><div className="service-options">{serviceCategories[serviceCategory].items.map(item => { const serviceKey = `${serviceCategories[serviceCategory].name}::${item}`; const selectedService = Object.prototype.hasOwnProperty.call(appointmentServicePrices, serviceKey); return <label className={`service-option ${selectedService ? "selected" : ""}`} key={item}><input type="checkbox" checked={selectedService} onChange={e => setAppointmentServicePrices((current: Record<string, string>) => { const next = { ...current }; if (e.target.checked) next[serviceKey] = next[serviceKey] || ""; else delete next[serviceKey]; return next; })} /><span>{item}</span>{item === "Свой вариант" && <input className="custom-service-name" onClick={e => e.stopPropagation()} value={appointmentCustomServiceNames[serviceCategories[serviceCategory].name] || ""} onChange={e => setAppointmentCustomServiceNames((current: Record<string, string>) => ({ ...current, [serviceCategories[serviceCategory].name]: e.target.value }))} placeholder="Название" />}{item !== "Свой вариант" && <span className="service-spacer" />}<input onClick={e => e.stopPropagation()} value={appointmentServicePrices[serviceKey] || ""} onChange={e => setAppointmentServicePrices((current: Record<string, string>) => ({ ...current, [serviceKey]: e.target.value }))} placeholder="Цена" inputMode="numeric" /><small>₽</small><input className="service-cost-input" onClick={e => e.stopPropagation()} value={appointmentServiceCosts[serviceKey] || ""} onChange={e => setAppointmentServiceCosts((current: Record<string, string>) => ({ ...current, [serviceKey]: e.target.value }))} placeholder="Расходы" inputMode="numeric" /><small>₽</small></label>; })}</div></div><label>Комментарий<textarea name="note" rows={2} placeholder="Дополнительная информация" /></label><button className="primary-btn full" type="submit">Добавить запись <ChevronRight size={17} /></button></form>}</div></div>;
}
