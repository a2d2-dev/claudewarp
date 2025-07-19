package web

import (
	"bytes"
	"embed"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

//go:embed static
var staticFiles embed.FS

//go:embed static/dist
var reactFiles embed.FS

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return true // 允许所有来源，生产环境需要限制
	},
	// 设置缓冲区大小
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
	// 启用压缩
	EnableCompression: true,
}

// Message 表示Claude交互消息
type Message struct {
	Type      string    `json:"type"`      // "output", "input", "error"
	Content   string    `json:"content"`   // 消息内容
	Timestamp time.Time `json:"timestamp"` // 时间戳
}

// WebInput defines the structure for input coming from the web UI.
type WebInput struct {
	Content    string `json:"input"`
	AddNewline bool   `json:"add_newline"`
}

// ResizeInput 终端大小调整消息
type ResizeInput struct {
	Cols int `json:"cols"`
	Rows int `json:"rows"`
}

// ClientConnection 包装WebSocket连接和写锁
type ClientConnection struct {
	conn     *websocket.Conn
	writeMux sync.Mutex
}

// WriteMessage 安全地写入消息
func (c *ClientConnection) WriteMessage(messageType int, data []byte) error {
	c.writeMux.Lock()
	defer c.writeMux.Unlock()
	return c.conn.WriteMessage(messageType, data)
}

// Close 关闭连接
func (c *ClientConnection) Close() error {
	return c.conn.Close()
}

// Server Web服务器结构体
type Server struct {
	messages      []Message                  // 消息历史
	clients       map[*ClientConnection]bool // WebSocket客户端
	clientsMux    sync.RWMutex               // 客户端锁
	messagesMux   sync.RWMutex               // 消息锁
	inputChan     chan WebInput              // Web输入通道
	startupBuffer *bytes.Buffer              // 启动日志缓冲区
	onResize      func(cols, rows int)       // 终端大小变化回调
}

// NewServer 创建新的Web服务器实例
func NewServer(inputChan chan WebInput, startupBuffer *bytes.Buffer) *Server {
	return &Server{
		messages:      make([]Message, 0),
		clients:       make(map[*ClientConnection]bool),
		inputChan:     inputChan,
		startupBuffer: startupBuffer,
	}
}

// SetOnResize 设置终端大小变化回调
func (s *Server) SetOnResize(callback func(cols, rows int)) {
	s.onResize = callback
}

// Start 启动Web服务器
func (s *Server) Start(host string, port int) {
	http.HandleFunc("/", s.handleReactApp)
	http.HandleFunc("/static/", s.handleStatic)
	http.HandleFunc("/assets/", s.handleReactAssets)
	http.HandleFunc("/ws", s.handleWebSocket)
	http.HandleFunc("/api/messages", s.handleMessages)
	http.HandleFunc("/api/input", s.handleInputAPI)
	http.HandleFunc("/api/health", s.handleHealth)

	addr := fmt.Sprintf("%s:%d", host, port)
	log.Printf("🚀 Web服务器启动于 %s", addr)
	log.Printf("📱 React应用: http://%s", addr)
	if err := http.ListenAndServe(addr, nil); err != nil {
		log.Fatalf("无法启动Web服务器: %v", err)
	}
}

// handleReactApp 处理React应用
func (s *Server) handleReactApp(wr http.ResponseWriter, r *http.Request) {
	// 尝试从React构建目录读取文件
	path := strings.TrimPrefix(r.URL.Path, "/")
	if path == "" {
		path = "index.html"
	}

	// 首先尝试读取React构建的文件
	data, err := reactFiles.ReadFile("static/dist/" + path)
	if err == nil {
		// 设置正确的Content-Type
		contentType := getContentType(path)
		wr.Header().Set("Content-Type", contentType)
		wr.Write(data)
		return
	}

	// 如果React文件不存在，且请求的是HTML，返回index.html（SPA路由支持）
	if strings.HasSuffix(r.URL.Path, "/") || !strings.Contains(path, ".") {
		data, err := reactFiles.ReadFile("static/dist/index.html")
		if err == nil {
			wr.Header().Set("Content-Type", "text/html; charset=utf-8")
			wr.Write(data)
			return
		}
	}

	// 最后尝试原始静态文件（向后兼容）
	s.handleLegacyIndex(wr, r)
}

// handleLegacyIndex 处理原始HTML页面（向后兼容）
func (s *Server) handleLegacyIndex(wr http.ResponseWriter, r *http.Request) {
	data, err := staticFiles.ReadFile("static/index.html")
	if err != nil {
		http.Error(wr, "页面未找到", http.StatusNotFound)
		return
	}
	wr.Header().Set("Content-Type", "text/html; charset=utf-8")
	wr.Write(data)
}

// handleReactAssets 处理React构建的资源文件
func (s *Server) handleReactAssets(wr http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/")
	data, err := reactFiles.ReadFile("static/dist/" + path)
	if err != nil {
		http.Error(wr, "文件未找到", http.StatusNotFound)
		return
	}

	contentType := getContentType(path)
	wr.Header().Set("Content-Type", contentType)
	wr.Write(data)
}

// getContentType 根据文件扩展名返回Content-Type
func getContentType(path string) string {
	ext := filepath.Ext(path)
	switch ext {
	case ".html":
		return "text/html; charset=utf-8"
	case ".css":
		return "text/css"
	case ".js":
		return "application/javascript"
	case ".json":
		return "application/json"
	case ".png":
		return "image/png"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".gif":
		return "image/gif"
	case ".svg":
		return "image/svg+xml"
	case ".ico":
		return "image/x-icon"
	case ".woff":
		return "font/woff"
	case ".woff2":
		return "font/woff2"
	case ".ttf":
		return "font/ttf"
	case ".eot":
		return "application/vnd.ms-fontobject"
	default:
		return "application/octet-stream"
	}
}

// handleStatic 处理静态文件
func (s *Server) handleStatic(wr http.ResponseWriter, r *http.Request) {
	// 移除 /static/ 前缀
	path := strings.TrimPrefix(r.URL.Path, "/")
	data, err := staticFiles.ReadFile(path)
	if err != nil {
		http.Error(wr, "文件未找到", http.StatusNotFound)
		return
	}

	// 设置正确的Content-Type
	ext := filepath.Ext(path)
	switch ext {
	case ".css":
		wr.Header().Set("Content-Type", "text/css")
	case ".js":
		wr.Header().Set("Content-Type", "application/javascript")
	case ".html":
		wr.Header().Set("Content-Type", "text/html; charset=utf-8")
	default:
		wr.Header().Set("Content-Type", "application/octet-stream")
	}

	wr.Write(data)
}

// handleWebSocket 处理WebSocket连接
func (s *Server) handleWebSocket(wr http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(wr, r, nil)
	if err != nil {
		log.Printf("WebSocket升级失败: %v", err)
		return
	}

	// 创建客户端连接包装器
	client := &ClientConnection{
		conn:     conn,
		writeMux: sync.Mutex{},
	}

	defer client.Close()

	s.clientsMux.Lock()
	s.clients[client] = true
	s.clientsMux.Unlock()

	// 延迟发送启动日志，等待连接稳定
	go func() {
		time.Sleep(100 * time.Millisecond)
		if s.startupBuffer != nil && s.startupBuffer.Len() > 0 {
			content := s.startupBuffer.String()
			data, _ := json.Marshal(map[string]interface{}{
				"type":    "terminal_data",
				"content": content,
			})
			// 检查连接是否仍然有效
			s.clientsMux.RLock()
			_, exists := s.clients[client]
			s.clientsMux.RUnlock()
			if exists {
				if err := client.WriteMessage(websocket.TextMessage, data); err != nil {
					log.Printf("发送启动日志给新客户端失败: %v", err)
					// 如果发送失败，移除客户端
					s.clientsMux.Lock()
					delete(s.clients, client)
					s.clientsMux.Unlock()
					client.Close()
				}
			}
		}
	}()

	defer func() {
		s.clientsMux.Lock()
		delete(s.clients, client)
		s.clientsMux.Unlock()
	}()

	// 设置连接超时和心跳
	conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	conn.SetPongHandler(func(string) error {
		conn.SetReadDeadline(time.Now().Add(60 * time.Second))
		return nil
	})

	// 启动心跳发送
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()

	go func() {
		for {
			select {
			case <-ticker.C:
				if err := client.WriteMessage(websocket.PingMessage, []byte{}); err != nil {
					log.Printf("WebSocket ping失败: %v", err)
					return
				}
			}
		}
	}()

	// 消息循环处理
	for {
		messageType, message, err := conn.ReadMessage()
		if err != nil {
			// 只记录真正的异常关闭，忽略正常关闭和页面离开
			if websocket.IsUnexpectedCloseError(err, 
				websocket.CloseGoingAway,        // 1001 - 页面离开
				websocket.CloseNormalClosure,    // 1000 - 正常关闭
				websocket.CloseNoStatusReceived, // 1005 - 没有状态码
			) {
				log.Printf("WebSocket异常关闭: %v", err)
			}
			// 其他情况静默关闭
			break
		}

		// 处理收到的消息
		if messageType == websocket.TextMessage {
			var msg map[string]interface{}
			if err := json.Unmarshal(message, &msg); err == nil {
				// 可以在这里处理客户端发送的消息
				log.Printf("WebSocket收到消息: %v", msg)
			}
		}
	}
}

// handleMessages 处理消息历史API
func (s *Server) handleMessages(wr http.ResponseWriter, r *http.Request) {
	s.messagesMux.RLock()
	data, _ := json.Marshal(s.messages)
	s.messagesMux.RUnlock()

	wr.Header().Set("Content-Type", "application/json")
	wr.Write(data)
}

// handleInputAPI 处理输入API
func (s *Server) handleInputAPI(wr http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(wr, "仅支持POST方法", http.StatusMethodNotAllowed)
		return
	}

	var req WebInput
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(wr, "无效的JSON", http.StatusBadRequest)
		return
	}

	// 发送到输入通道
	select {
	case s.inputChan <- req:
		wr.WriteHeader(http.StatusOK)
	default:
		http.Error(wr, "输入队列已满", http.StatusServiceUnavailable)
	}
}

// SendTerminalData 发送原始终端数据到Web界面
func (s *Server) SendTerminalData(content string) {
	s.clientsMux.RLock()
	clients := make([]*ClientConnection, 0, len(s.clients))
	for client := range s.clients {
		clients = append(clients, client)
	}
	s.clientsMux.RUnlock()

	// 发送原始终端数据（包含ANSI转义序列）
	data, _ := json.Marshal(map[string]interface{}{
		"type":    "terminal_data",
		"content": content,
	})

	for _, client := range clients {
		if err := client.WriteMessage(websocket.TextMessage, data); err != nil {
			// 如果发送失败，从客户端列表中移除
			s.clientsMux.Lock()
			delete(s.clients, client)
			s.clientsMux.Unlock()
			client.Close()
		}
	}
}

// SendTerminalSize 发送终端大小信息到Web界面
func (s *Server) SendTerminalSize(cols, rows int) {
	s.clientsMux.RLock()
	defer s.clientsMux.RUnlock()

	// 发送终端大小信息
	data, _ := json.Marshal(map[string]interface{}{
		"type": "terminal_size",
		"cols": cols,
		"rows": rows,
	})

	for client := range s.clients {
		if err := client.WriteMessage(websocket.TextMessage, data); err != nil {
			// 连接错误，清理客户端
			delete(s.clients, client)
			client.Close()
		}
	}
}

// AddMessage 添加消息并广播给所有客户端
func (s *Server) AddMessage(msgType, content string) {
	msg := Message{
		Type:      msgType,
		Content:   content,
		Timestamp: time.Now(),
	}

	s.messagesMux.Lock()
	s.messages = append(s.messages, msg)
	s.messagesMux.Unlock()

	// 格式化消息并发送到Web终端
	formattedContent := fmt.Sprintf("📢 %s\r\n", content)
	s.SendTerminalData(formattedContent)
}

// BroadcastMessage 广播消息给所有客户端
func (s *Server) BroadcastMessage(msg Message) {
	s.clientsMux.RLock()
	clients := make([]*ClientConnection, 0, len(s.clients))
	for client := range s.clients {
		clients = append(clients, client)
	}
	s.clientsMux.RUnlock()

	data, _ := json.Marshal(msg)
	for _, client := range clients {
		if err := client.WriteMessage(websocket.TextMessage, data); err != nil {
			s.clientsMux.Lock()
			delete(s.clients, client)
			s.clientsMux.Unlock()
			client.Close()
		}
	}
}

// SendScreenState 发送屏幕状态到Web界面
func (s *Server) SendScreenState(state interface{}) {
	s.clientsMux.RLock()
	clients := make([]*ClientConnection, 0, len(s.clients))
	for client := range s.clients {
		clients = append(clients, client)
	}
	s.clientsMux.RUnlock()

	// 发送屏幕状态数据
	data, _ := json.Marshal(map[string]interface{}{
		"type":    "screen_state",
		"content": state,
	})

	for _, client := range clients {
		if err := client.WriteMessage(websocket.TextMessage, data); err != nil {
			// 如果发送失败，从客户端列表中移除
			s.clientsMux.Lock()
			delete(s.clients, client)
			s.clientsMux.Unlock()
			client.Close()
		}
	}
}


// handleHealth 处理健康检查请求
func (s *Server) handleHealth(wr http.ResponseWriter, r *http.Request) {
	health := map[string]interface{}{
		"status":    "ok",
		"timestamp": time.Now().UTC(),
		"clients":   len(s.clients),
		"messages":  len(s.messages),
	}
	
	wr.Header().Set("Content-Type", "application/json")
	json.NewEncoder(wr).Encode(health)
}
