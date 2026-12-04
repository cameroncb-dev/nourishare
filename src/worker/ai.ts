import mockSamples from "./ai-samples.json";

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

const DRAFT_SCHEMA = {
	type: "object",
	additionalProperties: false,
	properties: {
		dish: { type: "string", description: "Short, plain dish name in sentence case, under 60 characters." },
		servings: { type: "integer", minimum: 1, maximum: 500 },
		allergens: {
			type: "array",
			items: { type: "string", enum: [...TOP_ALLERGENS] },
			uniqueItems: true,
		},
		hot: { type: "boolean", description: "True if the food is served hot." },
		pick_up_within_minutes: {
			type: "integer",
			minimum: 15,
			maximum: 480,
			description: "How soon it should be picked up to stay safe and good to eat.",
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

/** Strict check of anything that claims to be a draft. Returns null unless every field is valid. */
export function validateDraft(value: unknown): VisionDraft | null {
	if (!value || typeof value !== "object" || Array.isArray(value)) return null;
	const record = value as Record<string, unknown>;
	const allowedKeys = new Set(Object.keys(DRAFT_SCHEMA.properties));
	if (Object.keys(record).some((key) => !allowedKeys.has(key))) return null;

	const dish = typeof record.dish === "string" ? record.dish.trim().replace(/\s+/g, " ") : "";
	if (dish.length < 2 || dish.length > 80) return null;

	const { servings, hot, pick_up_within_minutes: minutes } = record;
	if (typeof servings !== "number" || !Number.isInteger(servings) || servings < 1 || servings > 500) return null;
	if (typeof hot !== "boolean") return null;
	if (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes < 15 || minutes > 480) return null;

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
			reject(new Error("Vision model timed out"));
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
	if (mode === "true" || mode === "fail" || mode === "slow") {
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
				env.AI.run(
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
	const mode = String(env.MOCK_AI ?? "true");
	return mode === "true" || mode === "fail" || mode === "slow" ? MOCK_MODEL : VISION_MODEL;
}
