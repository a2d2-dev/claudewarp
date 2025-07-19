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
  // Session Management
  { command: '/help', name: '/help', description: 'Show help and available commands' },
  { command: '/clear', name: '/clear', description: 'Clear conversation history and free up context' },
  { command: '/compact', name: '/compact', description: 'Clear conversation history but keep summary' },
  { command: '/exit', name: '/exit', description: 'Exit the REPL' },
  { command: '/resume', name: '/resume', description: 'Resume a conversation' },
  
  // Project Management
  { command: '/add-dir', name: '/add-dir', description: 'Add a new working directory' },
  { command: '/init', name: '/init', description: 'Initialize a new CLAUDE.md file with codebase documentation' },
  { command: '/memory', name: '/memory', description: 'Edit Claude memory files' },
  
  // Configuration & Status
  { command: '/config', name: '/config', description: 'Open config panel' },
  { command: '/status', name: '/status', description: 'Show Claude Code status including version, model, account, API connectivity' },
  { command: '/model', name: '/model', description: 'Set the AI model for Claude Code' },
  { command: '/permissions', name: '/permissions', description: 'Manage allow & deny tool permission rules' },
  
  // Account & Authentication
  { command: '/login', name: '/login', description: 'Sign in with your Anthropic account' },
  { command: '/logout', name: '/logout', description: 'Sign out from your Anthropic account' },
  { command: '/upgrade', name: '/upgrade', description: 'Upgrade to Max for higher rate limits and more Opus' },
  { command: '/cost', name: '/cost', description: 'Show the total cost and duration of the current session' },
  
  // Development Tools
  { command: '/doctor', name: '/doctor', description: 'Checks the health of your Claude Code installation' },
  { command: '/ide', name: '/ide', description: 'Manage IDE integrations and show status' },
  { command: '/vim', name: '/vim', description: 'Toggle between Vim and Normal editing modes' },
  
  // GitHub Integration
  { command: '/install-github-app', name: '/install-github-app', description: 'Set up Claude GitHub Actions for a repository' },
  { command: '/pr-comments', name: '/pr-comments', description: 'Get comments from a GitHub pull request' },
  { command: '/review', name: '/review', description: 'Review a pull request' },
  
  // Integrations & Extensions
  { command: '/mcp', name: '/mcp', description: 'Manage MCP servers' },
  { command: '/migrate-installer', name: '/migrate-installer', description: 'Migrate from global npm installation to local installation' },
  { command: '/release-notes', name: '/release-notes', description: 'View release notes' },
  
  // Feedback & Support
  { command: '/bug', name: '/bug', description: 'Submit feedback about Claude Code' },
  
  // System Control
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
          <DialogTitle>Claude Interactive Mode Commands</DialogTitle>
          <DialogDescription>
            选择一个命令发送到 Claude 终端 | Select a command to send to Claude terminal
          </DialogDescription>
        </DialogHeader>
        
        <div className="grid gap-2 py-4 max-h-[60vh] overflow-y-auto">
          {CLAUDE_COMMANDS.map((item) => (
            <Button
              key={item.command}
              variant="ghost"
              className="justify-start h-auto p-3 hover:bg-accent transition-colors"
              onClick={() => handleCommandClick(item.command)}
            >
              <div className="flex flex-col items-start space-y-1 w-full">
                <div className="font-mono text-sm font-semibold text-primary">
                  {item.name}
                </div>
                <div className="text-xs text-muted-foreground text-left leading-relaxed">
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