import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeLessonContent } from '../lib/lesson-content.js';

test('converts plain Chinese text and blank lines into paragraphs', () => {
  assert.equal(
    sanitizeLessonContent('你好，世界。\n这是第二行。\n\n学习中文。'),
    '<p>你好，世界。<br />这是第二行。</p><p>学习中文。</p>'
  );
});

test('preserves allowed formatting and alignment only', () => {
  assert.equal(
    sanitizeLessonContent('<p style="text-align:center;color:red" onclick="run()">你好 <strong>世界</strong></p>'),
    '<p style="text-align:center">你好 <strong>世界</strong></p>'
  );
});

test('removes scripts, event handlers, and unsafe elements', () => {
  assert.equal(
    sanitizeLessonContent('<p>保留</p><script>alert(1)</script><iframe src="x"></iframe><p onmouseover="run()">正文</p>'),
    '<p>保留</p><p>正文</p>'
  );
});

test('decodes previously escaped lesson HTML without exposing markup', () => {
  assert.equal(
    sanitizeLessonContent('&amp;lt;p&amp;gt;中文与 Pinyin&amp;lt;/p&amp;gt;'),
    '<p>中文与 Pinyin</p>'
  );
});
