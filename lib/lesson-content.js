import sanitizeHtml from 'sanitize-html';
import { decode } from 'html-entities';

const allowedTags = [
  'p', 'div', 'br', 'strong', 'b', 'em', 'i', 'u',
  'ul', 'ol', 'li', 'h2', 'h3', 'h4', 'blockquote'
];
const allowedAlignments = /^(left|center|right|justify)$/;

function decodeEscapedMarkup(value) {
  let content = value;
  for (let i = 0; i < 2 && /&(?:amp;)?lt;\/?(?:p|div|br|strong|b|em|i|u|ul|ol|li|h[2-4]|blockquote)\b/i.test(content); i += 1) {
    content = decode(content);
  }
  return content;
}

function escapeText(value) {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

export function sanitizeLessonContent(value = '') {
  const raw = decodeEscapedMarkup(String(value ?? '')).replace(/\r\n?/g, '\n');
  const containsAllowedMarkup = new RegExp(
    `<\\/?(?:${allowedTags.join('|')})(?:\\s|>|/)`,
    'i'
  ).test(raw);
  const html = containsAllowedMarkup
    ? raw
    : raw.split(/\n{2,}/).map(paragraph =>
      `<p>${escapeText(paragraph).replace(/\n/g, '<br>') || '<br>'}</p>`
    ).join('');

  return sanitizeHtml(html, {
    allowedTags,
    allowedAttributes: { '*': ['style'] },
    allowedStyles: {
      '*': { 'text-align': [allowedAlignments] }
    },
    disallowedTagsMode: 'discard'
  });
}
