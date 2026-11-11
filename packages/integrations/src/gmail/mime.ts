/**
 * Building outgoing emails (RFC 5322 with attachments) and reading incoming Gmail messages into
 * plain text plus attachments, with the quoted earlier conversation removed.
 */
import { randomBytes } from "node:crypto";
import type { MessageAttachment } from "@resto/shared";
import type { GmailHeader, GmailMessage, GmailPart } from "./client";

// ---------------------------------------------------------------------------
// Outgoing

export type MimeInput = {
  from: { address: string; name?: string | null };
  to: string;
  subject: string;
  body: string;
  /** Message-ID of the message being answered, to keep the supplier's mail client threading. */
  inReplyTo?: string | null;
  attachments?: MessageAttachment[];
  date?: Date;
};

const isAscii = (s: string) => /^[\x20-\x7e]*$/.test(s);

/** RFC 2047 encoded-word for headers that aren't plain ASCII. */
export function encodeHeader(value: string): string {
  return isAscii(value) ? value : `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

function mailbox(address: string, name?: string | null): string {
  if (!name) return address;
  const display = isAscii(name) ? `"${name.replace(/["\\]/g, "\\$&")}"` : encodeHeader(name);
  return `${display} <${address}>`;
}

const wrap76 = (b64: string) => b64.replace(/.{1,76}/g, "$&\r\n").trimEnd();
const stripCrlf = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

export function buildMime(input: MimeInput): string {
  const headers = [
    `From: ${mailbox(input.from.address, input.from.name)}`,
    `To: ${stripCrlf(input.to)}`,
    `Subject: ${encodeHeader(stripCrlf(input.subject))}`,
    `Date: ${(input.date ?? new Date()).toUTCString()}`,
    "MIME-Version: 1.0",
  ];
  if (input.inReplyTo) {
    headers.push(`In-Reply-To: ${input.inReplyTo}`, `References: ${input.inReplyTo}`);
  }
  const text = [
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(Buffer.from(input.body.replace(/\r?\n/g, "\r\n"), "utf8").toString("base64")),
  ].join("\r\n");

  const attachments = input.attachments ?? [];
  if (!attachments.length) return [...headers, text].join("\r\n");

  const boundary = `resto_${randomBytes(12).toString("hex")}`;
  const parts = [
    text,
    ...attachments.map((a) => {
      const filename = encodeHeader(a.filename.replace(/["\r\n]/g, ""));
      return [
        `Content-Type: ${a.contentType}; name="${filename}"`,
        `Content-Disposition: attachment; filename="${filename}"`,
        "Content-Transfer-Encoding: base64",
        "",
        wrap76(Buffer.from(a.data).toString("base64")),
      ].join("\r\n");
    }),
  ];
  return [
    ...headers,
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    ...parts.map((p) => `--${boundary}\r\n${p}`),
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

/** Gmail's `raw` field: the whole message, base64url. */
export const toGmailRaw = (mime: string) => Buffer.from(mime, "utf8").toString("base64url");

// ---------------------------------------------------------------------------
// Incoming

export type EmailAddress = { address: string; name: string | null };

export type ParsedAttachment = {
  filename: string;
  contentType: string;
  size: number;
  attachmentId: string | null;
  /** Small attachments arrive inline. */
  data: Buffer | null;
};

export type ParsedEmail = {
  id: string;
  threadId: string;
  labelIds: string[];
  from: EmailAddress | null;
  subject: string;
  date: Date | null;
  internetMessageId: string | null;
  text: string;
  attachments: ParsedAttachment[];
};

export function parseAddress(value: string | null | undefined): EmailAddress | null {
  if (!value) return null;
  const angle = value.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (angle) return { name: angle[1]!.trim() || null, address: angle[2]!.trim().toLowerCase() };
  const bare = value.match(/[^\s<>"]+@[^\s<>"]+/);
  return bare ? { name: null, address: bare[0].toLowerCase() } : null;
}

export function header(headers: GmailHeader[] | undefined, name: string): string | null {
  const lower = name.toLowerCase();
  return headers?.find((h) => h.name.toLowerCase() === lower)?.value ?? null;
}

function decodeBody(data: string, contentType: string | null): string {
  const bytes = Buffer.from(data, "base64url");
  const charset = contentType?.match(/charset="?([\w-]+)"?/i)?.[1]?.toLowerCase() ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return bytes.toString("utf8");
  }
}

export function parseGmailMessage(message: GmailMessage): ParsedEmail {
  const root = message.payload ?? {};
  let plain: string | null = null;
  let html: string | null = null;
  const attachments: ParsedAttachment[] = [];

  const walk = (part: GmailPart) => {
    const type = (part.mimeType ?? "").toLowerCase();
    const disposition = header(part.headers, "Content-Disposition") ?? "";
    if (part.filename || /^attachment/i.test(disposition)) {
      if (part.body?.attachmentId || part.body?.data) {
        attachments.push({
          filename: part.filename || "attachment",
          contentType: type || "application/octet-stream",
          size: part.body.size ?? 0,
          attachmentId: part.body.attachmentId ?? null,
          data: part.body.data ? Buffer.from(part.body.data, "base64url") : null,
        });
      }
      return;
    }
    if (type === "text/plain" && plain === null && part.body?.data) {
      plain = decodeBody(part.body.data, header(part.headers, "Content-Type"));
    } else if (type === "text/html" && html === null && part.body?.data) {
      html = decodeBody(part.body.data, header(part.headers, "Content-Type"));
    }
    part.parts?.forEach(walk);
  };
  walk(root);

  const dateHeader = header(root.headers, "Date");
  const date = message.internalDate
    ? new Date(Number(message.internalDate))
    : dateHeader
      ? new Date(dateHeader)
      : null;
  return {
    id: message.id,
    threadId: message.threadId,
    labelIds: message.labelIds ?? [],
    from: parseAddress(header(root.headers, "From")),
    subject: header(root.headers, "Subject") ?? "",
    date: date && !Number.isNaN(date.getTime()) ? date : null,
    internetMessageId: header(root.headers, "Message-ID") ?? header(root.headers, "Message-Id"),
    text: plain ?? (html ? htmlToText(html) : ""),
    attachments,
  };
}

const ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

export function htmlToText(html: string): string {
  return (
    html
      // Gmail and Outlook wrap the earlier conversation; drop it before converting.
      .replace(/<div[^>]*class="?[^">]*gmail_quote[\s\S]*$/i, "")
      .replace(/<blockquote[\s\S]*$/i, "")
      .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&(#\d+|#x[\da-f]+|\w+);/gi, (m, code: string) => {
        if (code.startsWith("#x")) return String.fromCodePoint(parseInt(code.slice(2), 16));
        if (code.startsWith("#")) return String.fromCodePoint(Number(code.slice(1)));
        return ENTITIES[code.toLowerCase()] ?? m;
      })
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

/**
 * The new part of a reply: everything above "On … wrote:", an Outlook header block, a
 * "-----Original Message-----" line, the first quoted (">") line, or the signature.
 */
export function stripQuotedReply(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let cut = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    const next = lines[i + 1]?.trim() ?? "";
    const quoteIntro =
      /^On\s.{0,300}\bwrote:$/i.test(line) ||
      (/^On\s/i.test(line) && /\bwrote:$/i.test(next) && line.length + next.length < 300);
    const outlookHeader =
      /^From:\s/i.test(line) &&
      lines.slice(i + 1, i + 5).some((l) => /^(Sent|Date|To|Subject):\s/i.test(l.trim()));
    if (
      quoteIntro ||
      outlookHeader ||
      /^-{2,}\s*Original Message\s*-{2,}$/i.test(line) ||
      /^_{10,}$/.test(line) ||
      line.startsWith(">") ||
      lines[i] === "-- " ||
      /^Sent from my (iPhone|iPad|Android|mobile)/i.test(line)
    ) {
      cut = i;
      break;
    }
  }
  return lines.slice(0, cut).join("\n").trim();
}
