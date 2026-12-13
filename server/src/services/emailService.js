const nodemailer = require('nodemailer');
const { escapeHtml } = require('../utils/httpUtils');

const EMAIL_REGEX = /^[^\s@<>()[\]\\,;:\s@"]+@[^\s@<>()[\]\\,;:\s@"]+\.[^\s@<>()[\]\\,;:\s@"]+$/;

function stripHeaderControls(val, maxLen = 300) {
  return String(val || '')
    .replace(/[\r\n\0]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function isValidEmailAddress(email) {
  const clean = stripHeaderControls(email, 200);
  return Boolean(clean && EMAIL_REGEX.test(clean));
}

function parseMailboxAddress(rawValue) {
  const clean = stripHeaderControls(rawValue, 300);
  if (!clean) return { name: '', email: '' };
  const angleMatch = clean.match(/^(.*?)\s*<([^<>]+)>$/);
  if (angleMatch) {
    const email = angleMatch[2].trim();
    const name = angleMatch[1].replace(/^["']|["']$/g, '').trim();
    return {
      name,
      email: isValidEmailAddress(email) ? email.toLowerCase() : ''
    };
  }
  return {
    name: '',
    email: isValidEmailAddress(clean) ? clean.toLowerCase() : ''
  };
}

function maskEmail(email) {
  const clean = stripHeaderControls(email, 200);
  if (!isValidEmailAddress(clean)) return '';
  const [localPart, domain] = clean.split('@');
  if (localPart.length <= 2) {
    return `${localPart[0] || '*'}*@${domain}`;
  }
  return `${localPart.slice(0, 2)}***@${domain}`;
}

function resolveOwnerEmail(config = {}, store = null) {
  const profile = typeof store?.getProfile === 'function' ? store.getProfile() : store?.state?.profile;
  const settings = typeof store?.getSettings === 'function' ? store.getSettings() : store?.state?.settings;
  const candidates = [
    config.adminEmail,
    profile?.email,
    settings?.contactEmail,
    config.smtpUser
  ];
  for (const candidate of candidates) {
    const parsed = parseMailboxAddress(candidate);
    if (parsed.email) return parsed.email;
  }
  return '';
}

function resolveSmtpSettings(config = {}) {
  const user = stripHeaderControls(config.smtpUser, 200);
  const pass = String(config.smtpPass || '').trim();
  const explicitHost = stripHeaderControls(config.smtpHost, 200);
  const host = explicitHost || (user.toLowerCase().endsWith('@gmail.com') ? 'smtp.gmail.com' : '');
  const portNum = Number(config.smtpPort);
  const port = Number.isFinite(portNum) && portNum > 0 ? portNum : 587;
  const secure = typeof config.smtpSecure === 'boolean' ? config.smtpSecure : port === 465;
  return {
    host,
    port,
    secure,
    user,
    pass,
    configured: Boolean(host && user && pass)
  };
}

function resolveEmailProvider(config = {}) {
  if (typeof config.sendEmailTransport === 'function') {
    return 'custom';
  }
  const preferred = stripHeaderControls(config.emailProvider || 'auto', 30).toLowerCase();
  const hasBrevo = Boolean(String(config.brevoApiKey || '').trim());
  const hasResend = Boolean(String(config.resendApiKey || '').trim());
  const smtp = resolveSmtpSettings(config);

  if (preferred === 'brevo') return hasBrevo ? 'brevo' : null;
  if (preferred === 'resend') return hasResend ? 'resend' : null;
  if (preferred === 'smtp') return smtp.configured ? 'smtp' : null;

  if (hasBrevo) return 'brevo';
  if (hasResend) return 'resend';
  if (smtp.configured) return 'smtp';
  return null;
}

function resolveSenderIdentity(config = {}, store = null, provider = null) {
  const profile = typeof store?.getProfile === 'function' ? store.getProfile() : store?.state?.profile;
  const settings = typeof store?.getSettings === 'function' ? store.getSettings() : store?.state?.settings;
  const parsedFrom = parseMailboxAddress(config.mailFrom);
  const defaultBrand = stripHeaderControls(
    config.mailFromName || profile?.displayName || profile?.name || settings?.siteName || 'Ayush Prajapati',
    120
  );
  const smtp = resolveSmtpSettings(config);
  const ownerEmail = resolveOwnerEmail(config, store);

  let email = parsedFrom.email;
  if (!email && provider === 'smtp' && isValidEmailAddress(smtp.user)) {
    email = smtp.user.toLowerCase();
  }
  if (!email) {
    email = ownerEmail;
  }

  return {
    name: parsedFrom.name || defaultBrand || 'Ayush Prajapati',
    email
  };
}

function getEmailCapabilities(config = {}, store = null) {
  const provider = resolveEmailProvider(config);
  const ownerEmail = resolveOwnerEmail(config, store);
  const sender = resolveSenderIdentity(config, store, provider);
  const configured = Boolean(provider && sender.email);

  return {
    configured,
    provider: provider || 'none',
    ownerEmailConfigured: Boolean(ownerEmail),
    ownerEmailMasked: maskEmail(ownerEmail),
    senderEmailMasked: maskEmail(sender.email)
  };
}

function normalizeRecipientList(value) {
  if (!value) return [];
  const rawList = Array.isArray(value) ? value : [value];
  const seen = new Set();
  const cleaned = [];
  for (const entry of rawList) {
    const parsed = parseMailboxAddress(entry);
    if (parsed.email && !seen.has(parsed.email)) {
      seen.add(parsed.email);
      cleaned.push(parsed.email);
    }
  }
  return cleaned;
}

async function sendViaBrevo(payload, config) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const body = {
      sender: {
        name: payload.fromName,
        email: payload.fromEmail
      },
      to: [{ email: payload.to, ...(payload.toName ? { name: payload.toName } : {}) }],
      subject: payload.subject,
      htmlContent: payload.html,
      textContent: payload.text
    };
    if (payload.replyTo) {
      body.replyTo = { email: payload.replyTo };
    }
    if (payload.cc?.length) {
      body.cc = payload.cc.map((email) => ({ email }));
    }
    if (payload.bcc?.length) {
      body.bcc = payload.bcc.map((email) => ({ email }));
    }

    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': String(config.brevoApiKey).trim()
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const err = new Error(data.message || `Brevo email API failed (${response.status}).`);
      err.statusCode = response.status >= 400 && response.status < 500 ? 502 : 503;
      throw err;
    }
    return {
      provider: 'brevo',
      messageId: data.messageId || `brevo-${Date.now()}`
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function sendViaResend(payload, config) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const body = {
      from: `${payload.fromName} <${payload.fromEmail}>`,
      to: [payload.to],
      subject: payload.subject,
      html: payload.html,
      text: payload.text
    };
    if (payload.replyTo) body.reply_to = payload.replyTo;
    if (payload.cc?.length) body.cc = payload.cc;
    if (payload.bcc?.length) body.bcc = payload.bcc;

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${String(config.resendApiKey).trim()}`
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const err = new Error(data.message || `Resend email API failed (${response.status}).`);
      err.statusCode = response.status >= 400 && response.status < 500 ? 502 : 503;
      throw err;
    }
    return {
      provider: 'resend',
      messageId: data.id || `resend-${Date.now()}`
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function sendViaSmtp(payload, config) {
  const smtp = resolveSmtpSettings(config);
  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: {
      user: smtp.user,
      pass: smtp.pass
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000
  });

  const mailOptions = {
    from: `"${payload.fromName.replace(/"/g, '')}" <${payload.fromEmail}>`,
    to: payload.toName ? `"${payload.toName.replace(/"/g, '')}" <${payload.to}>` : payload.to,
    subject: payload.subject,
    text: payload.text,
    html: payload.html
  };
  if (payload.replyTo) mailOptions.replyTo = payload.replyTo;
  if (payload.cc?.length) mailOptions.cc = payload.cc;
  if (payload.bcc?.length) mailOptions.bcc = payload.bcc;

  const info = await transporter.sendMail(mailOptions);
  return {
    provider: 'smtp',
    messageId: info.messageId || `smtp-${Date.now()}`
  };
}

async function sendEmail(
  { to, toName = '', subject, text = '', html = '', replyTo = '', cc = null, bcc = null },
  { config = {}, store = null } = {}
) {
  const provider = resolveEmailProvider(config);
  const sender = resolveSenderIdentity(config, store, provider);
  if (!provider || !sender.email) {
    const err = new Error(
      'Email service is not configured on this server. Set BREVO_API_KEY, SMTP credentials, or RESEND_API_KEY along with ADMIN_EMAIL.'
    );
    err.statusCode = 503;
    err.code = 'EMAIL_NOT_CONFIGURED';
    throw err;
  }

  const parsedTo = parseMailboxAddress(to);
  if (!parsedTo.email) {
    const err = new Error('A valid recipient email address is required.');
    err.statusCode = 400;
    throw err;
  }

  const cleanSubject = stripHeaderControls(subject, 240);
  if (!cleanSubject) {
    const err = new Error('Email subject is required.');
    err.statusCode = 400;
    throw err;
  }

  const parsedReplyTo = parseMailboxAddress(replyTo);
  const payload = {
    fromName: sender.name,
    fromEmail: sender.email,
    to: parsedTo.email,
    toName: stripHeaderControls(toName || parsedTo.name, 120),
    subject: cleanSubject,
    text: String(text || ''),
    html: String(html || '') || `<pre style="font-family:sans-serif;white-space:pre-wrap">${escapeHtml(text || '')}</pre>`,
    replyTo: parsedReplyTo.email || '',
    cc: normalizeRecipientList(cc),
    bcc: normalizeRecipientList(bcc)
  };

  if (typeof config.sendEmailTransport === 'function') {
    const result = await config.sendEmailTransport(payload);
    return {
      provider: result?.provider || 'custom',
      messageId: result?.messageId || `custom-${Date.now()}`
    };
  }

  if (provider === 'brevo') return sendViaBrevo(payload, config);
  if (provider === 'resend') return sendViaResend(payload, config);
  return sendViaSmtp(payload, config);
}

function wrapEmailShell({ badge, title, bodyHtml, footerNote, brandName }) {
  const safeBrand = escapeHtml(brandName || 'Ayush Prajapati');
  return `<!doctype html>
<html>
<body style="margin:0;padding:24px;background:#070b14;color:#e2e8f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:600px;margin:0 auto;background:#0f172a;border:1px solid rgba(212,175,55,0.28);border-radius:16px;overflow:hidden;">
    <div style="padding:20px 24px;border-bottom:1px solid rgba(255,255,255,0.08);background:linear-gradient(135deg,#0f172a,#111c33);">
      <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(212,175,55,0.14);border:1px solid rgba(212,175,55,0.35);color:#facc15;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">
        ${escapeHtml(badge)}
      </div>
      <h1 style="margin:12px 0 0;font-size:20px;line-height:1.35;color:#ffffff;">${escapeHtml(title)}</h1>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.65;color:#cbd5e1;">
      ${bodyHtml}
    </div>
    <div style="padding:16px 24px;border-top:1px solid rgba(255,255,255,0.08);background:#090e1a;font-size:12px;color:#64748b;">
      <div>${escapeHtml(footerNote || `Sent from ${safeBrand} Portfolio System`)}</div>
    </div>
  </div>
</body>
</html>`;
}

function buildOtpEmailTemplate({ otpCode, username, expiresMinutes = 10, brandName = 'Ayush Prajapati Portfolio' }) {
  const safeUser = escapeHtml(username || 'Admin');
  const safeOtp = escapeHtml(otpCode);
  const mins = Number(expiresMinutes) || 10;

  const text = [
    `Hello ${username || 'Admin'},`,
    '',
    `Your Admin Password Reset verification code is: ${otpCode}`,
    '',
    `This OTP expires in ${mins} minutes and can only be used once.`,
    'If you did not request this password reset, you can safely ignore this email.'
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;">Hello <strong style="color:#ffffff;">${safeUser}</strong>,</p>
    <p style="margin:0 0 18px;">Use this one-time verification code to reset your Admin CMS password:</p>
    <div style="margin:18px 0;padding:18px;border-radius:12px;background:#070b14;border:1px dashed rgba(250,204,21,0.5);text-align:center;">
      <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:32px;font-weight:800;letter-spacing:10px;color:#facc15;">
        ${safeOtp}
      </div>
    </div>
    <p style="margin:0 0 8px;">This code is valid for <strong>${mins} minutes</strong> and works for a single reset attempt.</p>
    <p style="margin:0;color:#94a3b8;font-size:12px;">If you didn&apos;t trigger this request, no password changes will be made.</p>
  `;

  return {
    subject: `${otpCode} — Admin Password Reset OTP (${brandName})`,
    text,
    html: wrapEmailShell({
      badge: 'Admin Security OTP',
      title: 'Password Reset Verification Code',
      bodyHtml,
      footerNote: `${brandName} • Never share this code with anyone.`,
      brandName
    })
  };
}

function buildInquiryReplyEmailTemplate({
  recipientName = '',
  originalSubject = '',
  originalMessage = '',
  replySubject = '',
  replyText = '',
  senderName = 'Ayush Prajapati',
  brandName = 'Ayush Prajapati Portfolio',
  portfolioUrl = ''
}) {
  const formattedReplyHtml = escapeHtml(replyText).replace(/\n/g, '<br/>');
  const formattedOrigHtml = escapeHtml(originalMessage).replace(/\n/g, '<br/>');
  const cleanUrl = /^https?:\/\//i.test(String(portfolioUrl || '').trim()) ? String(portfolioUrl).trim() : '';

  const text = [
    replyText,
    '',
    '---',
    `Original inquiry from ${recipientName || 'Visitor'}${originalSubject ? ` (${originalSubject})` : ''}:`,
    originalMessage
  ].join('\n');

  const bodyHtml = `
    <div style="margin:0 0 20px;color:#f1f5f9;">${formattedReplyHtml}</div>
    ${cleanUrl ? `<p style="margin:0 0 18px;font-size:12px;color:#94a3b8;">Portfolio: <a href="${escapeHtml(cleanUrl)}" style="color:#facc15;text-decoration:none;">${escapeHtml(cleanUrl)}</a></p>` : ''}
    <div style="margin-top:20px;padding:14px 16px;border-left:3px solid #d4af37;background:#070b14;border-radius:0 10px 10px 0;">
      <div style="font-size:11px;color:#94a3b8;margin-bottom:6px;">
        Original inquiry • ${escapeHtml(originalSubject || 'Portfolio Inquiry')}
      </div>
      <div style="font-size:13px;color:#cbd5e1;">${formattedOrigHtml}</div>
    </div>
  `;

  return {
    subject: stripHeaderControls(replySubject || `Re: ${originalSubject || 'Portfolio Inquiry'}`, 240),
    text,
    html: wrapEmailShell({
      badge: `Reply from ${senderName}`,
      title: replySubject || `Re: ${originalSubject || 'Portfolio Inquiry'}`,
      bodyHtml,
      footerNote: `Replying to your inquiry on ${brandName}`,
      brandName
    })
  };
}

function buildNewContactAlertTemplate({
  senderName = '',
  senderEmail = '',
  subject = '',
  message = '',
  receivedAt = '',
  adminInboxUrl = '',
  brandName = 'Ayush Prajapati Portfolio'
}) {
  const cleanInboxUrl = /^https?:\/\//i.test(String(adminInboxUrl || '').trim()) ? String(adminInboxUrl).trim() : '';
  const text = [
    `New inquiry received on ${brandName}:`,
    '',
    `From: ${senderName} <${senderEmail}>`,
    `Subject: ${subject}`,
    `Time: ${receivedAt || new Date().toISOString()}`,
    '',
    'Message:',
    message,
    cleanInboxUrl ? `\nOpen Admin Inbox: ${cleanInboxUrl}` : ''
  ].filter(Boolean).join('\n');

  const bodyHtml = `
    <table style="width:100%;border-collapse:collapse;margin-bottom:16px;font-size:13px;">
      <tr>
        <td style="padding:6px 0;color:#94a3b8;width:90px;">From</td>
        <td style="padding:6px 0;color:#ffffff;font-weight:600;">${escapeHtml(senderName)} &lt;${escapeHtml(senderEmail)}&gt;</td>
      </tr>
      <tr>
        <td style="padding:6px 0;color:#94a3b8;">Subject</td>
        <td style="padding:6px 0;color:#facc15;font-weight:600;">${escapeHtml(subject)}</td>
      </tr>
      <tr>
        <td style="padding:6px 0;color:#94a3b8;">Received</td>
        <td style="padding:6px 0;color:#cbd5e1;">${escapeHtml(receivedAt || new Date().toISOString())}</td>
      </tr>
    </table>
    <div style="padding:16px;border-radius:12px;background:#070b14;border:1px solid rgba(255,255,255,0.1);color:#f1f5f9;">
      ${escapeHtml(message).replace(/\n/g, '<br/>')}
    </div>
    ${cleanInboxUrl ? `<div style="margin-top:20px;"><a href="${escapeHtml(cleanInboxUrl)}" style="display:inline-block;padding:10px 18px;border-radius:10px;background:#d4af37;color:#070b14;font-weight:700;font-size:13px;text-decoration:none;">Open in Admin Inbox &amp; Reply</a></div>` : ''}
  `;

  return {
    subject: stripHeaderControls(`[Portfolio Inquiry] ${subject} — ${senderName}`, 240),
    text,
    html: wrapEmailShell({
      badge: 'New Portfolio Inquiry',
      title: subject || 'New Contact Form Submission',
      bodyHtml,
      footerNote: `Hit Reply in your email client or respond directly from ${brandName} Admin Inbox.`,
      brandName
    })
  };
}

module.exports = {
  isValidEmailAddress,
  maskEmail,
  resolveOwnerEmail,
  resolveEmailProvider,
  resolveSenderIdentity,
  getEmailCapabilities,
  sendEmail,
  buildOtpEmailTemplate,
  buildInquiryReplyEmailTemplate,
  buildNewContactAlertTemplate
};
