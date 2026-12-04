import { windowStickerPath, type RewardNews } from "./api";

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

export function rewardMessages(rewards: RewardNews | undefined, organizationId: string): ChatMessage[] {
	if (!rewards) return [];
	return [
		...rewards.missions.map((mission) =>
			chatMessage("nourishare", `Mission finished: ${mission.title}. +${mission.points} points.`, { tone: "points" }),
		),
		...rewards.badges.map((badge) =>
			chatMessage(
				"nourishare",
				badge.id === "zero_waste_partner"
					? `New badge: ${badge.name}. Your window sticker is ready to print.`
					: `New badge: ${badge.name}.`,
				{
					tone: "points",
					links:
						badge.id === "zero_waste_partner"
							? [{ href: windowStickerPath(organizationId), label: "Print window sticker" }]
							: undefined,
				},
			),
		),
	];
}
