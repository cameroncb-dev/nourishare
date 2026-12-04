import mockSamples from "./ai-samples.json";
import spanishSample from "./ai-sample-es.json";
import summarySample from "./ai-sample-summary.json";

/**
 * Cloudflare-hosted, accepts images, supports json_schema output, and is a
 * 4B-active mixture of experts, so it answers well inside the 8 second budget.
 */
export const VISION_MODEL = "@cf/google/gemma-4-26b-a4b-it";
export const MOCK_MODEL = "mock";
export const AI_TIMEOUT_MS = 8000;

export const TOP_ALLERGENS = [
	"milk",
	"eggs",
	"fish",
	"shellfish",
	"tree nuts",
	"peanuts",
	"wheat",
	"soybeans",
	"sesame",
] as const;

export type Allergen = (typeof TOP_ALLERGENS)[number];

export type VisionDraft = {
	dish: string;
	servings: number;
	allergens: Allergen[];
	hot: boolean;
	pick_up_within_minutes: number;
};

/**
 * Workers AI compiles this with xgrammar, which rejects keywords it can't enforce
 * (uniqueItems, minimum/maximum, minLength, pattern, format, and similar). Keep to type, properties,
 * required, items, enum, additionalProperties, and description; validateDraft enforces the rest.
 */
const DRAFT_SCHEMA = {
	type: "object",
	additionalProperties: false,
	properties: {
		dish: { type: "string", description: "Short, plain dish name in sentence case, under 60 characters." },
		servings: { type: "integer", description: "How many people it feeds, from 1 to 500." },
		allergens: {
			type: "array",
			items: { type: "string", enum: [...TOP_ALLERGENS] },
			description: "Each allergen at most once.",
		},
		hot: { type: "boolean", description: "True if the food is served hot." },
		pick_up_within_minutes: {
			type: "integer",
			description: "How soon it should be picked up to stay safe and good to eat, from 15 to 480 minutes.",
		},
	},
	required: ["dish", "servings", "allergens", "hot", "pick_up_within_minutes"],
} as const;

const SYSTEM_PROMPT = `You help restaurants share leftover food with shelters.
Look at the photo and any note from the kitchen. Reply with JSON only, matching the schema.
- dish: what the food is, in plain words.
- servings: a fair estimate of how many people it feeds.
- allergens: only from this list, and only ones the food likely contains: ${TOP_ALLERGENS.join(", ")}.
- hot: true for hot cooked meals, false for cold, raw, or baked goods.
- pick_up_within_minutes: hot meals usually 60 to 120, bakery and produce 120 to 300.`;

/** Rounds a model's number into range; the schema can't carry the bounds. */
function clampInteger(value: unknown, min: number, max: number): number | null {
	if (typeof value !== "number" || !Number.isFinite(value)) return null;
	return Math.min(max, Math.max(min, Math.round(value)));
}

/** Strict check of anything that claims to be a draft. Returns null unless every field is valid. */
export function validateDraft(value: unknown): VisionDraft | null {
	if (!value || typeof value !== "object" || Array.isArray(value)) return null;
	const record = value as Record<string, unknown>;
	const allowedKeys = new Set(Object.keys(DRAFT_SCHEMA.properties));
	if (Object.keys(record).some((key) => !allowedKeys.has(key))) return null;

	const dish = typeof record.dish === "string" ? record.dish.trim().replace(/\s+/g, " ") : "";
	if (dish.length < 2 || dish.length > 80) return null;

	const servings = clampInteger(record.servings, 1, 500);
	const minutes = clampInteger(record.pick_up_within_minutes, 15, 480);
	const { hot } = record;
	if (servings === null || minutes === null) return null;
	if (typeof hot !== "boolean") return null;

	if (!Array.isArray(record.allergens)) return null;
	const allergens: Allergen[] = [];
	for (const item of record.allergens) {
		if (typeof item !== "string") return null;
		const normalized = item.trim().toLowerCase();
		if (!(TOP_ALLERGENS as readonly string[]).includes(normalized)) return null;
		if (!allergens.includes(normalized as Allergen)) allergens.push(normalized as Allergen);
	}

	return { dish, servings, allergens, hot, pick_up_within_minutes: minutes };
}

/** Model output may arrive as an object or as a JSON string, sometimes inside a code fence. */
export function parseModelContent(content: unknown): VisionDraft | null {
	if (typeof content !== "string") return validateDraft(content);
	const trimmed = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
	try {
		return validateDraft(JSON.parse(trimmed) as unknown);
	} catch {
		return null;
	}
}

type MockSample = { keywords: string[]; content: string };

function mockDraft(hash: string, description: string): VisionDraft | null {
	const samples = mockSamples as MockSample[];
	const text = description.toLowerCase();
	const matched = samples.find((sample) => sample.keywords.some((keyword) => text.includes(keyword)));
	const sample = matched ?? samples[Number.parseInt(hash.slice(0, 8), 16) % samples.length];
	return parseModelContent(sample.content);
}

function withTimeout<T>(work: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
	const controller = new AbortController();
	let timer: number | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			controller.abort();
			reject(new Error("Workers AI timed out"));
		}, ms);
	});
	return Promise.race([work(controller.signal), timeout]).finally(() => {
		if (timer !== undefined) clearTimeout(timer);
	});
}

function toBase64(bytes: ArrayBuffer): string {
	const view = new Uint8Array(bytes);
	let binary = "";
	for (let index = 0; index < view.length; index += 0x8000) {
		binary += String.fromCharCode(...view.subarray(index, index + 0x8000));
	}
	return btoa(binary);
}

/**
 * Any MOCK_AI value other than "false" keeps Workers AI untouched. Local dev started without
 * REAL_AI=1 is always mock, whatever MOCK_AI says.
 */
export function isMockAi(env: Env): boolean {
	if (!__ALLOW_REAL_AI__) return true;
	return String(env.MOCK_AI ?? "true") !== "false";
}

/** Every model call goes through here, so mock mode can never make a real call. */
function realAi(env: Env): Ai {
	if (isMockAi(env)) throw new Error("MOCK_AI is on; Workers AI is not called");
	return env.AI;
}

/**
 * Cloudflare-hosted translation model. It is the catalog's dedicated translation model
 * that covers English to Spanish, and short label lines need no chat prompt.
 */
export const TRANSLATION_MODEL = "@cf/meta/m2m100-1.2b";

type SpanishSample = { phrases: Record<string, string>; allergens: Record<string, string> };

function mockSpanish(text: string): string {
	const sample = spanishSample as SpanishSample;
	const exact = sample.phrases[text];
	if (exact) return exact;
	const contains = /^Contains (.+)\.$/.exec(text);
	if (contains) {
		const names = contains[1].split(", ").map((name) => sample.allergens[name] ?? name);
		return `Contiene ${names.join(", ")}.`;
	}
	return text;
}

/**
 * Translates each string from English. Returns null when anything fails or the whole
 * job takes longer than the timeout, so the caller can fall back to English.
 * MOCK_AI uses a saved Spanish sample.
 */
export async function translateStrings(
	env: Env,
	strings: Record<string, string>,
	targetLang: "es",
): Promise<Record<string, string> | null> {
	const entries = Object.entries(strings);
	if (isMockAi(env)) {
		if (String(env.MOCK_AI) === "fail") return null;
		return Object.fromEntries(entries.map(([key, text]) => [key, mockSpanish(text)]));
	}
	try {
		const translated = await withTimeout(
			(signal) =>
				Promise.all(
					entries.map(async ([key, text]) => {
						const output = await realAi(env).run(
							TRANSLATION_MODEL,
							{ text, source_lang: "en", target_lang: targetLang },
							{ signal },
						);
						const value = "translated_text" in output ? output.translated_text?.trim() : undefined;
						if (!value) throw new Error(`No translation for ${key}`);
						return [key, value] as const;
					}),
				),
			AI_TIMEOUT_MS,
		);
		return Object.fromEntries(translated);
	} catch (error) {
		console.error("Label translation failed", error);
		return null;
	}
}

export type DraftInput = {
	hash: string;
	description: string;
	photo: { bytes: ArrayBuffer; type: string } | null;
};

/**
 * Returns a validated draft, or null when the model fails, times out, or returns anything invalid.
 * MOCK_AI=true uses saved sample responses. For testing the fallback, MOCK_AI=fail returns
 * an unusable answer and MOCK_AI=slow takes longer than the timeout.
 */
export async function draftFromPhoto(env: Env, input: DraftInput): Promise<VisionDraft | null> {
	const mode = String(env.MOCK_AI ?? "true");
	if (isMockAi(env)) {
		const delay = mode === "slow" ? AI_TIMEOUT_MS + 2000 : 700;
		try {
			return await withTimeout(async () => {
				await new Promise((resolve) => setTimeout(resolve, delay));
				return mode === "fail" ? parseModelContent("Sorry, I can't tell.") : mockDraft(input.hash, input.description);
			}, AI_TIMEOUT_MS);
		} catch (error) {
			console.error("Mock vision draft failed", error);
			return null;
		}
	}

	const note = input.description ? `Note from the kitchen: ${input.description}` : "No note from the kitchen.";
	const userContent: ChatCompletionContentPart[] = [{ type: "text", text: note }];
	if (input.photo) {
		const base64 = toBase64(input.photo.bytes);
		userContent.push({ type: "image_url", image_url: { url: `data:${input.photo.type};base64,${base64}` } });
	}

	try {
		const output = await withTimeout(
			(signal) =>
				realAi(env).run(
					VISION_MODEL,
					{
						messages: [
							{ role: "system", content: SYSTEM_PROMPT },
							{ role: "user", content: userContent },
						],
						response_format: {
							type: "json_schema",
							json_schema: { name: "listing_draft", schema: DRAFT_SCHEMA, strict: true },
						},
						chat_template_kwargs: { enable_thinking: false },
						temperature: 0.2,
						max_completion_tokens: 400,
					},
					{ signal },
				),
			AI_TIMEOUT_MS,
		);
		return parseModelContent(output.choices?.[0]?.message?.content);
	} catch (error) {
		console.error("Vision draft failed", error);
		return null;
	}
}

export function activeModel(env: Env): string {
	return isMockAi(env) ? MOCK_MODEL : VISION_MODEL;
}

/**
 * Cloudflare-hosted IBM Granite 4.0 H Micro: a small instruct model with no reasoning step,
 * so one sentence comes back fast, and it is the lowest-priced text model in the catalog.
 */
export const SUMMARY_MODEL = "@cf/ibm-granite/granite-4.0-h-micro";

export type SummaryFacts = {
	name: string;
	month: string;
	inProgress: boolean;
	donations: number;
	pickedUp: number;
	pounds: number;
	meals: number;
	onTimeRate: number | null;
};

function fillTemplate(template: string, facts: SummaryFacts): string {
	const values: Record<string, string> = {
		name: facts.name,
		month: facts.month,
		donations: String(facts.donations),
		pounds: String(facts.pounds),
		meals: String(facts.meals),
		onTime: facts.onTimeRate === null ? "none" : `${facts.onTimeRate}%`,
	};
	return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

/** One plain sentence, no quotes or markdown, or null if the model didn't give one. */
export function cleanSummary(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const text = value
		.replace(/[*_#`"“”]/g, "")
		.replace(/\s+/g, " ")
		.trim();
	const sentence = /^.*?[.!](?=\s|$)/.exec(text)?.[0] ?? text;
	if (sentence.length < 20 || sentence.length > 260) return null;
	return /[.!]$/.test(sentence) ? sentence : `${sentence}.`;
}

/**
 * Writes the donor's one-sentence monthly summary from the numbers. Returns null on failure
 * or after the timeout. MOCK_AI uses a saved sample sentence filled in with the numbers.
 */
export async function summarizeMonth(env: Env, facts: SummaryFacts): Promise<string | null> {
	if (isMockAi(env)) {
		if (String(env.MOCK_AI) === "fail") return null;
		const sample = summarySample as { finished: string; inProgress: string };
		return fillTemplate(facts.inProgress ? sample.inProgress : sample.finished, facts);
	}
	const numbers = [
		`Kitchen: ${facts.name}`,
		`Month: ${facts.month}${facts.inProgress ? " (still in progress)" : ""}`,
		`Dishes shared: ${facts.donations}`,
		`Pickups completed: ${facts.pickedUp}`,
		`Food picked up: about ${facts.pounds} pounds`,
		`Meals: about ${facts.meals}`,
		`On-time pickup rate: ${facts.onTimeRate === null ? "no pickups yet" : `${facts.onTimeRate}%`}`,
	].join("\n");
	try {
		const output = await withTimeout(
			(signal) =>
				realAi(env).run(
					SUMMARY_MODEL,
					{
						messages: [
							{
								role: "system",
								content:
									"You write one warm, plain sentence for a restaurant about the leftover food it shared with shelters this month. Use only the numbers given. Under 35 words. No emoji, no quotes, no guilt, no exclamation marks.",
							},
							{ role: "user", content: numbers },
						],
						max_tokens: 90,
						temperature: 0.4,
					},
					{ signal },
				),
			AI_TIMEOUT_MS,
		);
		const response = (output as { response?: unknown; choices?: { message?: { content?: unknown } }[] }) ?? {};
		return cleanSummary(response.response ?? response.choices?.[0]?.message?.content);
	} catch (error) {
		console.error("Impact summary failed", error);
		return null;
	}
}
