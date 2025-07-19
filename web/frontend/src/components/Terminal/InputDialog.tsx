import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Keyboard, Target } from 'lucide-react';

interface InputDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInputSubmit: (content: string, mode: 'input' | 'select') => void;
}

export const InputDialog: React.FC<InputDialogProps> = ({
  open,
  onOpenChange,
  onInputSubmit,
}) => {
  const [content, setContent] = useState('');
  const [mode, setMode] = useState<'input' | 'select'>('input');

  const handleSubmit = () => {
    if (content.trim()) {
      onInputSubmit(content, mode);
      setContent('');
      onOpenChange(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleSubmit();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      setMode(mode === 'input' ? 'select' : 'input');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>
            {mode === 'input' ? 'Input Mode' : 'Select Mode'} - Send to Claude
          </DialogTitle>
          <DialogDescription>
            {mode === 'input' 
              ? '输入内容后发送到终端，然后自动发送回车键确认 | Enter content and automatically send with newline'
              : '直接发送内容，不自动添加回车键 | Send content directly without adding newline'
            }
          </DialogDescription>
        </DialogHeader>

        {/* 模式选择 */}
        <div className="flex space-x-2">
          <Button
            variant={mode === 'input' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setMode('input')}
            className="flex-1"
          >
            <Keyboard className="w-4 h-4 mr-2" />
            输入模式
          </Button>
          <Button
            variant={mode === 'select' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setMode('select')}
            className="flex-1"
          >
            <Target className="w-4 h-4 mr-2" />
            选择模式
          </Button>
        </div>

        {/* 输入区域 */}
        <div className="space-y-2">
          <Label htmlFor="input-content">
            {mode === 'input' ? '输入要发送的内容' : '输入要选择的内容'}
          </Label>
          <Textarea
            id="input-content"
            placeholder={mode === 'input' ? '输入要发送的内容... | Enter content to send...' : '输入要选择的内容... | Enter content to select...'}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onKeyDown={handleKeyDown}
            className="min-h-[100px] resize-none font-mono text-sm"
            autoFocus
          />
          <div className="text-xs text-muted-foreground">
            💡 提示：Ctrl+Enter 发送，Tab 切换模式，Esc 取消 | Ctrl+Enter to send, Tab to switch mode, Esc to cancel
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button onClick={handleSubmit} disabled={!content.trim()}>
            发送
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};