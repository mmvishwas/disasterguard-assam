import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudRain,
  Compass,
  Copy,
  Database,
  ExternalLink,
  FileText,
  HelpCircle,
  LifeBuoy,
  Mountain,
  PackageCheck,
  PhoneCall,
  RefreshCw,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  Users,
  Wrench,
} from 'lucide-react';
import {
  DashboardSummaryResponse,
  NavigationPage,
} from '../types/disaster.ts';
import {
  publishEmergencyReport,
  sendAssistantChatMessage,
} from '../services/apiClient.ts';

interface GeminiAssistantPageProps {
  data: DashboardSummaryResponse;
  token: string | null;
  onReportPublished?: () => void;
  onNavigate?: (page: NavigationPage) => void;
  initialRole?: 'ADMIN' | 'PUBLIC_USER';
}

interface MessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  modelUsed?: string;
  toolCallsExecuted?: Array<{
    name: string;
    args: Record<string, any>;
    result: any;
    summary: string;
  }>;
  suggestedSitrepDraft?: {
    title: string;
    reportType: 'SITREP' | 'DAMAGE_ASSESSMENT' | 'RESOURCE_AUDIT';
    districtName: string;
    summary: string;
  };
}

const SUGGESTED_QUESTIONS = [
  {
    id: 'situation',
    title: 'Assam Situation Overview',
    prompt: 'What is the current disaster situation in Assam?',
    category: 'Monitoring',
    icon: Compass,
  },
  {
    id: 'flood',
    title: 'High Flood Risk Villages',
    prompt: 'Which villages have high flood risk?',
    category: 'Flood',
    icon: CloudRain,
  },
  {
    id: 'forecast',
    title: 'Latest Rainfall Forecast',
    prompt: 'Show the latest rainfall forecast.',
    category: 'Weather',
    icon: CloudRain,
  },
  {
    id: 'resources',
    title: 'Immediate Relief Resources',
    prompt: 'Which areas need immediate relief resources?',
    category: 'Resources',
    icon: AlertTriangle,
  },
  {
    id: 'landslide',
    title: 'Landslide Predictions',
    prompt: 'Explain the latest landslide risk predictions.',
    category: 'Landslide',
    icon: Mountain,
  },
  {
    id: 'sitrep',
    title: 'District Disaster Report',
    prompt: 'Generate a district-wise disaster report.',
    category: 'Reporting',
    icon: FileText,
  },
];

const EMERGENCY_GUIDANCE_PROMPTS = [
  'What should I do during a flood?',
  'What should I carry during evacuation?',
  'How can I stay safe during a landslide?',
  'What should I do if my house is flooded?',
  'How do I contact emergency services?',
];

// ---------------------------------------------------------------------------
// Markdown Parser & Structured Table Renderer
// ---------------------------------------------------------------------------

function formatInlineMarkdown(text: string): React.ReactNode {
  // Replace bold, code, and links cleanly
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*.*?\*\*|`.*?`|\*.*?\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.substring(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={match.index} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={match.index}
          className="px-1.5 py-0.5 rounded bg-slate-100 text-blue-700 font-mono text-[11px] font-semibold border border-slate-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={match.index} className="italic text-slate-700">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.substring(lastIndex));
  }

  return parts.length > 0 ? parts : text;
}

function RenderMarkdownTable({ lines }: { lines: string[] }): React.ReactElement | null {
  if (lines.length < 2) return null;

  const parseRow = (line: string) =>
    line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim());

  const headers = parseRow(lines[0]);
  const rows = lines.slice(2).map(parseRow);

  return (
    <div className="my-3 overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
      <table className="w-full border-collapse text-left text-xs sm:text-[13px]">
        <thead>
          <tr className="bg-slate-100/90 border-b border-slate-200 text-slate-700 font-semibold">
            {headers.map((h, idx) => (
              <th key={idx} className="px-3.5 py-2.5 text-slate-800">
                {formatInlineMarkdown(h)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 text-slate-700">
          {rows.map((r, rowIdx) => (
            <tr
              key={rowIdx}
              className={rowIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}
            >
              {r.map((cell, cellIdx) => (
                <td key={cellIdx} className="px-3.5 py-2.5 whitespace-nowrap">
                  {formatInlineMarkdown(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MarkdownMessageRenderer({ content }: { content: string }): React.ReactElement {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let tableLines: string[] = [];
  let inTable = false;

  const flushTable = (key: number) => {
    if (tableLines.length > 0) {
      blocks.push(<RenderMarkdownTable key={`tbl-${key}`} lines={tableLines} />);
      tableLines = [];
      inTable = false;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Check table line
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      inTable = true;
      tableLines.push(trimmed);
      continue;
    } else if (inTable) {
      flushTable(i);
    }

    // Headings
    if (trimmed.startsWith('#### ')) {
      blocks.push(
        <h4
          key={`h4-${i}`}
          className="text-sm font-bold text-slate-900 mt-4 mb-1.5 flex items-center gap-1.5"
        >
          {formatInlineMarkdown(trimmed.replace('#### ', ''))}
        </h4>
      );
      continue;
    }
    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h3
          key={`h3-${i}`}
          className="text-base font-bold text-slate-900 mt-4 mb-2 pb-1 border-b border-slate-200"
        >
          {formatInlineMarkdown(trimmed.replace('### ', ''))}
        </h3>
      );
      continue;
    }
    if (trimmed.startsWith('## ')) {
      blocks.push(
        <h2
          key={`h2-${i}`}
          className="text-lg font-bold text-slate-900 mt-5 mb-2.5"
        >
          {formatInlineMarkdown(trimmed.replace('## ', ''))}
        </h2>
      );
      continue;
    }

    // Bullet list items
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      const bulletText = trimmed.slice(2);
      blocks.push(
        <li key={`li-${i}`} className="ml-4 list-disc text-slate-700 my-1 leading-relaxed text-xs sm:text-sm">
          {formatInlineMarkdown(bulletText)}
        </li>
      );
      continue;
    }

    // Numbered list items
    const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
    if (numMatch) {
      blocks.push(
        <li
          key={`oli-${i}`}
          className="ml-4 list-decimal text-slate-700 my-1 leading-relaxed text-xs sm:text-sm font-medium"
        >
          {formatInlineMarkdown(numMatch[2])}
        </li>
      );
      continue;
    }

    // Blockquote or Callout
    if (trimmed.startsWith('> ')) {
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="pl-3 py-1.5 my-2 border-l-4 border-blue-500 bg-blue-50/60 text-slate-700 text-xs sm:text-sm italic rounded-r"
        >
          {formatInlineMarkdown(trimmed.slice(2))}
        </blockquote>
      );
      continue;
    }

    // Empty lines
    if (trimmed === '') {
      continue;
    }

    // Regular paragraph
    blocks.push(
      <p key={`p-${i}`} className="my-2 text-slate-800 leading-relaxed text-xs sm:text-sm">
        {formatInlineMarkdown(trimmed)}
      </p>
    );
  }

  flushTable(lines.length);

  return <div className="space-y-1">{blocks}</div>;
}

// ---------------------------------------------------------------------------
// Main Component: DisasterGuard Intelligence AI Chatbot
// ---------------------------------------------------------------------------

export const GeminiAssistantPage: React.FC<GeminiAssistantPageProps> = ({
  data,
  token,
  onReportPublished,
  onNavigate,
  initialRole = 'ADMIN',
}) => {
  const [messages, setMessages] = useState<MessageItem[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      content: `### Welcome to DisasterGaurd AI
I am your specialized Disaster Management & Decision-Support AI Assistant for the **Assam State Disaster Management Authority (ASDMA)**.

I monitor real-time hydrological gauges, Open-Meteo observations, NWP precipitation forecasts, heuristic flood/landslide risk indices, and state relief depot reserves.

**How can I support your disaster operations today?**
- Inquire about village flood or landslide risk
- Request resource allocation priority recommendations
- Ask emergency guidance or evacuation procedures
- Generate an authoritative executive Situation Report (SITREP) draft`,
      timestamp:
        new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
      modelUsed: 'gemini-3.8-flash',
    },
  ]);

  const [inputPrompt, setInputPrompt] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<'ADMIN' | 'PUBLIC_USER'>(initialRole);
  const [focusDistrict, setFocusDistrict] = useState<string>('ALL');
  const [publishingSitrepId, setPublishingSitrepId] = useState<string | null>(null);
  const [sitrepSuccessNotice, setSitrepSuccessNotice] = useState<string | null>(null);
  const [expandedToolMsgId, setExpandedToolMsgId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  const handleSendQuery = async (queryText?: string) => {
    const textToSend = (queryText ?? inputPrompt).trim();
    if (!textToSend || loading) return;

    setInputPrompt('');
    setError(null);
    setSitrepSuccessNotice(null);

    const userMsg: MessageItem = {
      id: `usr-${Date.now()}`,
      role: 'user',
      content: textToSend,
      timestamp:
        new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
    };

    const nextConversation = [...messages, userMsg];
    setMessages(nextConversation);
    setLoading(true);

    try {
      const response = await sendAssistantChatMessage(
        {
          messages: nextConversation.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          userRole,
          focusDistrict,
        },
        token
      );

      const assistantMsg: MessageItem = {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        content: response.message.content,
        timestamp: response.message.generatedAt,
        modelUsed: response.message.modelUsed,
        toolCallsExecuted: response.message.toolCallsExecuted,
        suggestedSitrepDraft: response.message.suggestedSitrepDraft,
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      setError(
        err.message ||
          'Failed to reach DisasterGuard Intelligence AI. Please try again.'
      );
    } finally {
      setLoading(false);
      setTimeout(() => {
        textareaRef.current?.focus();
      }, 50);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendQuery();
    }
  };

  const handleCopyMessage = async (msg: MessageItem) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Fallback
    }
  };

  const handleRegenerate = (msgIndex: number) => {
    // Find the preceding user message
    let precedingQuery = '';
    for (let i = msgIndex - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        precedingQuery = messages[i].content;
        break;
      }
    }
    if (precedingQuery) {
      // Remove this assistant message and re-run
      setMessages((prev) => prev.slice(0, msgIndex));
      handleSendQuery(precedingQuery);
    }
  };

  const handleClearChat = () => {
    setMessages([
      {
        id: 'welcome-reset',
        role: 'assistant',
        content: `### DisasterGuard Intelligence AI Session Cleared
I am ready to help you analyze Assam river gauge conditions, predict landslide susceptibility, evaluate relief resource requirements, or assist with public safety procedures.

Select one of the suggested prompts below or type your question.`,
        timestamp:
          new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
        modelUsed: 'gemini-3.8-flash',
      },
    ]);
    setError(null);
    setSitrepSuccessNotice(null);
  };

  const handlePublishSitrep = async (msg: MessageItem) => {
    setPublishingSitrepId(msg.id);
    setSitrepSuccessNotice(null);
    try {
      const draft = msg.suggestedSitrepDraft;
      const title =
        draft?.title ||
        `ASDMA Intelligence SITREP – ${focusDistrict === 'ALL' ? 'State Overview' : focusDistrict}`;
      const summaryText =
        draft?.summary ||
        msg.content.replace(/[#*`]/g, '').slice(0, 420);

      const created = await publishEmergencyReport(
        {
          title,
          reportType: draft?.reportType || 'SITREP',
          districtName:
            draft?.districtName ||
            (focusDistrict === 'ALL' ? 'All Monitored Assam Districts' : focusDistrict),
          author: 'ASDMA Duty Administrator (DisasterGuard Intelligence AI Draft)',
          summary: summaryText,
        },
        token
      );

      setSitrepSuccessNotice(
        `Successfully published situation report ${created.id}: "${created.title}" to the Emergency Reports registry.`
      );
      if (onReportPublished) {
        onReportPublished();
      }
    } catch (err: any) {
      setError(err.message || 'Could not publish SITREP.');
    } finally {
      setPublishingSitrepId(null);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-5.5rem)] min-h-[680px] w-full max-w-none space-y-3">
      {/* Top Intelligence Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-sm shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-slate-900 font-display">
                DisasterGaurd AI
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                <Sparkles className="w-3 h-3 text-blue-600" />
                <span>gemini-3.8-flash</span>
              </span>
            </div>
          </div>
        </div>

        {/* Controls: Role Toggle, District Scope, Clear Chat */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Role Indicator & Toggle */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs">
            <button
              type="button"
              onClick={() => setUserRole('ADMIN')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                userRole === 'ADMIN'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Administrator</span>
            </button>
            <button
              type="button"
              onClick={() => setUserRole('PUBLIC_USER')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                userRole === 'PUBLIC_USER'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Public User</span>
            </button>
          </div>

          {/* District Scope */}
          <div className="flex items-center gap-1 text-xs">
            <select
              value={focusDistrict}
              onChange={(e) => setFocusDistrict(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-xs font-medium cursor-pointer"
            >
              <option value="ALL">All Assam Districts ({data.districts.length})</option>
              {data.districts.map((d) => (
                <option key={d.id} value={d.name}>
                  {d.name} ({d.riskLevel})
                </option>
              ))}
            </select>
          </div>

          {/* Clear Chat */}
          <button
            type="button"
            onClick={handleClearChat}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
            title="Clear conversation history"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Clear Chat</span>
          </button>
        </div>
      </div>

      {sitrepSuccessNotice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-2.5 rounded-xl text-xs flex items-center justify-between gap-2 shadow-xs shrink-0">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{sitrepSuccessNotice}</span>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="font-bold underline text-emerald-800 hover:text-emerald-950 cursor-pointer"
            >
              View Reports
            </button>
          )}
        </div>
      )}

      {/* Main Chat Container */}
      <div className="flex-1 min-h-[580px] w-full bg-white border border-slate-200 rounded-2xl flex flex-col shadow-sm overflow-hidden">
        {/* Messages Scroll Area */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-7 md:p-8 space-y-6">
          {messages.map((msg, index) => {
            const isUser = msg.role === 'user';
            const hasTools = (msg.toolCallsExecuted?.length ?? 0) > 0;
            const isToolExpanded = expandedToolMsgId === msg.id;

            return (
              <div
                key={msg.id}
                className={`flex gap-3 text-xs sm:text-sm ${
                  isUser ? 'justify-end' : 'justify-start'
                }`}
              >
                {!isUser && (
                  <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white shrink-0 shadow-xs mt-0.5">
                    <Bot className="w-4 h-4" />
                  </div>
                )}

                <div
                  className={`max-w-[95%] sm:max-w-[90%] lg:max-w-[86%] rounded-2xl p-4 sm:p-5 shadow-xs transition-all ${
                    isUser
                      ? 'bg-slate-900 text-white rounded-tr-xs'
                      : 'bg-slate-50 border border-slate-200 text-slate-800 rounded-tl-xs'
                  }`}
                >
                  {/* Assistant Header Info */}
                  {!isUser && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-200/80 text-[11px] text-slate-500">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">
                          DisasterGuard Intelligence AI
                        </span>
                        <span>·</span>
                        <span className="font-mono text-[10px] text-blue-700 font-medium">
                          {msg.modelUsed || 'gemini-3.8-flash'}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400">
                        {msg.timestamp}
                      </span>
                    </div>
                  )}

                  {/* Tool Execution Pills (if any tools were invoked) */}
                  {!isUser && hasTools && (
                    <div className="mb-3">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedToolMsgId(
                            isToolExpanded ? null : msg.id
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-50/80 hover:bg-blue-100/80 text-blue-700 border border-blue-200 text-[11px] font-medium transition-colors cursor-pointer"
                      >
                        <Wrench className="w-3 h-3 text-blue-600" />
                        <span>
                          Retrieved data via {msg.toolCallsExecuted!.length}{' '}
                          server-side {msg.toolCallsExecuted!.length === 1 ? 'tool' : 'tools'}
                        </span>
                        {isToolExpanded ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>

                      {isToolExpanded && (
                        <div className="mt-2 p-2.5 bg-slate-900 text-slate-200 rounded-lg border border-slate-800 text-[11px] font-mono space-y-1.5">
                          <div className="text-[10px] text-blue-300 font-bold uppercase tracking-wider">
                            Authoritative Tools Executed On Backend:
                          </div>
                          {msg.toolCallsExecuted!.map((tc, idx) => (
                            <div key={idx} className="border-b border-slate-800 pb-1 last:border-b-0">
                              <span className="text-emerald-400 font-bold">
                                {tc.name}()
                              </span>
                              : <span className="text-slate-300">{tc.summary}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Message Content */}
                  {isUser ? (
                    <div className="whitespace-pre-wrap leading-relaxed text-xs sm:text-sm">
                      {msg.content}
                    </div>
                  ) : (
                    <MarkdownMessageRenderer content={msg.content} />
                  )}

                  {/* Assistant Action Buttons Toolbar */}
                  {!isUser && (
                    <div className="flex flex-wrap items-center gap-2 pt-3 mt-3 border-t border-slate-200/80 text-[11px]">
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(msg)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-md transition-colors cursor-pointer"
                        title="Copy to clipboard"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span className="text-emerald-600 font-semibold">
                              Copied
                            </span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRegenerate(index)}
                        disabled={loading}
                        className="inline-flex items-center gap-1 px-2 py-1 text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-md transition-colors cursor-pointer"
                        title="Regenerate this response"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Regenerate</span>
                      </button>

                      {userRole === 'ADMIN' && msg.suggestedSitrepDraft && (
                        <button
                          type="button"
                          onClick={() => handlePublishSitrep(msg)}
                          disabled={publishingSitrepId === msg.id}
                          className="inline-flex items-center gap-1 px-2 py-1 text-white bg-slate-900 hover:bg-slate-800 rounded-md font-semibold transition-colors cursor-pointer ml-auto"
                        >
                          <FileText className="w-3 h-3" />
                          <span>
                            {publishingSitrepId === msg.id
                              ? 'Publishing SITREP...'
                              : 'Publish as Official SITREP'}
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isUser && (
                  <div className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center text-white shrink-0 shadow-xs mt-0.5">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })}

          {/* Typing Indicator */}
          {loading && (
            <div className="flex gap-3 text-xs justify-start items-center">
              <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white shrink-0 shadow-xs">
                <Bot className="w-4 h-4" />
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-slate-600 flex items-center gap-2 shadow-xs">
                <div className="flex gap-1 items-center">
                  <span className="w-1.5 h-1.5 bg-blue-600 rounded-full animate-bounce [animation-delay:-0.3s]"></span>
                  <span className="w-1.5 h-1.5 bg-blue-600 rounded-full animate-bounce [animation-delay:-0.15s]"></span>
                  <span className="w-1.5 h-1.5 bg-blue-600 rounded-full animate-bounce"></span>
                </div>
                <span className="text-[11px] text-slate-500 font-medium ml-1">
                  DisasterGuard Intelligence AI is retrieving backend telemetry &amp; analyzing risk...
                </span>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                className="text-red-700 hover:text-red-900 font-bold underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Suggested Questions Shelf */}
        <div className="p-3 sm:p-3.5 bg-slate-50/80 border-t border-slate-200 space-y-2 shrink-0">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-500 font-medium flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-blue-600" />
              <span>Suggested Intelligence Questions:</span>
            </span>
            <span className="text-slate-400 font-mono text-[10px]">
              Scope: {focusDistrict}
            </span>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            {SUGGESTED_QUESTIONS.map((q) => {
              const Icon = q.icon;
              return (
                <button
                  key={q.id}
                  type="button"
                  disabled={loading}
                  onClick={() => handleSendQuery(q.prompt)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white hover:bg-blue-50/70 text-slate-800 hover:text-blue-700 border border-slate-200 hover:border-blue-300 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shadow-2xs disabled:opacity-50"
                >
                  <Icon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>{q.title}</span>
                </button>
              );
            })}
          </div>

          {/* Quick Emergency Guidance Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pt-1 border-t border-slate-200/60 scrollbar-none text-[11px]">
            <span className="text-slate-400 font-medium shrink-0 flex items-center gap-1">
              <HelpCircle className="w-3 h-3 text-amber-600" />
              <span>Safety Q&amp;A:</span>
            </span>
            {EMERGENCY_GUIDANCE_PROMPTS.map((promptText, i) => (
              <button
                key={i}
                type="button"
                disabled={loading}
                onClick={() => handleSendQuery(promptText)}
                className="px-2.5 py-1 rounded-md bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200 whitespace-nowrap transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              >
                {promptText}
              </button>
            ))}
          </div>
        </div>

        {/* Input Bar */}
        <div className="p-4 sm:p-5 bg-white border-t border-slate-200 shrink-0">
          <div className="relative flex items-center">
            <textarea
              ref={textareaRef}
              rows={3}
              value={inputPrompt}
              onChange={(e) => setInputPrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={loading}
              placeholder="Ask DisasterGuard Intelligence AI about flood risks, landslide susceptibility, relief resource allocation, or public safety guidance..."
              className="w-full pl-4 pr-28 py-3 text-xs sm:text-sm text-slate-900 border border-slate-300 rounded-2xl focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 resize-none shadow-2xs leading-relaxed"
            />
            <div className="absolute right-3.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSendQuery()}
                disabled={!inputPrompt.trim() || loading}
                className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40 disabled:hover:bg-blue-600 transition-colors cursor-pointer shadow-xs"
                title="Send message (Enter)"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
