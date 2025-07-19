import React, { useEffect, useRef, useImperativeHandle, forwardRef } from 'react';
import { Terminal as XTerm } from 'xterm';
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
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);

  useEffect(() => {
    if (!terminalRef.current) return;

    // 检测是否为移动设备
    const isMobile = window.innerWidth <= 768;

    // 创建终端实例
    const terminal = new XTerm({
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
    });

    // 创建插件
    const fitAddon = new FitAddon();
    const canvasAddon = new CanvasAddon();

    // 加载插件
    terminal.loadAddon(fitAddon);
    terminal.loadAddon(canvasAddon);

    // 打开终端
    terminal.open(terminalRef.current);

    // 自适应大小
    const resizeTerminal = () => {
      try {
        fitAddon.fit();
      } catch (e) {
        console.error('Terminal resize error:', e);
      }
    };

    // 监听数据输入
    terminal.onData((data) => {
      if (onData) {
        onData(data);
      }
    });

    // 监听窗口大小变化
    window.addEventListener('resize', resizeTerminal);
    setTimeout(resizeTerminal, 100);

    // 保存引用
    xtermRef.current = terminal;
    fitAddonRef.current = fitAddon;

    return () => {
      window.removeEventListener('resize', resizeTerminal);
      terminal.dispose();
    };
  }, [onData]);

  // 公开方法给父组件调用
  useImperativeHandle(ref, () => ({
    write: (data: string) => {
      xtermRef.current?.write(data);
    },
    clear: () => {
      xtermRef.current?.clear();
    },
    resize: (cols: number, rows: number) => {
      xtermRef.current?.resize(cols, rows);
    },
    fit: () => {
      fitAddonRef.current?.fit();
    },
  }));

  return (
    <div 
      ref={terminalRef} 
      className="flex-1 w-full h-full p-2 md:p-4" 
      style={{ paddingBottom: window.innerWidth <= 768 ? '90px' : '10px' }}
    />
  );
});

Terminal.displayName = 'Terminal';