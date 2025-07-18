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

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return true // 允许所有来源，生产环境需要限制
	},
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

// Server Web服务器结构体
type Server struct {
	messages      []Message                // 消息历史
	clients       map[*websocket.Conn]bool // WebSocket客户端
	clientsMux    sync.RWMutex             // 客户端锁
	messagesMux   sync.RWMutex             // 消息锁
	inputChan     chan WebInput            // Web输入通道
	startupBuffer *bytes.Buffer            // 启动日志缓冲区
}

// NewServer 创建新的Web服务器实例
func NewServer(inputChan chan WebInput, startupBuffer *bytes.Buffer) *Server {
	return &Server{
		messages:      make([]Message, 0),
		clients:       make(map[*websocket.Conn]bool),
		inputChan:     inputChan,
		startupBuffer: startupBuffer,
	}
}

// Start 启动Web服务器
func (s *Server) Start(host string, port int) {
	http.HandleFunc("/", s.handleIndex)
	http.HandleFunc("/static/", s.handleStatic)
	http.HandleFunc("/ws", s.handleWebSocket)
	http.HandleFunc("/api/messages", s.handleMessages)
	http.HandleFunc("/api/input", s.handleInputAPI)

	addr := fmt.Sprintf("%s:%d", host, port)
	log.Printf("🚀 Web服务器启动于 %s", addr)
	if err := http.ListenAndServe(addr, nil); err != nil {
		log.Fatalf("无法启动Web服务器: %v", err)
	}
}

// handleIndex 处理主页
func (s *Server) handleIndex(wr http.ResponseWriter, r *http.Request) {
	data, err := staticFiles.ReadFile("static/index.html")
	if err != nil {
		http.Error(wr, "页面未找到", http.StatusNotFound)
		return
	}
	wr.Header().Set("Content-Type", "text/html; charset=utf-8")
	wr.Write(data)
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
	defer conn.Close()

	// 将启动日志发送给新连接的客户端
	if s.startupBuffer != nil && s.startupBuffer.Len() > 0 {
		content := s.startupBuffer.String()
		data, _ := json.Marshal(map[string]interface{}{
			"type":    "terminal_data",
			"content": content,
		})
		if err := conn.WriteMessage(websocket.TextMessage, data); err != nil {
			log.Printf("发送启动日志给新客户端失败: %v", err)
		}
	}

	s.clientsMux.Lock()
	s.clients[conn] = true
	s.clientsMux.Unlock()

	defer func() {
		s.clientsMux.Lock()
		delete(s.clients, conn)
		s.clientsMux.Unlock()
	}()

	// 保持连接活跃
	for {
		if _, _, err := conn.NextReader(); err != nil {
			break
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
	defer s.clientsMux.RUnlock()

	// 发送原始终端数据（包含ANSI转义序列）
	data, _ := json.Marshal(map[string]interface{}{
		"type":    "terminal_data",
		"content": content,
	})

	for client := range s.clients {
		if err := client.WriteMessage(websocket.TextMessage, data); err != nil {
			client.Close()
			delete(s.clients, client)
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
	defer s.clientsMux.RUnlock()

	data, _ := json.Marshal(msg)
	for client := range s.clients {
		if err := client.WriteMessage(websocket.TextMessage, data); err != nil {
			client.Close()
			delete(s.clients, client)
		}
	}
}