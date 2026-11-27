import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';

import { readEmails } from './testers-sync.js';

function withTempFile(content: string, fn: (file: string) => void): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'play-publish-'));
  const file = path.join(dir, 'testers.txt');
  fs.writeFileSync(file, content);
  try {
    fn(file);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('readEmails: парсит, чистит пустые строки и комментарии, дедуплицирует', () => {
  withTempFile(
    ['# комментарий', 'tester1@example.com', '', '  tester2@example.com  ', 'tester1@example.com'].join('\n'),
    (file) => {
      assert.deepEqual(readEmails(file), ['tester1@example.com', 'tester2@example.com']);
    },
  );
});

test('readEmails: кидает ошибку на некорректном email', () => {
  withTempFile('not-an-email\n', (file) => {
    assert.throws(() => readEmails(file), /Некорректные email/);
  });
});
