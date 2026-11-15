import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../data');
const DATA_FILE = path.join(DATA_DIR, 'admin_messages.json');

export interface AdminMessage {
  id: string;
  text: string;
  senderName?: string;
  timestamp: number;
  ip?: string;
  userAgent?: string;
}

export const ADMIN_VAULT_CODE = 'Y1234Y';
export const ADMIN_DROP_CODE = 'D1234D';

export class AdminStore {
  private messages: AdminMessage[] = [];

  constructor() {
    this.init();
  }

  private init(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        this.messages = JSON.parse(raw);
        if (!Array.isArray(this.messages)) {
          this.messages = [];
        }
      } else {
        this.messages = [];
        this.persist();
      }
    } catch (err) {
      console.error('[AdminStore] Failed to initialize storage:', err);
      this.messages = [];
    }
  }

  private persist(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(DATA_FILE, JSON.stringify(this.messages, null, 2), 'utf-8');
    } catch (err) {
      console.error('[AdminStore] Failed to persist messages:', err);
    }
  }

  public saveMessage(text: string, senderName?: string, ip?: string, userAgent?: string): AdminMessage {
    const message: AdminMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
      text: String(text).trim(),
      senderName: senderName ? String(senderName).trim().slice(0, 50) : undefined,
      timestamp: Date.now(),
      ip,
      userAgent: userAgent ? userAgent.slice(0, 150) : undefined,
    };
    this.messages.unshift(message); // Newest first
    this.persist();
    return message;
  }

  public getMessages(authCode: string): AdminMessage[] | null {
    if (authCode !== ADMIN_VAULT_CODE) {
      return null;
    }
    return [...this.messages];
  }

  public deleteMessage(authCode: string, id: string): boolean {
    if (authCode !== ADMIN_VAULT_CODE) {
      return false;
    }
    const prevLen = this.messages.length;
    this.messages = this.messages.filter((m) => m.id !== id);
    if (this.messages.length !== prevLen) {
      this.persist();
      return true;
    }
    return false;
  }

  public clearAll(authCode: string): boolean {
    if (authCode !== ADMIN_VAULT_CODE) {
      return false;
    }
    this.messages = [];
    this.persist();
    return true;
  }
}
