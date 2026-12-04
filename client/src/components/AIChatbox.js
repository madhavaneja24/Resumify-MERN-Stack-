import { Fragment, useState, useRef, useEffect } from 'react';
import { FiMessageSquare, FiX, FiSend, FiMessageCircle, FiRefreshCw } from 'react-icons/fi';
import axios from 'axios';
import BASE_URL from '../utils/api';
import { useAssistant } from '../context/AssistantContext';
import styles from './AIChatbox.module.css';

const GREETING = {
  role: 'assistant',
  content: "Hi! I'm your AI resume assistant. Open a resume in the Builder or ATS Checker and I'll give feedback based on your actual content. Ask me anything!",
};

const RESUME_PROMPTS = [
  'Review my resume and list the top 3 fixes',
  'Rewrite my experience bullets with measurable impact',
  'Improve my professional summary',
  'Which skills should I add?',
];
const JOB_PROMPTS = [
  'How can I tailor my resume to this job?',
  'Which keywords from the job description am I missing?',
];
const GENERAL_PROMPTS = [
  'How do I make my resume ATS-friendly?',
  'How should I write strong bullet points?',
  'What sections should a resume have?',
];

// Renders **bold** and "-"/"*"/numbered list lines from the model's lightweight markdown.
const renderInline = (text) =>
  text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>
  );

const FormattedMessage = ({ content }) => {
  const blocks = [];
  let list = null;
  content.split('\n').forEach((raw) => {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (bullet) {
      if (!list) { list = []; blocks.push({ type: 'list', items: list }); }
      list.push(bullet[1]);
      return;
    }
    list = null;
    if (line.trim()) blocks.push({ type: 'p', text: line.replace(/^#+\s*/, '') });
  });
  return blocks.map((b, i) =>
    b.type === 'list'
      ? <ul key={i}>{b.items.map((it, j) => <li key={j}>{renderInline(it)}</li>)}</ul>
      : <p key={i}>{renderInline(b.text)}</p>
  );
};

export default function AIChatbox() {
  const { context } = useAssistant();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([GREETING]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef(null);

  const hasResume = Boolean(context.resume);
  const hasJob = Boolean(context.jobDescription && context.jobDescription.trim().length > 20);
  const prompts = hasResume ? [...(hasJob ? JOB_PROMPTS : []), ...RESUME_PROMPTS] : GENERAL_PROMPTS;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    document.body.classList.toggle('chat-open', isOpen);
    return () => document.body.classList.remove('chat-open');
  }, [isOpen]);

  const sendMessage = async (text) => {
    const userMessage = (text ?? input).trim();
    if (!userMessage || loading) return;

    const history = messages.slice(1);
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: userMessage }]);
    setLoading(true);

    try {
      const token = localStorage.getItem('token');
      const { data } = await axios.post(
        `${BASE_URL}/api/ats/chat`,
        {
          message: userMessage,
          conversationHistory: history,
          resumeData: context.resume || undefined,
          jobDescription: hasJob ? context.jobDescription : undefined,
        },
        token ? { headers: { Authorization: `Bearer ${token}` } } : undefined
      );
      setMessages(prev => [...prev, { role: 'assistant', content: data.response }]);
    } catch (error) {
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: error.response?.data?.message || 'Sorry, I could not reach the server. Please try again.',
        error: true,
      }]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  if (!isOpen) {
    return (
      <button className={styles.chatButton} onClick={() => setIsOpen(true)} title="AI Assistant" aria-label="Open AI resume assistant">
        <FiMessageSquare size={24} />
      </button>
    );
  }

  return (
    <div className={styles.chatWindow} role="dialog" aria-label="AI Resume Assistant">
      <div className={styles.chatHeader}>
        <div className={styles.headerTitle}>
          <FiMessageCircle size={20} />
          <div>
            <span>AI Resume Assistant</span>
            <small className={styles.contextLabel}>
              {hasResume
                ? `Using: ${context.resume.title || 'your resume'}${hasJob ? ' + job description' : ''}`
                : 'General advice mode'}
            </small>
          </div>
        </div>
        <div className={styles.headerActions}>
          <button className={styles.closeButton} onClick={() => setMessages([GREETING])} title="New chat" aria-label="Start new chat">
            <FiRefreshCw size={16} />
          </button>
          <button className={styles.closeButton} onClick={() => setIsOpen(false)} title="Close" aria-label="Close assistant">
            <FiX size={20} />
          </button>
        </div>
      </div>

      <div className={styles.messagesContainer}>
        {messages.map((msg, index) => (
          <div key={index} className={`${styles.message} ${msg.role === 'user' ? styles.user : styles.assistant} ${msg.error ? styles.error : ''}`}>
            {msg.role === 'assistant' ? <FormattedMessage content={msg.content} /> : msg.content}
          </div>
        ))}
        {loading && (
          <div className={`${styles.message} ${styles.assistant}`}>
            <div className={styles.typingIndicator}><span /><span /><span /></div>
          </div>
        )}
        {messages.length === 1 && !loading && (
          <div className={styles.quickPrompts}>
            {prompts.map(p => (
              <button key={p} className={styles.quickPrompt} onClick={() => sendMessage(p)}>{p}</button>
            ))}
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className={styles.inputContainer}>
        <textarea
          className={styles.messageInput}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={hasResume ? 'Ask about your resume...' : 'Ask about resume tips, ATS, careers...'}
          rows={2}
          disabled={loading}
        />
        <button className={styles.sendButton} onClick={() => sendMessage()} disabled={loading || !input.trim()} aria-label="Send">
          <FiSend size={18} />
        </button>
      </div>
    </div>
  );
}
