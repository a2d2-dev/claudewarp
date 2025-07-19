package main

import (
	"bytes"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"strings"
	"syscall"
	"time"
	"unicode/utf8"

	"github.com/creack/pty"
	"golang.org/x/term"

	"github.com/imneov/claudewarp/web"
)

// ClaudeWarp 主要结构体
type ClaudeWarp struct {
	claudeCmd     *exec.Cmd         // Claude子进程
	ptmx          *os.File          // PTY主端
	inputChan     chan web.WebInput // Web输入通道
	outputReader  *io.PipeReader    // 输出管道读端
	outputWriter  *io.PipeWriter    // 输出管道写端
	inputReader   *io.PipeReader    // 输入管道读端
	inputWriter   *io.PipeWriter    // 输入管道写端
	resizeChan    chan os.Signal    // 窗口大小变化通道
	termState     *term.State       // 终端状态
	startupBuffer bytes.Buffer      // 启动日志缓冲区
	webServer     *web.Server       // Web服务器
}

func main() {
	var port = flag.Int("port", 8080, "Web监控端口")
	var host = flag.String("host", "localhost", "Web监控主机地址")
	var healthCheck = flag.Bool("health-check", false, "执行健康检查")
	flag.Parse()

	// 健康检查模式
	if *healthCheck {
		if err := performHealthCheck(*host, *port); err != nil {
			fmt.Printf("健康检查失败: %v\n", err)
			os.Exit(1)
		}
		fmt.Println("健康检查通过")
		os.Exit(0)
	}

	warp := &ClaudeWarp{
		inputChan:  make(chan web.WebInput, 100),
		resizeChan: make(chan os.Signal, 1),
	}

	// 创建Web服务器
	warp.webServer = web.NewServer(warp.inputChan, &warp.startupBuffer)
	
	// 设置终端大小变化回调
	warp.webServer.SetOnResize(func(cols, rows int) {
		// 当浏览器要求调整大小时，暂不处理（因为我们要浏览器跟随终端）
		// 这里可以添加日志记录
	})

	// 创建管道用于劫持输入输出
	warp.outputReader, warp.outputWriter = io.Pipe()
	warp.inputReader, warp.inputWriter = io.Pipe()

	// 创建一个同时写入os.Stdout和启动缓冲区的writer
	initialWriter := io.MultiWriter(os.Stdout, &warp.startupBuffer)

	// 显示启动LOGO
	printLogo(initialWriter)

	// 显示代理设置信息
	if httpProxy := os.Getenv("HTTP_PROXY"); httpProxy != "" {
		fmt.Fprintf(initialWriter, "🌐 检测到HTTP代理: %s\n", httpProxy)
	}
	if httpsProxy := os.Getenv("HTTPS_PROXY"); httpsProxy != "" {
		fmt.Fprintf(initialWriter, "🔐 检测到HTTPS代理: %s\n", httpsProxy)
	}
	if httpProxy := os.Getenv("http_proxy"); httpProxy != "" {
		fmt.Fprintf(initialWriter, "🌐 检测到http代理: %s\n", httpProxy)
	}
	if httpsProxy := os.Getenv("https_proxy"); httpsProxy != "" {
		fmt.Fprintf(initialWriter, "🔐 检测到https代理: %s\n", httpsProxy)
	}
	if allProxy := os.Getenv("all_proxy"); allProxy != "" {
		fmt.Fprintf(initialWriter, "🔄 检测到all代理: %s\n", allProxy)
	}
	if noProxy := os.Getenv("no_proxy"); noProxy != "" {
		fmt.Fprintf(initialWriter, "🚫 检测到no代理: %s\n", noProxy)
	}
	fmt.Fprintln(initialWriter)

	// 启动Claude子进程（如果不存在则使用测试脚本）
	claudeCmd := "claude"
	if _, err := exec.LookPath("claude"); err != nil {
		fmt.Fprintf(initialWriter, "⚠️  未找到claude命令，使用测试脚本\n")
		claudeCmd = "bash test_simple.sh"
	}
	if err := warp.startClaude(claudeCmd); err != nil {
		log.Fatalf("启动Claude失败: %v", err)
	}

	// 启动Web服务器
	go warp.webServer.Start(*host, *port)

	// 在主控制台和Web端显示监控地址
	addr := fmt.Sprintf("%s:%d", *host, *port)
	fmt.Fprintf(initialWriter, "📱 Web监控界面: http://%s\n\n", addr)

	// 设置信号处理
	sigChan := make(chan os.Signal, 1)
	signal.Notify(sigChan, os.Interrupt, syscall.SIGTERM)

	// 等待信号或劫持完成
	go func() {
		<-sigChan
		fmt.Println("\n👋 ClaudeWarp 正在关闭...")
		warp.cleanup()
		os.Exit(0)
	}()

	// 启动输入输出劫持（会阻塞直到PTY关闭）
	warp.hijackIO()

	// 如果hijackIO返回，说明Claude进程结束了
	fmt.Println("Claude进程已结束")
	warp.cleanup()
}

// printLogo 打印启动LOGO
func printLogo(w io.Writer) {
	logo := `
╔═══════════════════════════════════════════════════════════════╗
║                                                               ║
║   ██████╗██╗      █████╗ ██╗   ██╗██████╗ ███████╗           ║
║  ██╔════╝██║     ██╔══██╗██║   ██║██╔══██╗██╔════╝           ║
║  ██║     ██║     ███████║██║   ██║██║  ██║█████╗             ║
║  ██║     ██║     ██╔══██║██║   ██║██║  ██║██╔══╝             ║
║  ╚██████╗███████╗██║  ██║╚██████╔╝██████╔╝███████╗           ║
║   ╚═════╝╚══════╝╚═╝  ╚═╝ ╚═════╝ ╚═════╝ ╚══════╝           ║
║                                                               ║
║                        W A R P                               ║
║                                                               ║
║              🚀 Session Hijacker & Monitor                    ║
║                                                               ║
╚═══════════════════════════════════════════════════════════════╝

🔍 正在启动Claude会话劫持器...
💡 控制台保持Claude原始体验，Web界面提供实时监控
🆕 新架构：屏幕缓冲区同步，无鼠标事件干扰

`
	fmt.Fprint(w, logo)
}

// startClaude 启动Claude子进程并设置PTY劫持
func (w *ClaudeWarp) startClaude(cmdStr string) error {
	// 创建Claude命令
	w.claudeCmd = exec.Command("sh", "-c", cmdStr)

	// 继承当前进程的所有环境变量（包括代理设置）
	w.claudeCmd.Env = os.Environ()

	// 调试：显示传递给Claude的关键环境变量
	for _, env := range w.claudeCmd.Env {
		if strings.Contains(strings.ToLower(env), "proxy") {
			w.webServer.AddMessage("output", fmt.Sprintf("🔧 传递环境变量: %s", env))
		}
	}

	// 启动带PTY的命令
	var err error
	w.ptmx, err = pty.Start(w.claudeCmd)
	if err != nil {
		return fmt.Errorf("启动PTY失败: %v", err)
	}

	// 设置PTY窗口大小以匹配当前终端
	w.setupPTYSize()

	// 监听窗口大小变化
	w.handleWindowResize()

	w.webServer.AddMessage("output", "🚀 Claude会话已启动")
	w.webServer.AddMessage("output", "💡 劫持模式：控制台正常显示，此处监控交互")

	return nil
}

// setupPTYSize 设置PTY窗口大小
func (w *ClaudeWarp) setupPTYSize() {
	// 继承当前终端的窗口大小
	if err := pty.InheritSize(os.Stdin, w.ptmx); err != nil {
		w.webServer.AddMessage("error", fmt.Sprintf("无法继承终端大小: %v", err))
	}
	
	// 获取终端大小并发送给浏览器
	if width, height, err := term.GetSize(int(os.Stdin.Fd())); err == nil {
		w.webServer.SendTerminalSize(width, height)
		w.webServer.AddMessage("output", fmt.Sprintf("📏 终端大小: %dx%d", width, height))
	}
}

// handleWindowResize 处理窗口大小变化
func (w *ClaudeWarp) handleWindowResize() {
	// 监听窗口大小变化信号
	signal.Notify(w.resizeChan, syscall.SIGWINCH)

	go func() {
		for range w.resizeChan {
			if err := pty.InheritSize(os.Stdin, w.ptmx); err != nil {
				w.webServer.AddMessage("error", fmt.Sprintf("调整窗口大小失败: %v", err))
			} else {
				// 发送新的终端大小给浏览器
				if width, height, err := term.GetSize(int(os.Stdin.Fd())); err == nil {
					w.webServer.SendTerminalSize(width, height)
					w.webServer.AddMessage("output", fmt.Sprintf("📏 终端大小已调整: %dx%d", width, height))
				}
			}
		}
	}()

	// 发送初始窗口大小信号
	w.resizeChan <- syscall.SIGWINCH
}

// hijackIO 劫持Claude的输入输出
func (w *ClaudeWarp) hijackIO() {
	// 设置终端原始模式以确保完整功能
	var err error
	w.termState, err = term.MakeRaw(int(os.Stdin.Fd()))
	if err != nil {
		w.webServer.AddMessage("error", fmt.Sprintf("设置终端原始模式失败: %v", err))
		return
	}
	w.webServer.AddMessage("output", "🔧 使用原始模式，但过滤鼠标事件")

	// 输入代理：stdin -> PTY，过滤鼠标事件
	go func() {
		defer func() {
			if r := recover(); r != nil {
				w.webServer.AddMessage("error", fmt.Sprintf("输入处理异常: %v", r))
			}
		}()

		buffer := make([]byte, 1024)
		for {
			n, err := os.Stdin.Read(buffer)
			if err != nil {
				if err != io.EOF {
					w.webServer.AddMessage("error", fmt.Sprintf("读取stdin失败: %v", err))
				}
				break
			}

			// 检查是否是Ctrl+C (ASCII 3)
			if n == 1 && buffer[0] == 3 {
				fmt.Println("\n👋 ClaudeWarp 正在关闭...")
				w.cleanup()
				os.Exit(0)
			}

			// 正常转发给PTY
			if _, err := w.ptmx.Write(buffer[:n]); err != nil {
				w.webServer.AddMessage("error", fmt.Sprintf("写入PTY失败: %v", err))
				break
			}
		}
	}()

	// Web输入处理（独立通道）
	go func() {
		defer func() {
			if r := recover(); r != nil {
				w.webServer.AddMessage("error", fmt.Sprintf("Web输入处理异常: %v", r))
			}
		}()

		for webInput := range w.inputChan {
			content := webInput.Content
			if webInput.AddNewline {
				content += "\n"
			}
			if _, err := w.ptmx.Write([]byte(content)); err != nil {
				w.webServer.AddMessage("error", fmt.Sprintf("发送Web输入失败: %v", err))
				continue
			}
			w.webServer.AddMessage("input", webInput.Content+" (Web界面)")
		}
	}()

	// 输出代理：PTY -> stdout + Web (阻塞主线程)
	webWriter := &webWriter{warp: w}
	multiWriter := io.MultiWriter(os.Stdout, webWriter)

	// 这个调用会阻塞，直到PTY关闭
	if _, err := io.Copy(multiWriter, w.ptmx); err != nil {
		w.webServer.AddMessage("error", fmt.Sprintf("PTY复制失败: %v", err))
	}
}

// webWriter 实现io.Writer接口，用于Web界面监控
type webWriter struct {
	warp *ClaudeWarp
}

func (w *webWriter) Write(p []byte) (n int, err error) {
	// 发送原始终端数据到Web界面（包含ANSI转义序列）
	// xterm.js完全支持ANSI序列解析，无需过滤
	if len(p) > 0 {
		// 确保字符编码正确处理
		content := w.sanitizeUTF8(p)
		w.warp.webServer.SendTerminalData(content)
	}
	return len(p), nil
}

// sanitizeUTF8 清理并确保UTF-8编码正确
func (w *webWriter) sanitizeUTF8(data []byte) string {
	// 方法1: 使用utf8.Valid检查并修复
	if utf8.Valid(data) {
		return string(data)
	}
	
	// 方法2: 如果有无效UTF-8，使用替换字符
	return strings.ToValidUTF8(string(data), "�")
}


// cleanup 清理资源
func (w *ClaudeWarp) cleanup() {
	// 恢复终端原始模式
	if w.termState != nil {
		term.Restore(int(os.Stdin.Fd()), w.termState)
		w.termState = nil
	}

	// 停止窗口大小监听
	if w.resizeChan != nil {
		signal.Stop(w.resizeChan)
		close(w.resizeChan)
		w.resizeChan = nil
	}

	// 关闭PTY
	if w.ptmx != nil {
		w.ptmx.Close()
		w.ptmx = nil
	}

	// 终止Claude进程
	if w.claudeCmd != nil && w.claudeCmd.Process != nil {
		w.claudeCmd.Process.Kill()
		w.claudeCmd.Process.Wait() // 等待进程真正结束
		w.claudeCmd = nil
	}

	// 关闭通道
	if w.inputChan != nil {
		close(w.inputChan)
		w.inputChan = nil
	}
}

// performHealthCheck 执行健康检查
func performHealthCheck(host string, port int) error {
	// 构建健康检查URL
	url := fmt.Sprintf("http://%s:%d/api/health", host, port)
	
	// 创建HTTP客户端，设置超时
	client := &http.Client{
		Timeout: 10 * time.Second,
	}
	
	// 发送GET请求
	resp, err := client.Get(url)
	if err != nil {
		return fmt.Errorf("无法连接到服务: %v", err)
	}
	defer resp.Body.Close()
	
	// 检查状态码
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("服务返回状态码: %d", resp.StatusCode)
	}
	
	return nil
}
