import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { CommandItem } from '@/types/terminal';

interface CommandSelectorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCommandSelect: (command: string) => void;
}

const CLAUDE_COMMANDS: CommandItem[] = [
  // 基础命令
  { command: '/help', name: '/help', description: '显示Claude帮助信息' },
  { command: '/reset', name: '/reset', description: '重置对话上下文' },
  { command: '/clear', name: '/clear', description: '清除当前屏幕' },
  
  // 开发相关命令
  { command: '/code', name: '/code', description: '进入代码模式' },
  { command: '/debug', name: '/debug', description: '开启调试模式' },
  { command: '/plan', name: '/plan', description: '进入规划模式' },
  
  // 文件操作
  { command: '/read', name: '/read', description: '读取文件内容' },
  { command: '/write', name: '/write', description: '写入文件' },
  { command: '/edit', name: '/edit', description: '编辑现有文件' },
  
  // 系统控制
  { command: 'exit', name: 'exit', description: '退出Claude会话' },
  { command: 'Ctrl+C', name: 'Ctrl+C', description: '中断当前操作' },
];

export const CommandSelector: React.FC<CommandSelectorProps> = ({
  open,
  onOpenChange,
  onCommandSelect,
}) => {
  const handleCommandClick = (command: string) => {
    onCommandSelect(command);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px] max-h-[80vh] overflow-hidden">
        <DialogHeader>
          <DialogTitle>选择 Claude 命令</DialogTitle>
          <DialogDescription>
            选择一个命令发送到 Claude 终端
          </DialogDescription>
        </DialogHeader>
        
        <div className="grid gap-2 py-4 max-h-[60vh] overflow-y-auto">
          {CLAUDE_COMMANDS.map((item) => (
            <Button
              key={item.command}
              variant="ghost"
              className="justify-start h-auto p-4 hover:bg-accent"
              onClick={() => handleCommandClick(item.command)}
            >
              <div className="flex flex-col items-start space-y-1">
                <div className="font-medium text-primary">
                  {item.name}
                </div>
                <div className="text-sm text-muted-foreground">
                  {item.description}
                </div>
              </div>
            </Button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
};