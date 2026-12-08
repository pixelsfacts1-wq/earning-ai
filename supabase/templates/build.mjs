// Builds the Supabase Auth email templates in this folder.
// Run: node supabase/templates/build.mjs   (writes confirmation.html, recovery.html, email-change.html)
// Inline styles and tables only: Gmail and Outlook strip <style> blocks and modern layout.
import { writeFileSync } from 'node:fs';

const c = { canvas: '#eceef2', surface: '#ffffff', ink: '#16171d', secondary: '#5b5f6b', muted: '#8a8f9c', line: '#e3e5eb', lime: '#d3f36b' };
const font = "'Onest','Segoe UI',Helvetica,Arial,sans-serif";

function email({ preheader, title, body, cta, url, footnote }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${title}</title>
</head>
<body style="margin:0;padding:0;background:${c.canvas};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${c.canvas};">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${c.canvas};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
<tr><td style="padding:0 4px 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="28" height="28" align="center" valign="middle" style="width:28px;height:28px;background:${c.lime};border-radius:7px;font:700 15px/28px ${font};color:${c.ink};">E</td>
<td style="padding-left:10px;font:600 15px/20px ${font};color:${c.ink};">Earning AI</td>
</tr></table>
</td></tr>
<tr><td style="background:${c.surface};border:1px solid ${c.line};border-radius:12px;padding:36px 32px;">
<h1 style="margin:0 0 12px;font:600 24px/32px ${font};letter-spacing:-0.4px;color:${c.ink};">${title}</h1>
<p style="margin:0 0 28px;font:400 15px/24px ${font};color:${c.secondary};">${body}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="background:${c.ink};border-radius:8px;">
<a href="${url}" style="display:inline-block;padding:12px 22px;font:600 14px/20px ${font};color:#ffffff;text-decoration:none;">${cta}</a>
</td></tr></table>
<p style="margin:28px 0 6px;font:400 13px/20px ${font};color:${c.muted};">Button not working? Paste this link into your browser:</p>
<p style="margin:0;font:400 12px/18px ${font};word-break:break-all;"><a href="${url}" style="color:${c.secondary};">${url}</a></p>
</td></tr>
<tr><td style="padding:20px 4px 0;font:400 12px/18px ${font};color:${c.muted};">${footnote}<br>Earning AI · Seven tools, one login.</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;
}

const link = (type) => `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=${type}`;

const templates = {
  'confirmation.html': email({
    preheader: 'Confirm your email to finish your Earning AI access request.',
    title: 'Confirm your email',
    body: 'Thanks for requesting access to Earning AI. Confirm this address to finish your request. A person on our team reviews every request, and you can log in once it is approved.',
    cta: 'Confirm email address',
    url: link('email'),
    footnote: 'You received this because someone requested access to Earning AI with {{ .Email }}. If it wasn’t you, ignore this email.',
  }),
  'recovery.html': email({
    preheader: 'Use this link to set a new Earning AI password. It expires in one hour.',
    title: 'Set a new password',
    body: 'We received a request to set a new password for your Earning AI account. The link works once and expires in one hour.',
    cta: 'Set new password',
    url: link('recovery'),
    footnote: 'Sent to {{ .Email }}. If you didn’t ask for this, ignore this email. Your password stays the same.',
  }),
  'email-change.html': email({
    preheader: 'Confirm the new email address for your Earning AI account.',
    title: 'Confirm your new email',
    body: 'Confirm that you want to use {{ .NewEmail }} for your Earning AI account.',
    cta: 'Confirm new email',
    url: link('email_change'),
    footnote: 'Sent because an email change was requested for {{ .Email }}. If it wasn’t you, ignore this email.',
  }),
};

const dir = new URL('.', import.meta.url);
for (const [name, html] of Object.entries(templates)) writeFileSync(new URL(name, dir), html);
console.log('wrote', Object.keys(templates).join(', '));
