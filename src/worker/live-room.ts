import { DurableObject } from "cloudflare:workers";
import type { LiveEvent, OrganizationKind } from "./types";

type Attachment = { organizationId: string; kind: OrganizationKind };

/** Tonight's live room. Every signed-in screen holds one hibernating WebSocket here. */
export class LiveRoom extends DurableObject<Env> {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		// Keepalive pings get answered without waking the object.
		ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
	}

	async fetch(request: Request): Promise<Response> {
		if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
			return new Response("Expected a WebSocket upgrade.", { status: 426 });
		}
		const organizationId = request.headers.get("x-organization-id");
		const kind = request.headers.get("x-organization-kind");
		if (!organizationId || (kind !== "donor" && kind !== "recipient")) {
			return new Response("Missing organization.", { status: 400 });
		}
		const { 0: client, 1: server } = new WebSocketPair();
		this.ctx.acceptWebSocket(server, [`org:${organizationId}`, `kind:${kind}`]);
		server.serializeAttachment({ organizationId, kind } satisfies Attachment);
		return new Response(null, { status: 101, webSocket: client });
	}

	broadcast(event: LiveEvent): number {
		const message = JSON.stringify(event);
		let sent = 0;
		for (const socket of this.ctx.getWebSockets()) {
			try {
				socket.send(message);
				sent += 1;
			} catch {
				// The socket is already closing; its close handler cleans up.
			}
		}
		return sent;
	}

	async webSocketMessage(): Promise<void> {
		// Clients only listen. Pings are handled by the auto response.
	}

	async webSocketClose(socket: WebSocket, code: number, reason: string): Promise<void> {
		try {
			if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
				socket.close(code, reason);
			} else {
				socket.close();
			}
		} catch {
			// The runtime already replied to the Close frame.
		}
	}

	async webSocketError(socket: WebSocket): Promise<void> {
		try {
			socket.close(1011, "Live room error");
		} catch {
			// Already closed.
		}
	}
}
