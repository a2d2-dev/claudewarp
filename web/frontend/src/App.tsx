import { useRef, useState } from 'react';
import { TopNavigation } from '@/components/Navigation/TopNavigation';
import { Terminal, TerminalRef } from '@/components/Terminal/Terminal';
import { MobileToolbar } from '@/components/Terminal/MobileToolbar';
import { CommandSelector } from '@/components/Terminal/CommandSelector';
import { InputDialog } from '@/components/Terminal/InputDialog';
import { useWebSocket } from '@/hooks/useWebSocket';
import { WebSocketMessage, WebInput } from '@/types/terminal';

function App() {
  const terminalRef = useRef<TerminalRef>(null);
  const [showCommandSelector, setShowCommandSelector] = useState(false);
  const [showInputDialog, setShowInputDialog] = useState(false);

  const { isConnected } = useWebSocket({
    onMessage: (message: WebSocketMessage) => {
      console.log('onMessage', message);
      if (message.type === 'terminal_data' && message.content) {
        // 检查字符编码问题
        if (message.content.includes('�')) {
          console.warn('Terminal数据包含编码错误:', message.content.substring(0, 50));
        }
        terminalRef.current?.write(message.content);
      } else if (message.type === 'terminal_size' && message.cols) {
        console.log('同步终端宽度:', message.cols, '列，高度自适应浏览器');
        // 只同步宽度，保持与实际终端一致，避免换行错位
        // 高度让浏览器自适应，不强制设置
        if (terminalRef.current) {
          // 获取当前浏览器终端的高度，只更新宽度
          const currentSize = terminalRef.current.getSize() || { rows: 24, cols: 80 };
          terminalRef.current.resize(message.cols, currentSize.rows);
        }
      }
    },
  });

  const sendInput = async (content: string, addNewline: boolean = true) => {
    if (!isConnected) return;

    try {
      const input: WebInput = {
        input: content,
        add_newline: addNewline,
      };

      await fetch('/api/input', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
    } catch (error) {
      console.error('Failed to send input:', error);
    }
  };

  const sendInputMode = (content: string) => {
    // 先发送内容（不带回车）
    sendInput(content, false);
    // 延迟后发送回车键
    setTimeout(() => {
      sendInput('\r', false);
    }, 50);
  };

  const sendSelectMode = (content: string) => {
    // 直接发送内容
    sendInput(content, false);
  };

  const handleTerminalData = (data: string) => {
    // 检查是否是Ctrl+C (ASCII 3)
    if (data.length === 1 && data.charCodeAt(0) === 3) {
      console.log('Ctrl+C detected');
    }
    
    // 发送数据到后端
    sendInput(data, false);
  };

  const handleCommandSelect = (command: string) => {
    // 特殊处理某些命令
    if (command === 'Ctrl+C') {
      // 发送Ctrl+C信号
      sendInput('\x03', false);
    } else if (command.startsWith('/')) {
      // Claude斜杠命令，使用输入模式
      sendInputMode(command);
    } else {
      // 普通命令，直接发送
      sendInput(command, true);
    }
  };

  const handleInputSubmit = (content: string, mode: 'input' | 'select') => {
    if (mode === 'input') {
      sendInputMode(content);
    } else {
      sendSelectMode(content);
    }
  };

  const handleClearClick = () => {
    terminalRef.current?.clear();
  };

  const handleMenuClick = () => {
    console.log('Menu clicked');
    // 可以打开侧边栏或菜单
  };

  const handleSearchClick = () => {
    setShowInputDialog(true);
  };

  const handleSettingsClick = () => {
    console.log('Settings clicked');
    // 可以打开设置对话框
  };

  return (
    <div className="flex flex-col h-screen bg-background text-foreground">
      {/* 顶部导航 */}
      <TopNavigation
        isConnected={isConnected}
        onMenuClick={handleMenuClick}
        onSearchClick={handleSearchClick}
        onSettingsClick={handleSettingsClick}
      />

      {/* 主内容区域 - 终端 */}
      <main className="flex-1 flex flex-col overflow-hidden">
        <Terminal 
          ref={terminalRef}
          onData={handleTerminalData}
        />
      </main>

      {/* 移动端工具栏 */}
      <MobileToolbar
        isConnected={isConnected}
        onInputClick={() => setShowInputDialog(true)}
        onCommandClick={() => setShowCommandSelector(true)}
        onClearClick={handleClearClick}
        onSettingsClick={handleSettingsClick}
      />

      {/* 命令选择器对话框 */}
      <CommandSelector
        open={showCommandSelector}
        onOpenChange={setShowCommandSelector}
        onCommandSelect={handleCommandSelect}
      />

      {/* 输入对话框 */}
      <InputDialog
        open={showInputDialog}
        onOpenChange={setShowInputDialog}
        onInputSubmit={handleInputSubmit}
      />
    </div>
  );
}

export default App;