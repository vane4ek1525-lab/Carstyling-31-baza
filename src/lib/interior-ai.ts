import { generateText } from "ai";
import { transformersJS } from "@browser-ai/transformers-js";

type ProgressHandler = (message: string) => void;

let localModel: ReturnType<typeof transformersJS> | null = null;

function getLocalModel() {
  if (!localModel) {
    // iOS Safari exposes navigator.gpu on some versions, but that does not
    // guarantee that the bundled ONNX Runtime WebGPU backend can initialise.
    // Keep iOS on the default WASM backend; use WebGPU only on other browsers
    // where the API is exposed.
    const userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "";
    const isIOS = /iPad|iPhone|iPod/i.test(userAgent)
      || (typeof navigator !== "undefined" && navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const hasWebGpu = !isIOS && typeof navigator !== "undefined" && "gpu" in navigator;
    const worker = new Worker(new URL("../workers/interior-ai.worker.ts", import.meta.url), { type: "module" });
    localModel = transformersJS("HuggingFaceTB/SmolVLM-256M-Instruct", {
      isVisionModel: true,
      ...(hasWebGpu ? { device: "webgpu" as const } : {}),
      worker,
    });
  }
  return localModel;
}

function parseDetectedItems(raw: string): string[] {
  const cleaned = raw.replace(/```(?:json)?/gi, "").trim();
  const arrayMatch = cleaned.match(/\[[\s\S]*?\]/);
  if (arrayMatch) {
    try {
      const value: unknown = JSON.parse(arrayMatch[0]);
      if (Array.isArray(value)) {
        return value.filter((item): item is string => typeof item === "string")
          .map(item => item.trim()).filter(Boolean);
      }
    } catch { /* Continue with line-based parsing. */ }
  }
  return cleaned.split(/\r?\n/)
    .map(line => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").replace(/^[\"'“”]+|[\"'“”]+$/g, "").trim())
    .filter(line => line.length > 1 && line.length < 70 && !/^(?:вот|на фото|список|предметы|я вижу|видно)/i.test(line));
}

export async function recognizeInteriorPhotos(photos: string[], onProgress: ProgressHandler = () => undefined): Promise<string[]> {
  if (!photos.length) return [];
  const model = getLocalModel();
  const availability = await model.availability();
  if (availability === "unavailable") throw new Error("Этот браузер не поддерживает локальную модель ИИ.");
  if (availability === "downloadable") {
    onProgress("Загружаем модель ИИ на устройство. Это потребуется только при первом запуске…");
    await model.createSessionWithProgress((progress: number) => {
      onProgress(`Загрузка модели: ${Math.round(progress * 100)}%`);
    });
  }

  const results: string[] = [];
  for (let index = 0; index < photos.length; index += 1) {
    onProgress(`Анализ фотографии ${index + 1} из ${photos.length}…`);
    const response = await generateText({
      model,
      messages: [{
        role: "user",
        content: [
          {
            type: "text",
            text: "Ты помощник по приёмке автомобиля. Осмотри фотографию салона и перечисли только отдельные личные вещи и предметы, которые действительно видны и могут принадлежать владельцу или пассажирам: например очки, бутылка, зонт, сумка, детское кресло, документы, зарядка, игрушка. Не перечисляй штатные части автомобиля: сиденья, руль, панели, коврики, ремни, подголовники. Не угадывай скрытые предметы и не выдумывай. Верни только JSON-массив коротких названий предметов на русском языке. Если личных вещей не видно, верни [].",
          },
          { type: "image", image: photos[index] },
        ],
      }],
      temperature: 0.1,
      maxOutputTokens: 140,
    });
    results.push(...parseDetectedItems(response.text));
  }

  const unique = new Map<string, string>();
  results.forEach(item => {
    const key = item.toLocaleLowerCase("ru-RU").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (key && !unique.has(key)) unique.set(key, item);
  });
  return [...unique.values()];
}
