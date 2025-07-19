import { useRef, useImperativeHandle, forwardRef, useEffect, useState } from 'react';
import { XTerm } from 'xterm-for-react';
import { FitAddon } from 'xterm-addon-fit';
import { CanvasAddon } from 'xterm-addon-canvas';
import 'xterm/css/xterm.css';

interface TerminalProps {
  onData?: (data: string) => void;
}

export interface TerminalRef {
  write: (data: string) => void;
  clear: () => void;
  resize: (cols: number, rows: number) => void;
  fit: () => void;
}

export const Terminal = forwardRef<TerminalRef, TerminalProps>(({ onData }, ref) => {
  const xtermRef = useRef<any>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const canvasAddonRef = useRef<CanvasAddon | null>(null);
  const [isTerminalReady, setIsTerminalReady] = useState(false);

  // 检测是否为移动设备
  const isMobile = typeof window !== 'undefined' && window.innerWidth <= 768;

  // 创建插件实例（只创建一次）
  useEffect(() => {
    if (!fitAddonRef.current) {
      fitAddonRef.current = new FitAddon();
    }
    if (!canvasAddonRef.current) {
      canvasAddonRef.current = new CanvasAddon();
    }
  }, []);

  const terminalOptions = {
    cursorBlink: true,
    fontSize: isMobile ? 12 : 14,
    fontFamily: 'Menlo, "DejaVu Sans Mono", Consolas, "Lucida Console", monospace',
    theme: {
      background: '#0c0c0c',
      foreground: '#d4d4d4',
      cursor: '#d4d4d4',
    },
    convertEol: true,
    allowProposedApi: true,
    allowTransparency: false,
    screenReaderMode: false,
    tabStopWidth: 4,
    scrollback: isMobile ? 500 : 1000,
    rows: 24,
    cols: 80,
  };

  // 终端初始化完成后的处理
  useEffect(() => {
    const timer = setTimeout(() => {
      if (xtermRef.current?.terminal && fitAddonRef.current) {
        console.log('Terminal初始化完成，开始调整大小');
        try {
          fitAddonRef.current.fit();
          setIsTerminalReady(true);
          console.log('Terminal准备就绪');
        } catch (e) {
          console.error('Terminal fit失败:', e);
        }
      }
    }, 200);

    return () => clearTimeout(timer);
  }, []);

  // 窗口大小变化处理
  useEffect(() => {
    const handleResize = () => {
      if (fitAddonRef.current && isTerminalReady) {
        try {
          fitAddonRef.current.fit();
        } catch (e) {
          console.error('Terminal resize error:', e);
        }
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isTerminalReady]);

  // 公开方法给父组件调用
  useImperativeHandle(ref, () => ({
    write: (data: string) => {
      if (xtermRef.current?.terminal && isTerminalReady) {
        try {
          console.log('写入终端数据:', data.substring(0, 50) + (data.length > 50 ? '...' : ''));
          xtermRef.current.terminal.write(data);
        } catch (e) {
          console.error('Terminal write error:', e);
        }
      } else {
        console.warn('Terminal未准备好，无法写入数据');
      }
    },
    clear: () => {
      if (xtermRef.current?.terminal && isTerminalReady) {
        try {
          xtermRef.current.terminal.clear();
        } catch (e) {
          console.error('Terminal clear error:', e);
        }
      }
    },
    resize: (cols: number, rows: number) => {
      if (xtermRef.current?.terminal && isTerminalReady) {
        try {
          xtermRef.current.terminal.resize(cols, rows);
        } catch (e) {
          console.error('Terminal resize error:', e);
        }
      }
    },
    fit: () => {
      if (fitAddonRef.current && isTerminalReady) {
        try {
          fitAddonRef.current.fit();
        } catch (e) {
          console.error('Terminal fit error:', e);
        }
      }
    },
  }));

  return (
    <div className="flex-1 w-full h-full p-2 md:p-4" 
         style={{ 
           paddingBottom: isMobile ? '90px' : '10px' 
         }}>
      <XTerm
        ref={xtermRef}
        options={terminalOptions}
        addons={fitAddonRef.current && canvasAddonRef.current ? [fitAddonRef.current, canvasAddonRef.current] : []}
        onData={onData}
      />
      {!isTerminalReady && (
        <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-50 text-white">
          终端初始化中...
        </div>
      )}
    </div>
  );
});

Terminal.displayName = 'Terminal';