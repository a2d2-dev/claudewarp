import { useState, useEffect, useRef, useCallback } from 'react';
import { WebSocketMessage } from '@/types/terminal';

interface UseWebSocketOptions {
  onMessage?: (message: WebSocketMessage) => void;
  onConnect?: () => void;
  onDisconnect?: () => void;
}

export const useWebSocket = (options: UseWebSocketOptions = {}) => {
  const [isConnected, setIsConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isConnectingRef = useRef(false);
  const { onMessage, onConnect, onDisconnect } = options;

  const connect = useCallback(() => {
    // 防止重复连接
    if (isConnectingRef.current || wsRef.current?.readyState === WebSocket.OPEN) {
      return;
    }
    
    // 清除之前的重连定时器
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    
    isConnectingRef.current = true;
    
    try {
      const wsUrl = `ws://${window.location.host}/ws`;
      console.log('Creating WebSocket connection to:', wsUrl);
      const ws = new WebSocket(wsUrl);
      
      ws.onopen = () => {
        isConnectingRef.current = false;
        setIsConnected(true);
        onConnect?.();
        console.log('WebSocket connected to:', ws.url);
        console.log('WebSocket ready state:', ws.readyState);
      };
      
      ws.onmessage = (event) => {
        try {
          const data: WebSocketMessage = JSON.parse(event.data);
          onMessage?.(data);
        } catch (error) {
          console.error('Failed to parse WebSocket message:', error);
        }
      };
      
      ws.onclose = (event) => {
        isConnectingRef.current = false;
        setIsConnected(false);
        onDisconnect?.();
        // 只在异常关闭时记录详细信息
        if (event.code !== 1000 && event.code !== 1001) {
          console.log(`WebSocket unexpected close: code=${event.code}, reason='${event.reason}', wasClean=${event.wasClean}`);
          console.log('WebSocket will reconnect in 3 seconds...');
          reconnectTimeoutRef.current = setTimeout(() => {
            console.log('WebSocket attempting to reconnect...');
            connect();
          }, 3000);
        } else {
          console.log('WebSocket disconnected normally');
        }
      };
      
      ws.onerror = (error) => {
        isConnectingRef.current = false;
        console.error('WebSocket error:', error);
        console.error('WebSocket state when error occurred:', ws.readyState);
        console.error('WebSocket URL:', ws.url);
        setIsConnected(false);
      };

      wsRef.current = ws;
    } catch (error) {
      isConnectingRef.current = false;
      console.error('Failed to create WebSocket:', error);
      // 连接失败时也进行重试
      reconnectTimeoutRef.current = setTimeout(() => {
        connect();
      }, 3000);
    }
  }, [onMessage, onConnect, onDisconnect]);

  const disconnect = useCallback(() => {
    // 清除重连定时器
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    
    isConnectingRef.current = false;
    
    if (wsRef.current) {
      // 使用正常关闭代码
      wsRef.current.close(1000, 'Manual disconnect');
      wsRef.current = null;
    }
  }, []);

  const sendMessage = useCallback((message: any) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message));
    }
  }, []);

  useEffect(() => {
    connect();
    
    return () => {
      disconnect();
    };
  }, [connect, disconnect]);

  return {
    isConnected,
    connect,
    disconnect,
    sendMessage,
  };
};