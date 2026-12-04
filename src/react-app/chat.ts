export type ChatMessage = {
	id: string;
	from: "kitchen" | "nourishare";
	text: string;
	photo?: string;
	tone?: "claim" | "points";
	links?: { href: string; label: string }[];
};

let messageCount = 0;

export function chatMessage(from: ChatMessage["from"], text: string, extra: Partial<ChatMessage> = {}): ChatMessage {
	messageCount += 1;
	return { id: `msg-${Date.now()}-${messageCount}`, from, text, ...extra };
}
