import { useEffect, useRef, useState } from "react";
import type { LiveEvent } from "./api";

export type LiveStatus = "connecting" | "live" | "offline";

const PING_MS = 25_000;

/**
 * Holds one WebSocket to the live room and reconnects with backoff.
 * `onConnected` runs after every (re)connect so the screen can catch up on anything it missed.
 */
export function useLiveRoom(onEvent: (event: LiveEvent) => void, onConnected: () => void): LiveStatus {
	const [status, setStatus] = useState<LiveStatus>("connecting");
	const handlers = useRef({ onEvent, onConnected });
	useEffect(() => {
		handlers.current = { onEvent, onConnected };
	});

	useEffect(() => {
		let socket: WebSocket | null = null;
		let retry = 0;
		let retryTimer: number | undefined;
		let pingTimer: number | undefined;
		let stopped = false;
		let hasConnected = false;

		function connect() {
			const scheme = window.location.protocol === "https:" ? "wss" : "ws";
			socket = new WebSocket(`${scheme}://${window.location.host}/api/live`);
			setStatus("connecting");
			socket.onopen = () => {
				retry = 0;
				setStatus("live");
				if (hasConnected) handlers.current.onConnected();
				hasConnected = true;
				pingTimer = window.setInterval(() => socket?.send("ping"), PING_MS);
			};
			socket.onmessage = (message) => {
				if (typeof message.data !== "string" || message.data === "pong") return;
				try {
					handlers.current.onEvent(JSON.parse(message.data) as LiveEvent);
				} catch {
					// Ignore anything that isn't a live event.
				}
			};
			socket.onclose = () => {
				window.clearInterval(pingTimer);
				if (stopped) return;
				setStatus("offline");
				const delay = Math.min(1000 * 2 ** retry, 15_000);
				retry += 1;
				retryTimer = window.setTimeout(connect, delay);
			};
		}

		connect();
		return () => {
			stopped = true;
			window.clearTimeout(retryTimer);
			window.clearInterval(pingTimer);
			socket?.close(1000, "Leaving");
		};
	}, []);

	return status;
}
