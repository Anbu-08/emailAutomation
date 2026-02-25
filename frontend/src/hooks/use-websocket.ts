import { useEffect, useRef, useState, useCallback } from "react";
import { useAuthStore } from "@/stores/auth-store";

export interface WebSocketMessage {
  type: string;
  [key: string]: any;
}

export function useWebsocket() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const user = useAuthStore((s) => s.user);
  const socketRef = useRef<WebSocket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [lastMessage, setLastMessage] = useState<WebSocketMessage | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | undefined>(undefined);

  const connect = useCallback(() => {
    if (!accessToken || socketRef.current?.readyState === WebSocket.OPEN) return;

    // Use current location to determine WS protocol (ws or wss)
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    // Force backend port if on localhost to avoid connecting to frontend port 3000
    let host = process.env.NEXT_PUBLIC_API_URL
      ? process.env.NEXT_PUBLIC_API_URL.replace(/^http/, "ws")
      : `${protocol}//${window.location.hostname}:8000`;

    // If NEXT_PUBLIC_API_URL was just "/api", make it absolute
    if (host.startsWith("ws:///") || host.startsWith("wss:///")) {
      host = `${protocol}//${window.location.hostname}:8000/api`;
    }

    const wsUrl = `${host}/api/ws/${accessToken}`;

    console.log("Connecting to WebSocket:", wsUrl);

    const ws = new WebSocket(wsUrl);
    socketRef.current = ws;

    ws.onopen = () => {
      console.log("WebSocket connected");
      setIsConnected(true);
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = undefined;
      }
    };

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        console.log("WebSocket message received:", message);
        setLastMessage(message);
      } catch (error) {
        console.error("Failed to parse WebSocket message:", error);
      }
    };

    ws.onclose = () => {
      console.log("WebSocket disconnected");
      setIsConnected(false);
      socketRef.current = null;

      // Reconnect after 5 seconds
      if (accessToken) {
        reconnectTimeoutRef.current = setTimeout(() => {
          console.log("Attempting to reconnect WebSocket...");
          connect();
        }, 5000);
      }
    };

    ws.onerror = (error) => {
      console.error("WebSocket error:", error);
      ws.close();
    };
  }, [accessToken]);

  useEffect(() => {
    if (accessToken) {
      connect();
    } else {
      socketRef.current?.close();
    }

    return () => {
      socketRef.current?.close();
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
    };
  }, [accessToken, connect]);

  return { isConnected, lastMessage };
}
