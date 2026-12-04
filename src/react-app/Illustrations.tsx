import type { ReactNode } from "react";

const INK = "#343B35";
const FOREST = "#315C45";
const CREAM = "#F5F1E7";
const GOLD = "#E7B875";
const SAGE = "#A8B99A";
const CARD = "#FFFDF8";
const LINE = "#E3DCCB";
const TAPE = "#F3E2BD";

function Frame({ children }: { children: ReactNode }) {
	return (
		<svg
			className="illustration"
			viewBox="0 0 240 160"
			aria-hidden="true"
			focusable="false"
			fill="none"
			stroke={INK}
			strokeWidth={3}
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<ellipse cx="120" cy="146" rx="100" ry="8" fill={LINE} stroke="none" />
			{children}
		</svg>
	);
}

export function KitchenWelcome() {
	return (
		<Frame>
			<circle cx="196" cy="34" r="14" fill={GOLD} stroke="none" />
			<rect x="50" y="56" width="140" height="88" rx="6" fill={CARD} />
			<path d="M44 40h152l-6 26H50z" fill={FOREST} />
			<path d="M76 40l-4 26M108 40l-2 26M134 40l2 26M166 40l4 26" stroke={CREAM} />
			<path d="M44 40h152" />
			<rect x="64" y="80" width="56" height="40" rx="6" fill={CREAM} />
			<path d="M74 98h36a18 18 0 0 1-36 0z" fill={SAGE} />
			<path d="M80 92c0-6 6-6 6-12M92 90c0-6 6-6 6-12" strokeWidth={2.5} />
			<rect x="134" y="80" width="40" height="64" rx="6" fill={SAGE} />
			<circle cx="164" cy="114" r="2.5" fill={INK} stroke="none" />
			<rect x="58" y="126" width="62" height="16" rx="3" fill={TAPE} stroke="none" transform="rotate(-3 89 134)" />
		</Frame>
	);
}

export function KitchenDetails() {
	return (
		<Frame>
			<path d="M24 132c40-14 70 6 110-6s60-10 82-4" stroke={LINE} strokeWidth={8} />
			<rect x="40" y="70" width="70" height="62" rx="6" fill={CARD} />
			<path d="M36 58h78l-4 14H40z" fill={FOREST} />
			<rect x="64" y="96" width="22" height="36" rx="4" fill={SAGE} />
			<rect x="88" y="116" width="26" height="20" rx="4" fill={TAPE} />
			<path d="M88 124h26" strokeWidth={2.5} />
			<path d="M150 104c-14-16-20-26-20-36a20 20 0 0 1 40 0c0 10-6 20-20 36z" fill={FOREST} />
			<circle cx="150" cy="68" r="7" fill={CREAM} />
			<circle cx="196" cy="62" r="22" fill={GOLD} />
			<path d="M196 48v14l9 6" />
		</Frame>
	);
}

export function InviteStaff() {
	return (
		<Frame>
			<circle cx="58" cy="62" r="14" fill={GOLD} />
			<path d="M34 140v-26a24 24 0 0 1 48 0v26z" fill={FOREST} />
			<circle cx="104" cy="74" r="12" fill={TAPE} />
			<path d="M84 140v-20a20 20 0 0 1 40 0v20z" fill={SAGE} />
			<rect x="146" y="30" width="64" height="112" rx="12" fill={CARD} />
			<rect x="156" y="48" width="44" height="44" rx="4" fill={CREAM} strokeWidth={2.5} />
			<g fill={INK} stroke="none">
				<rect x="161" y="53" width="11" height="11" rx="1" />
				<rect x="184" y="53" width="11" height="11" rx="1" />
				<rect x="161" y="76" width="11" height="11" rx="1" />
				<rect x="178" y="70" width="5" height="5" />
				<rect x="186" y="78" width="5" height="5" />
				<rect x="178" y="82" width="5" height="5" />
				<rect x="190" y="70" width="5" height="5" />
			</g>
			<rect x="160" y="104" width="36" height="14" rx="7" fill={FOREST} stroke="none" />
			<path d="M128 70c8-8 14-8 20-6" strokeDasharray="2 7" />
		</Frame>
	);
}

export function ShelterWelcome() {
	return (
		<Frame>
			<path d="M40 76l64-46 64 46" fill={FOREST} />
			<rect x="52" y="72" width="104" height="72" rx="6" fill={CARD} />
			<path d="M40 76l64-46 64 46" />
			<rect x="92" y="104" width="26" height="40" rx="4" fill={SAGE} />
			<path
				d="M78 98c-10-7-14-12-14-17a7 7 0 0 1 14-2 7 7 0 0 1 14 2c0 5-4 10-14 17z"
				fill={GOLD}
				transform="translate(-4 10)"
			/>
			<rect x="128" y="88" width="18" height="18" rx="3" fill={CREAM} />
			<path d="M176 144l-6-48h44l-6 48z" fill={TAPE} />
			<path d="M180 96c0-12 8-20 12-20s12 8 12 20" fill={GOLD} />
			<path d="M186 84c2 3 2 6 0 9M198 84c-2 3-2 6 0 9" strokeWidth={2.5} />
		</Frame>
	);
}

export function ShelterDetails() {
	return (
		<Frame>
			<rect x="62" y="24" width="76" height="120" rx="10" fill={CARD} />
			<path d="M62 62h76" />
			<path d="M72 36v14M72 74v20" />
			<path d="M138 24l44 12v100l-44 8" fill={CREAM} />
			<path d="M150 64h22M150 92h22" stroke={LINE} strokeWidth={4} />
			<rect x="80" y="78" width="22" height="16" rx="3" fill={TAPE} />
			<rect x="106" y="72" width="22" height="22" rx="11" fill={SAGE} />
			<path d="M76 98h56" />
			<rect x="82" y="108" width="40" height="18" rx="4" fill={GOLD} />
			<path d="M76 130h56" />
			<circle cx="202" cy="44" r="10" fill={SAGE} stroke="none" />
			<path d="M194 120l12-12M200 130l10-10" stroke={SAGE} />
		</Frame>
	);
}
